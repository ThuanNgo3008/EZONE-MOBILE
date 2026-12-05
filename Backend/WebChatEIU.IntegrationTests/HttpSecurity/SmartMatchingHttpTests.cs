using System.Net;
using WebChatEIU.IntegrationTests.AuthWorkflows;

namespace WebChatEIU.IntegrationTests.HttpSecurity;

[Collection("Auth workflows")]
public sealed class SmartMatchingHttpTests
{
    [Fact]
    public async Task ProtectedSmartEndpointsAndDisabledInferenceCannotGrantQueueAccess()
    {
        await using var data = new AuthWorkflowTestData();
        await using var host = new HttpSecurityHost(data);
        await host.StartAsync();
        foreach (var operation in new[] { "find", "heartbeat", "cancel" })
        {
            using var denied = await host.SendAsync(HttpMethod.Post, "/api/firebase-smart-match/" + operation,
                body: operation == "find" ? new { purpose = "Discuss music", interests = new[] { "music" } } : null);
            Assert.Equal(HttpStatusCode.Unauthorized, denied.StatusCode);
        }
        var (uid, unsigned) = await host.SignInAsync();
        var token = host.Sign(unsigned);
        using var unavailable = await host.SendAsync(HttpMethod.Post, "/api/firebase-smart-match/find", token,
            new { purpose = "Discuss music", interests = new[] { "music" } });
        Assert.Equal(HttpStatusCode.ServiceUnavailable, unavailable.StatusCode);
        Assert.False((await data.Database.Collection("randomMatchQueue").Document(uid).GetSnapshotAsync()).Exists);
        using var invalid = await host.SendAsync(HttpMethod.Post, "/api/firebase-smart-match/find", token,
            new { purpose = "", interests = Array.Empty<string>() });
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }
}
