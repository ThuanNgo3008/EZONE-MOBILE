using FirebaseAdmin.Auth;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using WebChatEIU.Hubs;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services;

public sealed record MessageMutationRequest(long ExpectedVersion, string OperationId, string? Content);
public sealed record MessageChanged(string RoomId, string MessageId, long Version);
public sealed record MutableMessageView(string MessageId, string SenderRole, string Content, DateTime CreatedAt,
    long Version, bool Recalled, DateTime? EditedAt, DateTime? RecalledAt, string Kind = "Text");

/// <summary>No historical text archive: only the current message and last operation digest.
/// Case-specific evidence is untouched; correction metadata is added only to an existing case.</summary>
public sealed class FirebaseMessageMutationService(FirestoreDb database, FirebaseAuth auth,
    FirebaseTextModerationService moderation, FirebaseChatConnections connections,
    IHubContext<FirebaseChatHub> hub, ILogger<FirebaseMessageMutationService> logger)
{
    public static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    private static void Id(string id) { if (string.IsNullOrWhiteSpace(id) || id.Length > 128 || id.Contains('/') || id is "." or "..") throw new ArgumentException(); }
    private static T Value<T>(DocumentSnapshot doc, string key, T fallback) => doc.Exists && doc.ContainsField(key) ? doc.GetValue<T>(key) : fallback;
    private static FirebaseChatRoom Room(DocumentSnapshot doc, string uid)
    {
        if (!doc.Exists) throw new KeyNotFoundException();
        var room = doc.ConvertTo<FirebaseChatRoom>();
        if (room.User1Id != uid && room.User2Id != uid) throw new UnauthorizedAccessException();
        return room;
    }
    internal static MutableMessageView View(DocumentSnapshot message, FirebaseChatRoom room)
    {
        var m = message.ConvertTo<FirebaseChatMessage>();
        return new(message.Id, m.SenderId == room.User1Id ? "User1" : "User2", m.Recalled ? "" : m.Content, m.CreatedAt.ToDateTime(), m.Version, m.Recalled, m.EditedAt?.ToDateTime(), m.RecalledAt?.ToDateTime(), m.Kind);
    }
    internal async Task<MutableMessageView> ReadAsync(string roomId, string messageId, string uid, CancellationToken ct)
    {
        Id(roomId); Id(messageId);
        var r = database.Collection("chatRooms").Document(roomId);
        return await database.RunTransactionAsync(async tx =>
        {
            var room = Room(await tx.GetSnapshotAsync(r), uid);
            var profile = await tx.GetSnapshotAsync(database.Collection("users").Document(uid));
            if (!profile.Exists || !Value(profile, "IsActive", false) || Value(profile, "IsDeleted", false) || Value(profile, "IsBanned", false)) throw new UnauthorizedAccessException();
            var message = await tx.GetSnapshotAsync(r.Collection("messages").Document(messageId));
            if (!message.Exists) throw new KeyNotFoundException();
            return View(message, room);
        }, cancellationToken: ct);
    }
    internal async Task<MutableMessageView> MutateAsync(string roomId, string messageId, string action,
        MessageMutationRequest request, FirebaseBearerSession.Session session, CancellationToken ct)
    {
        Id(roomId); Id(messageId);
        if (action is not ("edit" or "recall") || request.ExpectedVersion < 0 || request.ExpectedVersion > int.MaxValue ||
            request.OperationId is null || !Regex.IsMatch(request.OperationId, @"^[A-Za-z0-9-]{8,80}$")) throw new ArgumentException();
        var text = action == "edit" ? request.Content?.Trim() : null;
        if (action == "edit" && (string.IsNullOrWhiteSpace(text) || text.Length > 2000)) throw new ArgumentException();
        var status = await FirebaseBearerSession.GetAccountStatusAsync(auth, session.Uid, ct);
        if (status.Unavailable) throw new HttpRequestException();
        if (session.ExpiresAt <= DateTime.UtcNow || !status.Allows(session)) throw new UnauthorizedAccessException();
        var roomRef = database.Collection("chatRooms").Document(roomId);
        var messageRef = roomRef.Collection("messages").Document(messageId);
        var digest = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(action + "\0" + request.ExpectedVersion + "\0" + text)));
        // A preflight avoids sending unauthorized/stale private text to inference. The transaction below rechecks everything.
        var preflight = await database.RunTransactionAsync(async tx =>
        {
            var room = Room(await tx.GetSnapshotAsync(roomRef), session.Uid);
            var current = await tx.GetSnapshotAsync(messageRef);
            await Authorize(tx, room, current, session.Uid);
            return Check(current, action, request, digest);
        }, cancellationToken: ct);
        if (action == "edit" && !preflight) await moderation.EvaluateAsync(roomId, session.Uid, text!, ct, messageId, request.ExpectedVersion);
        // Inference may take seconds. Revalidate the original session before committing any mutation.
        status = await FirebaseBearerSession.GetAccountStatusAsync(auth, session.Uid, ct);
        if (status.Unavailable) throw new HttpRequestException();
        if (session.ExpiresAt <= DateTime.UtcNow || !status.Allows(session)) throw new UnauthorizedAccessException();
        var saved = await database.RunTransactionAsync(async tx =>
        {
            var room = Room(await tx.GetSnapshotAsync(roomRef), session.Uid);
            var current = await tx.GetSnapshotAsync(messageRef);
            await Authorize(tx, room, current, session.Uid);
            if (Check(current, action, request, digest)) return (Result: View(current, room), Changed: false);
            var m = current.ConvertTo<FirebaseChatMessage>();
            var media = await tx.GetSnapshotAsync(FirebaseSharingService.UploadRecords(database).Document(messageId));
            var caseId = Value(current, "CorrectionCaseId", FirebaseTextModerationService.CaseKey(session.Uid, roomId, m.Content));
            var caseRef = database.Collection("moderationCases").Document(caseId);
            var item = await tx.GetSnapshotAsync(caseRef);
            var now = Timestamp.GetCurrentTimestamp(); var version = m.Version + 1;
            var changes = new Dictionary<string, object>
            {
                ["Content"] = action == "recall" ? "" : text!,
                ["Version"] = version,
                ["LastOperationId"] = request.OperationId,
                ["LastOperationDigest"] = digest
            };
            if (action == "recall") { changes["Recalled"] = true; changes["RecalledAt"] = now; if (m.Kind != "Text") { changes["Latitude"] = FieldValue.Delete; changes["Longitude"] = FieldValue.Delete; changes["Accuracy"] = FieldValue.Delete; changes["LiveStopped"] = true; if (media.Exists) tx.Update(media.Reference, "NeedsCleanup", true); } }
            else changes["EditedAt"] = now;
            // Existing captured evidence remains immutable. No case/penalty/archive is created by a correction.
            if (item.Exists && Value(item, "UserId", "") == session.Uid && Value(item, "RoomId", "") == roomId)
            {
                changes["CorrectionCaseId"] = caseId;
                tx.Update(caseRef, new Dictionary<string, object>
                {
                    ["CorrectionAction"] = action,
                    ["CorrectedAt"] = now,
                    ["CorrectionMessageVersion"] = version,
                    ["CorrectionMessageId"] = messageId,
                    ["CorrectionContextVersion"] = Value(item, "CorrectionContextVersion", 0L) + 1,
                    ["CorrectionScope"] = "OneMessageOnly",
                    ["CorrectionDelaySeconds"] = Math.Max(0, (now.ToDateTime() - m.CreatedAt.ToDateTime()).TotalSeconds),
                    ["CorrectionReviewGuidance"] = "Consider intent, severity, available case context and prompt correction. Minor accidental corrections should normally be dismissed; serious abuse remains reviewable. This records one message only, not proof that other copies were corrected."
                });
            }
            tx.Update(messageRef, changes);

            // Synchronize the conversation preview only when
            // the edited/recalled message is still the latest message.
            if (room.LastMessageId == messageId)
            {
                tx.Update(roomRef, new Dictionary<string, object>
                {
                    ["LastMessageText"] =
                        action == "recall" ? string.Empty : text!,

                    ["LastMessageRecalled"] =
                        action == "recall"
                });
            }
            return (Result: new MutableMessageView(messageId, m.SenderId == room.User1Id ? "User1" : "User2", action == "recall" ? "" : text!, m.CreatedAt.ToDateTime(), version, action == "recall", action == "edit" ? now.ToDateTime() : m.EditedAt?.ToDateTime(), action == "recall" ? now.ToDateTime() : null, m.Kind), Changed: true);
        }, cancellationToken: ct);
        if (saved.Changed)
        {
            using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            var sender = new FirebaseChatMessageSender(session.Uid, session.AuthenticatedAt, session.ExpiresAt);
            try
            {
                await Task.WhenAll(
                    connections.BroadcastAsync(roomId, sender, (_, recipients) =>
                        hub.Clients.Clients(recipients).SendAsync("MessageChanged",
                            new MessageChanged(roomId, messageId, saved.Result.Version), budget.Token), budget.Token),
                    connections.NotifyInboxChangedAsync(roomId, sender, recipients =>
                        hub.Clients.Clients(recipients).SendAsync(FirebaseChatMessageNotifier.InboxEventName,
                            new FirebaseChatInboxEvent(null), budget.Token), budget.Token)
                ).WaitAsync(budget.Token);
            }
            catch (Exception) { try { logger.LogWarning("Persisted message change notification unavailable; REST remains authoritative."); } catch {/* Logging cannot change a committed result. */} }
        }
        return saved.Result;
    }
    private async Task Authorize(Transaction tx, FirebaseChatRoom room, DocumentSnapshot message, string uid)
    {
        if (!message.Exists) throw new KeyNotFoundException();
        if (Value(message, "SenderId", "") != uid) throw new UnauthorizedAccessException();
        if (room.Status != "Active") throw new InvalidOperationException("message_not_active");
        var profile = await tx.GetSnapshotAsync(database.Collection("users").Document(uid));
        if (!profile.Exists || !Value(profile, "IsActive", false) || Value(profile, "IsBanned", false) || Value(profile, "IsDeleted", false)) throw new UnauthorizedAccessException();
        await moderation.CheckRestrictionAsync(tx, uid);
    }
    private static bool Check(DocumentSnapshot current, string action, MessageMutationRequest request, string digest)
    {
        var m = current.ConvertTo<FirebaseChatMessage>();
        if (Value(current, "LastOperationId", "") == request.OperationId)
        {
            if (Value(current, "LastOperationDigest", "") != digest) throw new InvalidOperationException("message_version_conflict");
            return true;
        }
        if (action == "edit" && m.Kind != "Text") throw new InvalidOperationException("message_not_text");
        if (m.Recalled) { if (action == "recall") return true; throw new InvalidOperationException("message_recalled"); }
        if (m.Version != request.ExpectedVersion) throw new InvalidOperationException("message_version_conflict");
        var age = DateTime.UtcNow - m.CreatedAt.ToDateTime();
        if (age < TimeSpan.Zero || age > Window) throw new InvalidOperationException("message_window_expired");
        return false;
    }
}
