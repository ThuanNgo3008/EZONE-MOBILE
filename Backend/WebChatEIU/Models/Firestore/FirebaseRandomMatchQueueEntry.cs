using Google.Cloud.Firestore;

namespace WebChatEIU.Models.Firestore
{
    [FirestoreData]
    public class FirebaseRandomMatchQueueEntry
    {
        [FirestoreDocumentId]
        public string UserId { get; set; } = string.Empty;

        [FirestoreProperty]
        public string Status { get; set; } = "Waiting";

        [FirestoreProperty]
        public string? ReservationId { get; set; }

        // Missing historical fields deserialize as Random; no data migration.
        [FirestoreProperty]
        public string MatchMode { get; set; } = "Random";
        [FirestoreProperty]
        public string Ticket { get; set; } = string.Empty;
        [FirestoreProperty]
        public string? SmartPurpose { get; set; }
        [FirestoreProperty]
        public List<string> SmartInterests { get; set; } = new();

        [FirestoreProperty]
        public Timestamp JoinedAt { get; set; }

        [FirestoreProperty]
        public Timestamp UpdatedAt { get; set; }

        [FirestoreProperty]
        public Timestamp LastSeenAt { get; set; }
    }
}
