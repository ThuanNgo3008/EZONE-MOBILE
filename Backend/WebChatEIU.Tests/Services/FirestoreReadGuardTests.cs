using Google.Cloud.Firestore.V1;
using Grpc.Core;
using Microsoft.Extensions.Logging;
using WebChatEIU.Services;
using Xunit;

namespace WebChatEIU.Tests.Services;

public sealed class FirestoreReadGuardTests
{
    [Fact]
    public async Task StreamingQuotaAlsoStopsTheNextRpc()
    {
        var transport = new FakeInvoker { Exhausted = true };
        var client = Client(transport, new TestLogger(), new TestClock());
        using var call = client.RunQuery(new RunQueryRequest { Parent = "projects/demo-test/databases/(default)/documents" });
        await Assert.ThrowsAsync<FirestoreQuotaException>(async () =>
        {
            await foreach (var _ in call.GetResponseStream()) { }
        });
        await Assert.ThrowsAsync<FirestoreQuotaException>(async () =>
            await client.GetDocumentAsync(new GetDocumentRequest {
                Name = "projects/demo-test/databases/(default)/documents/examples/one"
            }));
        Assert.Equal(1, transport.Calls);
    }

    [Fact]
    public async Task SdkDoesNotRetryAQuotaFailureAndRecoversAfterCooldown()
    {
        var clock = new TestClock();
        var transport = new FakeInvoker { Exhausted = true };
        var logger = new TestLogger();
        var client = Client(transport, logger, clock);
        var request = new GetDocumentRequest { Name = "projects/demo-test/databases/(default)/documents/examples/synthetic-private-path" };
        using var operation = FirestoreReadGuard.Enter("GET api/example/{id}");

        var failure = await Assert.ThrowsAsync<FirestoreQuotaException>(async () => await client.GetDocumentAsync(request));
        Assert.Equal(120, failure.RetryAfterSeconds);
        await Assert.ThrowsAsync<FirestoreQuotaException>(async () => await client.GetDocumentAsync(request));
        Assert.Equal(1, transport.Calls);
        Assert.Contains(logger.Messages, message => message.Contains("ResourceExhausted") && message.Contains("{id}"));
        Assert.DoesNotContain(logger.Messages, message => message.Contains("synthetic-private"));

        clock.Now = clock.Now.AddSeconds(120);
        transport.Exhausted = false;
        await client.GetDocumentAsync(request);
        await client.GetDocumentAsync(request);
        Assert.Equal(3, transport.Calls);
    }

    [Fact]
    public async Task StreamedResultsContributeToWarningAndDemoBudget()
    {
        var clock = new TestClock();
        var transport = new FakeInvoker { QueryResults = 600 };
        var logger = new TestLogger();
        var client = Client(transport, logger, clock);

        using (var call = client.RunQuery(new RunQueryRequest { Parent = "projects/demo-test/databases/(default)/documents" }))
        {
            var reader = call.GetResponseStream();
            await foreach (var _ in reader) { }
        }
        Assert.Contains(logger.Messages, message => message.Contains("returned 600, estimated 600"));
        Assert.Contains(logger.Messages, message => message.Contains("read rate high"));
        var request = new GetDocumentRequest { Name = "projects/demo-test/databases/(default)/documents/examples/one" };
        await Assert.ThrowsAsync<FirestoreQuotaException>(async () => await client.GetDocumentAsync(request));
        Assert.Equal(1, transport.Calls);

        clock.Now = clock.Now.AddMinutes(1);
        await client.GetDocumentAsync(request);
        Assert.Equal(2, transport.Calls);
    }

    [Fact]
    public async Task MockedCallAuthorizationReadDocumentsAreCountedByOperation()
    {
        var transport = new FakeInvoker();
        var logger = new TestLogger();
        var client = Client(transport, logger, new TestClock());
        var request = new GetDocumentRequest
        {
            Name = "projects/demo-test/databases/(default)/documents/synthetic/document"
        };

        async Task<int> Measure(string operation, int documentReads)
        {
            var firstLog = logger.Messages.Count;
            using (FirestoreReadGuard.Enter(operation))
            {
                for (var index = 0; index < documentReads; index++)
                    await client.GetDocumentAsync(request);
            }

            var lines = logger.Messages.Skip(firstLog).ToArray();
            Assert.Equal(documentReads, lines.Length);
            Assert.All(lines, line => Assert.Contains(operation, line));
            return lines.Sum(line => int.Parse(line.Split("estimated ", StringSplitOptions.None)[1]
                .Split(';', StringSplitOptions.None)[0]));
        }

        // Before the expected-peer path, the mocked UpdateCall read shape was:
        // two account profiles + one preflight room + five Reveal transaction docs.
        var before = await Measure("SignalR UpdateCall heartbeat authorization (baseline)", 8);
        // The optimized call path lets the authoritative transaction validate the
        // server-owned peer pair, removing only the duplicate preflight room read.
        var after = await Measure("SignalR UpdateCall heartbeat authorization", 7);

        Assert.Equal(8, before);
        Assert.Equal(7, after);
        Assert.Equal(1, before - after);
        Assert.Equal(15, transport.Calls);
    }

