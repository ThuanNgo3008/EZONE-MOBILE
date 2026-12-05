using Google.Cloud.Firestore;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Net.Http.Json;

namespace WebChatEIU.Services;

public sealed record TextModerationPrediction(string Model, string Revision, Dictionary<string, double> Scores, bool Truncated);
public interface ITextModerationInference
{
    Task<TextModerationPrediction> EvaluateAsync(string text, CancellationToken cancellation);
}
public sealed class ModerationRejectedException(string code, string? caseId = null) : Exception("Message not accepted.")
{
    public string Code { get; } = code;
    public string? CaseId { get; } = caseId;
}
public sealed class LocalTextModerationInference : ITextModerationInference
{
    public const string Model = "Horizon-Labs/multilingual-toxicity-small";
    public const string Revision = "a3c77222591af24ff81425c84146741c869f7835";
    public static readonly string[] Labels = ["toxicity", "severe_toxicity", "obscene", "threat", "insult", "identity_attack", "sexual_explicit"];
    public async Task<TextModerationPrediction> EvaluateAsync(string text, CancellationToken cancellation)
    {
        try
        {
            using var client = new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
                { Timeout = TimeSpan.FromSeconds(10) };
            using var body = new StringContent(JsonSerializer.Serialize(new { text }), Encoding.UTF8, "application/json");
            using var response = await client.PostAsync("http://127.0.0.1:5056/classify", body, cancellation);
            if (!response.IsSuccessStatusCode) throw new ModerationRejectedException("moderation_unavailable");
            var prediction = await response.Content.ReadFromJsonAsync<TextModerationPrediction>(cancellationToken: cancellation);
            if (prediction is null || prediction.Model != Model || prediction.Revision != Revision ||
                prediction.Scores is null || prediction.Scores.Count != Labels.Length ||
                Labels.Any(x => !prediction.Scores.TryGetValue(x, out var score) || !double.IsFinite(score) || score is < 0 or > 1))
                throw new ModerationRejectedException("moderation_unavailable");
            return prediction;
        }
        catch (Exception error) when (error is HttpRequestException or OperationCanceledException or JsonException)
        { throw new ModerationRejectedException("moderation_unavailable"); }
    }
}

