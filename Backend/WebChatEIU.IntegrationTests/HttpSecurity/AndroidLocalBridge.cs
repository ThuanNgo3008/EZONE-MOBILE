using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Configuration;
using System.Collections.Concurrent;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using FirebaseAdmin.Auth;
using WebChatEIU.Services;

namespace WebChatEIU.IntegrationTests.HttpSecurity;

// Compiled ONLY into the test assembly. No production registration or private key export.
internal sealed partial class HttpSecurityHost
{
    private readonly ConcurrentDictionary<string, byte> androidUsers = new();
    private readonly ConcurrentDictionary<string, int> androidRequests = new();
    private string? androidUser;
    private string? androidPartner;
    private string? androidPassword;
    private string? androidPartnerPassword;
    private string? androidRoom;
    private string? androidAdmin;
    private string? androidAdminPassword;
    private readonly SemaphoreSlim androidBootstrapGate = new(1, 1);

    private void MapAndroidBridge(WebApplication application)
    {
        settings.AssertEnvironmentUnchanged();
        // Only accounts created by the actual registration endpoint join this
        // test-host allowlist. Other emulator accounts remain ineligible for exchange.
        var accessor = application.Services.GetRequiredService<IHttpContextAccessor>();
        data.AfterAccountCreated = uid => {
            if (accessor.HttpContext?.Request.Path == "/api/firebase-auth/register" && accessor.HttpContext.Request.Method == "POST")
                androidUsers.TryAdd(uid, 0);
            return Task.CompletedTask;
        };
        application.Use(async (context, next) =>
        {
            await next(context);
            // Never record query strings, bodies, Authorization, credentials or identity.
            var key = $"{context.Request.Method} {context.Request.Path} {context.Response.StatusCode}";
            androidRequests.AddOrUpdate(key, 1, (_, count) => count + 1);
        });
        application.MapPost("/api/test-dev-identity/bootstrap", async () =>
        {
            settings.AssertEnvironmentUnchanged();
            await androidBootstrapGate.WaitAsync();
            try
            {
                if (androidUser is null)
                {
                    var password = Guid.NewGuid().ToString("N");
                    var user = await data.AccountWithProfileAsync(password: password, name: "Minh An");
                    var partnerPassword = Guid.NewGuid().ToString("N");
                    var partner = await data.AccountWithProfileAsync(password: partnerPassword, name: "Linh Lam");
                    await data.Database.Collection("users").Document(user).UpdateAsync("SelectedAnonymousAnimal", "Anonymous Cat");
                    await data.Database.Collection("users").Document(partner).UpdateAsync(new Dictionary<string, object>
                    {
                        ["SelectedAnonymousAnimal"] = "Anonymous Owl",
                        ["MajorCode"] = "BBS",
                        ["BirthYear"] = 2002L,
                    });
                    var service = new FirebaseChatRoomService(data.Database);
                    var room = await service.CreateRoomAsync(user, partner, "Anonymous Fox", "Anonymous Panda");
                    androidUsers.TryAdd(user, 0);
                    androidUsers.TryAdd(partner, 0);
                    androidPassword = password;
                    androidPartner = partner;
                    androidPartnerPassword = partnerPassword;
                    androidRoom = room.RoomId;
                    androidUser = user;
                }
                var account = await data.Auth.GetUserAsync(androidUser);
                return Results.Ok(new { email = account.Email, password = androidPassword, roomId = androidRoom,
                    smartEnabled = application.Configuration["SmartMatching:Enabled"] == "true" });
            }
            finally { androidBootstrapGate.Release(); }
        });
        if (application.Configuration.GetValue<bool>("Calling:Enabled"))
        {
            application.MapPost("/api/test-dev-identity/calling-partner", async (HttpContext context) =>
            {
                settings.AssertEnvironmentUnchanged();
                if (!System.Net.IPAddress.IsLoopback(context.Connection.RemoteIpAddress ?? System.Net.IPAddress.None))
                    return Results.NotFound();
                await androidBootstrapGate.WaitAsync(context.RequestAborted);
                try
                {
                    if (androidPartner is null || androidPartnerPassword is null) return Results.Conflict();
                    var account = await data.Auth.GetUserAsync(androidPartner, context.RequestAborted);
                    return Results.Ok(new { email = account.Email, password = androidPartnerPassword, roomId = androidRoom });
                }
                finally { androidBootstrapGate.Release(); }
            });
        }
        application.MapPost("/api/test-dev-identity/exchange", async (AndroidTokenRequest request) =>
        {
            settings.AssertEnvironmentUnchanged();
            static IResult RejectExpiredFixture() => Results.Json(
                new { error = new { message = "INVALID_REFRESH_TOKEN" } },
                statusCode: StatusCodes.Status401Unauthorized);
            try
            {
                // Verify using the guarded Firebase Admin emulator client, then restrict to
                // this test owner's disposable accounts. Never sign caller-provided claims.
                var verified = await data.Auth.VerifyIdTokenAsync(request.IdToken, true);
                if (!androidUsers.ContainsKey(verified.Uid)) return RejectExpiredFixture();
                var account = await data.Auth.GetUserAsync(verified.Uid);
                if (account.Disabled) return RejectExpiredFixture();
                // An unverified Auth token is not social authorization: /me must
                // return explicit verification evidence; normal eligibility stays enforced.
                return Results.Ok(new { idToken = Sign(request.IdToken) });
            }
            catch (FirebaseAuthException error) when (error.AuthErrorCode is
                AuthErrorCode.UserNotFound or AuthErrorCode.RevokedIdToken)
            {
                return RejectExpiredFixture();
            }
            catch (FirebaseAuthException error) when (error.AuthErrorCode is
                AuthErrorCode.InvalidIdToken or AuthErrorCode.ExpiredIdToken)
            {
                return Results.Unauthorized();
            }
            catch (FirebaseAuthException) { return Results.StatusCode(StatusCodes.Status503ServiceUnavailable); }
            catch (ArgumentException) { return Results.Unauthorized(); }
        });
        // Disposable operator fixture, test assembly only; never elevates a student account.
        application.MapPost("/api/test-dev-identity/admin-bootstrap", async () =>
        {
            settings.AssertEnvironmentUnchanged();
            await androidBootstrapGate.WaitAsync();
            try
            {
                if(androidAdmin is null)
                {
                    var password=Guid.NewGuid().ToString("N");
                    var uid=await data.AccountWithProfileAsync(password:password);
                    await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"enforcement_admin"}});
                    androidUsers.TryAdd(uid,0);androidAdmin=uid;androidAdminPassword=password;
                }
                var account=await data.Auth.GetUserAsync(androidAdmin);
                return Results.Ok(new{email=account.Email,password=androidAdminPassword});
            }
            finally{androidBootstrapGate.Release();}
        });
        application.MapPost("/api/test-dev-identity/local-partner-match", async () =>
        {
            settings.AssertEnvironmentUnchanged();
            if (androidPartner is null) return Results.Conflict();
            var result = await data.Queue.FindMatchAsync(androidPartner);
            return Results.Ok(new { status = result.Status, reservationId = result.ReservationId });
        });
        application.MapPost("/api/test-dev-identity/local-partner-ready", async (PartnerReadyRequest request) =>
        {
            settings.AssertEnvironmentUnchanged();
            if (androidPartner is null) return Results.Conflict();
            var result = await new FirebaseMatchReservationService(data.Database,
                new FirebaseMatchEligibilityService(data.Auth)).SubmitReadyAsync(request.ReservationId, androidPartner);
            return Results.Ok(new { status = result.Status, roomId = result.RoomId });
        });
        application.MapPost("/api/test-dev-identity/local-partner-smart", async (AndroidSmartPartnerRequest request) =>
        {
            settings.AssertEnvironmentUnchanged();
            if (androidPartner is null || application.Configuration["SmartMatching:Enabled"] != "true")
                return Results.Conflict();
            if (!string.IsNullOrEmpty(request.ReservationId))
            {
                var ready = await new FirebaseMatchReservationService(data.Database, new FirebaseMatchEligibilityService(data.Auth))
                    .SubmitReadyAsync(request.ReservationId, androidPartner);
                return Results.Ok(new { ready.Status, ready.RoomId });
            }
            var smart = new FirebaseSmartMatchService(data.Database, data.Queue, new LocalSmartMatchInference(application.Configuration));
            (string Status, string? ReservationId) result;
            try
            {
                result = await smart.FindAsync(androidPartner,
                    new("Find friends to discuss music", ["music", "guitar"]), true);
            }
            catch (Exception error)
            {
                // Test-host diagnostic only: no request data, credentials or token claims.
                Console.Error.WriteLine($"Local Smart partner failure: {error.GetType().Name}\n{error.StackTrace}");
                return Results.StatusCode(error is SmartInferenceUnavailableException ? 503 : 500);
            }
            return Results.Ok(new { result.Status, result.ReservationId });
        });
        application.MapGet("/api/test-dev-identity/evidence", async () =>
        {
            settings.AssertEnvironmentUnchanged();
            var messages = androidRoom is null ? null : await data.Database.Collection("chatRooms")
                .Document(androidRoom).Collection("messages").GetSnapshotAsync();
            return Results.Ok(new { requests = androidRequests, roomId = androidRoom,
                messageIds = messages?.Documents.Select(document => document.Id).ToArray() ?? [] });
        });
        application.MapPost("/api/test-dev-identity/local-moderation-review", async (LocalModerationReview request) =>
        {
            settings.AssertEnvironmentUnchanged();
            if (application.Configuration["Moderation:Enabled"] != "true" || string.IsNullOrEmpty(request.CaseId) || request.CaseId.Length != 64 || !request.CaseId.All(Uri.IsHexDigit))
                return Results.BadRequest();
            var item = await data.Database.Collection("moderationCases").Document(request.CaseId).GetSnapshotAsync();
            if (!item.Exists || !androidUsers.ContainsKey(item.GetValue<string>("UserId"))) return Results.Forbid();
            await new FirebaseTextModerationService(data.Database, application.Configuration, new LocalTextModerationInference())
                .ReviewAsync(request.CaseId, "local-operator-fixture", request.Confirm);
            return Results.Ok(new { status = request.Confirm ? "Confirmed" : "Dismissed" });
        });
    }

    public async Task<string> AndroidPartnerTokenAsync()
    {
        if (androidPartner is null || androidPartnerPassword is null) throw new InvalidOperationException("Bootstrap first.");
        return Sign(await SignInAccountAsync(androidPartner, androidPartnerPassword));
    }

    private async Task CleanupAndroidRoomsAsync()
    {
        if (androidUsers.IsEmpty) return;
        settings.AssertEnvironmentUnchanged();
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        foreach (var uid in androidUsers.Keys)
        {
            var rooms = await data.Database.Collection("chatRooms").WhereEqualTo("User1Id", uid)
                .GetSnapshotAsync(timeout.Token);
            foreach (var document in rooms.Documents)
            {
                // Never delete another test's or an unrelated user's room.
                if (!androidUsers.ContainsKey(document.GetValue<string>("User2Id"))) continue;
                var messages = await document.Reference.Collection("messages").GetSnapshotAsync(timeout.Token);
                foreach (var message in messages.Documents)
                    await message.Reference.DeleteAsync(cancellationToken: timeout.Token);
                await document.Reference.DeleteAsync(cancellationToken: timeout.Token);
            }
            var reservations = await data.Database.Collection("matchReservations").WhereEqualTo("User1Id", uid)
                .GetSnapshotAsync(timeout.Token);
            foreach (var reservation in reservations.Documents)
                if (androidUsers.ContainsKey(reservation.GetValue<string>("User2Id")))
                    await reservation.Reference.DeleteAsync(cancellationToken: timeout.Token);
            await data.Database.Collection("matchSessions").Document(uid).DeleteAsync(cancellationToken: timeout.Token);
            await data.Database.Collection("administrators").Document(uid).DeleteAsync(cancellationToken:timeout.Token);
        }
    }
}

public sealed record AndroidTokenRequest(string IdToken);
public sealed record AndroidSmartPartnerRequest(string? ReservationId);
public sealed record LocalModerationReview(string CaseId, bool Confirm);

