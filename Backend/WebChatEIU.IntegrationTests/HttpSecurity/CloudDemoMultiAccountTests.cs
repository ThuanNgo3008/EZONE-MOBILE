using System.Net;
using Microsoft.Extensions.Configuration;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.Services;

namespace WebChatEIU.IntegrationTests.HttpSecurity;

[Collection("Auth workflows")]
public sealed class CloudDemoMultiAccountTests
{
    [Fact]
    public async Task VerifiedThirdEiuAccountRequiresExplicitModeAndUnverifiedAccountRemainsBlocked()
    {
        await using var data = new AuthWorkflowTestData();
        await using var pairHost = new HttpSecurityHost(data);
        await using var multiHost = new HttpSecurityHost(data);
        await using var provisioning = new HttpSecurityHost(data);
        await provisioning.StartAsync();
        var (first, firstJwt) = await provisioning.SignInAsync();
        var (second, secondJwt) = await provisioning.SignInAsync();
        var (_, thirdJwt) = await provisioning.SignInAsync();
        var (_, unverifiedJwt) = await provisioning.SignInAsync(verified: false);
        var pair = new Dictionary<string, string?>
        {
            ["CloudDemo:Enabled"] = "true",
            ["CloudDemo:AllowedEmails:0"] = (await data.Auth.GetUserAsync(first)).Email,
            ["CloudDemo:AllowedEmails:1"] = (await data.Auth.GetUserAsync(second)).Email
        };
        var multi = new Dictionary<string, string?>(pair) { ["CloudDemo:AllowVerifiedEiu"] = "true" };
        await pairHost.StartAsync(demoAccounts: new(new ConfigurationBuilder().AddInMemoryCollection(pair).Build()));
        await multiHost.StartAsync(demoAccounts: new(new ConfigurationBuilder().AddInMemoryCollection(multi).Build()));

        const string session = "/api/firebase-session/me";
        foreach (var jwt in new[] { firstJwt, secondJwt })
        {
            using var admitted = await pairHost.SendAsync(HttpMethod.Get, session, pairHost.Sign(jwt));
            Assert.Equal(HttpStatusCode.OK, admitted.StatusCode);
        }
        using var denied = await pairHost.SendAsync(HttpMethod.Get, session, pairHost.Sign(thirdJwt));
        Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
        using var admittedThird = await multiHost.SendAsync(HttpMethod.Get, session, multiHost.Sign(thirdJwt));
        Assert.Equal(HttpStatusCode.OK, admittedThird.StatusCode);
        using var unverified = await multiHost.SendAsync(HttpMethod.Get, session, multiHost.Sign(unverifiedJwt));
        Assert.Equal(HttpStatusCode.Forbidden, unverified.StatusCode);
    }
}
