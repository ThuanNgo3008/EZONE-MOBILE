using System.Net;
using System.Threading.Channels;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using WebChatEIU.Hubs;
using WebChatEIU.Services;

namespace WebChatEIU.IntegrationTests.SignalRSecurity;

[Collection("Auth workflows")]
public sealed class CallingSignalingTests
{
    [Fact]
    public async Task CallingIsDisabledWithoutTheExplicitServerSetting()
    {
        await using var scenario = new SignalRScenario();
        await scenario.StartAsync();
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        var (_, token) = await scenario.Host.SignInAsync();
        var socket = scenario.CreateConnection(scenario.Host.Sign(token));
        await socket.StartAsync(budget.Token);
        Assert.False(await socket.InvokeAsync<bool>("ListenForCalls", budget.Token));
        await Assert.ThrowsAsync<HubException>(() => socket.InvokeAsync<CallSignal>("StartCall", "room-id", "voice", budget.Token));
    }

    private static async Task RevealAsync(SignalRScenario scenario, string room, string first, string second)
    {
        var route = $"/api/firebase-chat-rooms/{room}/reveal/consent";
        var consent = AuthWorkflows.AuthWorkflowTestData.RevealConsent();
        using var a = await scenario.Host.SendAsync(HttpMethod.Post, route, first, consent);
        using var b = await scenario.Host.SendAsync(HttpMethod.Post, route, second, consent);
        Assert.Equal(HttpStatusCode.OK, a.StatusCode);
        Assert.Equal(HttpStatusCode.OK, b.StatusCode);
    }

    private sealed class Peer(HubConnection socket, CancellationToken ct)
    {
        private readonly Channel<CallSignal> inbox = Channel.CreateUnbounded<CallSignal>();
        public HubConnection Socket => socket;
        public async Task ConnectAsync()
        {
            socket.On<CallSignal>("CallSignal", signal => { inbox.Writer.TryWrite(signal); });
            await socket.StartAsync(ct);
            Assert.True(await socket.InvokeAsync<bool>("ListenForCalls", ct));
        }
        public Task<CallSignal> Start(string room, string kind = "voice") => socket.InvokeAsync<CallSignal>("StartCall", room, kind, ct);
        public Task Update(string call, string action, string? payload = null) => socket.InvokeAsync("UpdateCall", call, action, payload, ct);
        public async Task<CallSignal> Next(string action)
        {
            var signal = await inbox.Reader.ReadAsync(ct);
            Assert.Equal(action, signal.Event);
            return signal;
        }
        public bool HasEvent => inbox.Reader.TryPeek(out _);
    }

    [Fact]
    public async Task ExactSocketsNegotiateAfterAcceptAndEndWithoutNotifyingOutsiders()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var (_, rawC) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var at = scenario.Host.Sign(rawA);
        var bt = scenario.Host.Sign(rawB);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        var outsider = new Peer(scenario.CreateConnection(scenario.Host.Sign(rawC)), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync(), outsider.ConnectAsync());
        await Assert.ThrowsAsync<HubException>(() => caller.Start(room));
        await RevealAsync(scenario, room, at, bt);
        await Assert.ThrowsAsync<HubException>(() => outsider.Start(room));

