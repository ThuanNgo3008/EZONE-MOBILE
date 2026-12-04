using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using WebChatEIU.IntegrationTests.Auth;

namespace WebChatEIU.IntegrationTests.SignalRSecurity;

[Collection("Auth workflows")]
public sealed class AndroidLocalBridgeTests
{
    [Fact]
    public async Task CallingFixtureNeedsExplicitOptInAndSuppliesTwoIndependentRoomMembers()
    {
        const string partnerPath = "/api/test-dev-identity/calling-partner";
        await using (var disabled = new SignalRScenario())
        {
            await disabled.Host.StartAsync(useKestrel: true, port: 5044, androidBridge: true);
            using var missing = await disabled.Host.SendAsync(HttpMethod.Post, partnerPath);
            Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        }
        await using var enabled = new SignalRScenario();
        await enabled.Host.StartAsync(useKestrel: true, port: 5044, androidBridge: true, callingEnabled: true);
        using var empty = await enabled.Host.SendAsync(HttpMethod.Post, partnerPath);
        Assert.Equal(HttpStatusCode.Conflict, empty.StatusCode);
        using var first = await enabled.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/bootstrap");
        using var second = await enabled.Host.SendAsync(HttpMethod.Post, partnerPath);
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var caller = await first.Content.ReadFromJsonAsync<JsonElement>();
        var recipient = await second.Content.ReadFromJsonAsync<JsonElement>();
        Assert.NotEqual(caller.GetProperty("email").GetString(), recipient.GetProperty("email").GetString());
        Assert.False(caller.GetProperty("password").GetString() == recipient.GetProperty("password").GetString());
        var room = caller.GetProperty("roomId").GetString();
        Assert.Equal(room, recipient.GetProperty("roomId").GetString());
        using var http = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false });
        var uids = new HashSet<string?>();
        foreach (var fixture in new[] { caller, recipient })
        {
            using var signIn = await http.PostAsJsonAsync(
                $"http://{AuthEmulatorSettings.FromEnvironment().AuthHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key",
                new { email = fixture.GetProperty("email").GetString(), password = fixture.GetProperty("password").GetString(), returnSecureToken = true });
            Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);
            var identity = await signIn.Content.ReadFromJsonAsync<JsonElement>();
            Assert.True(uids.Add(identity.GetProperty("localId").GetString()));
            using var exchange = await enabled.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange",
                body: new { idToken = identity.GetProperty("idToken").GetString() });
            Assert.Equal(HttpStatusCode.OK, exchange.StatusCode);
            var token = (await exchange.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("idToken").GetString();
            using var membership = await enabled.Host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{room}", token);
            Assert.Equal(HttpStatusCode.OK, membership.StatusCode);
        }
    }

    [Fact]
    public async Task DisposableAdminFixture_IsDistinctFromStudent_AndRequiresRoleAfterRealSignIn()
    {
        await using var scenario=new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel:true,port:5044,androidBridge:true);
        using var studentResponse=await scenario.Host.SendAsync(HttpMethod.Post,"/api/test-dev-identity/bootstrap");
        var student=await studentResponse.Content.ReadFromJsonAsync<JsonElement>();
        using var operatorResponse=await scenario.Host.SendAsync(HttpMethod.Post,"/api/test-dev-identity/admin-bootstrap");
        Assert.Equal(HttpStatusCode.OK,operatorResponse.StatusCode);
        var reviewer=await operatorResponse.Content.ReadFromJsonAsync<JsonElement>();
        Assert.NotEqual(student.GetProperty("email").GetString(),reviewer.GetProperty("email").GetString());
        using var http=new HttpClient(new HttpClientHandler{UseProxy=false,AllowAutoRedirect=false});
        foreach(var fixture in new[]{student,reviewer}){
            using var signed=await http.PostAsJsonAsync($"http://{AuthEmulatorSettings.FromEnvironment().AuthHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key",new{email=fixture.GetProperty("email").GetString(),password=fixture.GetProperty("password").GetString(),returnSecureToken=true});
            var identity=await signed.Content.ReadFromJsonAsync<JsonElement>();
            using var exchange=await scenario.Host.SendAsync(HttpMethod.Post,"/api/test-dev-identity/exchange",body:new{idToken=identity.GetProperty("idToken").GetString()});
            var jwt=(await exchange.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("idToken").GetString();
            using var access=await scenario.Host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/me",jwt);
            Assert.Equal(fixture.GetProperty("email").GetString()==reviewer.GetProperty("email").GetString()?HttpStatusCode.OK:HttpStatusCode.Forbidden,access.StatusCode);
        }
    }
    [Fact]
    public async Task OperatorBootstrapIsAbsentWithoutExplicitAndroidTestBridge()
    {
        await using var scenario=new SignalRScenario();await scenario.StartAsync();
        using var absent=await scenario.Host.SendAsync(HttpMethod.Post,"/api/test-dev-identity/admin-bootstrap");Assert.Equal(HttpStatusCode.NotFound,absent.StatusCode);
    }
    [Fact]
    public async Task EmulatorAuthenticationExchange_RealJwtMiddleware_AndFailClosedOwnership()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, port: 5044, androidBridge: true);
        using var bootstrap = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/bootstrap");
        Assert.Equal(HttpStatusCode.OK, bootstrap.StatusCode);
        var fixture = await bootstrap.Content.ReadFromJsonAsync<JsonElement>();
        var settings = AuthEmulatorSettings.FromEnvironment();
        using var client = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false });
        using var signIn = await client.PostAsJsonAsync($"http://{settings.AuthHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key",
            new { email = fixture.GetProperty("email").GetString(), password = fixture.GetProperty("password").GetString(), returnSecureToken = true });
        Assert.Equal(HttpStatusCode.OK, signIn.StatusCode);
        var identity = await signIn.Content.ReadFromJsonAsync<JsonElement>();
        var unsigned = identity.GetProperty("idToken").GetString()!;
        using var rejectedUnsigned = await scenario.Host.SendAsync(HttpMethod.Get, "/api/firebase-session/me", unsigned);
        Assert.Equal(HttpStatusCode.Unauthorized, rejectedUnsigned.StatusCode);
        using var exchange = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange", body: new { idToken = unsigned });
        Assert.Equal(HttpStatusCode.OK, exchange.StatusCode);
        var signed = (await exchange.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("idToken").GetString()!;
        using var me = await scenario.Host.SendAsync(HttpMethod.Get, "/api/firebase-session/me", signed);
        Assert.Equal(HttpStatusCode.OK, me.StatusCode);
        var peer = await scenario.ConnectAsync(signed);
        await peer.JoinAsync(fixture.GetProperty("roomId").GetString()!);
        var (_, foreign) = await scenario.Host.SignInAsync();
        using var denied = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange", body: new { idToken = foreign });
        Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        Assert.Contains("INVALID_REFRESH_TOKEN", await denied.Content.ReadAsStringAsync());
        using var malformed = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange", body: new { idToken = "invalid" });
        Assert.Equal(HttpStatusCode.Unauthorized, malformed.StatusCode);
        Assert.DoesNotContain("INVALID_REFRESH_TOKEN", await malformed.Content.ReadAsStringAsync());
        await scenario.Data.Auth.UpdateUserAsync(new FirebaseAdmin.Auth.UserRecordArgs
        { Uid = identity.GetProperty("localId").GetString(), Disabled = true });
        using var disabled = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange", body: new { idToken = unsigned });
        Assert.Equal(HttpStatusCode.Unauthorized, disabled.StatusCode);
    }

    [Fact]
    public async Task BridgeIsAbsentFromOrdinaryTestHost()
    {
        await using var scenario = new SignalRScenario();
        await scenario.StartAsync();
        using var response = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/exchange", body: new { idToken = "invalid" });
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
    [Fact]
    public async Task RegisteredUnverifiedLocalIdentityCannotEnterSocialApp()
    {
        await using var scenario=new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel:true,port:5044,androidBridge:true);
        var input=WebChatEIU.IntegrationTests.AuthWorkflows.AuthWorkflowTestData.Registration();
        using var registration=await scenario.Host.SendAsync(HttpMethod.Post,"/api/firebase-auth/register",body:input);
        Assert.Equal(HttpStatusCode.OK,registration.StatusCode);
        var registered=await registration.Content.ReadFromJsonAsync<JsonElement>();
        var uid=registered.GetProperty("userId").GetString()!;
        var unsigned=await scenario.Host.SignInAccountAsync(uid,input.Password);
        using var exchanged=await scenario.Host.SendAsync(HttpMethod.Post,"/api/test-dev-identity/exchange",body:new{idToken=unsigned});
        Assert.Equal(HttpStatusCode.OK,exchanged.StatusCode);
        var signed=(await exchanged.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("idToken").GetString();
        using var me=await scenario.Host.SendAsync(HttpMethod.Get,"/api/firebase-session/me",signed);
        Assert.Equal(HttpStatusCode.Forbidden,me.StatusCode);
        Assert.Contains("email_verification_required",await me.Content.ReadAsStringAsync());
        using var profile=await scenario.Host.SendAsync(HttpMethod.Get,"/api/firebase-profile",signed);
        Assert.Equal(HttpStatusCode.Forbidden,profile.StatusCode);
    }
}

