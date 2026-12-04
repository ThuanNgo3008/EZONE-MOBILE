using System.Net;
using System.Text.Json;
using Google.Cloud.Firestore;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;

namespace WebChatEIU.IntegrationTests.Moderation;

[Collection("Auth workflows")]
public sealed class AdminWorkspaceTests
{
    private static async Task<JsonElement> Json(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.OK,response.StatusCode);
        using var parsed=JsonDocument.Parse(await response.Content.ReadAsStringAsync());return parsed.RootElement.Clone();
    }
    [Fact]
    public async Task NewWorkspaceReadsRequireCurrentAdminRole_AndCapabilitiesAreServerDerived()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);
        var paths=new[]{"me","states","audit","users/"+uid+"/summary","users/"+uid+"/cases"};
        foreach(var path in paths){using var denied=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/"+path,token);Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);}
        await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        using var response=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/me",token);var view=await Json(response);Assert.True(view.GetProperty("canReview").GetBoolean());Assert.False(view.GetProperty("canEnforce").GetBoolean());
        await data.Database.Collection("administrators").Document(uid).UpdateAsync("IsActive",false);
        using var revoked=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/audit",token);Assert.Equal(HttpStatusCode.Forbidden,revoked.StatusCode);
    }
    [Fact]
    public async Task QueueSummariesNeverExposeContentIdentityOrReporter_AndOldHistoryReadsAreRetired()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);
        await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"enforcement_admin"}});
        var id=Guid.NewGuid().ToString("N");
        await data.Database.Collection("moderationCases").Document(id).SetAsync(new Dictionary<string,object>{["UserId"]="private-student",["RoomId"]="private-room",["Content"]="private-message",["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
        using var pending=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/cases?status=PendingReview",token);
        var page=await Json(pending);var item=Assert.Single(page.GetProperty("items").EnumerateArray(),x=>x.GetProperty("id").GetString()==id);
        Assert.False(item.GetProperty("data").TryGetProperty("Content",out _));Assert.False(item.GetProperty("data").TryGetProperty("UserId",out _));Assert.False(item.GetProperty("data").TryGetProperty("RoomId",out _));
        Assert.Equal(JsonValueKind.String,item.GetProperty("data").GetProperty("CreatedAt").ValueKind);
        foreach(var path in new[]{"users/private-student/cases","users/private-student/summary","reports/any/evidence"}){
            using var retired=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/"+path,token);Assert.Equal(HttpStatusCode.Gone,retired.StatusCode);
        }
        using var invalid=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/cases?status=Invented",token);Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
    }
    [Fact]
    public async Task FlaggedContentRequiresCasePurposeAndCurrentRole_AndEverySuccessfulAccessIsAudited()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);var id=Guid.NewGuid().ToString("N");
        await data.Database.Collection("moderationCases").Document(id).SetAsync(new Dictionary<string,object>{["UserId"]="private-student",["RoomId"]="private-room",["Content"]="flagged fixture",["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp(),["UnrelatedSecret"]="never-return"});
        var url=$"/api/firebase-admin/moderation/cases/{id}/evidence-access";
        using var unauth=await host.SendAsync(HttpMethod.Post,url,null,new{purpose="Review flagged message"});Assert.Equal(HttpStatusCode.Unauthorized,unauth.StatusCode);
        using var student=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Review flagged message"});Assert.Equal(HttpStatusCode.Forbidden,student.StatusCode);
        await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        using var invalid=await host.SendAsync(HttpMethod.Post,url,token,new{purpose=""});Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
        using var access=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Review flagged message"});var body=await Json(access);
        Assert.Equal("flagged fixture",body.GetProperty("data").GetProperty("Content").GetString());
        foreach(var field in new[]{"UserId","RoomId","UnrelatedSecret"})Assert.False(body.GetProperty("data").TryGetProperty(field,out _));
        var audit=Assert.Single((await data.Database.Collection("moderationAudit").WhereEqualTo("CaseId",id).GetSnapshotAsync()).Documents);
        Assert.Equal(uid,audit.GetValue<string>("Actor"));Assert.Equal("Review flagged message",audit.GetValue<string>("Purpose"));Assert.Equal("cases",audit.GetValue<string>("CaseKind"));Assert.True(audit.GetValue<Timestamp>("At").ToDateTime()<=DateTime.UtcNow);
        using var missing=await host.SendAsync(HttpMethod.Post,"/api/firebase-admin/moderation/cases/absent/evidence-access",token,new{purpose="Review flagged message"});Assert.Equal(HttpStatusCode.NotFound,missing.StatusCode);
        await data.Database.Collection("administrators").Document(uid).UpdateAsync("IsActive",false);
        using var revoked=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Review flagged message"});Assert.Equal(HttpStatusCode.Forbidden,revoked.StatusCode);
    }
    [Fact]
    public async Task ReportShowsOnlyTargetMessage_ContextRequiresEnforcerAndNeverQueriesLiveChat()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);var id=Guid.NewGuid().ToString("N");
        var report=data.Database.Collection("reports").Document(id);
        await report.SetAsync(new Dictionary<string,object>{["ReporterId"]="private-reporter",["ReportedUserId"]="private-target",["ReportedMessageId"]="target",["RoomId"]="private-room",["Status"]="Pending",["Reason"]="Privacy"});
        foreach(var message in new[]{"target","captured-context"})await report.Collection("evidence").Document(message).SetAsync(new Dictionary<string,object>{["Content"]=message,["SenderId"]="private-sender",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
        var(a,_)=await host.SignInAsync();var(b,_)=await host.SignInAsync();var room=(await new WebChatEIU.Services.FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;
        await data.Database.Collection("chatRooms").Document(room).Collection("messages").Document("live-secret").SetAsync(new Dictionary<string,object>{["Content"]="live-secret"});
        using var history=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-messages/{room}",token);Assert.Equal(HttpStatusCode.Forbidden,history.StatusCode);
        var admin=data.Database.Collection("administrators").Document(uid);await admin.SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        var url=$"/api/firebase-admin/moderation/reports/{id}/evidence-access";
        using var access=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Assess submitted report"});var body=await Json(access);Assert.Single(body.GetProperty("items").EnumerateArray());Assert.Equal("target",body.GetProperty("items")[0].GetProperty("data").GetProperty("Content").GetString());
        Assert.DoesNotContain("private-",body.ToString());Assert.DoesNotContain("live-secret",body.ToString());
        using var denied=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Review necessary context",additionalContext=true});Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
        await admin.UpdateAsync("Roles",new[]{"enforcement_admin"});
        using var context=await host.SendAsync(HttpMethod.Post,url,token,new{purpose="Review necessary context",additionalContext=true});var expanded=await Json(context);Assert.Equal(2,expanded.GetProperty("items").GetArrayLength());Assert.DoesNotContain("live-secret",expanded.ToString());
        Assert.Equal(2,(await data.Database.Collection("moderationAudit").WhereEqualTo("CaseId",id).GetSnapshotAsync()).Count);
    }
    [Fact]
    public async Task ExpiredResolvedEvidenceIsUnavailable_ButPendingAppealPreservesAccess()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        var record=data.Database.Collection("moderationCases").Document();await record.SetAsync(new Dictionary<string,object>{["Status"]="Dismissed",["Content"]="expired evidence",["ReviewedAt"]=Timestamp.FromDateTime(DateTime.UtcNow.AddDays(-31))});
        var path=$"/api/firebase-admin/moderation/cases/{record.Id}/evidence-access";
        using var expired=await host.SendAsync(HttpMethod.Post,path,token,new{purpose="Review resolved evidence"});Assert.Equal(HttpStatusCode.Gone,expired.StatusCode);
        await record.UpdateAsync("AppealStatus","Pending");
        using var held=await host.SendAsync(HttpMethod.Post,path,token,new{purpose="Resolve pending appeal"});Assert.Equal(HttpStatusCode.OK,held.StatusCode);
    }
    [Fact]
    public async Task SubjectQueueUsesOpaqueReferencesAndAuthenticatedPaginationCursors()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(uid,unsigned)=await host.SignInAsync();var token=host.Sign(unsigned);
        await data.Database.Collection("administrators").Document(uid).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
        for(var index=0;index<3;index++)await data.Database.Collection("moderationStates").Document("private-subject-"+index).SetAsync(new Dictionary<string,object>{["ConfirmedCount"]=1,["PrivateNote"]="do not expose"});
        using var first=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/states?pageSize=1",token);var page=await Json(first);
        var cursor=page.GetProperty("nextCursor").GetString();Assert.False(string.IsNullOrWhiteSpace(cursor));Assert.DoesNotContain("private-subject",page.ToString());Assert.DoesNotContain("PrivateNote",page.ToString());
        using var next=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/states?pageSize=1&cursor="+Uri.EscapeDataString(cursor!),token);var second=await Json(next);Assert.NotEqual(page.GetProperty("items")[0].GetProperty("id").GetString(),second.GetProperty("items")[0].GetProperty("id").GetString());
        using var manipulated=await host.SendAsync(HttpMethod.Get,"/api/firebase-admin/moderation/states?cursor=forged",token);Assert.Equal(HttpStatusCode.BadRequest,manipulated.StatusCode);
    }

}
