using System.Net.Http.Json;
using Google.Cloud.Firestore;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services;

public sealed record SmartMatchPreferences(string Purpose, string[] Interests)
{
    public SmartMatchPreferences Validate()
    {
        if (string.IsNullOrWhiteSpace(Purpose) || Purpose.Trim().Length > 160 || Interests is null ||
            Interests.Length is < 1 or > 10 || Interests.Any(x => string.IsNullOrWhiteSpace(x) || x.Trim().Length > 60))
            throw new ArgumentException("Provide a purpose and 1–10 interests.");
        return new(Purpose.Trim(), Interests.Select(x => x.Trim()).Distinct(StringComparer.OrdinalIgnoreCase).ToArray());
    }
}
public sealed record SmartSemanticScore(double Purpose, double Interests);
public sealed record SmartInferenceResult(string Model, string Revision, SmartSemanticScore[] Scores);
public sealed class SmartInferenceUnavailableException : Exception { }
public interface ISmartMatchInference
{
    Task EnsureReadyAsync(CancellationToken cancellation);
    Task<SmartSemanticScore[]> RankAsync(IReadOnlyList<SmartMatchPreferences> preferences, CancellationToken cancellation);
}
public sealed class LocalSmartMatchInference(IConfiguration configuration, Func<HttpClient>? clientFactory = null) : ISmartMatchInference
{
    public const string Model = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2";
    public const string Revision = "e8f8c211226b894fcb81acc59f3b34ba3efd5f42";
    // Fixed loopback destination. No arbitrary provider URLs or cloud credentials.
    private HttpClient CreateClient() => clientFactory?.Invoke() ?? new HttpClient(new HttpClientHandler { UseProxy = false, AllowAutoRedirect = false })
        { BaseAddress = new Uri("http://127.0.0.1:5055"), Timeout = TimeSpan.FromSeconds(10) };
    private void CheckEnabled()
    {
        if (configuration["SmartMatching:Enabled"] != "true") throw new SmartInferenceUnavailableException();
    }
    public async Task EnsureReadyAsync(CancellationToken cancellation)
    {
        CheckEnabled();
        try
        {
            using var client = CreateClient();
            using var response = await client.GetAsync("/health", cancellation);
            if (!response.IsSuccessStatusCode) throw new SmartInferenceUnavailableException();
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException) { throw new SmartInferenceUnavailableException(); }
    }
    public async Task<SmartSemanticScore[]> RankAsync(IReadOnlyList<SmartMatchPreferences> preferences, CancellationToken cancellation)
    {
        CheckEnabled();
        try
        {
            using var client = CreateClient();
            // The bounded local worker requires Content-Length. JsonContent can use
            // chunked transfer, which its stdlib HTTP handler intentionally rejects.
            using var content = new StringContent(System.Text.Json.JsonSerializer.Serialize(new { preferences },
                new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web)),
                System.Text.Encoding.UTF8, "application/json");
            using var response = await client.PostAsync("/rank", content, cancellation);
            if (!response.IsSuccessStatusCode) throw new SmartInferenceUnavailableException();
            var result = await response.Content.ReadFromJsonAsync<SmartInferenceResult>(cancellationToken: cancellation);
            if (result is null || result.Model != Model || result.Revision != Revision ||
                result.Scores is null || result.Scores.Length != preferences.Count - 1 ||
                result.Scores.Any(x => x is null || !double.IsFinite(x.Purpose) || !double.IsFinite(x.Interests) ||
                   Math.Abs(x.Purpose) > 1.001 || Math.Abs(x.Interests) > 1.001)) throw new SmartInferenceUnavailableException();
            return result.Scores;
        }
        catch (Exception ex) when (ex is HttpRequestException or OperationCanceledException or System.Text.Json.JsonException)
        { throw new SmartInferenceUnavailableException(); }
    }
}

