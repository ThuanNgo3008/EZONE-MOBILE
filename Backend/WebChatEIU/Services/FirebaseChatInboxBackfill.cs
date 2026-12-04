using Google.Cloud.Firestore;

namespace WebChatEIU.Services;

internal static class FirebaseChatInboxBackfill
{
    public static async Task RunAsync(FirestoreDb database, bool apply, int limit, CancellationToken stop)
    {
        var scan = database.Collection("chatRooms").OrderBy(FieldPath.DocumentId);
        DocumentSnapshot? after = null;
        var examined = 0L;
        var missing = 0L;
        var changed = 0L;
        var invalid = 0L;
        while (examined < limit)
        {
            var page = await (after is null ? scan : scan.StartAfter(after))
                .Limit((int)Math.Min(200, limit - examined)).GetSnapshotAsync(stop);
            if (page.Count == 0) break;
            foreach (var room in page.Documents)
            {
                examined++;
                if (ExistingTime(room, "InboxAt") is not null) continue;
                missing++;
                if (ExistingTime(room, "LastMessageAt") is null && ExistingTime(room, "CreatedAt") is null)
                {
                    invalid++;
                    continue;
                }
                if (apply && await database.RunTransactionAsync(async transaction =>
                {
                    var current = await transaction.GetSnapshotAsync(room.Reference);
                    if (!current.Exists || ExistingTime(current, "InboxAt") is not null) return false;
                    var time = ExistingTime(current, "LastMessageAt") ?? ExistingTime(current, "CreatedAt");
                    if (time is null) return false;
                    transaction.Update(room.Reference, "InboxAt", time.Value);
                    return true;
                }, cancellationToken: stop)) changed++;
            }
            after = page.Documents[^1];
        }
        Console.WriteLine($"Examined: {examined}; missing InboxAt: {missing}; updated: {changed}; unresolved timestamps: {invalid}.");
        if (examined == limit) Console.WriteLine("Reached the scan cap. These results do not certify the entire collection.");
        if (invalid > 0) Environment.ExitCode = 1;
    }

    private static Timestamp? ExistingTime(DocumentSnapshot document, string name) =>
        document.TryGetValue<Timestamp?>(name, out var timestamp) ? timestamp : null;
}
