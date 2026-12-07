using Microsoft.AspNetCore.SignalR;
using WebChatEIU.Hubs;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services;

// These are server-created values, never request DTOs or Firestore schema fields.
public sealed record FirebaseChatMessageSender(string Uid, DateTime AuthenticatedAt,
    DateTime ExpiresAt, string? ConnectionId = null);
public sealed record FirebasePersistedMessage(FirebaseChatMessage Message, string RoomId, string SenderRole,
    bool Created = true);
public sealed record FirebaseChatMessageEvent(string RoomId, string MessageId, string SenderRole,
    string Content, DateTime CreatedAt);
public sealed record FirebaseChatInboxEvent(string? NewMessageId);
public sealed class FirebaseMessageIdempotencyConflictException : Exception
{
    public FirebaseMessageIdempotencyConflictException() : base("Message idempotency key conflict.") { }
}

public interface IFirebaseChatMessageWriter
{
    Task<FirebasePersistedMessage> PersistAsync(string roomId, string senderId, string content,
        CancellationToken cancellationToken = default, string? idempotencyKey = null);
}
public interface IFirebaseChatMessageNotifier
{
    Task NotifyAsync(FirebaseChatMessageSender sender, FirebaseChatMessageEvent message,
        CancellationToken cancellationToken);
}

/// <summary>One persistence operation followed by bounded best-effort notification.</summary>
public sealed class FirebaseChatMessageDispatcher(
    IFirebaseChatMessageWriter writer, IFirebaseChatMessageNotifier notifier,
    ILogger<FirebaseChatMessageDispatcher> logger)
{
    public async Task<FirebaseChatMessageEvent> SendAsync(string roomId, FirebaseChatMessageSender sender,
        string content, CancellationToken cancellationToken = default, string? idempotencyKey = null)
    {
        var saved = await writer.PersistAsync(roomId, sender.Uid, content, cancellationToken, idempotencyKey);
        var message = new FirebaseChatMessageEvent(saved.RoomId, saved.Message.MessageId,
            saved.SenderRole, saved.Message.Content, saved.Message.CreatedAt.ToDateTime());
        if (!saved.Created) return message;
        // Request/socket cancellation after commit must not turn an acknowledged
        // persistence into a retryable failure. No background retry or second write.
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(5));
        try
        {
            await notifier.NotifyAsync(sender, message, budget.Token).WaitAsync(budget.Token);
        }
        catch (Exception)
        {
            // Do not log content, IDs, credentials, recipients or exception details.
            try
            {
                logger.LogWarning("Persisted chat notification was unavailable; history remains authoritative.");
            }
            catch
            {
                // A failed log sink cannot change an authoritative persistence result.
            }
        }
        return message;
    }
}


public sealed class FirebaseChatMessageNotifier(
    FirebaseChatConnections connections,
    IHubContext<FirebaseChatHub> hub,
    FirebaseChatPush? push = null
) : IFirebaseChatMessageNotifier
{
    public const string EventName = "ReceiveMessage";
    public const string InboxEventName = "InboxChanged";

    public Task NotifyAsync(
        FirebaseChatMessageSender sender,
        FirebaseChatMessageEvent message,
        CancellationToken cancellationToken
    ) =>
        Task.WhenAll(
            // Existing room-level message delivery.
            connections.BroadcastAsync(
                message.RoomId,
                sender,
                (_, recipients) =>
                    hub.Clients.Clients(recipients)
                        .SendAsync(
                            EventName,
                            message,
                            cancellationToken
                        ),
                cancellationToken
            ),

            // New account-level inbox notification.
            // No message text or private identity is sent.
            connections.NotifyInboxChangedAsync(
                message.RoomId,
                sender,
                recipients =>
                    hub.Clients.Clients(recipients)
                        .SendAsync(
                            InboxEventName,
                            new FirebaseChatInboxEvent(message.MessageId),
                            cancellationToken
                        ),
                cancellationToken
            ),
            push?.Enabled == true
                ? connections.NotifyPushAsync(sender, message, push, cancellationToken)
                : Task.CompletedTask
        );
}

