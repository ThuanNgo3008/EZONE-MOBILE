using System.Net;
using System.Text.Json;
using Google.Cloud.Firestore;
using Microsoft.Extensions.Configuration;
using Microsoft.AspNetCore.SignalR;
using WebChatEIU.Services;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
using WebChatEIU.IntegrationTests.SignalRSecurity;

namespace WebChatEIU.IntegrationTests.Moderation;

[Collection("Auth workflows")]
public sealed class TextModerationTests
{
    private sealed class Inference : ITextModerationInference
    {
        public double Score = .99;
        public bool Unavailable, Truncated;
        public int Calls;
        public Func<Task>? During;
        public async Task<TextModerationPrediction> EvaluateAsync(string text, CancellationToken cancellation)
        {
            Calls++; if (During is not null) await During();
            if (Unavailable) throw new ModerationRejectedException("moderation_unavailable");
            return new(LocalTextModerationInference.Model, LocalTextModerationInference.Revision,
                LocalTextModerationInference.Labels.ToDictionary(x => x, _ => Score), Truncated);
        }
    }
    private static IConfiguration Config(bool reviews = true) => new ConfigurationBuilder().AddInMemoryCollection(
        new Dictionary<string,string?> { ["Moderation:Enabled"]="true", ["Moderation:AllowLocalReviews"]=reviews ? "true" : "false" }).Build();
    private static FirebaseTextModerationService Service(AuthWorkflowTestData data, Inference model, bool reviews = true) => new(data.Database,Config(reviews),model);
    private static async Task<string> Room(AuthWorkflowTestData data, string a, string b) =>
        (await new FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;
    private static async Task<string> Hold(FirebaseChatMessageService writer, string room, string uid, string text) =>
        (await Assert.ThrowsAsync<ModerationRejectedException>(() => writer.PersistAsync(room,uid,text))).CaseId!;

    [Theory]
    [InlineData("Chúc bạn học tốt!")]
    [InlineData("Have a nice day!")]
    [InlineData("Please do not call people idiots.")]
    [InlineData("Đừng xúc phạm người khác.")]
    [InlineData("Cụm “đụ má mày” không nên dùng.")]
    public async Task BenignOrUncertainSignalsPersistNormally_WithoutInventingConfirmation(string text)
    {
        await using var data = new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync();
        var room=await Room(data,a,b); var model=new Inference { Score=.6 }; var service=Service(data,model);
        var saved=await new FirebaseChatMessageService(data.Database,service).PersistAsync(room,a,text);
        Assert.Equal(text,saved.Message.Content); Assert.Equal(1,model.Calls);
        Assert.False((await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync()).Exists);
    }
    [Theory]
    [InlineData("Đụ má mày")]
    [InlineData("Đu\u0323 ma\u0301 ma\u0300y, idiot!")]
    public async Task DirectedVietnameseAbuseCanRequestReviewDespiteLowModelScores(string text)
    {
        await using var data = new AuthWorkflowTestData();
        var a = await data.AccountWithProfileAsync();
        var b = await data.AccountWithProfileAsync();
        var room = await Room(data, a, b);
        var inference = new Inference { Score = .1 };
        var writer = new FirebaseChatMessageService(data.Database, Service(data, inference));
        var caseId = await Hold(writer, room, a, text);
        var evidence = await data.Database.Collection("moderationCases").Document(caseId).GetSnapshotAsync();
        Assert.Equal(text, evidence.GetValue<string>("Content"));
        Assert.Equal("PendingReview", evidence.GetValue<string>("Status"));
        Assert.True(evidence.GetValue<bool>("DirectedVietnameseAbuse"));
        Assert.Equal(1, inference.Calls);
        Assert.Empty((await data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
    }
    [Fact]
    public async Task PendingPredictionNeverConfirmsViolation_DuplicateAttemptsShareOnePrivateCase()
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync(); var room=await Room(data,a,b);
        var service=Service(data,new()); var writer=new FirebaseChatMessageService(data.Database,service);
        var results=await Task.WhenAll(Hold(writer,room,a,"synthetic high-risk fixture"), Hold(writer,room,a,"synthetic high-risk fixture"));
        Assert.Equal(results[0],results[1]);
        var item=await data.Database.Collection("moderationCases").Document(results[0]).GetSnapshotAsync();
        Assert.Equal("PendingReview",item.GetValue<string>("Status"));
        var status=JsonSerializer.Serialize(await service.StatusAsync(a,default)); Assert.Contains("\"confirmedCount\":0",status);
        Assert.DoesNotContain("Scores",status); Assert.DoesNotContain(a,status); Assert.DoesNotContain(b,status);
        Assert.Empty((await data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(()=>service.CaseStatusAsync(b,results[0],default));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(()=>service.AppealAsync(b,results[0],"not mine",default));
    }
    [Fact]
    public async Task ExplicitReviewWarnsOnce_SecondDistinctConfirmationRestrictsAllRooms_AppealRemainsAvailable()
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync();
        var room=await Room(data,a,b); var other=await Room(data,a,b); var model=new Inference(); var service=Service(data,model); var writer=new FirebaseChatMessageService(data.Database,service);
        var first=await Hold(writer,room,a,"first local fixture");
        await Task.WhenAll(service.ReviewAsync(first,"reviewer-fixture",true),service.ReviewAsync(first,"reviewer-fixture",true));
        var state=await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync();
        Assert.Equal(1,state.GetValue<long>("ConfirmedCount"));
        var disabledConfig = new ConfigurationBuilder().Build();
        var disabled = new FirebaseChatMessageService(data.Database,new FirebaseTextModerationService(data.Database,disabledConfig,model));
        Assert.Equal("moderation_blocked",(await Assert.ThrowsAsync<ModerationRejectedException>(()=>disabled.PersistAsync(room,a,"first local fixture"))).Code);
        model.Score=.01; await writer.PersistAsync(room,a,"clean after warning");
        model.Score=.99; var second=await Hold(writer,room,a,"second local fixture");
        await service.ReviewAsync(second,"reviewer-fixture",true);
        state=await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync();
        Assert.Equal(2,state.GetValue<long>("ConfirmedCount")); Assert.True(state.GetValue<Timestamp>("RestrictedUntil").ToDateTime()>DateTime.UtcNow);
        Assert.Equal("Active",(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<string>("Status"));
        Assert.False((await data.Database.Collection("users").Document(a).GetSnapshotAsync()).GetValue<bool>("IsBanned"));
        model.Score=.01;
        foreach(var id in new[]{room,other}) Assert.Equal("chat_restricted",(await Assert.ThrowsAsync<ModerationRejectedException>(()=>writer.PersistAsync(id,a,"clean during restriction"))).Code);
        await service.AppealAsync(a,second,"Please review the context.",default);
        await service.AppealAsync(a,second,"Duplicate must not replace evidence.",default);
        var appeal=await data.Database.Collection("moderationCases").Document(second).GetSnapshotAsync();
        Assert.Equal("Pending",appeal.GetValue<string>("AppealStatus")); Assert.Equal("Please review the context.",appeal.GetValue<string>("AppealReason"));
        Assert.Single((await writer.GetMessagesAsync(room,a)).Messages);
        await data.Database.Collection("moderationStates").Document(a).UpdateAsync("RestrictedUntil",Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1)));
        await writer.PersistAsync(other,a,"clean after expiry");
    }
    [Fact]
    public async Task DismissalCorrectsFalsePositive_AndCannotBeOverwrittenByDuplicateConfirmation()
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync(); var room=await Room(data,a,b);
        var model=new Inference(); var service=Service(data,model); var writer=new FirebaseChatMessageService(data.Database,service);
        var id=await Hold(writer,room,a,"quoted evidence fixture");
        await service.ReviewAsync(id,"reviewer-fixture",false); await service.ReviewAsync(id,"reviewer-fixture",true);
        await writer.PersistAsync(room,a,"quoted evidence fixture");
        Assert.Equal("Dismissed",(await data.Database.Collection("moderationCases").Document(id).GetSnapshotAsync()).GetValue<string>("Status"));
        Assert.Contains("\"confirmedCount\":0",JsonSerializer.Serialize(await service.StatusAsync(a,default)));
    }
    [Theory]
    [InlineData("unavailable")]
    [InlineData("malformed")]
    [InlineData("truncated")]
    public async Task InferenceFailureNeverPersistsOrConfirms(string failure)
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync(); var room=await Room(data,a,b);
        var model=new Inference { Unavailable=failure=="unavailable", Truncated=failure=="truncated", Score=failure=="malformed" ? double.NaN : .1 };
        var writer=new FirebaseChatMessageService(data.Database,Service(data,model));
        await Assert.ThrowsAsync<ModerationRejectedException>(()=>writer.PersistAsync(room,a,"failure fixture"));
        Assert.Empty((await data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
    }
    [Fact]
    public async Task UnauthorizedAndClosedRoomsNeverSendContentToModel_ProductionReviewIsNotExposed()
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync(); var c=await data.AccountWithProfileAsync(); var room=await Room(data,a,b);
        var model=new Inference(); var writer=new FirebaseChatMessageService(data.Database,Service(data,model));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(()=>writer.PersistAsync(room,c,"private fixture"));
        await data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status","Closed");
        await Assert.ThrowsAsync<InvalidOperationException>(()=>writer.PersistAsync(room,a,"closed fixture")); Assert.Equal(0,model.Calls);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(()=>Service(data,model,false).ReviewAsync(new string('a',64),"reviewer",true));
    }
    [Fact]
    public async Task ConfirmedRestrictionRacingInferenceIsCheckedAgainBeforePersistence()
    {
        await using var data=new AuthWorkflowTestData(); var a=await data.AccountWithProfileAsync(); var b=await data.AccountWithProfileAsync(); var room=await Room(data,a,b);
        var model=new Inference { Score=.01, During=()=>data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["RestrictedUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(5))}) };
        var writer=new FirebaseChatMessageService(data.Database,Service(data,model));
        Assert.Equal("chat_restricted",(await Assert.ThrowsAsync<ModerationRejectedException>(()=>writer.PersistAsync(room,a,"racing fixture"))).Code);
        Assert.Empty((await data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
    }
    [Fact]
    public async Task HttpFeedbackAndAppealsAreOwnerScoped_ReportStillClosesRoom()
    {
        await using var data=new AuthWorkflowTestData(); await using var host=new HttpSecurityHost(data); var model=new Inference();
        await host.StartAsync(moderationInference:model); var(a,unsigned)=await host.SignInAsync(); var(b,other)=await host.SignInAsync(); var token=host.Sign(unsigned); var room=await Room(data,a,b);
        using var anon=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status"); Assert.Equal(HttpStatusCode.Unauthorized,anon.StatusCode);
        using var blocked=await host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",token,new{roomId=room,content="review fixture"}); Assert.Equal(422,(int)blocked.StatusCode);
        using var body=JsonDocument.Parse(await blocked.Content.ReadAsStringAsync()); var id=body.RootElement.GetProperty("caseId").GetString(); Assert.True(body.RootElement.GetProperty("rejected").GetBoolean());
        using var denied=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/cases/"+id,host.Sign(other)); Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
        using var appeal=await host.SendAsync(HttpMethod.Post,$"/api/firebase-moderation/cases/{id}/appeals",token,new{reason="Context matters"}); Assert.Equal(HttpStatusCode.OK,appeal.StatusCode);
        await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
        using var banned=await host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",token,new{roomId=room,content="benign"}); Assert.Equal(HttpStatusCode.Forbidden,banned.StatusCode);
        await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",false);
        await new FirebaseReportService(data.Database).CreateReportAsync(room,a,"User","Harassment");
        Assert.Equal("Closed",(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<string>("Status"));
    }
    [Fact]
    public async Task SignalRAndRestShareModeration_PersistencePrecedesBroadcast_NoHeldMessageLeaks()
    {
        await using var scenario=new SignalRScenario(); var model=new Inference();
        await scenario.Host.StartAsync(useKestrel:true,moderationInference:model);
        var(a,first)=await scenario.Host.SignInAsync(); var(b,second)=await scenario.Host.SignInAsync();
        var room=await scenario.CreateRoomAsync(a,b); var peerA=await scenario.ConnectAsync(scenario.Host.Sign(first)); var peerB=await scenario.ConnectAsync(scenario.Host.Sign(second));
        await peerA.JoinAsync(room); await peerB.JoinAsync(room);
        var held = await Assert.ThrowsAsync<HubException>(()=>peerA.SendAsync(room,"held fixture"));
        Assert.Contains("moderation_review", held.Message); await peerB.AssertNoQueuedMessageAsync();
        Assert.Empty((await scenario.Data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
        model.Score=.01; await peerA.SendAsync(room,"hello fixture"); var received=await peerB.ReceiveAsync();
        Assert.True((await scenario.Data.Database.Collection("chatRooms").Document(room).Collection("messages").Document(received.MessageId).GetSnapshotAsync()).Exists);
        Assert.Equal(room,received.RoomId);
    }
}
