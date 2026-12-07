using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using WebChatEIU.Services;

namespace WebChatEIU.Hubs;

[Authorize(Policy = "FirebaseUser")]
public class FirebaseChatHub(
    FirebaseChatMessageDispatcher dispatcher,
    ModerationService moderationService,
    FirebaseChatConnections connections, FirebaseCallSignaling calling) : Hub
{
    internal const string Route = "/firebaseChatHub";

    public override async Task OnConnectedAsync()
    {
        if (Context.GetHttpContext()?.Items[FirebaseBearerSession.ValidatedSessionKey]
                is not FirebaseBearerSession.Session session ||
            session.ExpiresAt <= DateTime.UtcNow ||
            !await connections.IsEligibleProfileAsync(session.Uid, Context.ConnectionAborted))
        {
            Context.Abort();
            return;
        }

        connections.Add(new(Context.ConnectionId, session, Context.Abort, Context.ConnectionAborted));
        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        connections.Remove(Context.ConnectionId);
        await calling.DisconnectAsync(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }

    public Task<bool> ListenForCalls() => calling.ListenAsync(Context.ConnectionId, Context.ConnectionAborted);

    public Task StopListeningForCalls() => calling.DisconnectAsync(Context.ConnectionId);

    public Task<CallSignal> StartCall(string roomId, string kind) =>
        calling.StartAsync(Context.ConnectionId, roomId, kind, Context.ConnectionAborted);

    public Task<CallSignal> ResumeCall(string callId) =>
        calling.ResumeAsync(Context.ConnectionId, callId, Context.ConnectionAborted);

    public Task UpdateCall(string callId, string action, string? payload) =>
        calling.UpdateAsync(Context.ConnectionId, callId, action, payload, Context.ConnectionAborted);

    public Task<string> Ping() => Task.FromResult("pong");

    public Task SetTyping(string roomId, bool active)
    {
        if (InvalidRoomId(roomId) || roomId.Length > 128)
            throw new HubException("Invalid room ID.");
        return connections.SendTypingAsync(Context.ConnectionId, roomId, active,
            (senderRole, recipients) => Clients.Clients(recipients)
                .SendAsync("RoomTypingChanged", new { roomId, senderRole, active }, Context.ConnectionAborted),
            Context.ConnectionAborted);
    }

    public async Task JoinRoom(string roomId)
    {
        if (InvalidRoomId(roomId))
            throw new HubException("Invalid room ID.");

        var connection = await connections.AuthorizeAsync(Context.ConnectionId, Context.ConnectionAborted);
        var gate = connections.RoomGate(roomId);
        await gate.WaitAsync(Context.ConnectionAborted);
        try
        {
            var room = await connections.ReadRoomAndEvictAsync(roomId, Context.ConnectionAborted);
            if (room is null)
                throw new HubException("Room not found.");
            if (!FirebaseChatConnections.IsAvailable(room))
                throw new HubException("Room is unavailable.");
            if (room.User1Id != connection.Uid && room.User2Id != connection.Uid)
                throw new HubException("Access denied.");

            connections.Join(connection, roomId);
        }
        finally
        {
            gate.Release();
        }

        await Clients.Caller.SendAsync("JoinedRoom", roomId);
    }

    public async Task SendMessage(string roomId, string content)
    {
        if (InvalidRoomId(roomId) || string.IsNullOrWhiteSpace(content) || content.Length > 2000)
            throw new HubException("Invalid message.");

        var connection = await connections.AuthorizeAsync(Context.ConnectionId, Context.ConnectionAborted);
        if (moderationService.IsSensitive(content))
            throw new HubException("Message contains prohibited content.");
        if (!connections.IsAuthorized(connection))
            throw new HubException("Unauthorized.");

        try
        {
            // The message service transaction independently checks current room access.
            await dispatcher.SendAsync(roomId, new(connection.Uid,
                connection.Session.AuthenticatedAt, connection.Session.ExpiresAt, connection.Id),
                content, connection.Closed);
        }
        catch (ModerationRejectedException error)
        {
            throw new HubException(error.Code);
        }
        catch (ArgumentException)
        {
            throw new HubException("Invalid message.");
        }
        catch (UnauthorizedAccessException)
        {
            throw new HubException("Access denied.");
        }
        catch (InvalidOperationException)
        {
            throw new HubException("Room is unavailable.");
        }
    }

    public async Task LeaveRoom(string roomId)
    {
        if (InvalidRoomId(roomId))
            throw new HubException("Invalid room ID.");

        var connection = await connections.AuthorizeAsync(Context.ConnectionId, Context.ConnectionAborted);
        connections.Leave(connection, roomId);
    }

    private static bool InvalidRoomId(string roomId) =>
        string.IsNullOrWhiteSpace(roomId) || roomId.Contains('/');
}
