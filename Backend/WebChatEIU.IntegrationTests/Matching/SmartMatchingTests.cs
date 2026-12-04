using FirebaseAdmin.Auth;
using Google.Cloud.Firestore;
using System.Text.Json;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.Models.Firestore;
using WebChatEIU.Services;

namespace WebChatEIU.IntegrationTests.Matching;

[Collection("Auth workflows")]
public sealed class SmartMatchingTests
{
    private static readonly SmartMatchPreferences Preferences = new("Discuss music", ["music", "guitar"]);
    // Explicit test double: these scores are NOT model-inference evidence.
    private sealed class FakeInference : ISmartMatchInference
    {
        public bool Available = true;
        public SmartSemanticScore Score = new(.9, .9);
        public Func<Task>? DuringRank;
        public IReadOnlyList<SmartMatchPreferences>? Batch;
        public Task EnsureReadyAsync(CancellationToken cancellation) => Available ? Task.CompletedTask : Task.FromException(new SmartInferenceUnavailableException());
        public async Task<SmartSemanticScore[]> RankAsync(IReadOnlyList<SmartMatchPreferences> preferences, CancellationToken cancellation)
        {
            Batch = preferences;
            if (DuringRank is not null) await DuringRank();
            return Enumerable.Repeat(Score, preferences.Count - 1).ToArray();
        }
    }
    private static FirebaseSmartMatchService Service(AuthWorkflowTestData data, FakeInference inference) => new(data.Database, data.Queue, inference);

    [Fact]
    public async Task SmartMutualReadyCreatesOnePersistentRoom_ReleasesSessions_PreservesImmediateRandomRematch()
    {
        await using var data = new AuthWorkflowTestData();
        var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var inference = new FakeInference(); var smart = Service(data, inference);
        Assert.Equal("Waiting", (await smart.FindAsync(a, Preferences, true)).Status);
        var found = await smart.FindAsync(b, Preferences, true);
        Assert.Equal("Reserved", found.Status);
        var reservation = (await data.Database.Collection("matchReservations").Document(found.ReservationId!).GetSnapshotAsync()).ConvertTo<FirebaseMatchReservation>();
        Assert.Equal("Smart", reservation.MatchMode);
        Assert.Equal(30, (reservation.ReadyExpiresAt.ToDateTime() - reservation.CreatedAt.ToDateTime()).TotalSeconds);
        Assert.All(inference.Batch!, input => { Assert.Equal("Discuss music", input.Purpose); Assert.Equal(new[] { "music", "guitar" }, input.Interests); });
        var ready = new FirebaseMatchReservationService(data.Database, new FirebaseMatchEligibilityService(data.Auth));
        var results = await Task.WhenAll(ready.SubmitReadyAsync(found.ReservationId!, a), ready.SubmitReadyAsync(found.ReservationId!, b));
        var matched = Assert.Single(results, x => x.Status == "Matched");
        var again = await ready.SubmitReadyAsync(found.ReservationId!, a);
        Assert.Equal(matched.RoomId, again.RoomId);
        var room = (await data.Database.Collection("chatRooms").Document(matched.RoomId!).GetSnapshotAsync()).ConvertTo<FirebaseChatRoom>();
        Assert.Equal("Active", room.Status); Assert.Equal("Smart", room.MatchMode);
        Assert.Null(room.TemporaryEndsAt); Assert.Null(room.DecisionEndsAt);
        foreach (var uid in new[] { a, b }) Assert.False((await data.Database.Collection("matchSessions").Document(uid).GetSnapshotAsync()).Exists);
        Assert.Equal("Waiting", (await data.Queue.FindMatchAsync(a)).Status);
        Assert.True((await data.Database.Collection("chatRooms").Document(room.RoomId).GetSnapshotAsync()).Exists);
        await data.Database.Collection("chatRooms").Document(room.RoomId).DeleteAsync();
    }