    [Fact]
    public async Task OperationSummaryAggregatesRpcsDocumentsErrorsReadsAndLatencyWithoutPaths()
    {
        var clock = new TestClock();
        var transport = new FakeInvoker();
        var logger = new TestLogger();
        var client = Client(transport, logger, clock);
        var request = new GetDocumentRequest
        {
            Name = "projects/demo-test/databases/(default)/documents/private-user-path"
        };

        using (FirestoreReadGuard.Enter("GET api/firebase-chat-rooms/{roomId}"))
            await client.GetDocumentAsync(request);

        transport.Exhausted = true;
        using (FirestoreReadGuard.Enter("GET api/firebase-chat-rooms/{roomId}"))
            await Assert.ThrowsAsync<FirestoreQuotaException>(async () => await client.GetDocumentAsync(request));

        clock.Now = clock.Now.AddMinutes(3);
        transport.Exhausted = false;
        await client.GetDocumentAsync(request); // The next window flushes the prior aggregate.

        var summary = Assert.Single(logger.Messages, message =>
            message.Contains("Firestore operation summary", StringComparison.Ordinal));
        Assert.Contains("GET api/firebase-chat-rooms/{roomId}", summary);
        Assert.Contains("RPCs 2", summary);
        Assert.Contains("estimated reads 1", summary);
        Assert.Contains("documents 1", summary);
        Assert.Contains("errors 1", summary);
        Assert.Contains("ResourceExhausted:1", summary);
        Assert.Contains("average latency", summary);
        Assert.Contains("maximum latency", summary);
        Assert.DoesNotContain("private-user-path", summary);
    }

    [Fact]
    public async Task MinuteAndLocalWindowLimitsSurviveRestart()
    {
        using var storage = new TestBudgetDirectory();
        var clock = new TestClock();
        var transport = new FakeInvoker { QueryResults = 600 };
        using (var budget = storage.Open())
            await RunQuery(Client(transport, new TestLogger(), clock, budget));

        using (var budget = storage.Open())
        {
            var client = Client(transport, new TestLogger(), clock, budget);
            var error = await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
            Assert.Equal(60, error.RetryAfterSeconds);
            Assert.Equal(1, transport.Calls);
            for (var window = 1; window < 20; window++)
            {
                clock.Now = clock.Now.AddMinutes(1);
                await RunQuery(client);
            }
            Assert.Equal(12000, budget.Load()!.WindowReads);
        }

        using (var budget = storage.Open())
        {
            var client = Client(transport, new TestLogger(), clock, budget);
            clock.Now = clock.Now.AddMinutes(1);
            await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
            Assert.Equal(20, transport.Calls);
            clock.Now = DateTimeOffset.UnixEpoch.AddDays(1);
            await RunQuery(client);
            Assert.Equal(600, budget.Load()!.WindowReads);
        }
    }

    [Fact]
    public async Task RealQuotaCooldownSurvivesRestartAndDoesNotRestoreBudget()
    {
        using var storage = new TestBudgetDirectory();
        var clock = new TestClock();
        var transport = new FakeInvoker { Exhausted = true };
        using (var budget = storage.Open())
            await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(Client(transport, new TestLogger(), clock, budget)));

