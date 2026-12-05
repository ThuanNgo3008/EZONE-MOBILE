using System.Globalization;
using Google.Cloud.Firestore;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services;

public sealed record ConversationLabel(string? Code, string? Nickname);

/// <summary>Room codes are shared. Nicknames remain private to their owner.</summary>
public sealed class FirebaseConversationLabels(FirestoreDb database)
{
    public const int NicknameLimit = 48;
    private DocumentReference ForUser(string uid) => database.Collection("chatConversationLabels").Document(uid);

    internal static bool TryNormalizeNickname(string? input, out string? nickname)
    {
        var trimmed = input?.Trim() ?? "";
        nickname = trimmed.Length == 0 ? null : trimmed;
        return trimmed.Length <= NicknameLimit &&
            !trimmed.Any(character => char.IsControl(character) ||
                char.GetUnicodeCategory(character) == UnicodeCategory.Format);
    }

    internal static string DisplayCode(long number)
    {
        const string alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
        var code = "";
        do
        {
            code = alphabet[(int)(number % alphabet.Length)] + code;
            number /= alphabet.Length;
        } while (number > 0);
        return code.PadLeft(2, alphabet[0]);
    }

    // Callers pass rooms they have already authorized. Once assigned, the code
    // comes from the normal room read and adds no Firestore reads.
    public async Task<Dictionary<string, ConversationLabel>> LoadAsync(
        string uid, IReadOnlyList<FirebaseChatRoom> rooms, CancellationToken stop)
    {
        if (rooms.Count == 0) return new(StringComparer.Ordinal);
        var nicknames = ReadNicknames(await ForUser(uid).GetSnapshotAsync(stop));
        var assigned = await EnsureRoomCodesAsync(uid, rooms, stop);
        return rooms.ToDictionary(room => room.RoomId, room => new ConversationLabel(
            room.ConversationCode ?? assigned.GetValueOrDefault(room.RoomId),
            nicknames.GetValueOrDefault(room.RoomId) as string), StringComparer.Ordinal);
    }

    public async Task<ConversationLabel> SaveAsync(string uid, FirebaseChatRoom room, string? nickname, CancellationToken stop)
    {
        var assigned = await EnsureRoomCodesAsync(uid, [room], stop);
        var code = room.ConversationCode ?? assigned.GetValueOrDefault(room.RoomId);
        var reference = ForUser(uid);
        await database.RunTransactionAsync(async transaction =>
        {
            var nicknames = ReadNicknames(await transaction.GetSnapshotAsync(reference));
            if (Equals(nicknames.GetValueOrDefault(room.RoomId), nickname)) return;
            if (nickname is null) nicknames.Remove(room.RoomId);
            else nicknames[room.RoomId] = nickname;
            // Replace only this map, so removing a nickname actually deletes the key.
            transaction.Set(reference, new Dictionary<string, object> { ["Nicknames"] = nicknames },
                SetOptions.MergeFields("Nicknames"));
        }, cancellationToken: stop);
        return new ConversationLabel(code, nickname);
    }

    private static Dictionary<string, object> ReadNicknames(DocumentSnapshot doc) =>
        doc.TryGetValue<Dictionary<string, object>>("Nicknames", out var value) ? value : new(StringComparer.Ordinal);

    private async Task<Dictionary<string, string>> EnsureRoomCodesAsync(
        string uid, IReadOnlyList<FirebaseChatRoom> rooms, CancellationToken stop)
    {
        var missing = rooms.Where(room => room.ConversationCode is null)
            .Select(room => database.Collection("chatRooms").Document(room.RoomId)).ToArray();
        if (missing.Length == 0) return new(StringComparer.Ordinal);

        var sequence = database.Collection("chatConversationCodeState").Document("sequence");
        return await database.RunTransactionAsync(async transaction =>
        {
            var snapshots = await transaction.GetAllSnapshotsAsync(missing, stop);
            var assigned = new Dictionary<string, string>(StringComparer.Ordinal);
            var needsCode = new List<DocumentReference>();
            foreach (var snapshot in snapshots)
            {
                if (!snapshot.Exists ||
                    (snapshot.GetValue<string>("User1Id") != uid && snapshot.GetValue<string>("User2Id") != uid))
                    continue;
                if (snapshot.TryGetValue<string>("ConversationCode", out var code) && code is not null)
                    assigned.Add(snapshot.Id, code);
                else
                    needsCode.Add(snapshot.Reference);
            }
            if (needsCode.Count == 0) return assigned;

            // The same transaction advances the allocator and stores each code.
            // It never reads or rewrites the old per-user counters or room dates.
            var counter = await transaction.GetSnapshotAsync(sequence, stop);
            var next = counter.TryGetValue<long>("NextCode", out var value) ? value : 0;
            foreach (var room in needsCode)
            {
                var code = DisplayCode(next);
                next = checked(next + 1);
                transaction.Update(room, "ConversationCode", code);
                assigned.Add(room.Id, code);
            }
            transaction.Set(sequence, new Dictionary<string, object> { ["NextCode"] = next });
            return assigned;
        }, cancellationToken: stop);
    }
}
