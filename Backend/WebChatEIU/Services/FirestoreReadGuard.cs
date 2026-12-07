using Google.Cloud.Firestore.V1;
using Grpc.Core;
using Grpc.Core.Interceptors;

namespace WebChatEIU.Services;

internal sealed class FirestoreQuotaException : Exception
{
    public const string ErrorCode = "firestore_quota";
    public int RetryAfterSeconds { get; }

    public FirestoreQuotaException(int retryAfterSeconds)
        : base("Firestore is temporarily unavailable.")
    {
        RetryAfterSeconds = retryAfterSeconds;
    }
}

// Operates below Firestore's retries. Raw requests, paths, responses and errors
// are never logged. Estimates omit index-entry charges and unreturned reads.
internal sealed class FirestoreReadGuard : Interceptor
{
    private readonly ILogger<FirestoreReadGuard> logger;
    private readonly TimeProvider clock;
    private readonly bool demo;
    private readonly FirestoreDemoBudgetFile? budgetFile;
    private static readonly AsyncLocal<string?> Operation = new();
    private readonly object gate = new();
    private DateTimeOffset minute;
    private DateTimeOffset resumeAt;
    private bool probing;
    private int minuteReads;
    private long totalReads;
    private int minuteCalls;
    private readonly Dictionary<(string Operation, string Rpc), ReadAggregate> minuteOperations = [];
    private DateTimeOffset budgetWindow;
    private long budgetReads;
    private bool budgetLimitLogged;
    private int pendingRpcs;
    private bool checkpointUnavailable;
    private const int WarningPerMinute = 200;
    private const int DemoPerMinute = 600;
    private readonly int demoPerLocalWindow;
    private const int CooldownSeconds = 120;

    private sealed class ReadAggregate
    {
        public long RpcCount;
        public long EstimatedReads;
        public long Documents;
        public long Errors;
        public double TotalLatencyMs;
        public double MaxLatencyMs;
        public readonly Dictionary<StatusCode, long> ErrorCodes = [];
    }

    internal FirestoreReadGuard(ILogger<FirestoreReadGuard> logger, TimeProvider clock, bool demo,
        FirestoreDemoBudgetFile? budgetFile = null, int demoPerLocalWindow = 12000)
    {
        this.logger = logger;
        this.clock = clock;
        this.demo = demo;
        this.budgetFile = budgetFile;
        this.demoPerLocalWindow = Math.Clamp(demoPerLocalWindow, 1000, 24000);
        if (budgetFile?.Load() is not { } saved) return;

        budgetWindow = saved.WindowStarted;
        budgetReads = saved.WindowReads;
        minute = saved.MinuteStarted;
        minuteReads = saved.MinuteReads;
        resumeAt = saved.ResumeAt;
        if (!saved.PendingRpc) return;

        var now = clock.GetUtcNow();
        RollWindows(now);
        // The last process exited before observing a result. Reserve one
        // minute of the local budget and let in-flight work settle.
        budgetReads = Math.Min(demoPerLocalWindow, budgetReads) + DemoPerMinute;
        minuteReads = Math.Max(DemoPerMinute, minuteReads);
        if (resumeAt < now.AddSeconds(CooldownSeconds)) resumeAt = now.AddSeconds(CooldownSeconds);
        logger.LogWarning("Firestore demo recovered an unfinished RPC checkpoint; charged a local safety reserve");
        SaveCheckpoint();
    }

    internal static IDisposable Enter(string operation)
    {
        var previous = Operation.Value;
        Operation.Value = operation;
        return new Scope(previous);
    }

    private sealed class Scope(string? previous) : IDisposable
    {
        public void Dispose() => Operation.Value = previous;
    }

    private Attempt Start(string rpc)
    {
        var read = rpc is "GetDocument" or "ListDocuments" or "BatchGetDocuments" or
            "RunQuery" or "RunAggregationQuery";
        var attempt = new Attempt(rpc, SafeOperationLabel(Operation.Value ?? "background"), read, clock.GetTimestamp());
        if (rpc == "Rollback") return attempt;
        lock (gate)
        {
            var now = clock.GetUtcNow();
            RollWindows(now);
            if (checkpointUnavailable) throw new FirestoreQuotaException(CooldownSeconds);
            if (resumeAt > now || probing)
                throw new FirestoreQuotaException(Math.Max(1, (int)Math.Ceiling((resumeAt - now).TotalSeconds)));
            if (demo && read && budgetReads >= demoPerLocalWindow)
            {
                if (!budgetLimitLogged)
                {
                    budgetLimitLogged = true;
                    logger.LogWarning("Firestore demo local read budget reached: {BudgetDebit}; window ends {WindowEnd:O}",
                        budgetReads, budgetWindow.AddDays(1));
                }
                throw new FirestoreQuotaException(CooldownSeconds);
            }
            if (demo && read && minuteReads >= DemoPerMinute)
                throw new FirestoreQuotaException(Math.Max(1, (int)Math.Ceiling((minute.AddMinutes(1) - now).TotalSeconds)));
            if (budgetFile is not null)
            {
                attempt.Checkpointed = true;
                if (++pendingRpcs == 1 && !SaveCheckpoint())
                {
                    pendingRpcs--;
                    throw new FirestoreQuotaException(CooldownSeconds);
                }
            }
            if (resumeAt != default)
            {
                attempt.Probe = true;
                probing = true;
            }
        }
        return attempt;
    }

