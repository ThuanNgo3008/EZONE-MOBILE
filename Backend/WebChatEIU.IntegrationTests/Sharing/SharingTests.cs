using System.Net;
using System.Text.Json;
using System.Diagnostics;
using Google.Cloud.Firestore;
using WebChatEIU.Services;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
namespace WebChatEIU.IntegrationTests.Sharing;
[Collection("Auth workflows")]
public sealed class SharingTests {
 private static string Tools=>Environment.GetEnvironmentVariable("EZONE_MEDIA_TOOLS")??throw new InvalidOperationException("Approved local media tools required.");
 private static async Task<JsonElement> Json(HttpResponseMessage r){Assert.Equal(HttpStatusCode.OK,r.StatusCode);using var doc=JsonDocument.Parse(await r.Content.ReadAsStringAsync());return doc.RootElement.Clone();}
 private static string Route(string room,string path)=>$"/api/firebase-chat-rooms/{room}/sharing/{path}";
 private static async Task<string> Room(AuthWorkflowTestData data,HttpSecurityHost host,string a,string b,string at,string bt,bool revealed=true){var id=(await new FirebaseChatRoomService(data.Database).CreateRoomAsync(a,b,"Anonymous Fox","Anonymous Panda")).RoomId;if(revealed){foreach(var token in new[]{at,bt}){using var r=await host.SendAsync(HttpMethod.Post,$"/api/firebase-chat-rooms/{id}/reveal/consent",token,AuthWorkflowTestData.RevealConsent());Assert.Equal(HttpStatusCode.OK,r.StatusCode);}}return id;}
 private sealed class Files:IAsyncDisposable {
  public string Root=Path.Combine(Path.GetTempPath(),"ezone-sharing-"+Guid.NewGuid().ToString("N"));
  public Files(){Directory.CreateDirectory(Root);}
  public async Task<byte[]> Generate(string kind,string color="blue"){var target=Path.Combine(Root,kind=="Image"?"fixture.png":"fixture.mp4");using var p=new Process{StartInfo=new ProcessStartInfo(Path.Combine(Tools,"ffmpeg.exe")){UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true}};foreach(var arg in new[]{"-y","-v","error","-f","lavfi","-i","color=c="+color+":s=64x64:r=1","-t","1","-metadata","comment=PRIVATE_GPS_METADATA"}.Concat(kind=="Image"?new[]{"-frames:v","1"}:new[]{"-c:v","libx264","-pix_fmt","yuv420p"}).Append(target))p.StartInfo.ArgumentList.Add(arg);p.Start();var error=p.StandardError.ReadToEndAsync();await p.WaitForExitAsync();Assert.Equal(0,p.ExitCode);await error;var bytes=await File.ReadAllBytesAsync(target);
        if(kind=="Image"){
            var text=System.Text.Encoding.UTF8.GetBytes("Comment\0PRIVATE_GPS_METADATA");var chunk=new byte[text.Length+12];System.Buffers.Binary.BinaryPrimitives.WriteInt32BigEndian(chunk,text.Length);System.Text.Encoding.ASCII.GetBytes("tEXt").CopyTo(chunk,4);text.CopyTo(chunk,8);uint crc=0xffffffff;foreach(var value in chunk.Skip(4).Take(text.Length+4)){crc^=value;for(var n=0;n<8;n++)crc=(crc&1)!=0?(crc>>1)^0xedb88320:crc>>1;}System.Buffers.Binary.BinaryPrimitives.WriteUInt32BigEndian(chunk.AsSpan(chunk.Length-4),crc^0xffffffff);bytes=bytes[..^12].Concat(chunk).Concat(bytes[^12..]).ToArray();
        }
        Assert.Contains("PRIVATE_GPS_METADATA",System.Text.Encoding.UTF8.GetString(bytes));return bytes;}
  public ValueTask DisposeAsync(){var full=Path.GetFullPath(Root);if(!full.StartsWith(Path.GetFullPath(Path.GetTempPath())+"ezone-sharing-",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();Directory.Delete(full,true);return ValueTask.CompletedTask;}
 }
 private static object Intent(string kind,int size,string op="fixture-operation-one")=>new{kind,mime=kind=="Image"?"image/png":"video/mp4",bytes=size,operationId=op};
 [Fact]
 public async Task ActiveMutualRevealDoesNotEnableUnconfiguredSharing()
 {
    await using var data = new AuthWorkflowTestData();
    await using var host = new HttpSecurityHost(data);
    await host.StartAsync();
    var (a, ua) = await host.SignInAsync();
    var (b, ub) = await host.SignInAsync();
    var at = host.Sign(ua);
    var room = await Room(data, host, a, b, at, host.Sign(ub));
    using var detail = await host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{room}", at);
    var view = await Json(detail);
    Assert.Equal("Active", view.GetProperty("status").GetString());
    Assert.True(view.GetProperty("isRevealed").GetBoolean());
    Assert.False(view.GetProperty("sharingEnabled").GetBoolean());
    using var init = await host.SendAsync(HttpMethod.Post, Route(room, "uploads"), at, Intent("Image", 32));
    Assert.Equal(HttpStatusCode.Conflict, init.StatusCode);
    using var error = JsonDocument.Parse(await init.Content.ReadAsStringAsync());
    Assert.Equal("sharing_disabled", error.RootElement.GetProperty("code").GetString());
 }
 [Fact]
 public async Task ProfilePhotoIsSanitizedAndOnlySharedWithExplicitMutualRoomConsent()
 {
    const string policy = FirebaseIdentityRevealService.VisualPolicy;
    const string profileRoute = "/api/firebase-profile";
    await using var files = new Files();
    await using var data = new AuthWorkflowTestData();
    await using var host = new HttpSecurityHost(data);
    var objects = Path.Combine(files.Root, "objects");
    await host.StartAsync(sharingRoot: objects, mediaTools: Tools);
    var (a, ua) = await host.SignInAsync();
    var (b, ub) = await host.SignInAsync();
    var (_, uc) = await host.SignInAsync();
    var at = host.Sign(ua);
    var bt = host.Sign(ub);
    var room = await Room(data, host, a, b, at, bt, revealed: false);
    var legacy = await Room(data, host, a, b, at, bt);
    var source = "data:image/png;base64," + Convert.ToBase64String(await files.Generate("Image"));

    Task<HttpResponseMessage> Save(string photo) => host.SendAsync(HttpMethod.Patch, profileRoute, at,
        new { fullname = "First Local Profile", majorCode = "CIT", cohort = "K23", birthYear = 2002,
            interests = new[]{"Music", "Books", "Games"}, profilePhoto = photo });
    async Task<JsonElement> View(string token, string id)
    {
        using var read = await host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{id}/reveal", token, revealPolicy: policy);
        Assert.True(read.Headers.CacheControl?.NoStore);
        return await Json(read);
    }
    Task<HttpResponseMessage> Approve(string token, string roomId, JsonElement preview, params string[] fields) =>
        host.SendAsync(HttpMethod.Post, $"/api/firebase-chat-rooms/{roomId}/reveal/consent", token,
            new { epoch = preview.GetProperty("epoch").GetInt64(), policyVersion = policy,
                nameVersion = preview.GetProperty("nameVersion").GetString(), fields });

    using var invalid = await Save("https://example.invalid/private.jpg");
    Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    using var saved = await Save(source);
    var thumbnail = (await Json(saved)).GetProperty("profilePhoto").GetString()!;
    const string jpegPrefix = "data:image/jpeg;base64,";
    Assert.StartsWith(jpegPrefix, thumbnail);
    var jpeg = Convert.FromBase64String(thumbnail[jpegPrefix.Length..]);
    Assert.Equal(new byte[] { 255, 216, 255 }, jpeg[..3]);
    Assert.DoesNotContain("PRIVATE_GPS_METADATA", System.Text.Encoding.UTF8.GetString(jpeg));
    Assert.Empty(Directory.EnumerateFiles(objects));

    var own = await View(at, room);
    Assert.Equal(thumbnail, own.GetProperty("ownProfile").GetProperty("profilePhoto").GetString());
    Assert.Single((await View(bt, legacy)).GetProperty("partnerProfile").EnumerateObject());
    using var first = await Approve(at, room, own, "displayName", "majorCode", "cohort", "birthYear", "profilePhoto");
    Assert.Equal("Pending", (await Json(first)).GetProperty("status").GetString());
    var pending = await View(bt, room);
    Assert.Equal(JsonValueKind.Null, pending.GetProperty("partnerProfile").ValueKind);
    Assert.DoesNotContain(thumbnail, pending.ToString());
    using var second = await Approve(bt, room, pending, "displayName");
    var partner = (await Json(second)).GetProperty("partnerProfile");
    Assert.Equal("First Local Profile", partner.GetProperty("displayName").GetString());
    Assert.Equal("CIT", partner.GetProperty("majorCode").GetString());
    Assert.Equal("K23", partner.GetProperty("cohort").GetString());
    Assert.Equal(2002, partner.GetProperty("birthYear").GetInt32());
    Assert.Equal(thumbnail, partner.GetProperty("profilePhoto").GetString());
    Assert.Equal(5, partner.EnumerateObject().Count());
    Assert.Single((await View(at, room)).GetProperty("partnerProfile").EnumerateObject());
    Assert.Equal(partner.ToString(), (await View(bt, room)).GetProperty("partnerProfile").ToString());

    var secondRoom = (await new FirebaseChatRoomService(data.Database)
        .CreateRoomAsync(a, b, "Anonymous Fox", "Anonymous Panda")).RoomId;
    var secondOwn = await View(at, secondRoom);
    using var secondFirst = await Approve(at, secondRoom, secondOwn,
        "displayName", "majorCode", "cohort", "birthYear", "profilePhoto");
    var secondPending = await View(bt, secondRoom);
    using var secondSecond = await Approve(bt, secondRoom, secondPending,
        "displayName", "majorCode", "cohort", "birthYear", "profilePhoto");
    Assert.Equal("Revealed", (await Json(secondSecond)).GetProperty("status").GetString());

    using var outsider = await host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{room}/reveal", host.Sign(uc), revealPolicy: policy);
    Assert.Equal(HttpStatusCode.Forbidden, outsider.StatusCode);

    var replacementSource = "data:image/png;base64," +
        Convert.ToBase64String(await files.Generate("Image", "red"));
    using var replaced = await Save(replacementSource);
    Assert.Equal(HttpStatusCode.OK, replaced.StatusCode);
    var replacementPhoto = (await Json(replaced)).GetProperty("profilePhoto").GetString()!;
    Assert.NotEqual(thumbnail, replacementPhoto);
    foreach (var roomId in new[] { room, secondRoom })
    {
        var refreshed = (await View(bt, roomId)).GetProperty("partnerProfile");
        Assert.Equal(replacementPhoto, refreshed.GetProperty("profilePhoto").GetString());
        Assert.Equal("First Local Profile", refreshed.GetProperty("displayName").GetString());
    }

    var anonymousRoom = (await new FirebaseChatRoomService(data.Database)
        .CreateRoomAsync(a, b, "Anonymous Fox", "Anonymous Panda")).RoomId;
    var anonymousView = await View(bt, anonymousRoom);
    Assert.Equal(JsonValueKind.Null, anonymousView.GetProperty("partnerProfile").ValueKind);
    Assert.DoesNotContain(replacementPhoto, anonymousView.ToString());

    using var removed = await Save("");
    Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
    foreach (var roomId in new[] { room, secondRoom })
    {
        var afterRemoval = (await View(bt, roomId)).GetProperty("partnerProfile");
        Assert.False(afterRemoval.TryGetProperty("profilePhoto", out _));
        Assert.Equal("K23", afterRemoval.GetProperty("cohort").GetString());
    }
 }
 [Theory][InlineData("Image")][InlineData("Video")]
 public async Task RealMediaValidationProtectedRetrievalAndRecall(string kind){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var(c,uc)=await host.SignInAsync();var at=host.Sign(ua);var bt=host.Sign(ub);var room=await Room(data,host,a,b,at,bt);var bytes=await fs.Generate(kind);
  using var init=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,Intent(kind,bytes.Length));var id=(await Json(init)).GetProperty("uploadId").GetString()!;Assert.Equal(64,id.Length);
  using var rejected=await host.SendMediaAsync(Route(room,"uploads/"+id),host.Sign(uc),bytes);Assert.Equal(HttpStatusCode.Forbidden,rejected.StatusCode);
  using var upload=await host.SendMediaAsync(Route(room,"uploads/"+id),at,bytes);Assert.Equal(id,(await Json(upload)).GetProperty("messageId").GetString());
  using var duplicate=await host.SendMediaAsync(Route(room,"uploads/"+id),at,bytes);Assert.Equal(HttpStatusCode.OK,duplicate.StatusCode);
  using var read=await host.SendAsync(HttpMethod.Get,Route(room,id),bt);var payload=await Json(read);Assert.Equal(kind,payload.GetProperty("kind").GetString());Assert.DoesNotContain(a,payload.ToString());Assert.DoesNotContain("objects",payload.ToString());
  using var forbidden=await host.SendAsync(HttpMethod.Get,Route(room,id+"/content"),host.Sign(uc));Assert.Equal(HttpStatusCode.Forbidden,forbidden.StatusCode);
  using var anonymous=await host.SendAsync(HttpMethod.Get,Route(room,id+"/content"));Assert.Equal(HttpStatusCode.Unauthorized,anonymous.StatusCode);
  using var content=await host.SendAsync(HttpMethod.Get,Route(room,id+"/content"),bt);Assert.Equal(HttpStatusCode.OK,content.StatusCode);var saved=await content.Content.ReadAsByteArrayAsync();Assert.True(saved.Length>16);Assert.DoesNotContain("PRIVATE_GPS_METADATA",System.Text.Encoding.UTF8.GetString(saved));Assert.Equal("no-store",content.Headers.CacheControl!.ToString());
  using var recall=await host.SendAsync(HttpMethod.Post,$"/api/firebase-chat-messages/{room}/{id}/recall",at,new{expectedVersion=0,operationId="recall-operation-one"});Assert.Equal(HttpStatusCode.OK,recall.StatusCode);
  using var revoked=await host.SendAsync(HttpMethod.Get,Route(room,id+"/content"),bt);Assert.Equal(HttpStatusCode.NotFound,revoked.StatusCode);await host.CleanupSharingAsync();Assert.False(File.Exists(Path.Combine(fs.Root,"objects",id+".data")));
 }
 [Fact] public async Task PendingCancelFailureRetryAndCleanupAreNotPublicOrFakeUploads(){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var at=host.Sign(ua);var room=await Room(data,host,a,b,at,host.Sign(ub));
  foreach(var intent in new[]{new{kind="Image",mime="text/html",bytes=200,operationId="invalid-mime"},new{kind="Video",mime="video/mp4",bytes=25*1024*1024,operationId="invalid-size"}}){using var bad=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,intent);Assert.Equal(HttpStatusCode.BadRequest,bad.StatusCode);}
  using var initial=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,Intent("Image",32));var id=(await Json(initial)).GetProperty("uploadId").GetString()!;using var invalid=await host.SendMediaAsync(Route(room,"uploads/"+id),at,new byte[32]);Assert.Equal(HttpStatusCode.BadRequest,invalid.StatusCode);
  await host.CleanupSharingAsync();Assert.False(File.Exists(Path.Combine(fs.Root,"objects",id+".input")));
  var good=await fs.Generate("Image");using var next=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,Intent("Image",good.Length,"another-operation"));var other=(await Json(next)).GetProperty("uploadId").GetString()!;
  using var shortBody=await host.SendMediaAsync(Route(room,"uploads/"+other),at,new byte[16]);Assert.Equal(HttpStatusCode.BadRequest,shortBody.StatusCode);using var retry=await host.SendMediaAsync(Route(room,"uploads/"+other),at,good);Assert.Equal(HttpStatusCode.OK,retry.StatusCode);await host.CleanupSharingAsync();Assert.True(File.Exists(Path.Combine(fs.Root,"objects",other+".data")));
  using var cancel=await host.SendAsync(HttpMethod.Post,Route(room,"uploads/"+id+"/cancel"),at,new{});Assert.Equal(HttpStatusCode.OK,cancel.StatusCode);using var stale=await host.SendMediaAsync(Route(room,"uploads/"+id),at,new byte[32]);Assert.Equal(HttpStatusCode.Conflict,stale.StatusCode);
  using var traversal=await host.SendAsync(HttpMethod.Get,Route(room,"..%2f..%2fappsettings.json/content"),at);Assert.NotEqual(HttpStatusCode.OK,traversal.StatusCode);
 }
 [Theory][InlineData("restricted")][InlineData("banned")][InlineData("anonymous")][InlineData("closed")]
 public async Task SendingCannotBypassRestrictionsOrReveal(string denial){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var at=host.Sign(ua);var room=await Room(data,host,a,b,at,host.Sign(ub),denial!="anonymous");
  if(denial=="restricted")await data.Database.Collection("moderationStates").Document(a).SetAsync(new Dictionary<string,object>{["RestrictedUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(1))});if(denial=="banned")await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);if(denial=="closed")await data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status","Closed");
  using var location=await host.SendAsync(HttpMethod.Post,Route(room,"location"),at,new{latitude=10.0,longitude=106.0,accuracy=20.0,minutes=0,operationId="location-operation"});Assert.NotEqual(HttpStatusCode.OK,location.StatusCode);
  using var upload=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,Intent("Image",32));Assert.NotEqual(HttpStatusCode.OK,upload.StatusCode);Assert.Empty((await data.Database.Collection("chatRooms").Document(room).Collection("messages").GetSnapshotAsync()).Documents);
  if (denial == "closed")
  {
      Assert.Equal(HttpStatusCode.Conflict, location.StatusCode);
      Assert.Equal(HttpStatusCode.Conflict, upload.StatusCode);
      using var error = JsonDocument.Parse(await upload.Content.ReadAsStringAsync());
      Assert.Equal("sharing_not_active", error.RootElement.GetProperty("code").GetString());
  }
 }
 [Fact] public async Task OneTimeAndLiveArePrivateFiniteStopCannotBeReactivatedAndRoomStatesIndependent(){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var(c,uc)=await host.SignInAsync();var at=host.Sign(ua);var bt=host.Sign(ub);var room=await Room(data,host,a,b,at,bt);var other=await Room(data,host,a,b,at,bt);
  using var once=await host.SendAsync(HttpMethod.Post,Route(room,"location"),at,new{latitude=10.0,longitude=106.0,accuracy=20.0,minutes=0,operationId="once-operation"});var point=(await Json(once)).GetProperty("messageId").GetString()!;
  using var forbidden=await host.SendAsync(HttpMethod.Get,Route(room,point),host.Sign(uc));Assert.Equal(HttpStatusCode.Forbidden,forbidden.StatusCode);using var wrongRoom=await host.SendAsync(HttpMethod.Get,Route(other,point),bt);Assert.Equal(HttpStatusCode.NotFound,wrongRoom.StatusCode);
  using var live=await host.SendAsync(HttpMethod.Post,Route(room,"location"),at,new{latitude=11.0,longitude=107.0,accuracy=10.0,minutes=1,operationId="live-operation"});var id=(await Json(live)).GetProperty("messageId").GetString()!;
  using var peerUpdate=await host.SendAsync(HttpMethod.Post,Route(room,id+"/update"),bt,new{expectedVersion=0,latitude=12.0,longitude=108.0,accuracy=20.0});Assert.Equal(HttpStatusCode.Forbidden,peerUpdate.StatusCode);
  using var update=await host.SendAsync(HttpMethod.Post,Route(room,id+"/update"),at,new{expectedVersion=0,latitude=12.0,longitude=108.0,accuracy=20.0});Assert.Equal(1,(await Json(update)).GetProperty("version").GetInt64());
  using var stale=await host.SendAsync(HttpMethod.Post,Route(room,id+"/update"),at,new{expectedVersion=0,latitude=13.0,longitude=109.0,accuracy=20.0});Assert.Equal(HttpStatusCode.Conflict,stale.StatusCode);
  using var stop=await host.SendAsync(HttpMethod.Post,Route(room,id+"/stop"),at,new{});Assert.Equal(HttpStatusCode.OK,stop.StatusCode);using var stopped=await host.SendAsync(HttpMethod.Get,Route(room,id),bt);var hidden=await Json(stopped);Assert.False(hidden.GetProperty("active").GetBoolean());Assert.Equal(JsonValueKind.Null,hidden.GetProperty("latitude").ValueKind);
  using var again=await host.SendAsync(HttpMethod.Post,Route(room,id+"/update"),at,new{expectedVersion=2,latitude=13.0,longitude=109.0,accuracy=20.0});Assert.Equal(HttpStatusCode.Conflict,again.StatusCode);
  await data.Database.Collection("chatRooms").Document(room).Collection("messages").Document(point).UpdateAsync("ShareExpiresAt",Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1)));
  using var expired=await host.SendAsync(HttpMethod.Get,Route(room,point),bt);Assert.False((await Json(expired)).GetProperty("active").GetBoolean());
  using var history=await host.SendAsync(HttpMethod.Get,$"/api/firebase-chat-messages/{room}",bt);var dto=await Json(history);Assert.DoesNotContain("latitude",dto.ToString());Assert.DoesNotContain("longitude",dto.ToString());
 }
 [Fact] public async Task ReportedMediaHasOnlyCaseSpecificAuditedAccessAndNoStudentHistoryBackdoor(){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var at=host.Sign(ua);var bt=host.Sign(ub);var room=await Room(data,host,a,b,at,bt);var bytes=await fs.Generate("Image");using var init=await host.SendAsync(HttpMethod.Post,Route(room,"uploads"),at,Intent("Image",bytes.Length));var id=(await Json(init)).GetProperty("uploadId").GetString()!;using var uploaded=await host.SendMediaAsync(Route(room,"uploads/"+id),at,bytes);Assert.Equal(HttpStatusCode.OK,uploaded.StatusCode);
  var report=await new FirebaseReportService(data.Database).CreateReportAsync(room,b,"Message","Relevant fixture evidence",reportedMessageId:id);Assert.True((await data.Database.Collection("sharingUploads").Document(id).GetSnapshotAsync()).GetValue<bool>("EvidenceHeld"));
  using var normal=await host.SendAsync(HttpMethod.Get,Route(room,id+"/content"),bt);Assert.NotEqual(HttpStatusCode.OK,normal.StatusCode);
  var route=$"/api/firebase-admin/moderation/reports/{report}/media/{id}/access";using var denied=await host.SendAsync(HttpMethod.Post,route,at,new{purpose="Review reported image evidence"});Assert.Equal(HttpStatusCode.Forbidden,denied.StatusCode);
  await data.Database.Collection("administrators").Document(b).SetAsync(new Dictionary<string,object>{["IsActive"]=true,["Roles"]=new[]{"moderator"}});
  using var noPurpose=await host.SendAsync(HttpMethod.Post,route,bt,new{purpose=""});Assert.Equal(HttpStatusCode.BadRequest,noPurpose.StatusCode);
  using var allowed=await host.SendAsync(HttpMethod.Post,route,bt,new{purpose="Review reported image evidence"});Assert.Equal(HttpStatusCode.OK,allowed.StatusCode);Assert.True((await allowed.Content.ReadAsByteArrayAsync()).Length>16);
  Assert.NotEmpty((await data.Database.Collection("moderationAudit").WhereEqualTo("CaseId",report).GetSnapshotAsync()).Documents);await host.CleanupSharingAsync();Assert.True(File.Exists(Path.Combine(fs.Root,"objects",id+".data")));
 }
 [Theory][InlineData("lease")][InlineData("deadline")][InlineData("closed")][InlineData("banned")][InlineData("disabled")]
 public async Task LiveAccessAndUpdatesFailClosedOnExpiryClosureOrAccountDenial(string reason){
  await using var fs=new Files();await using var data=new AuthWorkflowTestData();await using var host=new HttpSecurityHost(data);await host.StartAsync(sharingRoot:Path.Combine(fs.Root,"objects"),mediaTools:Tools);var(a,ua)=await host.SignInAsync();var(b,ub)=await host.SignInAsync();var at=host.Sign(ua);var room=await Room(data,host,a,b,at,host.Sign(ub));
  using var created=await host.SendAsync(HttpMethod.Post,Route(room,"location"),at,new{latitude=10.0,longitude=106.0,accuracy=10.0,minutes=1,operationId="live-policy-fixture"});var id=(await Json(created)).GetProperty("messageId").GetString()!;var reference=data.Database.Collection("chatRooms").Document(room).Collection("messages").Document(id);var past=Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(-1));
  if(reason=="lease")await reference.UpdateAsync("ShareLeaseUntil",past);
  if(reason=="deadline")await reference.UpdateAsync("ShareExpiresAt",past);
  if(reason=="closed")await data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status","Closed");
  if(reason=="banned")await data.Database.Collection("users").Document(a).UpdateAsync("IsBanned",true);
  if(reason=="disabled")await data.Auth.UpdateUserAsync(new FirebaseAdmin.Auth.UserRecordArgs{Uid=a,Disabled=true});
  using var view=await host.SendAsync(HttpMethod.Get,Route(room,id),at);
  if(reason is "lease" or "deadline"){var value=await Json(view);Assert.False(value.GetProperty("active").GetBoolean());Assert.Equal(JsonValueKind.Null,value.GetProperty("latitude").ValueKind);}else Assert.NotEqual(HttpStatusCode.OK,view.StatusCode);
  using var update=await host.SendAsync(HttpMethod.Post,Route(room,id+"/update"),at,new{expectedVersion=0,latitude=11.0,longitude=107.0,accuracy=10.0});Assert.NotEqual(HttpStatusCode.OK,update.StatusCode);
  if(reason is "lease" or "deadline"){await data.Database.Collection("sharingLive").Document(id).UpdateAsync("LeaseUntil",past);await host.CleanupSharingAsync();Assert.False((await reference.GetSnapshotAsync()).ContainsField("Latitude"));}
 }

}
