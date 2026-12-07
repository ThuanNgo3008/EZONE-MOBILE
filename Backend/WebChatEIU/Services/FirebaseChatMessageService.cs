
using Google.Cloud.Firestore;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services
{
    public class FirebaseChatMessageService : IFirebaseChatMessageWriter
    {
        private readonly FirestoreDb _firestoreDb;
        private readonly FirebaseTextModerationService _moderation;

        public FirebaseChatMessageService(FirestoreDb firestoreDb, FirebaseTextModerationService? moderation = null)
        {
            _firestoreDb = firestoreDb;
            _moderation = moderation ?? new FirebaseTextModerationService(firestoreDb,
                new ConfigurationBuilder().Build(), new LocalTextModerationInference());
        }

        public async Task<FirebaseChatMessage> SendMessageAsync(
            string roomId, string senderId, string content,
            CancellationToken cancellationToken = default, string? idempotencyKey = null) =>
            (await PersistAsync(roomId, senderId, content, cancellationToken, idempotencyKey)).Message;

        public async Task<FirebasePersistedMessage> PersistAsync(
            string roomId,
            string senderId,
            string content,
            CancellationToken cancellationToken = default,
            string? idempotencyKey = null)
        {
            if (string.IsNullOrWhiteSpace(roomId) ||
                roomId.Contains('/') ||
                string.IsNullOrWhiteSpace(senderId))
            {
                throw new ArgumentException("Invalid room or sender.");
            }

            if (string.IsNullOrWhiteSpace(content) ||
                content.Length > 2000)
            {
                throw new ArgumentException("Invalid message content.");
            }

            if (idempotencyKey is not null &&
                !System.Text.RegularExpressions.Regex.IsMatch(idempotencyKey, "^[a-f0-9]{32}$"))
                throw new ArgumentException("Invalid idempotency key.");

            var canonicalContent = content.Trim();
            await _moderation.EvaluateAsync(roomId, senderId, canonicalContent, cancellationToken);

            var roomReference = _firestoreDb
                .Collection("chatRooms")
                .Document(roomId);

            var messages = roomReference.Collection("messages");
            var messageReference = idempotencyKey is null
                ? messages.Document()
                : messages.Document(idempotencyKey);

            var message = new FirebaseChatMessage
            {
                MessageId = messageReference.Id,
                SenderId = senderId,
                Content = canonicalContent,
                CreatedAt = Timestamp.FromDateTime(DateTime.UtcNow)
            };

            return await _firestoreDb.RunTransactionAsync(async transaction =>
            {
                var snapshot = await transaction
                    .GetSnapshotAsync(roomReference);

                if (!snapshot.Exists)
                {
                    throw new InvalidOperationException(
                        "Room not found.");
                }

                var room = snapshot.ConvertTo<FirebaseChatRoom>();

                if (room.User1Id != senderId &&
                    room.User2Id != senderId)
                {
                    throw new UnauthorizedAccessException(
                        "User is not a member of this room.");
                }

                DocumentSnapshot? existingSnapshot = null;
                if (idempotencyKey is not null)
                {
                    existingSnapshot = await transaction.GetSnapshotAsync(messageReference);
                    if (existingSnapshot.Exists)
                    {
                        var existing = existingSnapshot.ConvertTo<FirebaseChatMessage>();
                        if (existing.SenderId != senderId || existing.Content != canonicalContent)
                            throw new FirebaseMessageIdempotencyConflictException();
                        return new FirebasePersistedMessage(existing, roomId,
                            room.User1Id == senderId ? "User1" : "User2", Created: false);
                    }
                }


                var now = DateTime.UtcNow;

                bool isActiveRoom = room.Status == "Active";

                bool isValidTemporaryRoom =
                    room.Status == "Temporary" &&
                    room.TemporaryStartedAt.HasValue &&
                    room.TemporaryEndsAt.HasValue &&
                    now >= room.TemporaryStartedAt.Value.ToDateTime() &&
                    now < room.TemporaryEndsAt.Value.ToDateTime();

                if (!isActiveRoom && !isValidTemporaryRoom)
                {
                    throw new InvalidOperationException(
                        "Room is not accepting messages.");
                }


                await _moderation.CheckRestrictionAsync(transaction, senderId);
                var profile = await transaction.GetSnapshotAsync(_firestoreDb.Collection("users").Document(senderId));
                if (profile.Exists && profile.ContainsField("IsBanned") && profile.GetValue<bool>("IsBanned")) throw new UnauthorizedAccessException();
                transaction.Create(messageReference, message);

                var senderRole = room.User1Id == senderId ? "User1" : "User2";

                var updates = new Dictionary<string, object>();

                // Only the newest message may replace the conversation preview.
                if (!room.LastMessageAt.HasValue ||
                    message.CreatedAt.CompareTo(room.LastMessageAt.Value) >= 0)
                {
                    updates["LastMessageText"] = message.Content;
                    updates["LastMessageAt"] = message.CreatedAt;
                    updates["InboxAt"] = message.CreatedAt;
                    updates["LastMessageId"] = message.MessageId;
                    updates["LastMessageSenderRole"] = senderRole;
                    updates["LastMessageRecalled"] = false;
                }

                // Increase the OTHER participant's unread counter.
                var unreadField = senderRole == "User1"
                    ? "User2UnreadCount"
                    : "User1UnreadCount";

                updates[unreadField] = FieldValue.Increment(1);

                if (!snapshot.ContainsField("UpdatedAt") ||
                    message.CreatedAt.CompareTo(room.UpdatedAt) > 0)
                {
                    updates["UpdatedAt"] = message.CreatedAt;
                }

                transaction.Update(roomReference, updates);

                return new FirebasePersistedMessage(message, roomId, senderRole);
            }, cancellationToken: cancellationToken);
        }

        public async Task<(FirebaseChatMessage? Message, string User1Id)> GetMessageAsync(
            string roomId, string userId, string messageId, CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(roomId) || roomId.Contains('/') ||
                string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(messageId) ||
                messageId.Contains('/') || messageId is "." or "..")
                throw new ArgumentException("Invalid room or message.");

            var roomReference = _firestoreDb.Collection("chatRooms").Document(roomId);
            var roomSnapshot = await roomReference.GetSnapshotAsync(cancellationToken);
            if (!roomSnapshot.Exists) throw new InvalidOperationException("Room not found.");
            var room = roomSnapshot.ConvertTo<FirebaseChatRoom>();
            if (room.User1Id != userId && room.User2Id != userId)
                throw new UnauthorizedAccessException("User is not a member of this room.");

            var messageSnapshot = await roomReference.Collection("messages").Document(messageId)
                .GetSnapshotAsync(cancellationToken);
            return (messageSnapshot.Exists ? messageSnapshot.ConvertTo<FirebaseChatMessage>() : null,
                room.User1Id);
        }

        public async Task<bool> MarkReadAsync(
    string roomId,
    string userId,
    string observedLastMessageId,
    CancellationToken cancellationToken = default)
        {
            if (string.IsNullOrWhiteSpace(roomId) ||
                roomId.Contains('/') ||
                string.IsNullOrWhiteSpace(userId) ||
                string.IsNullOrWhiteSpace(observedLastMessageId) ||
                observedLastMessageId.Contains('/'))
            {
                throw new ArgumentException("Invalid read request.");
            }

            var roomReference = _firestoreDb
                .Collection("chatRooms")
                .Document(roomId);

            return await _firestoreDb.RunTransactionAsync(
                async transaction =>
                {
                    var snapshot = await transaction
                        .GetSnapshotAsync(roomReference);

                    if (!snapshot.Exists)
                        throw new InvalidOperationException("Room not found.");

                    var room = snapshot.ConvertTo<FirebaseChatRoom>();

                    if (room.User1Id != userId &&
                        room.User2Id != userId)
                    {
                        throw new UnauthorizedAccessException(
                            "User is not a room member.");
                    }

                    // Do not clear unread messages that arrived
                    // after the client observed the conversation.
                    if (room.LastMessageId != observedLastMessageId)
                        return false;

                    var field = room.User1Id == userId
                        ? "User1UnreadCount"
                        : "User2UnreadCount";

                    if ((room.User1Id == userId ? room.User1UnreadCount : room.User2UnreadCount) != 0)
                        transaction.Update(roomReference, field, 0L);

                    return true;
                },
                cancellationToken: cancellationToken);
        }

        public async Task<(
            List<FirebaseChatMessage> Messages,
            string? NextCursor,
            string User1Id)> GetMessagesAsync(
            string roomId,
            string userId,
            int pageSize = 20,
            string? cursor = null)
        {
            if (string.IsNullOrWhiteSpace(roomId) ||
                roomId.Contains('/') ||
                string.IsNullOrWhiteSpace(userId))
            {
                throw new ArgumentException("Invalid room or user.");
            }

            if (pageSize < 1 || pageSize > 50)
            {
                throw new ArgumentException(
                    "Page size must be between 1 and 50.");
            }

            var roomReference = _firestoreDb
                .Collection("chatRooms")
                .Document(roomId);

            var roomSnapshot = await roomReference.GetSnapshotAsync();

            if (!roomSnapshot.Exists)
            {
                throw new InvalidOperationException("Room not found.");
            }

            var room = roomSnapshot.ConvertTo<FirebaseChatRoom>();

            if (room.User1Id != userId && room.User2Id != userId)
            {
                throw new UnauthorizedAccessException(
                    "User is not a member of this room.");
            }

            var messagesReference = roomReference.Collection("messages");

            Query query = messagesReference
                .OrderByDescending("CreatedAt")
                .Limit(pageSize + 1);

            if (!string.IsNullOrWhiteSpace(cursor))
            {
                if (cursor.Contains('/'))
                {
                    throw new ArgumentException("Invalid cursor.");
                }

                var cursorSnapshot = await messagesReference
                    .Document(cursor)
                    .GetSnapshotAsync();

                if (!cursorSnapshot.Exists)
                {
                    throw new ArgumentException("Invalid cursor.");
                }

                query = query.StartAfter(cursorSnapshot);
            }

            var snapshot = await query.GetSnapshotAsync();

            var documents = snapshot.Documents
                .Take(pageSize)
                .ToList();

            bool hasMore = snapshot.Documents.Count > pageSize;

            string? nextCursor = hasMore
                ? documents[^1].Id
                : null;

            var messages = documents
                .Select(document =>
                    document.ConvertTo<FirebaseChatMessage>())
                .ToList();

            return (messages, nextCursor, room.User1Id);
        }

    }
}