        var call = await caller.Start(room, "video");
        Assert.Equal(call.CallId, (await recipient.Next("incoming")).CallId);
        Assert.False(outsider.HasEvent);
        await Assert.ThrowsAsync<HubException>(() => caller.Start(room));
        await Assert.ThrowsAsync<HubException>(() => outsider.Update(call.CallId, "end"));
        await Assert.ThrowsAsync<HubException>(() => caller.Update(call.CallId, "offer", "v=0\r\n"));
        await recipient.Update(call.CallId, "accept");
        await caller.Next("accepted");
        await recipient.Next("accepted");
        await caller.Update(call.CallId, "offer", "v=0\r\n");
        Assert.Equal("v=0\r\n", (await recipient.Next("offer")).Payload);
        await recipient.Update(call.CallId, "answer", "v=0\r\n");
        await caller.Next("answer");
        await caller.Update(call.CallId, "ice", "{\"candidate\":\"candidate:local-fixture\"}");
        await recipient.Next("ice");
        await caller.Update(call.CallId, "connected");
        Assert.False(recipient.HasEvent);
        await recipient.Update(call.CallId, "connected");
        await caller.Next("connected");
        await recipient.Next("connected");
        await caller.Update(call.CallId, "end");
        await recipient.Next("ended");
        await Assert.ThrowsAsync<HubException>(() => recipient.Update(call.CallId, "ice", "late"));
        Assert.False(outsider.HasEvent);
    }

    [Fact]
    public async Task RejectDisconnectAndRoomOrAccountDenialPreventFurtherSignaling()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var at = scenario.Host.Sign(rawA);
        var bt = scenario.Host.Sign(rawB);
        await RevealAsync(scenario, room, at, bt);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync());
        // Simultaneous calls serialize across both accounts and the selected room.
        var starts = await Task.WhenAll(new[] { caller, recipient }.Select(async peer =>
        {
            try { return (Peer: peer, Call: await peer.Start(room)); }
            catch (HubException) { return (Peer: peer, Call: (CallSignal?)null); }
        }));
        var winner = Assert.Single(starts, result => result.Call is not null);
        var other = winner.Peer == caller ? recipient : caller;
        await other.Next("incoming");
        await other.Update(winner.Call!.CallId, "reject");
        await winner.Peer.Next("declined");
        await other.Next("declined");
        var call = await caller.Start(room);
        await recipient.Next("incoming");
        await recipient.Socket.StopAsync(budget.Token);
        await caller.Next("disconnected");
        await Assert.ThrowsAsync<HubException>(() => caller.Update(call.CallId, "offer", "v=0"));
        var fresh = new Peer(scenario.CreateConnection(bt), budget.Token);
        await fresh.ConnectAsync();
        await scenario.Data.Database.Collection("moderationStates").Document(b).SetAsync(new Dictionary<string, object>
        { ["RestrictedUntil"] = Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(2)) });
        await Assert.ThrowsAsync<HubException>(() => caller.Start(room));
        await scenario.Data.Database.Collection("moderationStates").Document(b).DeleteAsync();
        var next = await caller.Start(room);
        await fresh.Next("incoming");
        await fresh.Update(next.CallId, "accept");
        await caller.Next("accepted");
        await fresh.Next("accepted");
        await scenario.Data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status", "Closed");
        await Assert.ThrowsAsync<HubException>(() => caller.Update(next.CallId, "heartbeat"));
        await fresh.Next("unavailable");
        await Assert.ThrowsAsync<HubException>(() => caller.Start(room));
        await scenario.Data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status", "Active");
        await scenario.Data.Database.Collection("users").Document(b).UpdateAsync("IsBanned", true);
        await Assert.ThrowsAsync<HubException>(() => caller.Start(room));
    }

    [Fact]
    public async Task ActiveCallStopsWhenAuthoritativeRoomMembershipChanges()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var (outsider, _) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var at = scenario.Host.Sign(rawA);
        var bt = scenario.Host.Sign(rawB);
        await RevealAsync(scenario, room, at, bt);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync());
        var call = await caller.Start(room);
        await recipient.Next("incoming");
        await recipient.Update(call.CallId, "accept");
        await caller.Next("accepted");
        await recipient.Next("accepted");

        await scenario.Data.Database.Collection("chatRooms").Document(room).UpdateAsync("User2Id", outsider);

        await Assert.ThrowsAsync<HubException>(() => caller.Update(call.CallId, "heartbeat"));
        await recipient.Next("unavailable");
        await Assert.ThrowsAsync<HubException>(() => recipient.Update(call.CallId, "offer", "v=0"));
    }

    [Fact]
    public async Task ActiveCallStopsOnProfileBanAndFirebaseTokenRevocation()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var at = scenario.Host.Sign(rawA);
        var bt = scenario.Host.Sign(rawB);
        await RevealAsync(scenario, room, at, bt);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync());
        var call = await caller.Start(room);
        await recipient.Next("incoming");
        await recipient.Update(call.CallId, "accept");
        await caller.Next("accepted");
        await recipient.Next("accepted");
        await scenario.Data.Database.Collection("users").Document(b).UpdateAsync("IsBanned", true);
        await Assert.ThrowsAsync<HubException>(() => caller.Update(call.CallId, "heartbeat"));

        // A separately authorized pair proves token revocation also terminates an
        // already accepted call rather than relying only on the periodic sweep.
        var (c, rawC) = await scenario.Host.SignInAsync();
        var (d, rawD) = await scenario.Host.SignInAsync();
        var secondRoom = await scenario.CreateRoomAsync(c, d);
        var ct = scenario.Host.Sign(rawC);
        var dt = scenario.Host.Sign(rawD);
        await RevealAsync(scenario, secondRoom, ct, dt);
        var caller2 = new Peer(scenario.CreateConnection(ct), budget.Token);
        var recipient2 = new Peer(scenario.CreateConnection(dt), budget.Token);
        await Task.WhenAll(caller2.ConnectAsync(), recipient2.ConnectAsync());
        var secondCall = await caller2.Start(secondRoom);
        await recipient2.Next("incoming");
        await recipient2.Update(secondCall.CallId, "accept");
        await caller2.Next("accepted");
        await recipient2.Next("accepted");
        await Task.Delay(TimeSpan.FromMilliseconds(1100), budget.Token);
        await scenario.Data.Auth.RevokeRefreshTokensAsync(d, budget.Token);
        await Assert.ThrowsAsync<HubException>(() => caller2.Update(secondCall.CallId, "heartbeat"));
    }

    [Fact]
    public async Task BothParticipantsReconnectButCannotResumeAnEndedCall()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var at = scenario.Host.Sign(rawA);
        var bt = scenario.Host.Sign(rawB);
        await RevealAsync(scenario, room, at, bt);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync());
        var call = await caller.Start(room);
        await recipient.Next("incoming");
        await recipient.Update(call.CallId, "accept");
        await caller.Next("accepted");
        await recipient.Next("accepted");

        await caller.Socket.StopAsync(budget.Token);
        await recipient.Next("disconnected");
        await recipient.Socket.StopAsync(budget.Token);
        var callerReconnected = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipientReconnected = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(callerReconnected.ConnectAsync(), recipientReconnected.ConnectAsync());
        await Assert.ThrowsAsync<HubException>(() => callerReconnected.Socket.InvokeAsync<CallSignal>(
            "ResumeCall", call.CallId, budget.Token));
        await Assert.ThrowsAsync<HubException>(() => recipientReconnected.Update(call.CallId, "heartbeat"));
    }

    [Fact]
    public async Task ExpiredFirebaseSessionCannotContinueActiveCall()
    {
        await using var scenario = new SignalRScenario();
        await scenario.Host.StartAsync(useKestrel: true, callingEnabled: true);
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(45));
        var (a, rawA) = await scenario.Host.SignInAsync();
        var (b, rawB) = await scenario.Host.SignInAsync();
        var expiresAt = DateTimeOffset.UtcNow.AddSeconds(20);
        var at = scenario.Host.Sign(rawA, payload => payload["exp"] = expiresAt.ToUnixTimeSeconds());
        var bt = scenario.Host.Sign(rawB);
        var room = await scenario.CreateRoomAsync(a, b);
        await RevealAsync(scenario, room, at, bt);
        var caller = new Peer(scenario.CreateConnection(at), budget.Token);
        var recipient = new Peer(scenario.CreateConnection(bt), budget.Token);
        await Task.WhenAll(caller.ConnectAsync(), recipient.ConnectAsync());
        var call = await caller.Start(room);
        await recipient.Next("incoming");
        await recipient.Update(call.CallId, "accept");
        await caller.Next("accepted");
        await recipient.Next("accepted");

        var remaining = expiresAt - DateTimeOffset.UtcNow + TimeSpan.FromMilliseconds(250);
        if (remaining > TimeSpan.Zero) await Task.Delay(remaining, budget.Token);
        await Assert.ThrowsAsync<HubException>(() => caller.Update(call.CallId, "heartbeat"));
    }
}
