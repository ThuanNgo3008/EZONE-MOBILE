using System.Net;
using System.Text.Json;
using Google.Cloud.Firestore;
using WebChatEIU.Services;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;

namespace WebChatEIU.IntegrationTests.Moderation;
[Collection("Auth workflows")]
public sealed class EnforcementPolicyTests
{
    private static async Task<string> Room(AuthWorkflowTestData data,string a,string b)=>(await new FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;
    private static Task Role(AuthWorkflowTestData data,string uid,string role)=>data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{role}});
    private static async Task<string> Case(AuthWorkflowTestData data,string uid,string room,string text)
    {
        var id=FirebaseTextModerationService.CaseKey(uid,room,text);
        await data.Database.Collection("moderationCases").Document(id).SetAsync(new Dictionary<string,object>{["UserId"]=uid,["RoomId"]=room,["Content"]=text,["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});return id;
    }
    private static async Task<JsonElement> Json(HttpResponseMessage response){using var value=JsonDocument.Parse(await response.Content.ReadAsStringAsync());return value.RootElement.Clone();}
    [Fact]
    public async Task HistoricalDuplicateReportsConfirmOneIncidentOnly_AndUnverifiedRoleCannotReview()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,_)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();await Role(data,admin,"moderator");var at=host.Sign(um);var room=await Room(data,a,b);
        var report=await new FirebaseReportService(data.Database).CreateReportAsync(room,b,"User","Please review evidence");
        var copied=(await data.Database.Collection("reports").Document(report).GetSnapshotAsync()).ToDictionary();
        var legacy=data.Database.Collection("reports").Document();await legacy.SetAsync(copied);
        foreach(var id in new[]{report,legacy.Id}){
            using var credible=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/reports/{id}/review",at,new{credible=true});Assert.Equal(HttpStatusCode.OK,credible.StatusCode);
            using var confirm=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/reports/{id}/confirm-violation",at,new{confirmed=true,category="Harassment"});Assert.Equal(HttpStatusCode.OK,confirm.StatusCode);
        }
        Assert.Equal(1,(await data.Database.Collection("moderationStates").Document(a).GetSnapshotAsync()).GetValue<long>("ConfirmedCount"));
        await data.Auth.UpdateUserAsync(new FirebaseAdmin.Auth.UserRecordArgs{Uid=admin,EmailVerified=false});
        using var denied=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/reports",at);Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
    }
    [Fact]
    public async Task AppealCannotClearIndependentProtectiveDecision_AdminInputsAreBounded()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();await Role(data,admin,"enforcement_admin");var token=host.Sign(ua);var at=host.Sign(um);var room=await Room(data,a,b);
        var first=await Case(data,a,room,"protective evidence");var second=await Case(data,a,room,"independent evidence");
        using var confirm=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{first}/review",at,new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.OK,confirm.StatusCode);
        using var protection=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{first}/restrict",at,new{operationId="protect",reason="Confirmed evidence warrants urgent protection.",minutes=10});Assert.Equal(HttpStatusCode.OK,protection.StatusCode);
        using var confirm2=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{second}/review",at,new{confirmed=true,category="Harassment"});Assert.Equal(HttpStatusCode.OK,confirm2.StatusCode);
        using var appeal2=await host.SendAsync(HttpMethod.Post,$"/api/firebase-moderation/cases/{second}/appeals",token,new{reason="Please review context."});Assert.Equal(HttpStatusCode.OK,appeal2.StatusCode);
        using var approve2=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{second}/appeal-review",at,new{approved=true});Assert.Equal(HttpStatusCode.OK,approve2.StatusCode);
        using var status=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);Assert.True((await Json(status)).GetProperty("chatRestricted").GetBoolean());
        using var appeal1=await host.SendAsync(HttpMethod.Post,$"/api/firebase-moderation/cases/{first}/appeals",token,new{reason="Please review the protective decision."});Assert.Equal(HttpStatusCode.OK,appeal1.StatusCode);
        using var approve1=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{first}/appeal-review",at,new{approved=true});Assert.Equal(HttpStatusCode.OK,approve1.StatusCode);
        using var cleared=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);Assert.False((await Json(cleared)).GetProperty("chatRestricted").GetBoolean());
        using var invalid=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/cases?pageSize=51",at);Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
        using var notConfirmed=await host.SendAsync(HttpMethod.Post,"/api/firebase-admin/moderation/reports/missing/confirm-violation",at,new{confirmed=false,category="Threat"});Assert.Equal(HttpStatusCode.BadRequest,notConfirmed.StatusCode);
        using var evidenceDenied=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/reports/missing/evidence",token);Assert.Equal(HttpStatusCode.Forbidden,evidenceDenied.StatusCode);
    }
    [Fact]
    public async Task EstablishedSockets_RestrictionAllowsReceive_BanDeniesSendAndFutureDelivery()
    {
        await using var scenario=new WebChatEIU.IntegrationTests.SignalRSecurity.SignalRScenario();await scenario.StartAsync();
        var(a,ua)=await scenario.Host.SignInAsync();var(b,ub)=await scenario.Host.SignInAsync();var room=await scenario.CreateRoomAsync(a,b);
        var peerA=await scenario.ConnectAsync(scenario.Host.Sign(ua));var peerB=await scenario.ConnectAsync(scenario.Host.Sign(ub));await peerA.JoinAsync(room);await peerB.JoinAsync(room);
        await scenario.Data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["ConfirmedCount"]=2,["RestrictedUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(3))});
        var denied=await Assert.ThrowsAsync<Microsoft.AspNetCore.SignalR.HubException>(()=>peerA.SendAsync(room,"restricted fixture"));Assert.Contains("chat_restricted",denied.Message);
        await peerB.SendAsync(room,"allowed incoming fixture");Assert.Equal(room,(await peerA.ReceiveAsync()).RoomId);
        await scenario.Data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
        await peerB.SendAsync(room,"Hello once more");await peerA.AssertClosedWithoutMessagesAsync();
        await Assert.ThrowsAnyAsync<Exception>(()=>peerA.SendAsync(room,"banned fixture"));
        Assert.Equal(2,(await scenario.Data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Count);
    }
    [Fact]
    public async Task ExplicitAdminReviewWarnsThenRestricts_StudentCannotReview_ExpiryRestoresMatching()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();var token=host.Sign(ua);var mt=host.Sign(um);
        var room=await Room(data,a,b);var first=await Case(data,a,room,"first");var second=await Case(data,a,room,"second");
        using var denied=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{first}/review",token,new{confirmed=true,category="Harassment"});Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
        await Role(data,admin,"moderator");
        foreach(var id in new[]{first,first}){using var review=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/review",mt,new{confirmed=true,category="Harassment"});Assert.Equal(HttpStatusCode.OK,review.StatusCode);}
        using var status=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);var warning=await Json(status);Assert.Equal(1,warning.GetProperty("confirmedCount").GetInt32());Assert.False(warning.GetProperty("chatRestricted").GetBoolean());
        using var before=await host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",token,new{roomId=room,content="Hello"});Assert.Equal(HttpStatusCode.OK,before.StatusCode);
        using var another=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{second}/review",mt,new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.OK,another.StatusCode);
        using var me=await host.SendAsync(HttpMethod.Get,"/api/firebase-session/me",token);Assert.Equal(HttpStatusCode.OK,me.StatusCode);
        using var history=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-messages/{room}",token);Assert.Equal(HttpStatusCode.OK,history.StatusCode);
        foreach(var path in new[]{"/api/firebase-random-match/find","/api/firebase-random-match/heartbeat","/api/firebase-smart-match/find"}){
            using var rejected=await host.SendAsync(HttpMethod.Post,path,token,path.Contains("smart")?new{purpose="Music",interests=new[]{"guitar"}}:null);Assert.Equal(423,(int)rejected.StatusCode);
        }
        using var send=await host.SendAsync(HttpMethod.Post,"/api/firebase-chat-messages",token,new{roomId=room,content="Hello again"});Assert.Equal(423,(int)send.StatusCode);
        using var appeal=await host.SendAsync(HttpMethod.Post,$"/api/firebase-moderation/cases/{second}/appeals",token,new{reason="Please review context."});Assert.Equal(HttpStatusCode.OK,appeal.StatusCode);
        await data.Database.Collection("moderationStates").Document(a).UpdateAsync("RestrictedUntil",Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1)));
        using var restored=await host.SendAsync(HttpMethod.Post,"/api/firebase-random-match/find",token);Assert.Equal(HttpStatusCode.OK,restored.StatusCode);
        Assert.Equal("Active",(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<string>("Status"));
    }
    [Fact]
    public async Task PartnerNoticeIsNeutralOwnerScoped_AndNotTriggeredByWarningOrBan()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var(_,uc)=await host.SignInAsync();var room=await Room(data,a,b);
        var path=$"/api/firebase-moderation/rooms/{room}/availability";
        var state=data.Database.Collection("moderationStates").Document(a);
        await state.SetAsync(new Dictionary<string,object>{["ConfirmedCount"]=1,["RestrictedUntil"]=null!});
        using var warned=await host.SendAsync(HttpMethod.Get,path,host.Sign(ub));Assert.False((await Json(warned)).GetProperty("partnerTemporarilyUnableToSend").GetBoolean());
        await state.UpdateAsync("RestrictedUntil",Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(5)));
        using var restricted=await host.SendAsync(HttpMethod.Get,path,host.Sign(ub));var body=await Json(restricted);Assert.Single(body.EnumerateObject());Assert.True(body.GetProperty("partnerTemporarilyUnableToSend").GetBoolean());
        using var intruder=await host.SendAsync(HttpMethod.Get,path,host.Sign(uc));Assert.Equal(HttpStatusCode.Forbidden,intruder.StatusCode);
        await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
        using var banned=await host.SendAsync(HttpMethod.Get,path,host.Sign(ub));Assert.False((await Json(banned)).GetProperty("partnerTemporarilyUnableToSend").GetBoolean());
        using var own=await host.SendAsync(HttpMethod.Get,"/api/firebase-chat-rooms",host.Sign(ua));Assert.Equal(HttpStatusCode.Forbidden,own.StatusCode);
    }
    [Fact]
    public async Task ExplicitBanRequiresEnforcerAndConfirmedEvidence_OldTokenDenied_SupportAppealStillWorks()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();var token=host.Sign(ua);var mt=host.Sign(um);var room=await Room(data,a,b);var id=await Case(data,a,room,"reviewed evidence");
        await Role(data,admin,"moderator");using var review=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/review",mt,new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.OK,review.StatusCode);
        var decision=new{operationId="fixture-decision-1",reason="Evidence was explicitly verified by the human reviewer."};
        using var noBanRole=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/ban",mt,decision);Assert.Equal(HttpStatusCode.Forbidden,noBanRole.StatusCode);
        await Role(data,admin,"enforcement_admin");
        foreach(var ignored in new[]{0,1}){using var ban=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/ban",mt,decision);Assert.Equal(HttpStatusCode.OK,ban.StatusCode);}
        foreach(var path in new[]{"/api/firebase-session/me","/api/firebase-chat-rooms",$"/api/firebase-chat-messages/{room}"}){using var blocked=await host.SendAsync(HttpMethod.Get,path,token);Assert.Equal(HttpStatusCode.Forbidden,blocked.StatusCode);Assert.Equal("account_banned",(await Json(blocked)).GetProperty("code").GetString());}
        using var support=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);Assert.Equal(HttpStatusCode.OK,support.StatusCode);Assert.True((await Json(support)).GetProperty("accountBanned").GetBoolean());
        using var appeal=await host.SendAsync(HttpMethod.Post,"/api/firebase-moderation/account-appeals",token,new{reason="Please review my account ban."});Assert.Equal(HttpStatusCode.OK,appeal.StatusCode);
        Assert.False((await data.Auth.GetUserAsync(a)).Disabled);Assert.True((await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).Exists);
        await data.Database.Collection("administrators").Document(admin).UpdateAsync("IsActive",false);
        using var revoked=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/cases",mt);Assert.Equal(HttpStatusCode.Forbidden,revoked.StatusCode);
    }
    [Fact]
    public async Task DistinctCredibleReportsPrioritizeButNeverPenalize_DuplicateIncidentStillClosesOnlySelectedRoom()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(target,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();await Role(data,admin,"moderator");var mt=host.Sign(um);var reports=new FirebaseReportService(data.Database);
        for(var index=0;index<3;index++){
            var(reporter,reporterJwt)=await host.SignInAsync();var room=await Room(data,reporter,target);
            using var submission = await host.SendAsync(HttpMethod.Post, $"/api/firebase-chat-rooms/{room}/reports",
                host.Sign(reporterJwt), new { reportType = "User", reason = "Harassment" });
            Assert.Equal(HttpStatusCode.OK, submission.StatusCode);
            var receipt = await Json(submission);
            Assert.Equal("Closed", receipt.GetProperty("roomStatus").GetString());
            var id = receipt.GetProperty("reportId").GetString()!;
            Assert.Equal(id,await reports.CreateReportAsync(room,reporter,"User","Changed wording must not inflate priority"));
            using var credible=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/reports/{id}/review",mt,new{credible=true});Assert.Equal(HttpStatusCode.OK,credible.StatusCode);
            using var repeated=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/reports/{id}/review",mt,new{credible=true});Assert.Equal(HttpStatusCode.OK,repeated.StatusCode);
            var priority=await data.Database.Collection("reportReviewTargets").Document(target).GetSnapshotAsync();Assert.Equal(index+1,priority.GetValue<long>("CredibleDistinctCount"));Assert.Equal(index==2?"High":"Normal",priority.GetValue<string>("Priority"));
            using var prioritized=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/priorities",mt);Assert.Equal(HttpStatusCode.OK,prioritized.StatusCode);
            var queued=(await Json(prioritized)).GetProperty("items").EnumerateArray().Any(x=>x.GetProperty("id").GetString()==FirebaseTextModerationService.CaseKey("moderation-subject",target,"reference"));Assert.Equal(index==2,queued);
            Assert.False((await data.Database.Collection("users").Document(target).GetSnapshotAsync()).GetValue<bool>("IsBanned"));
            Assert.False((await data.Database.Collection("moderationStates").Document(target).GetSnapshotAsync()).Exists);
            Assert.Equal("Closed",(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<string>("Status"));
            if(index==0){var another=await Room(data,reporter,target);var duplicateReporter=await reports.CreateReportAsync(another,reporter,"User","Same reporter another incident");using var again=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/reports/{duplicateReporter}/review",mt,new{credible=true});Assert.Equal(HttpStatusCode.OK,again.StatusCode);}
        }
    }
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AuthorizedProtectiveRestrictionAndAppealReview_AreSeparateFromBan_AndPreserveHistory(bool approve)
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var(admin,um)=await host.SignInAsync();await Role(data,admin,"enforcement_admin");var at=host.Sign(um);var token=host.Sign(ua);var room=await Room(data,a,b);var id=await Case(data,a,room,"serious evidence");
        using var confirm=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/review",at,new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.OK,confirm.StatusCode);
        using var protect=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/restrict",at,new{operationId="protective-1",reason="Urgent protection based on confirmed serious evidence.",minutes=2});Assert.Equal(HttpStatusCode.OK,protect.StatusCode);
        using var appeal=await host.SendAsync(HttpMethod.Post,$"/api/firebase-moderation/cases/{id}/appeals",token,new{reason="Review the full context."});Assert.Equal(HttpStatusCode.OK,appeal.StatusCode);
        using var caseDecision=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{id}/appeal-review",at,new{approved=approve});Assert.Equal(HttpStatusCode.OK,caseDecision.StatusCode);
        using var status=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);
        var moderation = await Json(status);
        Assert.Equal(!approve, moderation.GetProperty("chatRestricted").GetBoolean());
        Assert.Equal(approve ? "Approved" : "Denied", moderation.GetProperty("appealStatus").GetString());
        var second=await Case(data,a,room,"separate confirmed evidence");using var confirm2=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{second}/review",at,new{confirmed=true,category="Threat"});Assert.Equal(HttpStatusCode.OK,confirm2.StatusCode);
        using var ban=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/cases/{second}/ban",at,new{operationId="ban-2",reason="Separate serious evidence was verified for an account ban."});Assert.Equal(HttpStatusCode.OK,ban.StatusCode);
        using var accountAppeal=await host.SendAsync(HttpMethod.Post,"/api/firebase-moderation/account-appeals",token,new{reason="Please reconsider account access."});Assert.Equal(HttpStatusCode.OK,accountAppeal.StatusCode);
        var appealId=Assert.Single((await data.Database.Collection("accountAppeals").WhereEqualTo("UserId",a).GetSnapshotAsync()).Documents).Id;
        using var queue=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/account-appeals",at);var queuedAppeal=Assert.Single((await Json(queue)).GetProperty("items").EnumerateArray(),x=>x.GetProperty("id").GetString()==appealId);Assert.False(queuedAppeal.GetProperty("data").TryGetProperty("UserId",out _));
        using var accountDecision=await host.SendAsync(HttpMethod.Post,$"/api/firebase-admin/moderation/account-appeals/{appealId}/review",at,new{approved=approve});Assert.Equal(HttpStatusCode.OK,accountDecision.StatusCode);
        using var eligible=await host.SendAsync(HttpMethod.Get,"/api/firebase-session/me",token);Assert.Equal(approve ? HttpStatusCode.OK : HttpStatusCode.Forbidden,eligible.StatusCode);
        using var accountStatus=await host.SendAsync(HttpMethod.Get,"/api/firebase-moderation/status",token);
        Assert.Equal(approve ? "Approved" : "Denied", (await Json(accountStatus)).GetProperty("accountAppealStatus").GetString());
        Assert.True((await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).Exists);
    }
}