public sealed class FirebaseSmartMatchService(FirestoreDb database, FirebaseRandomMatchQueueService queue,
    ISmartMatchInference inference, FirebaseMatchEligibilityService? eligibility = null)
{
    // Explicit provisional retrieval policy, not a learned probability or AffinityScore.
    public static bool Suitable(SmartSemanticScore score) =>
        double.IsFinite(score.Purpose) && double.IsFinite(score.Interests) &&
        score.Purpose <= 1.001 && score.Interests <= 1.001 &&
        score.Purpose >= .4 && score.Interests >= .4 && (score.Purpose + score.Interests) / 2 >= .5;

    public async Task<(string Status, string? ReservationId)> FindAsync(string uid, SmartMatchPreferences? input,
        bool join, CancellationToken cancellation = default)
    {
        SmartMatchPreferences? preferences = join ? input?.Validate() ?? throw new ArgumentException("Preferences required.") : null;
        if(join)await database.RunTransactionAsync(async tx=>{
            if(await FirebaseAccessPolicy.RestrictedAsync(tx,database,uid))throw new ModerationRejectedException("chat_restricted");return true;
        },cancellationToken:cancellation);
        if (join) await inference.EnsureReadyAsync(cancellation); // fail before queue mutation when unavailable
        (string Status, string? ReservationId) state;
        string? ownerTicket;
        if (join)
        {
            var receipt = await queue.JoinSmartQueueAsync(uid, preferences!);
            state = (receipt.Status, receipt.ReservationId);
            ownerTicket = receipt.Ticket;
        }
        else
        {
            var before = await database.Collection("randomMatchQueue").Document(uid).GetSnapshotAsync(cancellation);
            if (!before.Exists) return ("NotSearching", null);
            ownerTicket = before.ConvertTo<FirebaseRandomMatchQueueEntry>().Ticket;
            var heartbeat = await queue.HeartbeatCoreAsync(uid, "Smart");
            if (heartbeat.Ticket != ownerTicket) return ("NotSearching", null);
            state = (heartbeat.Status, heartbeat.ReservationId);
        }
        if (state.Status != "Waiting") return state;
        var own = await database.Collection("randomMatchQueue").Document(uid).GetSnapshotAsync(cancellation);
        if (!own.Exists) return ("NotSearching", null);
        var self = own.ConvertTo<FirebaseRandomMatchQueueEntry>();
        if (self.Ticket != ownerTicket) return ("NotSearching", null);
        if (self.MatchMode != "Smart") return ("NotSearching", null);
        if (self.Status != "Waiting") return CurrentSearch(self);
        if (!join) await inference.EnsureReadyAsync(cancellation);
        var searchQueue = database.Collection("randomMatchQueue");
        IReadOnlyList<DocumentSnapshot> documents;
        if (eligibility?.IsCloudDemo == true)
        {
            var peer = await eligibility.FindDemoPeerAsync(uid, cancellation);
            documents = peer is null ? [] : [await searchQueue.Document(peer).GetSnapshotAsync(cancellation)];
        }
        else
        {
            var snapshot = await searchQueue.WhereEqualTo("Status", "Waiting")
                .WhereEqualTo("MatchMode", "Smart").OrderBy(FieldPath.DocumentId).Limit(25).GetSnapshotAsync(cancellation);
            documents = snapshot.Documents;
        }
        var candidates = documents.Where(x => x.Exists && x.Id != uid).Select(x => x.ConvertTo<FirebaseRandomMatchQueueEntry>())
            .Where(x => x is { Status: "Waiting", MatchMode: "Smart" } &&
                DateTime.UtcNow - x.LastSeenAt.ToDateTime() <= TimeSpan.FromSeconds(60)).Take(24).ToArray();
        if (candidates.Length == 0) return await ObserveAsync(uid, ownerTicket, cancellation);
        var batch = new List<SmartMatchPreferences> { new(self.SmartPurpose!, self.SmartInterests.ToArray()) };
        batch.AddRange(candidates.Select(x => new SmartMatchPreferences(x.SmartPurpose!, x.SmartInterests.ToArray())));
        var scores = await inference.RankAsync(batch, cancellation); // always outside Firestore transactions
        foreach (var index in Enumerable.Range(0, candidates.Length).Where(i => Suitable(scores[i]))
            .OrderByDescending(i => (scores[i].Purpose + scores[i].Interests) / 2).ThenBy(i => candidates[i].UserId, StringComparer.Ordinal))
        {
            cancellation.ThrowIfCancellationRequested();
            var reservation = await queue.TryReserveSmartCandidateAsync(uid, candidates[index].UserId, self.Ticket, candidates[index].Ticket);
            if (reservation is not null) return ("Reserved", reservation);
        }
        return await ObserveAsync(uid, ownerTicket, cancellation);
    }

    private async Task<(string Status, string? ReservationId)> ObserveAsync(
        string uid, string? ticket, CancellationToken cancellation)
    {
        // Presence was renewed before scanning. Recheck ownership and a
        // concurrent reservation without another moderation read or write.
        var snapshot = await database.Collection("randomMatchQueue").Document(uid).GetSnapshotAsync(cancellation);
        if (!snapshot.Exists) return ("NotSearching", null);
        var entry = snapshot.ConvertTo<FirebaseRandomMatchQueueEntry>();
        if (entry.MatchMode != "Smart") return ("NotSearching", null);
        // A replacement search can still be Waiting. Its reservation never
        // belongs to this stale inference request.
        if (entry.Status == "Waiting") return ("Waiting", null);
        return entry.Ticket == ticket ? CurrentSearch(entry) : ("NotSearching", null);
    }

    private static (string Status, string? ReservationId) CurrentSearch(FirebaseRandomMatchQueueEntry entry) =>
        entry.Status switch
        {
            "Reserved" when !string.IsNullOrEmpty(entry.ReservationId) => ("Reserved", entry.ReservationId),
            "Waiting" => ("Waiting", null),
            _ => ("NotSearching", null)
        };
}