    private void RollWindows(DateTimeOffset now)
    {
        if (demo && (budgetWindow == default || now >= budgetWindow.AddDays(1)))
        {
            budgetWindow = now;
            budgetReads = 0;
            budgetLimitLogged = false;
        }
        if (now < minute.AddMinutes(1)) return;
        FlushOperationStats(minute);
        minute = now;
        minuteReads = 0;
        minuteCalls = 0;
    }

    // Aggregate only code-owned operation labels and Firestore method names.
    // No request, document path, account identifier, payload, or error text is retained.
    private void FlushOperationStats(DateTimeOffset windowStarted)
    {
        foreach (var (key, value) in minuteOperations)
        {
            logger.LogInformation(
                "Firestore operation summary {WindowStarted:O} {Operation} {Rpc} RPCs {RpcCount}, estimated reads {EstimatedReads}, documents {Documents}, errors {Errors} ({ErrorCodes}), average latency {AverageLatencyMs:F1} ms, maximum latency {MaxLatencyMs:F1} ms",
                windowStarted, key.Operation, key.Rpc, value.RpcCount, value.EstimatedReads, value.Documents,
                value.Errors, string.Join(",", value.ErrorCodes.Select(pair => $"{pair.Key}:{pair.Value}")),
                value.RpcCount == 0 ? 0 : value.TotalLatencyMs / value.RpcCount,
                value.MaxLatencyMs);
        }
        minuteOperations.Clear();
    }

    private bool SaveCheckpoint()
    {
        if (budgetFile is null) return true;
        if (checkpointUnavailable) return false;
        try
        {
            budgetFile.Save(new(budgetWindow, budgetReads, minute, minuteReads, resumeAt, pendingRpcs > 0));
            return true;
        }
        catch (Exception error) when (error is IOException or UnauthorizedAccessException)
        {
            checkpointUnavailable = true;
            logger.LogError("Firestore demo budget checkpoint unavailable; paused all new RPCs");
            return false;
        }
    }

    private void Finish(Attempt attempt, StatusCode code)
    {
        if (Interlocked.Exchange(ref attempt.Finished, 1) != 0) return;
        var estimate = attempt.Read && (code == StatusCode.OK || attempt.Billable > 0 ||
            code == StatusCode.NotFound && attempt.Rpc == "GetDocument")
            ? Math.Max(1, attempt.Billable) : 0;
        bool warning;
        int reads, calls;
        long total;
        var elapsedMs = clock.GetElapsedTime(attempt.Started).TotalMilliseconds;
        lock (gate)
        {
            var now = clock.GetUtcNow();
            RollWindows(now);
            if (code == StatusCode.ResourceExhausted)
                resumeAt = now.AddSeconds(CooldownSeconds);
            else if (attempt.Probe && resumeAt <= now)
                resumeAt = code == StatusCode.OK ? default : now.AddSeconds(CooldownSeconds);
            if (attempt.Probe) probing = false;

            warning = minuteReads < WarningPerMinute && minuteReads + estimate >= WarningPerMinute;
            minuteReads += estimate;
            totalReads += estimate;
            if (demo) budgetReads += estimate;
            if (attempt.Checkpointed) pendingRpcs--;
            if (estimate > 0 || attempt.Probe || code == StatusCode.ResourceExhausted ||
                (attempt.Checkpointed && pendingRpcs == 0))
                SaveCheckpoint();
            if (attempt.Read) minuteCalls++;
            if (attempt.Read)
            {
                var operation = SafeOperationLabel(attempt.Operation);
                var key = (operation, attempt.Rpc);
                if (!minuteOperations.TryGetValue(key, out var aggregate))
                {
                    // Bound cardinality in case a future caller supplies an unexpected label.
                    if (minuteOperations.Count >= 128) key = ("other", attempt.Rpc);
                    if (!minuteOperations.TryGetValue(key, out aggregate))
                        minuteOperations[key] = aggregate = new ReadAggregate();
                }
                aggregate.RpcCount++;
                aggregate.EstimatedReads += estimate;
                aggregate.Documents += attempt.Documents;
                if (code != StatusCode.OK)
                {
                    aggregate.Errors++;
                    aggregate.ErrorCodes[code] = aggregate.ErrorCodes.GetValueOrDefault(code) + 1;
                }
                aggregate.TotalLatencyMs += elapsedMs;
                aggregate.MaxLatencyMs = Math.Max(aggregate.MaxLatencyMs, elapsedMs);
            }
            reads = minuteReads;
            calls = minuteCalls;
            total = totalReads;
        }
        if (attempt.Read || code != StatusCode.OK)
            logger.LogInformation(
                "Firestore {Operation} {Rpc} {Code} {ElapsedMs:F1} ms returned {Documents}, estimated {EstimatedReads}; window reads {WindowReads}, calls {WindowCalls}, process reads {ProcessReads}",
                attempt.Operation, attempt.Rpc, code, clock.GetElapsedTime(attempt.Started).TotalMilliseconds,
                attempt.Documents, estimate, reads, calls, total);
        if (warning)
            logger.LogWarning("Firestore read rate high: {EstimatedReads} estimated document reads in the current minute", reads);
        if (code == StatusCode.ResourceExhausted)
            logger.LogWarning("Firestore RESOURCE_EXHAUSTED; pausing new RPCs for {Seconds} seconds", CooldownSeconds);
    }