    [Fact]
    public async Task ReservationProjectsOnlyMembersFrozenAnimalsBeforeAndAfterReady()
    {
        await using var data = new AuthWorkflowTestData();
        var a = await data.AccountWithProfileAsync();
        var b = await data.AccountWithProfileAsync();
        var outsider = await data.AccountWithProfileAsync();
        var users = data.Database.Collection("users");
        await users.Document(a).UpdateAsync("SelectedAnonymousAnimal", "Anonymous Cat");
        await users.Document(b).UpdateAsync("SelectedAnonymousAnimal", "Anonymous Owl");
        var smart = Service(data, new());
        var searching = await smart.FindAsync(a, Preferences, true);
        var solo = JsonSerializer.SerializeToElement(await data.Queue.DescribeAsync(a, searching, default));
        Assert.Equal("Anonymous Cat", solo.GetProperty("OwnAnimal").GetString());
        Assert.Equal(JsonValueKind.Null, solo.GetProperty("PartnerAnimal").ValueKind);
        var found = await smart.FindAsync(b, Preferences, true);
        Assert.Equal("Reserved", found.Status);
        var reverse = JsonSerializer.SerializeToElement(await data.Queue.DescribeAsync(a, found, default));
        Assert.Equal("Anonymous Cat", reverse.GetProperty("OwnAnimal").GetString());
        Assert.Equal("Anonymous Owl", reverse.GetProperty("PartnerAnimal").GetString());
        var denied = JsonSerializer.SerializeToElement(await data.Queue.DescribeAsync(outsider, found, default));
        Assert.Equal(JsonValueKind.Null, denied.GetProperty("PartnerAnimal").ValueKind);
        await users.Document(a).UpdateAsync("SelectedAnonymousAnimal", "Anonymous Koala");
        var ready = new FirebaseMatchReservationService(data.Database, new FirebaseMatchEligibilityService(data.Auth));
        Assert.Equal("Waiting", (await ready.SubmitReadyAsync(found.ReservationId!, a)).Status);
        var waiting = JsonSerializer.SerializeToElement(await data.Queue.DescribeAsync(b, found, default));
        Assert.Equal("Anonymous Cat", waiting.GetProperty("PartnerAnimal").GetString());
        var result = await ready.SubmitReadyAsync(found.ReservationId!, b);
        Assert.Equal("Matched", result.Status);
        var doc = data.Database.Collection("chatRooms").Document(result.RoomId!);
        var room = (await doc.GetSnapshotAsync()).ConvertTo<FirebaseChatRoom>();
        Assert.Equal("Anonymous Cat", room.User1Id == a ? room.User1Nickname : room.User2Nickname);
        Assert.Equal("Anonymous Owl", room.User1Id == b ? room.User1Nickname : room.User2Nickname);
        await doc.DeleteAsync();
    }

    [Fact]
    public async Task RandomAndSmartQueuesCannotCrossMatchOrSilentlySwitchMode()
    {
        await using var data = new AuthWorkflowTestData();
        var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var smart = Service(data, new());
        Assert.Equal("Waiting", (await smart.FindAsync(a, Preferences, true)).Status);
        Assert.Equal("Waiting", (await data.Queue.FindMatchAsync(b)).Status);
        await Assert.ThrowsAsync<InvalidOperationException>(() => smart.FindAsync(b, Preferences, true));
        await Assert.ThrowsAsync<InvalidOperationException>(() => data.Queue.CancelWaitingAsync(a));
        Assert.Equal("Cancelled", await data.Queue.CancelWaitingAsync(b));
        Assert.Equal("Reserved", (await smart.FindAsync(b, Preferences, true)).Status);
    }

    [Fact]
    public async Task InferenceFailureBeforeJoinDoesNotCreateQueueOrSession()
    {
        await using var data = new AuthWorkflowTestData(); var a = await data.AccountWithProfileAsync();
        await Assert.ThrowsAsync<SmartInferenceUnavailableException>(() => Service(data, new() { Available = false }).FindAsync(a, Preferences, true));
        Assert.False((await data.Database.Collection("randomMatchQueue").Document(a).GetSnapshotAsync()).Exists);
        Assert.False((await data.Database.Collection("matchSessions").Document(a).GetSnapshotAsync()).Exists);
    }

