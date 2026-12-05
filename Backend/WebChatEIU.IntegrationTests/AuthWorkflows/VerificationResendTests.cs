using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using WebChatEIU.IntegrationTests.HttpSecurity;

namespace WebChatEIU.IntegrationTests.AuthWorkflows;

[Collection("Auth workflows")]
[Trait("Category", "AuthWorkflow")]
public sealed class VerificationResendTests
{
    [Fact]
    public async Task RegistrationAndFirebaseMail_RequireVerificationBeforeChatAndSignalR()
    {
        await using var data = new AuthWorkflowTestData();
        await using var host = new HttpSecurityHost(data);
        await host.StartAsync();
        var dto = AuthWorkflowTestData.Registration();
        using var register = await host.SendAsync(HttpMethod.Post, "/api/firebase-auth/register", body: dto);
        Assert.Equal(HttpStatusCode.OK, register.StatusCode);
        var created = await register.Content.ReadFromJsonAsync<JsonElement>();
        Assert.True(created.GetProperty("emailVerificationRequired").GetBoolean());
        Assert.False(created.GetProperty("verificationEmailSent").GetBoolean());
        var uid = created.GetProperty("userId").GetString()!;

        var firebaseToken = await host.SignInAccountAsync(uid, dto.Password);
        var bearer = host.Sign(firebaseToken);
        using var denied = await host.SendAsync(HttpMethod.Get, "/api/firebase-session/me", bearer);
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        using var deniedRooms = await host.SendAsync(HttpMethod.Get, "/api/firebase-chat-rooms", bearer);
        Assert.Equal(HttpStatusCode.Forbidden, deniedRooms.StatusCode);
        using var deniedHub = await host.SendAsync(HttpMethod.Post, "/firebaseChatHub/negotiate?negotiateVersion=1", bearer);
        Assert.Equal(HttpStatusCode.Forbidden, deniedHub.StatusCode);

        var first = await data.SendVerificationAsync(uid, firebaseToken);
        var second = await data.SendVerificationAsync(uid, firebaseToken);
        Assert.NotEqual(first, second);
        Assert.False((await data.Users.GetByIdAsync(uid))!.IsActive);
        await data.VerifyEmailAsync(second, dto.Email);
        var verified = host.Sign(await host.SignInAccountAsync(uid, dto.Password));
        using var session = await host.SendAsync(HttpMethod.Get, "/api/firebase-session/me", verified);
        Assert.Equal(HttpStatusCode.OK, session.StatusCode);
        Assert.True((await data.Users.GetByIdAsync(uid))!.IsActive);
        using var allowedHub = await host.SendAsync(HttpMethod.Post, "/firebaseChatHub/negotiate?negotiateVersion=1", verified);
        Assert.Equal(HttpStatusCode.OK, allowedHub.StatusCode);
    }
}
