using System.Net;
using System.Text.Json;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
namespace WebChatEIU.IntegrationTests.Profile;
[Collection("Auth workflows")]
public sealed class ProfileTests {
 [Fact] public async Task OwnProfileEditsAreAllowlistedAndDoNotChangeRoomIdentities(){
  await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var token=host.Sign(ua);var room=await new WebChatEIU.Services.FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda");
  using var denied=await host.SendAsync(HttpMethod.Get,"/api/firebase-profile");Assert.Equal(HttpStatusCode.Unauthorized,denied.StatusCode);
  var input=new{fullname="Local Profile",majorCode="CIT",cohort="K23",birthYear=2003,interests=new[]{"Music","Books","Games"},anonymousAnimal="Anonymous Cat",email="other@eiu.edu.vn",isBanned=true,userId=b};
  using var update=await host.SendAsync(HttpMethod.Patch,"/api/firebase-profile",token,input);Assert.Equal(HttpStatusCode.OK,update.StatusCode);var body=await update.Content.ReadAsStringAsync();Assert.DoesNotContain(a,body);Assert.DoesNotContain(b,body);Assert.DoesNotContain("IsBanned",body);using var view=JsonDocument.Parse(body);Assert.Equal("Anonymous Cat",view.RootElement.GetProperty("anonymousAnimal").GetString());Assert.NotEqual("other@eiu.edu.vn",view.RootElement.GetProperty("email").GetString());
  var raw=await data.Database.Collection("users").Document(a).GetSnapshotAsync();Assert.False(raw.GetValue<bool>("IsBanned"));var stored=await data.Database.Collection("chatRooms").Document(room.RoomId).GetSnapshotAsync();Assert.Equal("Anonymous Fox",stored.GetValue<string>("User1Nickname"));Assert.Equal("Anonymous Panda",stored.GetValue<string>("User2Nickname"));
  foreach (var animal in new[] { "Bunny", "Hamster", "Penguin", "Shiba", "Raccoon", "Red Panda", "Capybara" })
  {
   var selected = "Anonymous " + animal;
   using var choice = await host.SendAsync(HttpMethod.Patch, "/api/firebase-profile", token,
    new { input.fullname, input.majorCode, input.cohort, input.birthYear, input.interests, anonymousAnimal = selected });
   Assert.Equal(HttpStatusCode.OK, choice.StatusCode);
   using var saved = JsonDocument.Parse(await choice.Content.ReadAsStringAsync());
   Assert.Equal(selected, saved.RootElement.GetProperty("anonymousAnimal").GetString());
  }
  var unchangedRoom = await stored.Reference.GetSnapshotAsync();
  Assert.Equal("Anonymous Fox", unchangedRoom.GetValue<string>("User1Nickname"));
  Assert.Equal("Anonymous Panda", unchangedRoom.GetValue<string>("User2Nickname"));
  using var invalid=await host.SendAsync(HttpMethod.Patch,"/api/firebase-profile",token,new{input.fullname,input.majorCode,input.cohort,input.birthYear,input.interests,anonymousAnimal="Unknown Animal"});Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
 }
 [Fact]public async Task ReturningUnverifiedUserGetsExplicitRestrictedEvidence(){
  await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,u)=await host.SignInAsync(verified:false);using var r=await host.SendAsync(HttpMethod.Get,"/api/firebase-session/me",host.Sign(u));Assert.Equal(HttpStatusCode.Forbidden,r.StatusCode);using var json=JsonDocument.Parse(await r.Content.ReadAsStringAsync());Assert.Equal("email_verification_required",json.RootElement.GetProperty("code").GetString());Assert.Equal(a,json.RootElement.GetProperty("userId").GetString());using var p=await host.SendAsync(HttpMethod.Get,"/api/firebase-profile",host.Sign(u));Assert.Equal(HttpStatusCode.Forbidden,p.StatusCode);
 }
 [Fact]public async Task BannedProfileCannotReadOrWrite(){await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync();var(a,u)=await host.SignInAsync();await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);using var r=await host.SendAsync(HttpMethod.Get,"/api/firebase-profile",host.Sign(u));Assert.Equal(HttpStatusCode.Forbidden,r.StatusCode);}
}
