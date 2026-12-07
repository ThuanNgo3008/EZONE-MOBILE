using Microsoft.AspNetCore.SignalR;
using WebChatEIU.Services;

namespace WebChatEIU.Hubs;

public sealed record CallSignal(string CallId, string RoomId, string Kind, string Event, string? Payload = null);

// Short-lived, single-instance invitation/session registry. A process restart invalidates invites;
// clients must never infer acceptance from an FCM notification.
public sealed class FirebaseCallSignaling(
    FirebaseChatConnections connections, IServiceScopeFactory scopes, IHubContext<FirebaseChatHub> hub,
    FirebaseChatPush push, IConfiguration configuration, ILogger<FirebaseCallSignaling> logger) : BackgroundService
{
    private sealed class Call(string room, string kind, FirebaseChatConnections.Connection caller,
        string recipientUid, FirebaseChatConnections.Connection? recipient)
    {
        public string Id { get; } = Guid.NewGuid().ToString("N");
        public string Room { get; } = room;
        public string Kind { get; } = kind;
        public FirebaseChatConnections.Connection Caller { get; } = caller;
        public string RecipientUid { get; } = recipientUid;
        public FirebaseChatConnections.Connection? Recipient { get; set; } = recipient;
        public DateTime ExpiresAt { get; } = DateTime.UtcNow.AddSeconds(30);
        public DateTime Until { get; set; } = DateTime.UtcNow.AddSeconds(30);
        public DateTime CallerUntil { get; set; }
        public DateTime RecipientUntil { get; set; }
        public string Status { get; set; } = "Ringing";
        public bool Accepted => Status is "Accepted" or "Connected";
        public bool Offered { get; set; }
        public bool Answered { get; set; }
        public bool CallerConnected { get; set; }
        public bool RecipientConnected { get; set; }
        public bool PushSent { get; set; }
        public bool PushDispatching { get; set; }
        public int CandidateCount { get; set; }
    }

    private readonly object sync = new();
    private readonly Dictionary<string, FirebaseChatConnections.Connection> listeners = new(StringComparer.Ordinal);
    private readonly Dictionary<string, Call> calls = new(StringComparer.Ordinal);
    internal bool Enabled => configuration.GetValue<bool>("Calling:Enabled");

    internal async Task<bool> ListenAsync(string id, CancellationToken ct)
    {
        if (!Enabled) return false;
        var socket = await connections.AuthorizeAsync(id, ct);
        lock (sync)
        {
            if (!connections.IsAuthorized(socket)) return false;
            listeners[id] = socket;
            return true;
        }
    }

    internal async Task<CallSignal> StartAsync(string id, string roomId, string kind, CancellationToken ct)
    {
        if (!Enabled || kind is not ("voice" or "video") || !ValidId(roomId)) throw Denied();
        using var readOperation = FirestoreReadGuard.Enter("SignalR StartCall authorization");
        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(TimeSpan.FromSeconds(8));
        var token = budget.Token;
        var caller = await connections.AuthorizeAsync(id, token);
        var room = await connections.ReadRoomAndEvictAsync(roomId, token);
        if (room?.Status != "Active" || caller.Uid != room.User1Id && caller.Uid != room.User2Id) throw Denied();
        var peer = caller.Uid == room.User1Id ? room.User2Id : room.User1Id;
        if (peer == caller.Uid) throw Denied();
        await RequireRevealAsync(roomId, caller, peer, token);

        FirebaseChatConnections.Connection? recipient;
        lock (sync)
            recipient = listeners.Values.LastOrDefault(socket => socket.Uid == peer && connections.IsAuthorized(socket));
        if (recipient is not null)
        {
            try { await connections.AuthorizeAsync(recipient.Id, token); }
            catch { recipient = null; }
        }

        Call call;
        Task? directInvitation = null;
        lock (sync)
        {
            if (!listeners.ContainsKey(id) || !connections.IsAuthorized(caller)) throw Denied();
            // A recipient can leave the foreground between listener lookup and
            // invitation creation. Keep the server-owned call and use its FCM
            // fallback instead of failing this narrow race as call_unavailable.
            if (recipient is not null && (!listeners.ContainsKey(recipient.Id) || !connections.IsAuthorized(recipient)))
                recipient = null;
            if (calls.Count >= 256 || calls.Values.Any(value => (value.Status is "Ringing" or "Accepted" or "Connected") &&
                (value.Room == roomId || value.Caller.Uid == caller.Uid || value.RecipientUid == caller.Uid ||
                 value.Caller.Uid == peer || value.RecipientUid == peer))) throw new HubException("call_busy");
            call = new(roomId, kind, caller, peer, recipient);
            calls.Add(call.Id, call);
            if (recipient is not null) directInvitation = Send(recipient.Id, call, "incoming");
        }

        try
        {
            if (directInvitation is not null) await directInvitation;
            else
            {
                var sent = await push.NotifyCallInvitationAsync(peer, call.Id, call.ExpiresAt, token);
                bool stillCurrent;
                lock (sync)
                {
                    stillCurrent = IsCurrent(call) && call.Status == "Ringing" && !Expired(call, DateTime.UtcNow);
                    if (stillCurrent) call.PushSent = sent;
                }
                if (!stillCurrent && sent)
                    await push.NotifyCallCancellationAsync(peer, call.Id, token);
                if (!stillCurrent) throw Denied();
                if (!sent) throw Denied();
            }
        }
        catch
        {
            await EndIfCurrentAsync(call, "unavailable");
            throw Denied();
        }
        return View(call, "outgoing");
    }

    internal async Task<CallSignal> ResumeAsync(string id, string callId, CancellationToken ct)
    {
        if (!Enabled || !Guid.TryParseExact(callId, "N", out _)) throw Denied();
        using var readOperation = FirestoreReadGuard.Enter("SignalR ResumeCall authorization");
        Call call;
        lock (sync)
        {
            if (!calls.TryGetValue(callId, out call!) || call.Status != "Ringing" || call.Until <= DateTime.UtcNow)
                throw Denied();
        }

        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(TimeSpan.FromSeconds(8));
        var token = budget.Token;
        FirebaseChatConnections.Connection recipient;
        try { recipient = await connections.AuthorizeAsync(id, token); }
        catch { throw Denied(); }
        if (recipient.Uid != call.RecipientUid) throw Denied();
        try
        {
            await connections.AuthorizeAsync(call.Caller.Id, token);
            await RequireRevealAsync(call.Room, recipient, call.Caller.Uid, token);
        }
        catch
        {
            await EndIfCurrentAsync(call, "unavailable");
            throw Denied();
        }

        lock (sync)
        {
            if (!IsCurrent(call) || call.Status != "Ringing" || call.Until <= DateTime.UtcNow ||
                !listeners.TryGetValue(id, out var listening) || listening != recipient ||
                !connections.IsAuthorized(recipient) || !connections.IsAuthorized(call.Caller) ||
                !listeners.ContainsKey(call.Caller.Id) ||
                call.Recipient is not null && call.Recipient.Id != id) throw Denied();
            call.Recipient = recipient;
            return View(call, "incoming");
        }
    }

    internal async Task UpdateAsync(string id, string callId, string action, string? payload, CancellationToken ct)
    {
        if (!Enabled || !Guid.TryParseExact(callId, "N", out _) || !ValidPayload(action, payload)) throw Denied();
        using var readOperation = FirestoreReadGuard.Enter($"SignalR UpdateCall {action} authorization");
        Call call;
        lock (sync)
        {
            if (!calls.TryGetValue(callId, out var existing))
            {
                if (action == "end") return;
                throw Denied();
            }
            if (id != existing.Caller.Id && id != existing.Recipient?.Id) throw Denied();
            call = existing;
        }
        if (action == "end") { await EndIfCurrentAsync(call, "ended"); return; }
        if (call.Recipient is null) throw Denied();

        using var budget = CancellationTokenSource.CreateLinkedTokenSource(ct);
        budget.CancelAfter(TimeSpan.FromSeconds(8));
        var token = budget.Token;
        var fromCaller = id == call.Caller.Id;
        var sender = fromCaller ? call.Caller : call.Recipient;
        var other = fromCaller ? call.Recipient : call.Caller;
        try
        {
            await Task.WhenAll(connections.AuthorizeAsync(id, token), connections.AuthorizeAsync(other.Id, token));
            await RequireRevealAsync(call.Room, sender, other.Uid, token);
        }
        catch (FirestoreQuotaException)
        {
            await EndIfCurrentAsync(call, FirestoreQuotaException.ErrorCode);
            throw;
        }
        catch
        {
            await EndIfCurrentAsync(call, "unavailable");
            throw Denied();
        }

        Task delivery;
        var clearOtherDeviceNotifications = false;
        lock (sync)
        {
            var now = DateTime.UtcNow;
            if (!IsCurrent(call) || Expired(call, now) || !connections.IsAuthorized(sender) || !connections.IsAuthorized(other)) throw Denied();
            switch (action)
            {
                case "reject" when !fromCaller && !call.Accepted:
                    call.Status = "Declined";
                    calls.Remove(call.Id);
                    clearOtherDeviceNotifications = call.PushSent;
                    delivery = Both(call, "declined");
                    break;
                case "accept" when !fromCaller && call.Status == "Ringing":
                    call.Status = "Accepted";
                    call.Until = now.AddSeconds(40);
                    call.CallerUntil = call.RecipientUntil = now.AddSeconds(25);
                    clearOtherDeviceNotifications = call.PushSent;
                    delivery = Both(call, "accepted");
                    break;
                case "offer" when fromCaller && call.Accepted && !call.Offered:
                    call.Offered = true;
                    delivery = Send(other.Id, call, action, payload);
                    break;
                case "answer" when !fromCaller && call.Offered && !call.Answered:
                    call.Answered = true;
                    delivery = Send(other.Id, call, action, payload);
                    break;
                case "ice" when call.Accepted && call.CandidateCount < 128:
                    call.CandidateCount++;
                    delivery = Send(other.Id, call, action, payload);
                    break;
                case "heartbeat" when call.Accepted:
                    if (fromCaller) call.CallerUntil = now.AddSeconds(25);
                    else call.RecipientUntil = now.AddSeconds(25);
                    return;
                case "connected" when call.Answered:
                    var wasConnected = call.CallerConnected && call.RecipientConnected;
                    if (fromCaller) call.CallerConnected = true;
                    else call.RecipientConnected = true;
                    if (wasConnected || !call.CallerConnected || !call.RecipientConnected) return;
                    call.Status = "Connected";
                    call.Until = now.AddHours(1);
                    call.CallerUntil = call.RecipientUntil = now.AddSeconds(60);
                    delivery = Both(call, "connected");
                    break;
                default: throw Denied();
            }
        }
        await delivery;
        if (clearOtherDeviceNotifications)
        {
            try
            {
                using var pushBudget = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await push.NotifyCallCancellationAsync(call.RecipientUid, call.Id, pushBudget.Token);
            }
            catch { logger.LogDebug("Call notification cleanup was unavailable."); }
        }
    }

    internal async Task DisconnectAsync(string socketId)
    {
        Call[] ending;
        Call[] pushPending;
        lock (sync)
        {
            listeners.Remove(socketId);
            ending = [];
            pushPending = [];
            foreach (var call in calls.Values.ToArray())
            {
                if (call.Caller.Id == socketId) ending = [.. ending, call];
                else if (call.Recipient?.Id == socketId)
                {
                    if (call.Accepted) ending = [.. ending, call];
                    else
                    {
                        call.Recipient = null;
                        if (!call.PushSent && !call.PushDispatching)
                        {
                            call.PushDispatching = true;
                            pushPending = [.. pushPending, call];
                        }
                    }
                }
            }
        }
        foreach (var call in ending) await EndIfCurrentAsync(call, "disconnected");
        foreach (var call in pushPending)
        {
            try
            {
                using var pushBudget = new CancellationTokenSource(TimeSpan.FromSeconds(4));
                var sent = await push.NotifyCallInvitationAsync(call.RecipientUid, call.Id, call.ExpiresAt, pushBudget.Token);
                bool stillCurrent;
                lock (sync)
                {
                    stillCurrent = IsCurrent(call);
                    if (stillCurrent) { call.PushSent = sent; call.PushDispatching = false; }
                }
                if (!stillCurrent && sent)
                {
                    using var cancelBudget = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                    await push.NotifyCallCancellationAsync(call.RecipientUid, call.Id, cancelBudget.Token);
                }
                if (!sent) await EndIfCurrentAsync(call, "unavailable");
            }
            catch
            {
                lock (sync) if (IsCurrent(call)) call.PushDispatching = false;
                await EndIfCurrentAsync(call, "unavailable");
            }
        }
    }

    private async Task RequireRevealAsync(string room, FirebaseChatConnections.Connection socket, string peer, CancellationToken ct)
    {
        using var scope = scopes.CreateScope();
        var reveal = scope.ServiceProvider.GetRequiredService<FirebaseIdentityRevealService>();
        try
        {
            var view = await reveal.ExecuteAsync(room, socket.Session, "read", null, ct, peer);
            if (view.Status != "Revealed" || !view.OwnConsented || !view.PartnerConsented) throw Denied();
        }
        catch (Exception error) when (error is not (HubException or FirestoreQuotaException))
        {
            throw Denied();
        }
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            Call[] expired;
            lock (sync)
            {
                foreach (var id in listeners.Keys.Where(id => !connections.IsAuthorized(listeners[id])).ToArray()) listeners.Remove(id);
                expired = calls.Values.Where(call => Expired(call, DateTime.UtcNow) ||
                    !connections.IsAuthorized(call.Caller) || call.Recipient is not null && !connections.IsAuthorized(call.Recipient)).ToArray();
            }
            foreach (var call in expired) await EndIfCurrentAsync(call, "timeout");
        }
    }

    private async Task EndIfCurrentAsync(Call call, string reason)
    {
        Task delivery;
        bool cancelPush;
        lock (sync)
        {
            if (!IsCurrent(call)) return;
            call.Status = reason;
            calls.Remove(call.Id);
            delivery = Both(call, reason);
            cancelPush = call.PushSent;
        }
        try { await delivery; }
        catch { logger.LogDebug("Call termination notification was not delivered."); }
        if (cancelPush)
        {
            try
            {
                using var pushBudget = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await push.NotifyCallCancellationAsync(call.RecipientUid, call.Id, pushBudget.Token);
            }
            catch { logger.LogDebug("Call notification cleanup was unavailable."); }
        }
    }

    private bool IsCurrent(Call call) => calls.TryGetValue(call.Id, out var value) && ReferenceEquals(value, call);
    private static bool Expired(Call call, DateTime now) => call.Until <= now ||
        call.Accepted && (call.CallerUntil <= now || call.RecipientUntil <= now);
    private static bool ValidId(string? id) => !string.IsNullOrWhiteSpace(id) && id.Length <= 128 && !id.Contains('/');
    private static bool ValidPayload(string action, string? payload) => action switch
    {
        "offer" or "answer" => payload is { Length: > 0 and <= 24000 } && payload.StartsWith("v=0", StringComparison.Ordinal),
        "ice" => payload is { Length: > 0 and <= 2048 },
        "reject" or "accept" or "end" or "heartbeat" or "connected" => payload is null,
        _ => false
    };
    private static HubException Denied() => new("call_unavailable");
    private static CallSignal View(Call call, string action, string? payload = null) => new(call.Id, call.Room, call.Kind, action, payload);
    private Task Send(string id, Call call, string action, string? payload = null) =>
        hub.Clients.Client(id).SendAsync("CallSignal", View(call, action, payload));
    private Task Both(Call call, string action)
    {
        var targets = new[] { call.Caller.Id, call.Recipient?.Id }.Where(id => id is not null).Cast<string>().Distinct().ToArray();
        return targets.Length == 0 ? Task.CompletedTask : hub.Clients.Clients(targets).SendAsync("CallSignal", View(call, action));
    }
}
