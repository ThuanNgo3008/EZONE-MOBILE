using System.Net;
using System.Text.Json;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR.Client;
using System.Threading.Channels;
using WebChatEIU.Services;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
using WebChatEIU.IntegrationTests.SignalRSecurity;
namespace WebChatEIU.IntegrationTests.IdentityReveal;

[Collection("Auth workflows")]
public sealed class IdentityRevealTests
{
    private const string Policy=FirebaseIdentityRevealService.Policy;
    private static object Consent(long epoch=0,string name="Offline Workflow Student")=>AuthWorkflowTestData.RevealConsent(epoch,name);
    private static async Task<JsonElement> Json(HttpResponseMessage response){Assert.Equal(HttpStatusCode.OK,response.StatusCode);using var parsed=JsonDocument.Parse(await response.Content.ReadAsStringAsync());return parsed.RootElement.Clone();}
    private static async Task<string> Room(AuthWorkflowTestData data,string a,string b)=>(await new FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;
    private static string Route(string room,string action="")=>$"/api/firebase-chat-rooms/{room}/reveal"+action;

    [Fact]
    public async Task DetailsDisclosureSnapshotsOnlyIndividuallyApprovedFieldsAfterMutualConsent()
    {
        const string policy = FirebaseIdentityRevealService.DetailsPolicy;
        await using var data = new AuthWorkflowTestData();
        await using var host = new HttpSecurityHost(data);
        await host.StartAsync();
        var (a, ua) = await host.SignInAsync();
        var (b, ub) = await host.SignInAsync();
        var at = host.Sign(ua);
        var bt = host.Sign(ub);
        var room = await Room(data, a, b);
        var firstProfile = data.Database.Collection("users").Document(a);
        var secondProfile = data.Database.Collection("users").Document(b);
        await firstProfile.UpdateAsync(new Dictionary<string, object> { ["Fullname"] = "First Private Name", ["MajorCode"] = "CIT", ["BirthYear"] = 2001 });
        await secondProfile.UpdateAsync(new Dictionary<string, object> { ["Fullname"] = "Second Private Name", ["MajorCode"] = "BBS", ["BirthYear"] = 2002 });

        async Task<JsonElement> View(string token)
        {
            using var response = await host.SendAsync(HttpMethod.Get, Route(room), token, revealPolicy: policy);
            Assert.True(response.Headers.CacheControl?.NoStore);
            return await Json(response);
        }
        Task<HttpResponseMessage> Approve(string token, JsonElement preview, params string[] fields) =>
            host.SendAsync(HttpMethod.Post, Route(room, "/consent"), token, new
            {
                epoch = preview.GetProperty("epoch").GetInt64(),
                policyVersion = policy,
                nameVersion = preview.GetProperty("nameVersion").GetString(),
                fields
            });

        var first = await View(at);
        var own = first.GetProperty("ownProfile");
        Assert.Equal("CIT", own.GetProperty("majorCode").GetString());
        Assert.Equal(2001, own.GetProperty("birthYear").GetInt32());
        Assert.DoesNotContain("Second Private Name", first.ToString());
        using var forged = await Approve(at, first, "displayName", "email");
        Assert.Equal(HttpStatusCode.BadRequest, forged.StatusCode);
        await firstProfile.UpdateAsync("BirthYear", 2003);
        using var stale = await Approve(at, first, "displayName", "birthYear");
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        using var offer = await Approve(at, await View(at), "displayName", "birthYear");
        Assert.Equal("Pending", (await Json(offer)).GetProperty("status").GetString());

        var second = await View(bt);
        Assert.Equal(JsonValueKind.Null, second.GetProperty("partnerProfile").ValueKind);
        Assert.DoesNotContain("First Private Name", second.ToString());
        using var nameOnly = await Approve(bt, second, "displayName");
        var completed = await Json(nameOnly);
        Assert.Equal("Revealed", completed.GetProperty("status").GetString());
        Assert.Equal(2003, completed.GetProperty("partnerProfile").GetProperty("birthYear").GetInt32());
        Assert.False(completed.GetProperty("partnerProfile").TryGetProperty("majorCode", out _));
        var firstView = await View(at);
        Assert.Single(firstView.GetProperty("partnerProfile").EnumerateObject());
        Assert.DoesNotContain("BBS", firstView.ToString());
        Assert.DoesNotContain("@eiu.edu.vn", completed.ToString());

        await firstProfile.UpdateAsync("BirthYear", 1999);
        Assert.Equal(2003, (await View(bt)).GetProperty("partnerProfile").GetProperty("birthYear").GetInt32());
    }
    [Fact]
    public async Task IndependentConsentProjectsOnlyExplicitNames_AndPreservesRoomAndMessagesAcrossReconnect()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();
        var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var at=host.Sign(ua);var bt=host.Sign(ub);var room=await Room(data,a,b);var separate=await Room(data,a,b);
        await data.Database.Collection("users").Document(a).UpdateAsync("Fullname","Bạn thử A");
        await data.Database.Collection("users").Document(b).UpdateAsync("Fullname","Local Learner B");
        var messages=data.Database.Collection("chatRooms").Document(room).Collection("messages");await messages.Document("existing-message").SetAsync(new Dictionary<string,object>{["Content"]="unchanged history",["SenderId"]=a,["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
        using var initial=await host.SendAsync(HttpMethod.Get,Route(room),at);var preview=await Json(initial);Assert.Null(preview.GetProperty("partnerProfile").GetString());Assert.Equal("Bạn thử A",preview.GetProperty("ownDisplayName").GetString());Assert.DoesNotContain("Local Learner B",preview.ToString());
        using var first=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent(name:"Bạn thử A"));var one=await Json(first);Assert.Equal("Pending",one.GetProperty("status").GetString());Assert.Equal(JsonValueKind.Null,one.GetProperty("partnerProfile").ValueKind);
        using var peer=await host.SendAsync(HttpMethod.Get,Route(room),bt);var pre=await Json(peer);Assert.DoesNotContain("Bạn thử A",pre.ToString());Assert.DoesNotContain(a,pre.ToString());
        using var second=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent(name:"Local Learner B"));var view=await Json(second);Assert.Equal("Revealed",view.GetProperty("status").GetString());Assert.Equal("Bạn thử A",view.GetProperty("partnerProfile").GetProperty("displayName").GetString());Assert.Single(view.GetProperty("partnerProfile").EnumerateObject());
        using var restored=await host.SendAsync(HttpMethod.Get,Route(room),host.Sign(ua));var again=await Json(restored);Assert.Equal("Local Learner B",again.GetProperty("partnerProfile").GetProperty("displayName").GetString());Assert.DoesNotContain(b,again.ToString());
        using var list=await host.SendAsync(HttpMethod.Get,"/api/firebase-chat-rooms",at);Assert.Equal(HttpStatusCode.OK,list.StatusCode);Assert.DoesNotContain("Local Learner B",await list.Content.ReadAsStringAsync());
        using var details=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-rooms/{room}",at);Assert.Equal(HttpStatusCode.OK,details.StatusCode);Assert.DoesNotContain("Local Learner B",await details.Content.ReadAsStringAsync());
        using var history=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-messages/{room}",at);Assert.Equal(HttpStatusCode.OK,history.StatusCode);Assert.Contains("unchanged history",await history.Content.ReadAsStringAsync());
        using var other=await host.SendAsync(HttpMethod.Get,Route(separate),at);Assert.Equal("Anonymous",(await Json(other)).GetProperty("status").GetString());
        Assert.Single((await messages.GetSnapshotAsync()).Documents);Assert.Equal("Active",(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<string>("Status"));
        using var cancel=await host.SendAsync(HttpMethod.Post,Route(room,"/cancel"),at,Consent());Assert.Equal(HttpStatusCode.Conflict,cancel.StatusCode);
    }
    [Fact]
    public async Task SimultaneousApprovalsCommitOnce_AndDuplicatesCannotChangeApprovedNames()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);
        var approvals=await Task.WhenAll(host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent()),host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent()));
        foreach(var approval in approvals){Assert.Equal(HttpStatusCode.OK,approval.StatusCode);approval.Dispose();}
        await data.Database.Collection("users").Document(b).UpdateAsync("Fullname","Updated Name");
        using var duplicate=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent(name:"Updated Name"));var view=await Json(duplicate);Assert.Equal("Offline Workflow Student",view.GetProperty("ownDisplayName").GetString());Assert.Equal(2,view.GetProperty("revision").GetInt64());
    }
    [Fact]
    public async Task CancelClearsBothOffers_AndStaleEpochAndCancellationRaceNeverRestoreConsent()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);
        using var first=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent());Assert.Equal(HttpStatusCode.OK,first.StatusCode);
        using var cancel=await host.SendAsync(HttpMethod.Post,Route(room,"/cancel"),bt,Consent());var reset=await Json(cancel);Assert.Equal(1,reset.GetProperty("epoch").GetInt64());Assert.Equal("Anonymous",reset.GetProperty("status").GetString());Assert.DoesNotContain("First Alias",reset.ToString());
        using var stale=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent());Assert.Equal(HttpStatusCode.Conflict,stale.StatusCode);
        var race=await Task.WhenAll(host.SendAsync(HttpMethod.Post,Route(room,"/cancel"),at,Consent(1)),host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent(1)));
        Assert.Equal(HttpStatusCode.OK,race[0].StatusCode);Assert.Contains(race[1].StatusCode,new[]{HttpStatusCode.OK,HttpStatusCode.Conflict});foreach(var response in race)response.Dispose();
        using var after=await host.SendAsync(HttpMethod.Get,Route(room),at);Assert.Equal("Anonymous",(await Json(after)).GetProperty("status").GetString());
    }
    [Fact]
    public async Task EverySensitiveReadAndWriteRejectsOutsidersClosedRestrictedAndBannedAccounts()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var(c,uc)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);var outsider=host.Sign(uc);
        foreach(var action in new[]{"","/consent","/cancel"}){using var denied=await host.SendAsync(action==""?HttpMethod.Get:HttpMethod.Post,Route(room,action),outsider,action==""?null:Consent());Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);}
        await data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["RestrictedUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(2))});
        foreach(var token in new[]{at,bt}){using var restricted=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),token,Consent());Assert.Equal(423,(int)restricted.StatusCode);}
        await data.Database.Collection("moderationStates").Document(a).UpdateAsync("RestrictedUntil",Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1)));
        using var one=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent());using var two=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent());Assert.Equal(HttpStatusCode.OK,two.StatusCode);
        await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
        using var banned=await host.SendAsync(HttpMethod.Get,Route(room),at);Assert.Equal(HttpStatusCode.Forbidden,banned.StatusCode);using var partner=await host.SendAsync(HttpMethod.Get,Route(room),bt);Assert.Equal(HttpStatusCode.Forbidden,partner.StatusCode);
        await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",false);await data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status","Closed");
        using var closed=await host.SendAsync(HttpMethod.Get,Route(room),at);Assert.Equal(HttpStatusCode.Conflict,closed.StatusCode);
    }
    [Fact]
    public async Task PendingConsentCannotSurviveSessionRevocation_AndLegacyFlagDoesNotGrantDisclosure()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);
        await data.Database.Collection("chatRooms").Document(room).UpdateAsync("IsRevealed",true);
        using var legacy=await host.SendAsync(HttpMethod.Get,Route(room),bt);Assert.Equal("Anonymous",(await Json(legacy)).GetProperty("status").GetString());
        using var bad=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,new{epoch=0,policyVersion=Policy,displayName="private@example.invalid"});Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);
        using var first=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent());Assert.Equal(HttpStatusCode.OK,first.StatusCode);
        var saved=(await data.Database.Collection("chatRooms").Document(room).GetSnapshotAsync()).GetValue<Dictionary<string,object>>("IdentityReveal");
        var approvedAt=((Timestamp)saved["OneAuthTime"]).ToDateTime();
        // Firebase revocation cutoffs have one-second precision: cross that known boundary before revoking.
        using(var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(3)))while(DateTime.UtcNow<=approvedAt.AddSeconds(1))await Task.Delay(25,deadline.Token);
        await data.Auth.RevokeRefreshTokensAsync(a);
        using var revoked=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent());Assert.Equal(HttpStatusCode.Forbidden,revoked.StatusCode);
    }
    [Fact]
    public async Task RealSignalRNotificationsAreRoomScopedMetadataOnly_AndDuplicateConsentDoesNotBroadcastAgain()
    {
        await using var scenario=new SignalRScenario();await scenario.StartAsync();var(a,ua)=await scenario.Host.SignInAsync();var(b,ub)=await scenario.Host.SignInAsync();var(c,uc)=await scenario.Host.SignInAsync();var room=await scenario.CreateRoomAsync(a,b);var other=await scenario.CreateRoomAsync(a,c);
        var first=scenario.CreateConnection(scenario.Host.Sign(ua));var second=scenario.CreateConnection(scenario.Host.Sign(ub));var outsider=scenario.CreateConnection(scenario.Host.Sign(uc));
        var events=Channel.CreateUnbounded<IdentityRevealChanged>();var foreign=new List<IdentityRevealChanged>();
        first.On<IdentityRevealChanged>("IdentityRevealChanged",e=>events.Writer.TryWrite(e));outsider.On<IdentityRevealChanged>("IdentityRevealChanged",e=>{lock(foreign)foreign.Add(e);});
        await first.StartAsync();await second.StartAsync();await outsider.StartAsync();await first.InvokeAsync("JoinRoom",room);await second.InvokeAsync("JoinRoom",room);await outsider.InvokeAsync("JoinRoom",other);
        using var consent=await scenario.Host.SendAsync(HttpMethod.Post,Route(room,"/consent"),scenario.Host.Sign(ua),Consent());Assert.Equal(HttpStatusCode.OK,consent.StatusCode);
        using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(5));var signal=await events.Reader.ReadAsync(deadline.Token);Assert.Equal(room,signal.RoomId);Assert.Equal(1,signal.Revision);Assert.Equal(3,typeof(IdentityRevealChanged).GetProperties().Length);
        using var duplicate=await scenario.Host.SendAsync(HttpMethod.Post,Route(room,"/consent"),scenario.Host.Sign(ua),Consent());Assert.Equal(HttpStatusCode.OK,duplicate.StatusCode);Assert.False(events.Reader.TryRead(out _));Assert.Empty(foreign);
        await first.StopAsync();await first.StartAsync();await first.InvokeAsync("JoinRoom",room);using var state=await scenario.Host.SendAsync(HttpMethod.Get,Route(room),scenario.Host.Sign(ua));Assert.Equal("Pending",(await Json(state)).GetProperty("status").GetString());
    }
    [Fact]
    public async Task FinalApprovalRacingCancellationHasExactlyOneAuthoritativeOutcome()
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);
        using var first=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent());Assert.Equal(HttpStatusCode.OK,first.StatusCode);
        var race=await Task.WhenAll(host.SendAsync(HttpMethod.Post,Route(room,"/cancel"),at,Consent()),host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent()));
        using var read=await host.SendAsync(HttpMethod.Get,Route(room),at);var state=await Json(read);
        if(race[0].StatusCode==HttpStatusCode.OK){Assert.Equal(HttpStatusCode.Conflict,race[1].StatusCode);Assert.Equal("Anonymous",state.GetProperty("status").GetString());Assert.Equal(JsonValueKind.Null,state.GetProperty("partnerProfile").ValueKind);Assert.Equal(1,state.GetProperty("epoch").GetInt64());}
        else{Assert.Equal(HttpStatusCode.Conflict,race[0].StatusCode);Assert.Equal(HttpStatusCode.OK,race[1].StatusCode);Assert.Equal("Revealed",state.GetProperty("status").GetString());Assert.Equal("Offline Workflow Student",state.GetProperty("partnerProfile").GetProperty("displayName").GetString());}
        foreach(var response in race)response.Dispose();
    }

    [Fact]
    public async Task ProfileChangesInvalidatePreview_AndCompletedLegacyAliasesRemainScoped()
    {
        await using var data = new AuthWorkflowTestData();
        await using var host = new HttpSecurityHost(data);
        await host.StartAsync();
        var (a, first) = await host.SignInAsync();
        var (b, _) = await host.SignInAsync();
        var token = host.Sign(first);
        var room = await Room(data, a, b);
        using var preview = await host.SendAsync(HttpMethod.Get, Route(room), token);
        Assert.Equal("Offline Workflow Student", (await Json(preview)).GetProperty("ownDisplayName").GetString());
        await data.Database.Collection("users").Document(a).UpdateAsync("Fullname", "New Registered Name");
        using var stale = await host.SendAsync(HttpMethod.Post, Route(room, "/consent"), token, Consent());
        Assert.Equal(HttpStatusCode.Conflict, stale.StatusCode);
        var legacy = new Dictionary<string,object>
        {
            ["PolicyVersion"] = FirebaseIdentityRevealService.LegacyPolicy,
            ["Binding"] = FirebaseTextModerationService.CaseKey(a, room, b),
            ["Epoch"] = 2L, ["Revision"] = 5L, ["OneConsent"] = true,
            ["OneName"] = "Old First Alias", ["TwoName"] = "Old Second Alias"
        };
        var document = data.Database.Collection("chatRooms").Document(room);
        await document.UpdateAsync("IdentityReveal", legacy);
        using var readPending = await host.SendAsync(HttpMethod.Get, Route(room), token);
        var pending = await Json(readPending);
        Assert.False(pending.GetProperty("ownConsented").GetBoolean());
        Assert.Equal(3, pending.GetProperty("epoch").GetInt64());
        Assert.Equal(Policy, pending.GetProperty("policyVersion").GetString());
        Assert.DoesNotContain("Alias", pending.ToString());
        legacy["TwoConsent"] = true;
        legacy["Completed"] = true;
        await document.UpdateAsync("IdentityReveal", legacy);
        using var readCompleted = await host.SendAsync(HttpMethod.Get, Route(room), token, revealPolicy: FirebaseIdentityRevealService.DetailsPolicy);
        var complete = await Json(readCompleted);
        Assert.Equal(FirebaseIdentityRevealService.LegacyPolicy, complete.GetProperty("policyVersion").GetString());
        Assert.Equal("Old Second Alias", complete.GetProperty("partnerProfile").GetProperty("displayName").GetString());
        Assert.DoesNotContain("New Registered Name", complete.ToString());
    }
    [Theory]
    [InlineData("disabled")]
    [InlineData("deleted")]
    [InlineData("restricted")]
    public async Task CompletedDisclosureNeverBypassesFreshAccountAndRestrictionChecks(string denial)
    {
        await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var room=await Room(data,a,b);var at=host.Sign(ua);var bt=host.Sign(ub);
        // A warning alone remains eligible.
        await data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["ConfirmedCount"]=1});
        using var one=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),at,Consent());Assert.Equal(HttpStatusCode.OK,one.StatusCode);
        using var two=await host.SendAsync(HttpMethod.Post,Route(room,"/consent"),bt,Consent());Assert.Equal("Revealed",(await Json(two)).GetProperty("status").GetString());
        if(denial=="disabled")await data.Auth.UpdateUserAsync(new FirebaseAdmin.Auth.UserRecordArgs{Uid=a,Disabled=true});
        else if(denial=="deleted")await data.Auth.DeleteUserAsync(a);
        else await data.Database.Collection("moderationStates").Document(a).UpdateAsync("RestrictedUntil",Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(2)));
        foreach(var token in new[]{at,bt}){using var denied=await host.SendAsync(HttpMethod.Get,Route(room),token);Assert.NotEqual(HttpStatusCode.OK,denied.StatusCode);Assert.DoesNotContain("partnerProfile",await denied.Content.ReadAsStringAsync());if(denial=="restricted")Assert.Equal(423,(int)denied.StatusCode);}
    }

}