    private static string SafeOperationLabel(string operation)
    {
        // Operation names are source-defined route templates / hub methods. Keep
        // a defensive allowlist so identifiers or free-form text cannot enter summaries.
        if (string.IsNullOrWhiteSpace(operation) || operation.Length > 96 ||
            operation.Any(character => !char.IsAsciiLetterOrDigit(character) &&
                character is not (' ' or '/' or '-' or '_' or '.' or '{' or '}' or '(' or ')')))
            return "other";
        return operation;
    }

    private Exception Fail(Attempt attempt, Exception error)
    {
        var code = error switch
        {
            RpcException rpc => rpc.StatusCode,
            OperationCanceledException => StatusCode.Cancelled,
            _ => StatusCode.Unknown
        };
        Finish(attempt, code);
        // A distinct exception prevents GAX from retrying ResourceExhausted.
        return code == StatusCode.ResourceExhausted ? new FirestoreQuotaException(CooldownSeconds) : error;
    }

    public override AsyncUnaryCall<TResponse> AsyncUnaryCall<TRequest, TResponse>(
        TRequest request, ClientInterceptorContext<TRequest, TResponse> context,
        AsyncUnaryCallContinuation<TRequest, TResponse> continuation)
    {
        var attempt = Start(context.Method.Name);
        AsyncUnaryCall<TResponse> call;
        try { call = continuation(request, context); }
        catch (Exception error) { throw Fail(attempt, error); }
        return new AsyncUnaryCall<TResponse>(Observe(), call.ResponseHeadersAsync, call.GetStatus, call.GetTrailers, call.Dispose);

        async Task<TResponse> Observe()
        {
            try
            {
                var response = await call.ResponseAsync;
                attempt.Count(response);
                Finish(attempt, StatusCode.OK);
                return response;
            }
            catch (Exception error) { throw Fail(attempt, error); }
        }
    }

    public override AsyncServerStreamingCall<TResponse> AsyncServerStreamingCall<TRequest, TResponse>(
        TRequest request, ClientInterceptorContext<TRequest, TResponse> context,
        AsyncServerStreamingCallContinuation<TRequest, TResponse> continuation)
    {
        var attempt = Start(context.Method.Name);
        AsyncServerStreamingCall<TResponse> call;
        try { call = continuation(request, context); }
        catch (Exception error) { throw Fail(attempt, error); }
        var reader = new ObservedStream<TResponse>(call.ResponseStream, attempt, this);
        return new AsyncServerStreamingCall<TResponse>(reader, call.ResponseHeadersAsync, call.GetStatus, call.GetTrailers, () =>
        {
            call.Dispose();
            Finish(attempt, StatusCode.Cancelled);
        });
    }

    private sealed class ObservedStream<T>(IAsyncStreamReader<T> stream, Attempt attempt, FirestoreReadGuard guard) : IAsyncStreamReader<T>
    {
        public T Current => stream.Current;

        public async Task<bool> MoveNext(CancellationToken cancellationToken)
        {
            try
            {
                var hasValue = await stream.MoveNext(cancellationToken);
                if (hasValue) attempt.Count(stream.Current);
                else guard.Finish(attempt, StatusCode.OK);
                return hasValue;
            }
            catch (Exception error) { throw guard.Fail(attempt, error); }
        }
    }

    private sealed class Attempt(string rpc, string operation, bool read, long started)
    {
        public string Rpc { get; } = rpc;
        public string Operation { get; } = operation;
        public bool Read { get; } = read;
        public long Started { get; } = started;
        public int Documents { get; private set; }
        public int Billable { get; private set; }
        public int Finished;
        public bool Probe;
        public bool Checkpointed;

        public void Count<T>(T response)
        {
            var found = response switch
            {
                Document => 1,
                ListDocumentsResponse list => list.Documents.Count,
                RunQueryResponse { Document: not null } => 1,
                BatchGetDocumentsResponse { ResultCase: BatchGetDocumentsResponse.ResultOneofCase.Found } => 1,
                _ => 0
            };
            Documents += found;
            Billable += response is BatchGetDocumentsResponse { ResultCase: BatchGetDocumentsResponse.ResultOneofCase.Missing }
                ? 1 : found;
        }
    }
}
