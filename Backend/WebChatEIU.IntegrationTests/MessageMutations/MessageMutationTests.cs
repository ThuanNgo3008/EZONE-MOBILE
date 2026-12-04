using System.Net;
using System.Text.Json;
using System.Threading.Channels;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR.Client;
using WebChatEIU.Services;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
using WebChatEIU.IntegrationTests.SignalRSecurity;
namespace WebChatEIU.IntegrationTests.MessageMutations;

[Collection("Auth workflows")]
public sealed class MessageMutationTests {
    private sealed class Inference:ITextModerationInference {
        public int Calls;public double Score=.01;
        public Task<TextModerationPrediction> EvaluateAsync(string text,CancellationToken ct){Calls++;return Task.FromResult(new TextModerationPrediction(LocalTextModerationInference.Model,LocalTextModerationInference.Revision,LocalTextModerationInference.Labels.ToDictionary(x=>x,_=>Score),false));}
    }
    private static async Task<JsonElement> Json(HttpResponseMessage response){Assert.Equal(HttpStatusCode.OK,response.StatusCode);using var doc=JsonDocument.Parse(await response.Content.ReadAsStringAsync());return doc.RootElement.Clone();}
    private static object Request(long version=0,string text="Corrected greeting",string op="operation-first")=>new{expectedVersion=version,operationId=op,content=text};
    private static string Path(string room,string message,string action="")=>$"/api/firebase-chat-messages/{room}/{message}"+(action==""?"":"/"+action);
    private static async Task<string> Room(AuthWorkflowTestData data,string a,string b)=>(await new FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;
    private static Task Seed(AuthWorkflowTestData data,string room,string message,string uid,string content="Original greeting",DateTime? at=null)=>data.Database.Collection("chatRooms").Document(room).Collection("messages").Document(message).SetAsync(new Dictionary<string,object>{["SenderId"]=uid,["Content"]=content,["CreatedAt"]=Timestamp.FromDateTime(at??DateTime.UtcNow)});
    [Theory][InlineData(false)][InlineData(true)]
    public async Task ImmediateEditAndRecallWorkInAnonymousAndRevealedRooms_WithoutDisciplinaryCase(bool revealed){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);var model=new Inference();await host.StartAsync(moderationInference:model);
        var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);if(revealed)await data.Database.Collection("chatRooms").Document(room).UpdateAsync("IsRevealed",true);
        using var send=await host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",host.Sign(ua),new{roomId=room,content="Hello friend"});var message=(await Json(send)).GetProperty("messageId").GetString()!;
        using var edit=await host.SendAsync(HttpMethod.Post,Path(room,message,"edit"),host.Sign(ua),Request());var changed=await Json(edit);Assert.Equal("Corrected greeting",changed.GetProperty("content").GetString());Assert.Equal(1,changed.GetProperty("version").GetInt64());Assert.NotEqual(JsonValueKind.Null,changed.GetProperty("editedAt").ValueKind);
        using var duplicate=await host.SendAsync(HttpMethod.Post,Path(room,message,"edit"),host.Sign(ua),Request());Assert.Equal(1,(await Json(duplicate)).GetProperty("version").GetInt64());
        using var recall=await host.SendAsync(HttpMethod.Post,Path(room,message,"recall"),host.Sign(ua),Request(1,op:"operation-recall"));var hidden=await Json(recall);Assert.True(hidden.GetProperty("recalled").GetBoolean());Assert.Equal("",hidden.GetProperty("content").GetString());Assert.Equal(2,hidden.GetProperty("version").GetInt64());
        var calls=model.Calls;using var again=await host.SendAsync(HttpMethod.Post,Path(room,message,"recall"),host.Sign(ua),Request(0,op:"operation-another"));Assert.Equal(2,(await Json(again)).GetProperty("version").GetInt64());Assert.Equal(calls,model.Calls);
        using var invalidEdit=await host.SendAsync(HttpMethod.Post,Path(room,message,"edit"),host.Sign(ua),Request(2,op:"operation-edit-after"));Assert.Equal(HttpStatusCode.Conflict,invalidEdit.StatusCode);
        using var history=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-messages/{room}",host.Sign(ub));var historyJson=await Json(history);Assert.DoesNotContain("Corrected greeting",historyJson.ToString());Assert.DoesNotContain("Hello friend",historyJson.ToString());Assert.DoesNotContain(a,historyJson.ToString());
        using var direct=await host.SendAsync(HttpMethod.Get,Path(room,message),host.Sign(ub));Assert.Equal("",(await Json(direct)).GetProperty("content").GetString());
        Assert.Empty((await data.Database.Collection("moderationCases").WhereEqualTo("UserId",a).GetSnapshotAsync()).Documents);Assert.False((await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync()).Exists);
        var raw=await data.Database.Collection("chatRooms").Document(room).Collection("messages").Document(message).GetSnapshotAsync();Assert.Equal("",raw.GetValue<string>("Content"));Assert.False(raw.ContainsField("OriginalContent"));
    }
    [Fact] public async Task AuthorizationAndWindowAreServerEnforced_AndOtherRoomsRemainIndependent(){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var(c,uc)=await host.SignInAsync();var room=await Room(data,a,b);var other=await Room(data,a,b);await Seed(data,room,"message",a);await Seed(data,other,"message",a);await Seed(data,room,"expired",a,at:DateTime.UtcNow.AddMinutes(-16));
        using var anon=await host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),null,Request());Assert.Equal(HttpStatusCode.Unauthorized,anon.StatusCode);
        foreach(var token in new[]{host.Sign(ub),host.Sign(uc)}){using var denied=await host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),token,Request());Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);}
        using var read=await host.SendAsync(HttpMethod.Get,Path(room,"message"),host.Sign(uc));Assert.Equal(HttpStatusCode.Forbidden,read.StatusCode);
        foreach(var action in new[]{"edit","recall"}){using var late=await host.SendAsync(HttpMethod.Post,Path(room,"expired",action),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.Conflict,late.StatusCode);Assert.Contains("message_window_expired",await late.Content.ReadAsStringAsync());}
        await data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status","Closed");using var closed=await host.SendAsync(HttpMethod.Post,Path(room,"message","recall"),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.Conflict,closed.StatusCode);
        using var good=await host.SendAsync(HttpMethod.Post,Path(other,"message","edit"),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.OK,good.StatusCode);
    }
    [Theory][InlineData("restricted")][InlineData("banned")][InlineData("disabled")][InlineData("deleted")]
    public async Task MutationsRespectCurrentAccountPolicy(string denial){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var room=await Room(data,a,b);await Seed(data,room,"message",a);var token=host.Sign(ua);
        if(denial=="restricted")await data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["RestrictedUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(2))});
        if(denial=="banned")await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
        if(denial=="disabled")await data.Auth.UpdateUserAsync(new FirebaseAdmin.Auth.UserRecordArgs{Uid=a,Disabled=true});
        if(denial=="deleted")await data.Auth.DeleteUserAsync(a);
        foreach(var action in new[]{"edit","recall"}){using var denied=await host.SendAsync(HttpMethod.Post,Path(room,"message",action),token,Request());Assert.NotEqual(HttpStatusCode.OK,denied.StatusCode);if(denial=="restricted")Assert.Equal(423,(int)denied.StatusCode);}
        Assert.Equal("Original greeting",(await data.Database.Collection("chatRooms").Document(room).Collection("messages").Document("message").GetSnapshotAsync()).GetValue<string>("Content"));
    }
    [Fact] public async Task ConcurrentEditsAndStaleOperationIdsCannotOverwriteNewerContent(){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var room=await Room(data,a,b);await Seed(data,room,"message",a);var token=host.Sign(ua);
        var results=await Task.WhenAll(host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),token,Request(0,"First correction","operation-one")),host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),token,Request(0,"Second correction","operation-two")));
        Assert.Single(results,x=>x.StatusCode==HttpStatusCode.OK);Assert.Single(results,x=>x.StatusCode==HttpStatusCode.Conflict);foreach(var result in results)result.Dispose();
        using var stale=await host.SendAsync(HttpMethod.Post,Path(room,"message","recall"),token,Request());Assert.Equal(HttpStatusCode.Conflict,stale.StatusCode);
        using var current=await host.SendAsync(HttpMethod.Get,Path(room,"message"),token);Assert.Equal(1,(await Json(current)).GetProperty("version").GetInt64());
        using var recall=await host.SendAsync(HttpMethod.Post,Path(room,"message","recall"),token,Request(1,op:"operation-recall"));Assert.Equal(2,(await Json(recall)).GetProperty("version").GetInt64());
        using var reuse=await host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),token,Request(1,"Cannot restore","operation-recall"));Assert.Equal(HttpStatusCode.Conflict,reuse.StatusCode);
    }
    [Theory][InlineData("edit",false)][InlineData("recall",false)][InlineData("recall",true)]
    public async Task ExistingFlagEvidenceSurvivesCorrection_AndHumanDecisionRemainsAuthoritative(string action,bool serious){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);var model=new Inference();await host.StartAsync(moderationInference:model);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);
        // Explicit historical/already-captured fixture: today's send gate holds flagged text before persistence.
        const string original="Synthetic previously flagged evidence";await Seed(data,room,"message",a,original);var key=FirebaseTextModerationService.CaseKey(a,room,original);
        await data.Database.Collection("moderationCases").Document(key).SetAsync(new Dictionary<string,object>{["UserId"]=a,["RoomId"]=room,["Content"]=original,["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
        using var change=await host.SendAsync(HttpMethod.Post,Path(room,"message",action),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.OK,change.StatusCode);
        var record=await data.Database.Collection("moderationCases").Document(key).GetSnapshotAsync();Assert.Equal(original,record.GetValue<string>("Content"));Assert.Equal("PendingReview",record.GetValue<string>("Status"));Assert.Equal(action,record.GetValue<string>("CorrectionAction"));Assert.True(record.GetValue<double>("CorrectionDelaySeconds")>=0);Assert.False((await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync()).Exists);
        using var denied=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/evidence-access",host.Sign(ua),new{purpose="Review correction context"});Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
        await data.Database.Collection("administrators").Document(b).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        using var evidence=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/evidence-access",host.Sign(ub),new{purpose="Review correction context"});var projection=await Json(evidence);Assert.Equal(action,projection.GetProperty("data").GetProperty("CorrectionAction").GetString());Assert.DoesNotContain(a,projection.ToString());Assert.Contains(original,projection.ToString());
        if(serious){using var missing=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/review",host.Sign(ub),new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.Conflict,missing.StatusCode);}
        using var reviewed=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/review",host.Sign(ub),new{confirmed=serious,category=serious?"Threat":"CommunityGuidelines",correctionVersion=1});Assert.Equal(HttpStatusCode.OK,reviewed.StatusCode);
        var state=await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync();if(serious)Assert.Equal(1,state.GetValue<long>("ConfirmedCount"));else Assert.False(state.Exists);
        Assert.Single((await data.Database.Collection("moderationCases").WhereEqualTo("UserId",a).GetSnapshotAsync()).Documents);
    }
    [Fact] public async Task SuspiciousNewEditIsHeldForReview_AndReportEvidenceRemainsPrivateAfterRoomClosure(){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);var model=new Inference{Score=.99};await host.StartAsync(moderationInference:model);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);await Seed(data,room,"message",a);
        using var held=await host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),host.Sign(ua),Request(0,"Synthetic suspicious replacement"));Assert.Equal(422,(int)held.StatusCode);var heldId=FirebaseTextModerationService.CaseKey(a,room,"Synthetic suspicious replacement");var heldCase=await data.Database.Collection("moderationCases").Document(heldId).GetSnapshotAsync();Assert.True(heldCase.GetValue<bool>("ContentNotDelivered"));Assert.Equal("EditAttempt",heldCase.GetValue<string>("SubmissionKind"));
        using var read=await host.SendAsync(HttpMethod.Get,Path(room,"message"),host.Sign(ub));Assert.Equal("Original greeting",(await Json(read)).GetProperty("content").GetString());
        var report=await new FirebaseReportService(data.Database).CreateReportAsync(room,b,"Message","Review fixture",reportedMessageId:"message");
        using var recall=await host.SendAsync(HttpMethod.Post,Path(room,"message","recall"),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.Conflict,recall.StatusCode);
        Assert.Equal("Original greeting",(await data.Database.Collection("reports").Document(report).Collection("evidence").Document("message").GetSnapshotAsync()).GetValue<string>("Content"));
        using var ordinary=await host.SendAsync(HttpMethod.Get,$"/api/firebase-admin/moderation/reports/{report}/evidence",host.Sign(ua));Assert.Equal(HttpStatusCode.Forbidden,ordinary.StatusCode);
    }
    [Fact] public async Task RealSignalRMessageChangeIsVersionedRoomScopedAndContainsNoText(){
        await using var scenario=new SignalRScenario();await scenario.StartAsync();var(a,ua)=await scenario.Host.SignInAsync();var(b,ub)=await scenario.Host.SignInAsync();var(c,uc)=await scenario.Host.SignInAsync();var room=await scenario.CreateRoomAsync(a,b);var other=await scenario.CreateRoomAsync(a,c);
        // Seed through the existing authorized writer; scenario owns the guarded Firestore client.
        using var send=await scenario.Host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",scenario.Host.Sign(ua),new{roomId=room,content="Hello for realtime"});var message=(await Json(send)).GetProperty("messageId").GetString()!;
        var participant=scenario.CreateConnection(scenario.Host.Sign(ub));var outsider=scenario.CreateConnection(scenario.Host.Sign(uc));var channel=Channel.CreateUnbounded<MessageChanged>();var foreign=new List<MessageChanged>();participant.On<MessageChanged>("MessageChanged",x=>channel.Writer.TryWrite(x));outsider.On<MessageChanged>("MessageChanged",x=>{lock(foreign)foreign.Add(x);});await participant.StartAsync();await outsider.StartAsync();await participant.InvokeAsync("JoinRoom",room);await outsider.InvokeAsync("JoinRoom",other);
        using var edit=await scenario.Host.SendAsync(HttpMethod.Post,Path(room,message,"edit"),scenario.Host.Sign(ua),Request());Assert.Equal(HttpStatusCode.OK,edit.StatusCode);using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(5));var changed=await channel.Reader.ReadAsync(deadline.Token);Assert.Equal(room,changed.RoomId);Assert.Equal(message,changed.MessageId);Assert.Equal(1,changed.Version);Assert.Equal(3,typeof(MessageChanged).GetProperties().Length);
        using var duplicate=await scenario.Host.SendAsync(HttpMethod.Post,Path(room,message,"edit"),scenario.Host.Sign(ua),Request());Assert.Equal(HttpStatusCode.OK,duplicate.StatusCode);Assert.False(channel.Reader.TryRead(out _));Assert.Empty(foreign);
    }
    [Fact] public async Task LaterCorrectionRequiresFreshCaseContextAcknowledgement_NotJustAnOldMessageVersion(){
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);await Seed(data,room,"message",a);var key=FirebaseTextModerationService.CaseKey(a,room,"Original greeting");
        await data.Database.Collection("moderationCases").Document(key).SetAsync(new Dictionary<string,object>{["UserId"]=a,["RoomId"]=room,["Content"]="Original greeting",["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
        using var edit=await host.SendAsync(HttpMethod.Post,Path(room,"message","edit"),host.Sign(ua),Request());Assert.Equal(HttpStatusCode.OK,edit.StatusCode);
        using var recall=await host.SendAsync(HttpMethod.Post,Path(room,"message","recall"),host.Sign(ua),Request(1,op:"operation-recall"));Assert.Equal(HttpStatusCode.OK,recall.StatusCode);
        var item=await data.Database.Collection("moderationCases").Document(key).GetSnapshotAsync();Assert.Equal(2,item.GetValue<long>("CorrectionContextVersion"));Assert.Equal("OneMessageOnly",item.GetValue<string>("CorrectionScope"));Assert.Equal("message",item.GetValue<string>("CorrectionMessageId"));Assert.Equal("Original greeting",item.GetValue<string>("Content"));
        await data.Database.Collection("administrators").Document(b).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        using var stale=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/review",host.Sign(ub),new{confirmed=true,category="Threat",correctionVersion=1});Assert.Equal(HttpStatusCode.Conflict,stale.StatusCode);
        using var dismissal=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{key}/review",host.Sign(ub),new{confirmed=false,category="CommunityGuidelines",correctionVersion=2});Assert.Equal(HttpStatusCode.OK,dismissal.StatusCode);Assert.False((await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync()).Exists);
    }

}
