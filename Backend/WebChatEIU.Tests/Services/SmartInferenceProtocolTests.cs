using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Configuration;
using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

[CollectionDefinition("Local Smart protocol", DisableParallelization = true)]
public sealed class LocalSmartProtocolCollection { }

[Collection("Local Smart protocol")]
public sealed class SmartInferenceProtocolTests
{
    [Fact]
    public async Task RankUsesBoundedContentLengthJsonAcceptedByLocalWorker()
    {
        // Protocol stub only: these scores are not model inference evidence.
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(8));
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        var endpoint = (IPEndPoint)listener.LocalEndpoint;
        var receive = Task.Run(async () =>
        {
            using var peer = await listener.AcceptTcpClientAsync(timeout.Token);
            await using var stream = peer.GetStream();
            var header = new List<byte>();
            var one = new byte[1];
            while (header.Count < 8192)
            {
                Assert.Equal(1, await stream.ReadAsync(one, timeout.Token));
                header.Add(one[0]);
                if (header.Count >= 4 && Encoding.ASCII.GetString(header.TakeLast(4).ToArray()) == "\r\n\r\n") break;
            }
            var lines = Encoding.ASCII.GetString(header.ToArray()).Split("\r\n");
            Assert.Equal("POST /rank HTTP/1.1", lines[0]);
            Assert.DoesNotContain(lines, x => x.StartsWith("Transfer-Encoding:", StringComparison.OrdinalIgnoreCase));
            var length = int.Parse(Assert.Single(lines, x => x.StartsWith("Content-Length:", StringComparison.OrdinalIgnoreCase)).Split(':')[1]);
            Assert.InRange(length, 1, 65536);
            var body = new byte[length];
            await stream.ReadExactlyAsync(body, timeout.Token);
            using var json = JsonDocument.Parse(body);
            Assert.Single(json.RootElement.EnumerateObject());
            var preferences = json.RootElement.GetProperty("preferences");
            Assert.Equal(2, preferences.GetArrayLength());
            Assert.Equal("Âm nhạc", preferences[0].GetProperty("purpose").GetString());
            Assert.All(preferences.EnumerateArray(), x => Assert.Equal(2, x.EnumerateObject().Count()));
            var response = JsonSerializer.SerializeToUtf8Bytes(new
            {
                model = LocalSmartMatchInference.Model, revision = LocalSmartMatchInference.Revision,
                scores = new[] { new { purpose = .8, interests = .9 } }
            });
            await stream.WriteAsync(Encoding.ASCII.GetBytes($"HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {response.Length}\r\nConnection: close\r\n\r\n"), timeout.Token);
            await stream.WriteAsync(response, timeout.Token);
        }, timeout.Token);
        var config = new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            { ["SmartMatching:Enabled"] = "true" }).Build();
        var scores = await new LocalSmartMatchInference(config, () => new HttpClient(
            new SocketsHttpHandler { UseProxy = false, AllowAutoRedirect = false })
            { BaseAddress = new Uri($"http://127.0.0.1:{endpoint.Port}"), Timeout = TimeSpan.FromSeconds(10) }).RankAsync(
            [new("Âm nhạc", ["guitar"]), new("Music", ["guitar"])], timeout.Token);
        Assert.Equal(new SmartSemanticScore(.8, .9), Assert.Single(scores));
        await receive;
    }
}
