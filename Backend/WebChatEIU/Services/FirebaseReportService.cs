using Google.Cloud.Firestore;
using WebChatEIU.Models.Firestore;
using Microsoft.AspNetCore.WebUtilities;
using System.Globalization;
using System.Text;

namespace WebChatEIU.Services
{
    public class FirebaseReportService
    {
        private readonly FirestoreDb _firestoreDb;

        public FirebaseReportService(FirestoreDb firestoreDb)
        {
            _firestoreDb = firestoreDb;
        }

        public sealed record ReporterReport(string ReportId, string Reason, DateTime CreatedAt, string Status);
        public sealed record ReporterPage(IReadOnlyList<ReporterReport> Reports, string? NextCursor);

        public async Task<ReporterPage> ListForReporterAsync(
            string reporterId, int pageSize, string? cursor, CancellationToken cancellationToken)
        {
            if (string.IsNullOrWhiteSpace(reporterId) || pageSize is < 1 or > 50)
                throw new ArgumentException("Invalid report listing parameters.");
            var reports = _firestoreDb.Collection("reports");
            var query = reports.WhereEqualTo("ReporterId", reporterId)
                .OrderByDescending("CreatedAt").OrderByDescending(FieldPath.DocumentId)
                .Limit(pageSize + 1);
            if (cursor is not null)
            {
                if (cursor.Length is 0 or > 256)
                    throw new ArgumentException("Invalid report cursor.");
                string[] position;
                try { position = Encoding.UTF8.GetString(WebEncoders.Base64UrlDecode(cursor)).Split(':', 2); }
                catch (FormatException) { throw new ArgumentException("Invalid report cursor."); }
                if (position.Length != 2 ||
                    !long.TryParse(position[0], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks) ||
                    ticks > DateTime.MaxValue.Ticks ||
                    position[1].Length is < 1 or > 128 ||
                    !position[1].All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
                    throw new ArgumentException("Invalid report cursor.");
                query = query.StartAfter(Timestamp.FromDateTime(new DateTime(ticks, DateTimeKind.Utc)),
                    reports.Document(position[1]));
            }

            var snapshot = await query.Select("Reason", "Status", "CreatedAt").GetSnapshotAsync(cancellationToken);
            var page = snapshot.Documents.Take(pageSize).Select(doc =>
            {
                var reason = doc.ContainsField("Reason") ? doc.GetValue<string>("Reason")?.Trim().ToLowerInvariant() : null;
                var status = doc.ContainsField("Status") ? doc.GetValue<string>("Status") : null;
                return new ReporterReport(doc.Id,
                    reason is "harassment" or "harmful" or "privacy" or "scam" ? reason : "other",
                    doc.GetValue<Timestamp>("CreatedAt").ToDateTime(),
                    status is "Credible" or "Dismissed" ? "Reviewed" : "Received");
            }).ToArray();
            if (snapshot.Count <= pageSize) return new ReporterPage(page, null);
            var last = page[^1];
            var positionKey = $"{last.CreatedAt.Ticks.ToString(CultureInfo.InvariantCulture)}:{last.ReportId}";
            return new ReporterPage(page, WebEncoders.Base64UrlEncode(Encoding.UTF8.GetBytes(positionKey)));
        }

        public async Task<string> CreateReportAsync(
            string roomId,
            string reporterId,
            string reportType,
            string reason,
            string? description = null,
            string? reportedMessageId = null)
        {
            if (string.IsNullOrWhiteSpace(roomId) ||
                roomId.Contains('/') ||
                string.IsNullOrWhiteSpace(reporterId))
            {
                throw new ArgumentException("Invalid room or reporter.");
            }

            if (reportType != "Message" && reportType != "User")
            {
                throw new ArgumentException("Invalid report type.");
            }

            if (string.IsNullOrWhiteSpace(reason) ||
                reason.Length > 100 ||
                description?.Length > 1000)
            {
                throw new ArgumentException("Invalid report details.");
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

            if (room.User1Id != reporterId &&
                room.User2Id != reporterId)
            {
                throw new UnauthorizedAccessException("Access denied.");
            }
            var reportReference = _firestoreDb.Collection("reports").Document(
                FirebaseTextModerationService.CaseKey(reporterId,roomId,reportType+"\0"+(reportedMessageId ?? "User")));
            if ((await reportReference.GetSnapshotAsync()).Exists) return reportReference.Id;

            if (room.Status != "Temporary" &&
                room.Status != "AwaitingDecision" &&
                room.Status != "Active")
            {
                throw new InvalidOperationException(
                    "Room is unavailable for reporting.");
            }

            var reportedUserId = room.User1Id == reporterId
                ? room.User2Id
                : room.User1Id;

            var messagesReference = roomReference.Collection("messages");

            var evidenceDocuments = new List<DocumentSnapshot>();

            if (reportType == "Message")
            {
                if (string.IsNullOrWhiteSpace(reportedMessageId) ||
                    reportedMessageId.Contains('/'))
                {
                    throw new ArgumentException("Invalid message ID.");
                }

                var messageSnapshot = await messagesReference
                    .Document(reportedMessageId)
                    .GetSnapshotAsync();

                if (!messageSnapshot.Exists)
                {
                    throw new InvalidOperationException(
                        "Reported message not found.");
                }

                var reportedMessage =
                    messageSnapshot.ConvertTo<FirebaseChatMessage>();

                if (reportedMessage.SenderId != reportedUserId)
                {
                    throw new ArgumentException(
                        "Message does not belong to the reported user.");
                }

                var before = await messagesReference
                    .WhereLessThan("CreatedAt", reportedMessage.CreatedAt)
                    .OrderByDescending("CreatedAt")
                    .Limit(4)
                    .GetSnapshotAsync();

                var after = await messagesReference
                    .WhereGreaterThan("CreatedAt", reportedMessage.CreatedAt)
                    .OrderBy("CreatedAt")
                    .Limit(4)
                    .GetSnapshotAsync();

                evidenceDocuments.AddRange(before.Documents);
                evidenceDocuments.Add(messageSnapshot);
                evidenceDocuments.AddRange(after.Documents);
            }
            else
            {
                var recentMessages = await messagesReference
                    .OrderByDescending("CreatedAt")
                    .Limit(10)
                    .GetSnapshotAsync();

                evidenceDocuments.AddRange(recentMessages.Documents);
            }

            var report = new FirebaseReport
            {
                ReportId = reportReference.Id,
                RoomId = roomId,
                ReporterId = reporterId,
                ReportedUserId = reportedUserId,
                ReportType = reportType,
                Reason = reason.Trim(),
                Description = description?.Trim(),
                ReportedMessageId = reportedMessageId,
                Status = "Pending",
                EvidenceCaptured = evidenceDocuments.Count > 0,
                CreatedAt = Timestamp.FromDateTime(DateTime.UtcNow)
            };


            await _firestoreDb.RunTransactionAsync(async transaction =>
            {
                if ((await transaction.GetSnapshotAsync(reportReference)).Exists) return;
                var latestRoomSnapshot = await transaction
                    .GetSnapshotAsync(roomReference);

                if (!latestRoomSnapshot.Exists)
                {
                    throw new InvalidOperationException("Room not found.");
                }

                var latestRoom = latestRoomSnapshot
                    .ConvertTo<FirebaseChatRoom>();

                if (latestRoom.User1Id != reporterId &&
                    latestRoom.User2Id != reporterId)
                {
                    throw new UnauthorizedAccessException("Access denied.");
                }

                if (latestRoom.Status != "Temporary" &&
                    latestRoom.Status != "AwaitingDecision" &&
                    latestRoom.Status != "Active")
                {
                    throw new InvalidOperationException(
                        "Room is unavailable for reporting.");
                }

                var capturedMessages = new List<FirebaseChatMessage>();
                DocumentSnapshot? capturedMedia = null;

                foreach (var document in evidenceDocuments)
                {
                    var currentSnapshot = await transaction
                        .GetSnapshotAsync(document.Reference);

                    if (!currentSnapshot.Exists)
                    {
                        throw new InvalidOperationException(
                            "Evidence changed. Please retry.");
                    }

                    capturedMessages.Add(
                        currentSnapshot.ConvertTo<FirebaseChatMessage>());
                }


                if(reportType=="Message" && reportedMessageId is not null) {
                    var target=capturedMessages.FirstOrDefault(x=>x.MessageId==reportedMessageId);
                    if(target is not null && !target.Recalled && target.Kind is "Image" or "Video")
                        capturedMedia=await transaction.GetSnapshotAsync(FirebaseSharingService.UploadRecords(_firestoreDb).Document(reportedMessageId));
                }

                var pairId = FirebaseMatchHistoryService.GeneratePairId(
                    latestRoom.User1Id,
                    latestRoom.User2Id
                );

                var historyReference = _firestoreDb
                    .Collection("matchHistory")
                    .Document(pairId);

                var historySnapshot = await transaction
                    .GetSnapshotAsync(historyReference);


                var session1Reference = _firestoreDb
                    .Collection("matchSessions")
                    .Document(latestRoom.User1Id);

                var session2Reference = _firestoreDb
                    .Collection("matchSessions")
                    .Document(latestRoom.User2Id);

                var session1Snapshot = await transaction
                    .GetSnapshotAsync(session1Reference);

                var session2Snapshot = await transaction
                    .GetSnapshotAsync(session2Reference);


                transaction.Create(reportReference, report);
                if(capturedMedia?.Exists==true)transaction.Update(capturedMedia.Reference,"EvidenceHeld",true);

                if (!historySnapshot.Exists)
                {
                    var users = new[]
                    {
                    latestRoom.User1Id,
                    latestRoom.User2Id
                };

                    Array.Sort(users, StringComparer.Ordinal);

                    transaction.Create(
                        historyReference,
                        new FirebaseMatchHistory
                        {
                            PairId = pairId,
                            User1Id = users[0],
                            User2Id = users[1],
                            RoomId = roomId,
                            CreatedAt = Timestamp.FromDateTime(DateTime.UtcNow)
                        }
                    );
                }



                for (int i = 0; i < capturedMessages.Count; i++)
                {
                    var message = capturedMessages[i];
                    var messageId = evidenceDocuments[i].Id;

                    var evidenceReference = reportReference
                        .Collection("evidence")
                        .Document(messageId);

                    transaction.Create(
                        evidenceReference,
                        new Dictionary<string, object>
                        {
                            ["MessageId"] = messageId,
                            ["Kind"] = message.Kind,
                            ["MediaReference"] = capturedMedia?.Id == messageId && !message.Recalled ? messageId : "",
                            ["SenderId"] = message.SenderId,
                            ["Content"] = message.Recalled ? "" : message.Content,
                            ["MessageVersion"] = message.Version,
                            ["Recalled"] = message.Recalled,
                            ["EditedAt"] = message.EditedAt.HasValue ? message.EditedAt.Value : (object)null!,
                            ["RecalledAt"] = message.RecalledAt.HasValue ? message.RecalledAt.Value : (object)null!,
                            ["CreatedAt"] = message.CreatedAt
                        });
                }


                var now = Timestamp.FromDateTime(DateTime.UtcNow);


                bool cleanupPending =
                    latestRoom.TemporaryStartedAt.HasValue &&
                    !latestRoom.BecamePersistentAt.HasValue;

                transaction.Update(
                    roomReference,
                    new Dictionary<string, object>
                    {
                        ["Status"] = "Closed",
                        ["ClosedAt"] = now,
                        ["UpdatedAt"] = now,
                        ["CleanupPending"] = cleanupPending
                    });


                if (session1Snapshot.Exists)
                {
                    var session1 = session1Snapshot
                        .ConvertTo<FirebaseMatchSession>();

                    if (session1.RoomId == roomId &&
                        session1.Status == "Temporary")
                    {
                        transaction.Delete(session1Reference);
                    }
                }

                if (session2Snapshot.Exists)
                {
                    var session2 = session2Snapshot
                        .ConvertTo<FirebaseMatchSession>();

                    if (session2.RoomId == roomId &&
                        session2.Status == "Temporary")
                    {
                        transaction.Delete(session2Reference);
                    }
                }

            });


            return reportReference.Id;
        }
    }
}