    [Fact]
    public async Task NoSuitableCandidateWaitsWithoutRandomFallback()
    {
        await using var data = new AuthWorkflowTestData(); var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var smart = Service(data, new() { Score = new(.1, .1) });
        await smart.FindAsync(a, Preferences, true);
        Assert.Equal("Waiting", (await smart.FindAsync(b, Preferences, true)).Status);
        Assert.False((await data.Database.Collection("matchSessions").Document(a).GetSnapshotAsync()).Exists);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CancelAndRejoinDuringInferenceCannotReserveStaleTicket(bool cancelRequester)
    {
        await using var data = new AuthWorkflowTestData(); var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var inference = new FakeInference(); var smart = Service(data, inference);
        await smart.FindAsync(a, Preferences, true);
        var cancelled = cancelRequester ? b : a;
        inference.DuringRank = async () => { await data.Queue.CancelWaitingAsync(cancelled, "Smart"); await data.Queue.JoinQueueAsync(cancelled, Preferences); };
        Assert.Equal("Waiting", (await smart.FindAsync(b, Preferences, true)).Status);
        Assert.False((await data.Database.Collection("matchSessions").Document(a).GetSnapshotAsync()).Exists);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task CancelOrExpiryRetainsReadyPartnersSmartPreferences_WithoutCreatingRoom(bool expire)
    {
        await using var data = new AuthWorkflowTestData();
        var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var smart = Service(data, new());
        await smart.FindAsync(a, Preferences, true);
        var found = await smart.FindAsync(b, Preferences, true);
        var ready = new FirebaseMatchReservationService(data.Database, new FirebaseMatchEligibilityService(data.Auth));
        Assert.Equal("Waiting", (await ready.SubmitReadyAsync(found.ReservationId!, a)).Status);
        var owned = (await data.Database.Collection("randomMatchQueue").Document(a).GetSnapshotAsync())
            .ConvertTo<FirebaseRandomMatchQueueEntry>();
        if (expire)
        {
            await data.Database.Collection("matchReservations").Document(found.ReservationId!)
                .UpdateAsync("ReadyExpiresAt", Google.Cloud.Firestore.Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1)));
            Assert.Equal("Expired", (await ready.SubmitReadyAsync(found.ReservationId!, b)).Status);
        }
        else Assert.Equal("Cancelled", await data.Queue.CancelWaitingAsync(b, "Smart"));
        var remaining = (await data.Database.Collection("randomMatchQueue").Document(a).GetSnapshotAsync())
            .ConvertTo<FirebaseRandomMatchQueueEntry>();
        Assert.Equal("Waiting", remaining.Status); Assert.Equal("Smart", remaining.MatchMode);
        Assert.Equal(owned.Ticket, remaining.Ticket); Assert.Equal(Preferences.Purpose, remaining.SmartPurpose);
        Assert.Equal(Preferences.Interests, remaining.SmartInterests);
        Assert.False((await data.Database.Collection("randomMatchQueue").Document(b).GetSnapshotAsync()).Exists);
        foreach (var uid in new[] { a, b })
            Assert.False((await data.Database.Collection("matchSessions").Document(uid).GetSnapshotAsync()).Exists);
        var reservation = (await data.Database.Collection("matchReservations").Document(found.ReservationId!).GetSnapshotAsync())
            .ConvertTo<FirebaseMatchReservation>();
        Assert.Null(reservation.RoomId);
    }

    [Fact]
    public async Task DisabledWaitingCandidateAndPreviousPairCannotObtainSmartReservation()
    {
        await using var data = new AuthWorkflowTestData(); var a = await data.AccountWithProfileAsync(); var b = await data.AccountWithProfileAsync();
        var smart = Service(data, new()); await smart.FindAsync(a, Preferences, true);
        await data.Auth.UpdateUserAsync(new UserRecordArgs { Uid = a, Disabled = true });
        Assert.Equal("Waiting", (await smart.FindAsync(b, Preferences, true)).Status);
        await data.Auth.UpdateUserAsync(new UserRecordArgs { Uid = a, Disabled = false });
        await new WebChatEIU.Services.FirebaseMatchHistoryService(data.Database).RecordMatchAsync(a, b, "owned-history-fixture");
        Assert.Equal("Waiting", (await smart.FindAsync(b, null, false)).Status);
        Assert.False((await data.Database.Collection("matchSessions").Document(a).GetSnapshotAsync()).Exists);
    }

    [Fact]
    public async Task ThreeConcurrentSearchersCanCreateAtMostOneReservation()
    {
        await using var data = new AuthWorkflowTestData();
        var users = new[] { await data.AccountWithProfileAsync(), await data.AccountWithProfileAsync(), await data.AccountWithProfileAsync() };
        var smart = Service(data, new());
        await smart.FindAsync(users[0], Preferences, true);
        await Task.WhenAll(smart.FindAsync(users[1], Preferences, true), smart.FindAsync(users[2], Preferences, true));
        var reservations = await data.Database.Collection("matchReservations").GetSnapshotAsync();
        Assert.Single(reservations.Documents, x => users.Contains(x.GetValue<string>("User1Id")));
    }
}