/// <summary>Inference is a review signal. Only an explicit review confirms a violation.</summary>
public sealed class FirebaseTextModerationService(FirestoreDb database, IConfiguration configuration, ITextModerationInference inference)
{
    public bool Enabled => configuration["Moderation:Enabled"] == "true";
    internal static bool IsDirectedVietnameseAbuse(string text)
    {
        // Match a standalone attack addressed to someone, including a short code-switched
        // suffix. A quoted phrase, discussion of a phrase or generic profanity is left to AI.
        var normalized = text.Normalize(NormalizationForm.FormC);
        return System.Text.RegularExpressions.Regex.IsMatch(normalized,
            @"\A\s*(?:đụ|địt)\s+m[áẹ]\s+mày(?:\s*,?\s+(?:idiot|asshole))?\s*[.!?]*\s*\z",
            System.Text.RegularExpressions.RegexOptions.IgnoreCase |
            System.Text.RegularExpressions.RegexOptions.CultureInvariant |
            System.Text.RegularExpressions.RegexOptions.NonBacktracking);
    }
    public static bool RequiresReview(TextModerationPrediction prediction, double threshold = .8)
    {
        if (prediction.Truncated) throw new ModerationRejectedException("moderation_length");
        if (prediction.Model != LocalTextModerationInference.Model || prediction.Revision != LocalTextModerationInference.Revision ||
            prediction.Scores is null || prediction.Scores.Count != LocalTextModerationInference.Labels.Length ||
            LocalTextModerationInference.Labels.Any(x => !prediction.Scores.TryGetValue(x, out var score) || !double.IsFinite(score) || score is < 0 or > 1) ||
            !double.IsFinite(threshold) || threshold is < .5 or > 1)
            throw new ModerationRejectedException("moderation_unavailable");
        return LocalTextModerationInference.Labels.Any(x => prediction.Scores[x] >= threshold);
    }
    private DocumentReference State(string uid) => database.Collection("moderationStates").Document(uid);
    private static T Value<T>(DocumentSnapshot document, string field, T fallback) =>
        document.Exists && document.ContainsField(field) ? document.GetValue<T>(field) : fallback;
    internal static Timestamp? RestrictionPart(DocumentSnapshot state, string part) =>
        state.Exists && state.ContainsField(part + "Until") ? state.GetValue<Timestamp?>(part + "Until") :
        (Value(state, "RestrictionBasis", "RepeatedConfirmed") == (part == "Protective" ? "ProtectiveAdmin" : "RepeatedConfirmed")
            ? Value<Timestamp?>(state, "RestrictedUntil", null) : null);
    internal static Timestamp? Later(Timestamp? a, Timestamp? b) =>
        !a.HasValue ? b : !b.HasValue || a.Value.CompareTo(b.Value) >= 0 ? a : b;
    public static string CaseKey(string uid, string roomId, string text) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(uid + "\0" + roomId + "\0" + text.Trim()))).ToLowerInvariant();
    public async Task CheckRestrictionAsync(Transaction transaction, string uid)
    {
        var state = await transaction.GetSnapshotAsync(State(uid));
        var until = Value<Timestamp?>(state, "RestrictedUntil", null);
        if (until.HasValue && until.Value.ToDateTime() > DateTime.UtcNow)
            throw new ModerationRejectedException("chat_restricted");
    }
    public async Task EvaluateAsync(string roomId, string uid, string text, CancellationToken cancellation, string? editedMessageId = null, long? expectedMessageVersion = null)
    {
        var roomRef = database.Collection("chatRooms").Document(roomId);
        // Membership is established before private content reaches inference or cases.
        var room = await roomRef.GetSnapshotAsync(cancellation);
        AuthorizeRoom(room, uid);
        await database.RunTransactionAsync(async transaction => { await CheckRestrictionAsync(transaction, uid); return true; }, cancellationToken: cancellation);
        var caseRef = database.Collection("moderationCases").Document(CaseKey(uid, roomId, text));
        var existing = await caseRef.GetSnapshotAsync(cancellation);
        if (existing.Exists)
        {
            var status = existing.GetValue<string>("Status");
            if (status == "Dismissed") return; // Human false-positive correction wins over prediction.
            throw new ModerationRejectedException(status == "Confirmed" ? "moderation_blocked" : "moderation_review", caseRef.Id);
        }
        if (!Enabled) return; // Disabling inference never erases existing review decisions.
        var prediction = await inference.EvaluateAsync(text, cancellation);
        var threshold = double.TryParse(configuration["Moderation:ReviewThreshold"], System.Globalization.NumberStyles.Float,
            System.Globalization.CultureInfo.InvariantCulture, out var configured) && configured is >= .5 and <= 1 ? configured : .8;
        var modelReview = RequiresReview(prediction, threshold);
        var directedAbuse = IsDirectedVietnameseAbuse(text);
        if (!modelReview && !directedAbuse) return;
        var statusAfter = await database.RunTransactionAsync(async transaction =>
        {
            var currentRoom = await transaction.GetSnapshotAsync(roomRef);
            AuthorizeRoom(currentRoom, uid);
            await CheckRestrictionAsync(transaction, uid);
            var current = await transaction.GetSnapshotAsync(caseRef);
            if (current.Exists) return current.GetValue<string>("Status");
            transaction.Create(caseRef, new Dictionary<string, object> {
                ["UserId"]=uid, ["RoomId"]=roomId, ["Content"]=text.Trim(), ["Status"]="PendingReview",
                ["Model"]=prediction.Model, ["Revision"]=prediction.Revision, ["Scores"]=prediction.Scores,
                ["DirectedVietnameseAbuse"]=directedAbuse,
                ["SubmissionKind"]=editedMessageId is null ? "SendAttempt" : "EditAttempt", ["ContentNotDelivered"]=true,
                ["MessageId"]=editedMessageId is null ? (object)null! : editedMessageId,
                ["AttemptedMessageVersion"]=expectedMessageVersion.HasValue ? expectedMessageVersion.Value : (object)null!,
                ["CreatedAt"]=Timestamp.GetCurrentTimestamp(), ["ReviewThreshold"]=threshold, ["Policy"]="local-review-v1" });
            transaction.Set(State(uid), new Dictionary<string, object> { ["LatestCaseId"]=caseRef.Id }, SetOptions.MergeAll);
            return "PendingReview";
        }, cancellationToken: cancellation);
        if (statusAfter != "Dismissed") throw new ModerationRejectedException(statusAfter == "Confirmed" ? "moderation_blocked" : "moderation_review", caseRef.Id);
    }
    private static void AuthorizeRoom(DocumentSnapshot snapshot, string uid)
    {
        if (!snapshot.Exists) throw new InvalidOperationException("Room not found.");
        var room = snapshot.ConvertTo<WebChatEIU.Models.Firestore.FirebaseChatRoom>();
        if (room.User1Id != uid && room.User2Id != uid) throw new UnauthorizedAccessException();
        if (room.Status != "Active" && !(room.Status == "Temporary" && room.TemporaryStartedAt.HasValue &&
            room.TemporaryEndsAt.HasValue && room.TemporaryStartedAt.Value.ToDateTime() <= DateTime.UtcNow && room.TemporaryEndsAt.Value.ToDateTime() > DateTime.UtcNow))
            throw new InvalidOperationException("Room is not accepting messages.");
    }
    private void AssertLocalReview()
    {
        // No production administrative authority is invented by this MVP.
        var host = Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST");
        if (configuration["Moderation:AllowLocalReviews"] != "true" || database.ProjectId != "demo-ezone-regression" ||
            host != "127.0.0.1:8085") throw new UnauthorizedAccessException("Local review only.");
    }
    public async Task ReviewAsync(string caseId, string reviewerId, bool confirm, CancellationToken cancellation = default)
    {
        AssertLocalReview();
        await ReviewCoreAsync(caseId, reviewerId, confirm, "CommunityGuidelines", cancellation);
    }
    internal Task ReviewAsAdminAsync(string caseId, string reviewerId, bool confirm, string category, CancellationToken cancellation, long? correctionVersion = null) =>
        ReviewCoreAsync(caseId,reviewerId,confirm,category,cancellation,correctionVersion);
    private async Task ReviewCoreAsync(string caseId, string reviewerId, bool confirm, string category, CancellationToken cancellation, long? correctionVersion = null)
    {
        if (!FirebaseAdminModerationService.Categories.Contains(category)) throw new ArgumentException("Invalid category.");
        if (string.IsNullOrWhiteSpace(reviewerId) || reviewerId.Length > 100 || string.IsNullOrEmpty(caseId) || caseId.Length != 64 || !caseId.All(Uri.IsHexDigit)) throw new ArgumentException("Invalid review.");
        var caseRef = database.Collection("moderationCases").Document(caseId);
        await database.RunTransactionAsync(async transaction =>
        {
            var item = await transaction.GetSnapshotAsync(caseRef);
            if (!item.Exists) throw new InvalidOperationException("Case unavailable.");
            if (item.GetValue<string>("Status") != "PendingReview") return false; // Idempotent, no repeated penalty.
            if(confirm && item.ContainsField("CorrectionMessageVersion") &&
                correctionVersion != Value(item,"CorrectionContextVersion",item.GetValue<long>("CorrectionMessageVersion")))
                throw new InvalidOperationException("Review current correction context before confirmation.");
            var stateRef = State(item.GetValue<string>("UserId"));
            var state = await transaction.GetSnapshotAsync(stateRef);
            var now = Timestamp.GetCurrentTimestamp();
            transaction.Update(caseRef, new Dictionary<string, object> { ["Status"]=confirm ? "Confirmed" : "Dismissed", ["ReviewerId"]=reviewerId, ["ReviewedAt"]=now, ["ConfirmedCategory"]=category });
            if (confirm)
            {
                var count = Value(state, "ConfirmedCount", 0L) + 1;
                var minutes = int.TryParse(configuration["Moderation:RestrictionMinutes"], out var configured) && configured is >= 1 and <= 60 ? configured : 15;
                var repeatedUntil=RestrictionPart(state,"Repeated");
                var protectiveUntil=RestrictionPart(state,"Protective");
                var proposed=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(minutes));
                if(count>=2) repeatedUntil=Later(repeatedUntil,proposed);
                var until=Later(repeatedUntil,protectiveUntil);
                transaction.Set(stateRef, new Dictionary<string, object> { ["ConfirmedCount"]=count, ["LatestCaseId"]=caseId,
                    ["RestrictedUntil"]=until.HasValue?until.Value:(object)null!, ["UpdatedAt"]=now, ["PolicyCategory"]=category,
                    ["RepeatedUntil"]=repeatedUntil.HasValue?repeatedUntil.Value:(object)null!,
                    ["ProtectiveUntil"]=protectiveUntil.HasValue?protectiveUntil.Value:(object)null!,
                    ["ProtectiveCaseId"]=Value(state,"ProtectiveCaseId",Value(state,"RestrictionCaseId","")),
                    ["RestrictionBasis"]=count>=2?"RepeatedConfirmed":Value(state,"RestrictionBasis","RepeatedConfirmed"),
                    ["RestrictionCaseId"]=count>=2?caseId:Value(state,"RestrictionCaseId",caseId) }, SetOptions.MergeAll);
            }
            transaction.Create(database.Collection("moderationAudit").Document(), new Dictionary<string, object> {
                ["CaseId"]=caseId, ["ReviewerId"]=reviewerId, ["Decision"]=confirm ? "Confirmed" : "Dismissed", ["At"]=now, ["Policy"]="local-review-v1", ["CorrectionVersionConsidered"]=correctionVersion.HasValue?correctionVersion.Value:(object)null! });
            return true;
        }, cancellationToken: cancellation);
    }
    public async Task<object> StatusAsync(string uid, CancellationToken cancellation)
    {
        var state = await State(uid).GetSnapshotAsync(cancellation);
        var until = Value<Timestamp?>(state, "RestrictedUntil", null)?.ToDateTime();
        var latest = Value<string?>(state,"LatestCaseId",null);
        var item = latest is null ? null : await database.Collection("moderationCases").Document(latest).GetSnapshotAsync(cancellation);
        var profile = await database.Collection("users").Document(uid).GetSnapshotAsync(cancellation);
        var banned = Value(profile, "IsBanned", false);
        var hasAccountCase = banned || profile.Exists && profile.ContainsField("BanDecisionId");
        var accountAppeal = hasAccountCase ? await database.Collection("accountAppeals")
            .Document(CaseKey(uid, "AccountAppeal", Value(profile, "BanDecisionId", "legacy")))
            .GetSnapshotAsync(cancellation) : null;
        return new { confirmedCount=Value(state,"ConfirmedCount",0L), restrictedUntil=until,
            chatRestricted=until > DateTime.UtcNow, latestCaseId=latest, restrictionScope="ChatOnly",
            caseStatus=item is null ? null : Value<string?>(item,"Status",null), appealStatus=item is null ? null : Value<string?>(item,"AppealStatus",null),
            policyCategory=Value(state,"PolicyCategory","CommunityGuidelines"), accountBanned=banned,
            accountAppealStatus=accountAppeal is null ? null : Value<string?>(accountAppeal,"Status",null) };
    }
    public sealed record AppealHistoryItem(string Reference, string Kind, string Status, DateTime SubmittedAt);

    public async Task<IReadOnlyList<AppealHistoryItem>> AppealHistoryAsync(string uid, CancellationToken cancellation)
    {
        const int limit = 20;
        Task<QuerySnapshot> Read(string collection, string statusField, string timeField) =>
            database.Collection(collection).WhereEqualTo("UserId", uid).OrderByDescending(timeField)
                .Limit(limit).Select(statusField, timeField).GetSnapshotAsync(cancellation);
        var records = await Task.WhenAll(Read("moderationCases", "AppealStatus", "AppealedAt"),
            Read("accountAppeals", "Status", "CreatedAt"));
        IEnumerable<AppealHistoryItem> Project(QuerySnapshot items, string kind, string statusField, string timeField) =>
            items.Documents.Where(doc => Value(doc, statusField, "") is "Pending" or "Approved" or "Denied")
                .Select(doc => new AppealHistoryItem(doc.Id, kind, doc.GetValue<string>(statusField),
                    doc.GetValue<Timestamp>(timeField).ToDateTime()));
        return Project(records[0], "Chat", "AppealStatus", "AppealedAt")
            .Concat(Project(records[1], "Account", "Status", "CreatedAt"))
            .OrderByDescending(item => item.SubmittedAt).ThenBy(item => item.Reference, StringComparer.Ordinal)
            .Take(limit).ToArray();
    }

    public async Task<string> AccountAppealAsync(string uid, string reason, CancellationToken cancellation)
    {
        if (string.IsNullOrWhiteSpace(reason) || reason.Length>1000) throw new ArgumentException("Invalid appeal.");
        return await database.RunTransactionAsync(async transaction => {
            var user=await transaction.GetSnapshotAsync(database.Collection("users").Document(uid));
            var banId=Value(user,"BanDecisionId","legacy");
            var reference=database.Collection("accountAppeals").Document(CaseKey(uid,"AccountAppeal",banId));
            var existing=await transaction.GetSnapshotAsync(reference);
            if (!Value(user,"IsBanned",false)) throw new InvalidOperationException("Account is not banned.");
            if (existing.Exists) return existing.GetValue<string>("Status");
            transaction.Create(reference,new Dictionary<string,object>{["UserId"]=uid,["BanDecisionId"]=banId,["Reason"]=reason.Trim(),["Status"]="Pending",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
            return "Pending";
        }, cancellationToken:cancellation);
    }
    public async Task<object> CaseStatusAsync(string uid, string caseId, CancellationToken cancellation)
    {
        if (caseId.Length != 64 || !caseId.All(Uri.IsHexDigit)) throw new ArgumentException("Invalid case.");
        var item = await database.Collection("moderationCases").Document(caseId).GetSnapshotAsync(cancellation);
        if (!item.Exists || item.GetValue<string>("UserId") != uid) throw new UnauthorizedAccessException();
        return new { caseId, status=item.GetValue<string>("Status"), appealStatus=Value<string?>(item,"AppealStatus",null) };
    }
    public async Task<string> AppealAsync(string uid, string caseId, string reason, CancellationToken cancellation)
    {
        if (caseId.Length != 64 || !caseId.All(Uri.IsHexDigit) || string.IsNullOrWhiteSpace(reason) || reason.Length > 1000) throw new ArgumentException("Invalid appeal.");
        var reference = database.Collection("moderationCases").Document(caseId);
        return await database.RunTransactionAsync(async transaction =>
        {
            var item = await transaction.GetSnapshotAsync(reference);
            if (!item.Exists || item.GetValue<string>("UserId") != uid) throw new UnauthorizedAccessException();
            if (item.GetValue<string>("Status") == "Dismissed") throw new InvalidOperationException("Case dismissed.");
            if (item.ContainsField("AppealStatus")) return item.GetValue<string>("AppealStatus");
            transaction.Update(reference, new Dictionary<string, object> {
                ["AppealStatus"]="Pending", ["AppealReason"]=reason.Trim(), ["AppealedAt"]=Timestamp.GetCurrentTimestamp() });
            return "Pending";
        }, cancellationToken: cancellation);
    }
}
