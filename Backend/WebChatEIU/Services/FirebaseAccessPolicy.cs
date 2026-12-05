using Google.Cloud.Firestore;
using Grpc.Core;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.Authentication;

namespace WebChatEIU.Services;

public sealed record FirebaseAccessRequirement(string Capability) : IAuthorizationRequirement;
public sealed class FirebaseAccessPolicy(FirestoreDb database) : AuthorizationHandler<FirebaseAccessRequirement>
{
    internal static readonly object FailureKey = new();
    private static readonly object CallerProfileKey = new();
    public const string User = "FirebaseUser", Support = "FirebaseSupport", Moderator = "FirebaseModerator", Enforcer = "FirebaseEnforcer";
    public const string Onboarding = "FirebaseOnboarding";
    protected override async Task HandleRequirementAsync(AuthorizationHandlerContext context, FirebaseAccessRequirement requirement)
    {
        if (context.Resource is not HttpContext http || http.Items[FirebaseBearerSession.ValidatedSessionKey] is not FirebaseBearerSession.Session session) return;
        try
        {
            if (requirement.Capability == "Support") { context.Succeed(requirement); return; }
            if (requirement.Capability != "Onboarding" &&
                http.Items[FirebaseBearerSession.VerifiedEmailKey] is not true) return;
            var profile = await database.Collection("users").Document(session.Uid).GetSnapshotAsync(http.RequestAborted);
            http.Items[CallerProfileKey] = profile;
            if (profile.Exists && profile.ContainsField("IsBanned") && profile.GetValue<bool>("IsBanned"))
            { http.Items[FailureKey] = "account_banned"; context.Fail(); return; }
            if (requirement.Capability is "Social" or "Onboarding") { context.Succeed(requirement); return; }
            var admin = await database.Collection("administrators").Document(session.Uid).GetSnapshotAsync(http.RequestAborted);
            if (!admin.Exists || !admin.GetValue<bool>("IsActive")) return;
            var roles = admin.GetValue<string[]>("Roles");
            if (roles.Contains("enforcement_admin") || (requirement.Capability == "Review" && roles.Contains("moderator"))) context.Succeed(requirement);
        }
        catch (Exception error) when (error is RpcException or OperationCanceledException or InvalidOperationException or ArgumentException or FirebaseAdmin.Auth.FirebaseAuthException or HttpRequestException)
        { http.Items[FailureKey] = "account_status_unavailable"; context.Fail(); }
    }
    // Reuse only within this authenticated HTTP request. Writes and SignalR
    // continue to use their existing transaction and authorization checks.
    internal static Task<DocumentSnapshot> ReadCallerProfileAsync(
        HttpContext http, FirestoreDb database, string uid, CancellationToken stop) =>
        http.Items[CallerProfileKey] is DocumentSnapshot cached && cached.Id == uid
            ? Task.FromResult(cached)
            : database.Collection("users").Document(uid).GetSnapshotAsync(stop);
    public static async Task<bool> RestrictedAsync(Transaction transaction, FirestoreDb database, string uid)
    {
        var state = await transaction.GetSnapshotAsync(database.Collection("moderationStates").Document(uid));
        return IsRestricted(state);
    }
    public static bool IsRestricted(DocumentSnapshot state) => state.Exists && state.ContainsField("RestrictedUntil") &&
        state.GetValue<Timestamp?>("RestrictedUntil") is Timestamp until && until.ToDateTime() > DateTime.UtcNow;
}
public sealed class FirebaseAccessResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler fallback = new();
    public async Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult result)
    {
        if (!result.Succeeded && context.Items[FirebaseAccessPolicy.FailureKey] is string code)
        {
            context.Response.StatusCode = code == "account_banned" ? 403 : 503;
            await context.Response.WriteAsJsonAsync(new { code }); return;
        }
        await fallback.HandleAsync(next, context, policy, result);
    }
}
public sealed class FirebaseEnforcementExceptionFilter : Microsoft.AspNetCore.Mvc.Filters.IExceptionFilter
{
    public void OnException(Microsoft.AspNetCore.Mvc.Filters.ExceptionContext context)
    {
        if (context.Exception is not ModerationRejectedException error) return;
        context.Result = new Microsoft.AspNetCore.Mvc.ObjectResult(new { code=error.Code, rejected=true })
            { StatusCode=error.Code=="chat_restricted" ? 423 : error.Code=="moderation_unavailable" ? 503 : 422 };
        context.ExceptionHandled=true;
    }
}
