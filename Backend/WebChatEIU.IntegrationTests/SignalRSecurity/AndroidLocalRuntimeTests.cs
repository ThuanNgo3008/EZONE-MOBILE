using System.Net;
using System.Text.Json;

namespace WebChatEIU.IntegrationTests.SignalRSecurity;

[Collection("Auth workflows")]
public sealed class AndroidLocalRuntimeTests
{
    [Fact]
    public async Task GuardedAndroidHost_OptInOnly_BoundedLifetime()
    {
        // No service starts in normal regression runs. Explicit operator opt-in only.
        if (Environment.GetEnvironmentVariable("EZONE_ANDROID_LOCAL_RUNTIME") != "1") return;
        var stopPath = Environment.GetEnvironmentVariable("EZONE_ANDROID_STOP_FILE");
        Assert.False(string.IsNullOrWhiteSpace(stopPath));
        Assert.True(Path.IsPathFullyQualified(stopPath));
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, port: 5044, androidBridge: true);
        using var bootstrap = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/bootstrap");
        Assert.Equal(HttpStatusCode.OK, bootstrap.StatusCode);
        using var body = JsonDocument.Parse(await bootstrap.Content.ReadAsStringAsync());
        var roomId = body.RootElement.GetProperty("roomId").GetString()!;
        var peer = await scenario.ConnectAsync(await scenario.Host.AndroidPartnerTokenAsync());
        await peer.JoinAsync(roomId);
        using var lifetime = new CancellationTokenSource(TimeSpan.FromMinutes(30));
        try
        {
            while (!File.Exists(stopPath))
                await Task.Delay(1000, lifetime.Token);
        }
        catch (OperationCanceledException) when (lifetime.IsCancellationRequested) { }
        // This is a host harness, not evidence that an Android request succeeded.
    }
}