        clock.Now = clock.Now.AddSeconds(30);
        using var reopened = storage.Open();
        var client = Client(transport, new TestLogger(), clock, reopened);
        var error = await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
        Assert.Equal(90, error.RetryAfterSeconds);
        Assert.Equal(1, transport.Calls);
        clock.Now = clock.Now.AddSeconds(90);
        transport.Exhausted = false;
        await RunQuery(client);
        Assert.Equal(2, transport.Calls);
        Assert.Equal(default, reopened.Load()!.ResumeAt);
    }

    [Fact]
    public async Task UnfinishedCheckpointConsumesSafetyReserveAndPausesAfterRestart()
    {
        using var storage = new TestBudgetDirectory();
        var clock = new TestClock();
        using (var budget = storage.Open())
            budget.Save(new(clock.Now, 200, clock.Now, 200, default, PendingRpc: true));

        var transport = new FakeInvoker();
        using (var budget = storage.Open())
        {
            var client = Client(transport, new TestLogger(), clock, budget);
            await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
            Assert.Equal(800, budget.Load()!.WindowReads);
            Assert.False(budget.Load()!.PendingRpc);
        }
        using (var budget = storage.Open())
        {
            var client = Client(transport, new TestLogger(), clock, budget);
            await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
            Assert.Equal(800, budget.Load()!.WindowReads);
            Assert.Equal(0, transport.Calls);
        }
    }

    [Fact]
    public void CheckpointRejectsSecondOwnerAndMalformedState()
    {
        using var storage = new TestBudgetDirectory();
        using var budget = storage.Open();
        Assert.ThrowsAny<IOException>(() => storage.Open());
        File.WriteAllText(Path.Combine(storage.Path, "budget.json"), "{}");
        Assert.Throws<System.Text.Json.JsonException>(() => budget.Load());
    }

    [Fact]
    public async Task FailedCheckpointBlocksDispatch()
    {
        using var storage = new TestBudgetDirectory();
        using var budget = storage.Open();
        var lockedPath = Path.Combine(storage.Path, "budget.json.next");
        using var locked = new FileStream(lockedPath, FileMode.CreateNew, FileAccess.ReadWrite, FileShare.None);
        var transport = new FakeInvoker();
        var client = Client(transport, new TestLogger(), new TestClock(), budget);
        await Assert.ThrowsAsync<FirestoreQuotaException>(() => RunQuery(client));
        Assert.Equal(0, transport.Calls);
    }

    private static async Task RunQuery(FirestoreClient client)
    {
        using var call = client.RunQuery(new RunQueryRequest { Parent = "projects/demo-test/databases/(default)/documents" });
        await foreach (var _ in call.GetResponseStream()) { }
    }

    private static FirestoreClient Client(FakeInvoker invoker, TestLogger log, TestClock clock, FirestoreDemoBudgetFile? budget = null)
    {
        var settings = FirestoreSettings.GetDefault();
        settings.Interceptor = new FirestoreReadGuard(log, clock, demo: true, budget);
        return new FirestoreClientBuilder { CallInvoker = invoker, Settings = settings }.Build();
    }

    private sealed class TestBudgetDirectory : IDisposable
    {
        private readonly DirectoryInfo directory = Directory.CreateTempSubdirectory("ezone-firestore-budget-");
        public string Path => directory.FullName;
        public FirestoreDemoBudgetFile Open() => new(Path);

        public void Dispose()
        {
            foreach (var name in new[] { "budget.json", "budget.json.next", "budget.lock" })
                File.Delete(System.IO.Path.Combine(Path, name));
            directory.Delete();
        }
    }

    private sealed class TestClock : TimeProvider
    {
        public DateTimeOffset Now = DateTimeOffset.UnixEpoch;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class TestLogger : ILogger<FirestoreReadGuard>
    {
        public List<string> Messages { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> format) =>
            Messages.Add(format(state, exception));
    }

    private sealed class FakeInvoker : CallInvoker
    {
        public int Calls;
        public bool Exhausted;
        public int QueryResults;

        public override AsyncUnaryCall<TResponse> AsyncUnaryCall<TRequest, TResponse>(
            Method<TRequest, TResponse> method, string? host, CallOptions options, TRequest request)
        {
            Calls++;
            var response = Exhausted
                ? Task.FromException<TResponse>(new RpcException(new Status(StatusCode.ResourceExhausted, "synthetic-private-error")))
                : Task.FromResult((TResponse)(object)new Document());
            return new(response, Task.FromResult(new Metadata()), () => Status.DefaultSuccess, () => new Metadata(), () => { });
        }

        public override AsyncServerStreamingCall<TResponse> AsyncServerStreamingCall<TRequest, TResponse>(
            Method<TRequest, TResponse> method, string? host, CallOptions options, TRequest request)
        {
            Calls++;
            return new(new FakeStream<TResponse>(QueryResults, Exhausted), Task.FromResult(new Metadata()),
                () => Status.DefaultSuccess, () => new Metadata(), () => { });
        }

        public override TResponse BlockingUnaryCall<TRequest, TResponse>(
            Method<TRequest, TResponse> method, string? host, CallOptions options, TRequest request) => throw new NotSupportedException();
        public override AsyncDuplexStreamingCall<TRequest, TResponse> AsyncDuplexStreamingCall<TRequest, TResponse>(
            Method<TRequest, TResponse> method, string? host, CallOptions options) => throw new NotSupportedException();
        public override AsyncClientStreamingCall<TRequest, TResponse> AsyncClientStreamingCall<TRequest, TResponse>(
            Method<TRequest, TResponse> method, string? host, CallOptions options) => throw new NotSupportedException();
    }

    private sealed class FakeStream<T>(int remaining, bool exhausted) : IAsyncStreamReader<T>
    {
        public T Current { get; } = (T)(object)new RunQueryResponse { Document = new Document() };
        public Task<bool> MoveNext(CancellationToken cancellationToken) => exhausted
            ? Task.FromException<bool>(new RpcException(new Status(StatusCode.ResourceExhausted, "synthetic-private-error")))
            : Task.FromResult(remaining-- > 0);
    }
}
