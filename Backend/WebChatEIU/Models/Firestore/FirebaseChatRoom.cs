using Google.Cloud.Firestore;

namespace WebChatEIU.Models.Firestore
{
    [FirestoreData]
    public class FirebaseChatRoom
    {
        [FirestoreDocumentId]
        public string RoomId { get; set; } = string.Empty;

        [FirestoreProperty]
        public string? ConversationCode { get; set; }

        [FirestoreProperty]
        public string User1Id { get; set; } = string.Empty;

        [FirestoreProperty]
        public string User2Id { get; set; } = string.Empty;

        [FirestoreProperty]
        public string Status { get; set; } = "Active";

        [FirestoreProperty]
        public string User1Nickname { get; set; } = string.Empty;

        [FirestoreProperty]
        public string User2Nickname { get; set; } = string.Empty;

        [FirestoreProperty]
        public int AffinityScore { get; set; }

        [FirestoreProperty]
        public string MatchMode { get; set; } = "Random";

        [FirestoreProperty]
        public string? Purpose { get; set; }

        // Historical room fields retained for existing documents; new rooms have no timers.
        [FirestoreProperty]
        public Timestamp? TemporaryStartedAt { get; set; }

        [FirestoreProperty]
        public Timestamp? TemporaryEndsAt { get; set; }

        // Historical continuation deadline (not scheduled or written by the new flow).
        [FirestoreProperty]
        public Timestamp? DecisionEndsAt { get; set; }

        // Mutual Identity Reveal
        [FirestoreProperty]
        public bool IsRevealed { get; set; } = false;

        [FirestoreProperty]
        public Timestamp? BecamePersistentAt { get; set; }

        [FirestoreProperty]
        public Timestamp? RevealedAt { get; set; }

        // Room Closure
        [FirestoreProperty]
        public Timestamp? ClosedAt { get; set; }

        [FirestoreProperty]
        public bool CleanupPending { get; set; } = false;

        [FirestoreProperty]
        public Timestamp CreatedAt { get; set; } =
            Timestamp.FromDateTime(DateTime.UtcNow);

        [FirestoreProperty]
        public Timestamp UpdatedAt { get; set; } =
            Timestamp.FromDateTime(DateTime.UtcNow);

        // Conversation summary - only for authorized room members.
        [FirestoreProperty]
        public Timestamp? InboxAt { get; set; }

        [FirestoreProperty]
        public string? LastMessageText { get; set; }

        [FirestoreProperty]
        public Timestamp? LastMessageAt { get; set; }

        [FirestoreProperty]
        public string? LastMessageId { get; set; }

        [FirestoreProperty]
        public bool LastMessageRecalled { get; set; } = false;

        [FirestoreProperty]
        public string? LastMessageSenderRole { get; set; }

        // Persistent unread counters, maintained by Firestore transactions.
        [FirestoreProperty]
        public long User1UnreadCount { get; set; } = 0;

        [FirestoreProperty]
        public long User2UnreadCount { get; set; } = 0;
    }
}
