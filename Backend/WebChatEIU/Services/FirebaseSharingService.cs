using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR;
using System.Security.Cryptography;
using System.Text;
using WebChatEIU.Hubs;
using WebChatEIU.Models.Firestore;
namespace WebChatEIU.Services;
public sealed record UploadIntent(string Kind,string Mime,long Bytes,string OperationId);
public sealed record LocationIntent(double Latitude,double Longitude,double Accuracy,int Minutes,string OperationId);
public sealed record LocationUpdate(long ExpectedVersion,double Latitude,double Longitude,double Accuracy);
public sealed class FirebaseSharingService(FirestoreDb db,FirebaseIdentityRevealService reveal,PrivateMediaFiles files,
    FirebaseChatConnections connections,IHubContext<FirebaseChatHub> hub,IConfiguration config,FirebaseAdmin.Auth.FirebaseAuth auth) {
    public static void Id(string id){if(string.IsNullOrWhiteSpace(id)||id.Length>128||id.Contains('/')||id is "." or "..")throw new ArgumentException();}
    public static T V<T>(DocumentSnapshot d,string k,T fallback)=>d.Exists&&d.ContainsField(k)?d.GetValue<T>(k):fallback;
    private bool CloudDemo => db.ProjectId == "ezone-afa80" && config.GetValue<bool>("CloudDemo:Enabled") &&
        string.IsNullOrEmpty(Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST"));
    internal static CollectionReference UploadRecords(FirestoreDb database) =>
        database.Collection(database.ProjectId == "ezone-afa80" ? "cloudDemoSharingUploads" : "sharingUploads");
    private CollectionReference Uploads => UploadRecords(db);
    private CollectionReference Quotas => db.Collection(CloudDemo ? "cloudDemoSharingQuotas" : "sharingQuotas");
    private CollectionReference Locations => db.Collection(CloudDemo ? "cloudDemoSharingLive" : "sharingLive");
    internal bool IsEnabled => config.GetValue<bool>("Sharing:Enabled") && (CloudDemo ||
        db.ProjectId == "demo-ezone-regression" && Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST") == "127.0.0.1:8085");
    private void Enabled(){if(!IsEnabled)throw new InvalidOperationException("sharing_disabled");}
    private static string Key(string uid,string room,string operation){if(operation is null||operation.Length is <8 or >80||!operation.All(c=>char.IsAsciiLetterOrDigit(c)||c=='-'))throw new ArgumentException();return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(uid+"\0"+room+"\0"+operation))).ToLowerInvariant();}
    private async Task Account(FirebaseBearerSession.Session session,CancellationToken ct){var status=await FirebaseBearerSession.GetAccountStatusAsync(auth,session.Uid,ct);if(status.Unavailable)throw new HttpRequestException();var account=await auth.GetUserAsync(session.Uid,ct);if(account.Disabled||!account.EmailVerified||session.ExpiresAt<=DateTime.UtcNow||!status.Allows(session))throw new UnauthorizedAccessException();}
    private DocumentReference Room(string id){Id(id);return db.Collection("chatRooms").Document(id);}
    internal async Task<object> Operation(string roomId, string operationId, FirebaseBearerSession.Session session, CancellationToken ct)
    {
        Enabled();
        await Account(session, ct);
        var room = Room(roomId);
        var id = Key(session.Uid, roomId, operationId);
        return await db.RunTransactionAsync(async tx =>
        {
            await Guard(tx, room, session.Uid, false);
            var message = await tx.GetSnapshotAsync(room.Collection("messages").Document(id));
            if (message.Exists && V(message, "SenderId", "") == session.Uid && !V(message, "Recalled", false))
                return (object)new { status = "Committed", messageId = id };
            var upload = await tx.GetSnapshotAsync(Uploads.Document(id));
            return new { status = V(upload, "Status", "Missing") };
        }, cancellationToken: ct);
    }
    private async Task Guard(Transaction tx,DocumentReference reference,string uid,bool write) {
        var room=await tx.GetSnapshotAsync(reference);if(!room.Exists)throw new KeyNotFoundException();
        var a=V(room,"User1Id","");var b=V(room,"User2Id","");if(uid!=a&&uid!=b)throw new UnauthorizedAccessException();
        if(V(room,"Status","")!="Active")throw new InvalidOperationException("sharing_not_active");
        var state=V(room,"IdentityReveal",new Dictionary<string,object>());
        if(!state.TryGetValue("Completed",out var complete)||complete is not true||!state.TryGetValue("Binding",out var binding)||!Equals(binding,FirebaseTextModerationService.CaseKey(a,reference.Id,b))||!state.TryGetValue("PolicyVersion",out var policy)||!FirebaseIdentityRevealService.SupportedPolicy(policy)||!state.TryGetValue("OneConsent",out var one)||one is not true||!state.TryGetValue("TwoConsent",out var two)||two is not true)throw new UnauthorizedAccessException();
        foreach(var user in new[]{a,b}){var profile=await tx.GetSnapshotAsync(db.Collection("users").Document(user));if(!V(profile,"IsActive",false)||V(profile,"IsDeleted",false)||V(profile,"IsBanned",false))throw new UnauthorizedAccessException();}
        if(write&&await FirebaseAccessPolicy.RestrictedAsync(tx,db,uid))throw new ModerationRejectedException("chat_restricted");
    }
    internal async Task<object> Initiate(string roomId,UploadIntent intent,FirebaseBearerSession.Session session,CancellationToken ct){
        Enabled();if(intent.Kind is not ("Image" or "Video")||intent.Kind=="Image"&&intent.Mime is not ("image/png" or "image/jpeg")||intent.Kind=="Video"&&intent.Mime!="video/mp4"||intent.Bytes<16||intent.Bytes>(intent.Kind=="Image"?8L:24L)*1024*1024)throw new ArgumentException();
        await reveal.ExecuteAsync(roomId,session,"read",null,ct);var room=Room(roomId);var id=Key(session.Uid,roomId,intent.OperationId);var upload=Uploads.Document(id);
        return await db.RunTransactionAsync(async tx=>{await Guard(tx,room,session.Uid,true);var old=await tx.GetSnapshotAsync(upload);if(old.Exists){if(V(old,"Kind","")!=intent.Kind||V(old,"DeclaredMime",V(old,"Mime",""))!=intent.Mime||V(old,"Bytes",0L)!=intent.Bytes)throw new InvalidOperationException("sharing_conflict");if(V(old,"Status","") is "Cancelled" or "Expired")throw new InvalidOperationException("sharing_expired");return (object)new{uploadId=id,expiresAt=V(old,"ExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime()};}
            var quotaRef=Quotas.Document(session.Uid);var quota=await tx.GetSnapshotAsync(quotaRef);var used=V(quota,"TotalUploads",0L);if(used>=10)throw new InvalidOperationException("sharing_quota");tx.Set(quotaRef,new Dictionary<string,object>{["TotalUploads"]=used+1});
            var expiry=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(10));tx.Create(upload,new Dictionary<string,object>{["RoomId"]=roomId,["Owner"]=session.Uid,["Kind"]=intent.Kind,["Mime"]=intent.Mime,["DeclaredMime"]=intent.Mime,["Bytes"]=intent.Bytes,["Status"]="Pending",["ExpiresAt"]=expiry,["NeedsCleanup"]=false});return (object)new{uploadId=id,expiresAt=expiry.ToDateTime()};},cancellationToken:ct);
    }
    internal async Task<object> Upload(string roomId,string id,Stream stream,FirebaseBearerSession.Session session,CancellationToken ct){
        Enabled();Id(id);if(id.Length!=64||!id.All(Uri.IsHexDigit))throw new ArgumentException();await reveal.ExecuteAsync(roomId,session,"read",null,ct);var room=Room(roomId);var reference=Uploads.Document(id);string kind="",mime="";long expected=0;
        var already=await db.RunTransactionAsync(async tx=>{await Guard(tx,room,session.Uid,true);var u=await tx.GetSnapshotAsync(reference);if(!u.Exists||V(u,"RoomId","")!=roomId||V(u,"Owner","")!=session.Uid)throw new UnauthorizedAccessException();if(V(u,"Status","")=="Complete")return true;if(V(u,"ExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime()<=DateTime.UtcNow||V(u,"Status","") is not ("Pending" or "Failed"))throw new InvalidOperationException("sharing_expired");kind=V(u,"Kind","");mime=V(u,"Mime","");expected=V(u,"Bytes",0L);tx.Update(reference,"Status","Uploading");return false;},cancellationToken:ct);
        if(already)return new{messageId=id};
        try {
            await using(var output=new FileStream(files.FilePath(id,".input"),FileMode.Create,FileAccess.Write,FileShare.None,65536,true)){
                var buffer=new byte[65536];long total=0;int read;while((read=await stream.ReadAsync(buffer,ct))>0){total+=read;if(total>expected||total>24L*1024*1024)throw new ArgumentException("invalid_media_size");await output.WriteAsync(buffer.AsMemory(0,read),ct);}if(total!=expected)throw new ArgumentException("invalid_media_size");}
            var info=await files.Validate(id,kind,mime,ct);await reveal.ExecuteAsync(roomId,session,"read",null,ct);
            await db.RunTransactionAsync(async tx=>{await Guard(tx,room,session.Uid,true);var u=await tx.GetSnapshotAsync(reference);if(V(u,"Status","")!="Uploading"||V(u,"ExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime()<=DateTime.UtcNow)throw new InvalidOperationException("sharing_expired");
                tx.Create(room.Collection("messages").Document(id),new Dictionary<string,object>{["SenderId"]=session.Uid,["Content"]="",["Kind"]=kind,["CreatedAt"]=Timestamp.GetCurrentTimestamp(),["Version"]=0L,["MediaMime"]=info.Mime,["MediaBytes"]=info.Bytes,["MediaWidth"]=info.Width,["MediaHeight"]=info.Height,["MediaDuration"]=info.Duration});
                tx.Update(reference,new Dictionary<string,object>{["Status"]="Complete",["NeedsCleanup"]=false,["ExpiresAt"]=FieldValue.Delete,["Mime"]=info.Mime});tx.Update(room,"UpdatedAt",Timestamp.GetCurrentTimestamp());return true;},cancellationToken:ct);
            if(File.Exists(files.FilePath(id,".input")))File.Delete(files.FilePath(id,".input"));await Notify(roomId,id,0,session);return new{messageId=id};
        }catch {using var budget=new CancellationTokenSource(TimeSpan.FromSeconds(5));try{await db.RunTransactionAsync(async tx=>{var u=await tx.GetSnapshotAsync(reference);if(V(u,"Status","")=="Uploading"){tx.Update(reference,new Dictionary<string,object>{["Status"]="Failed",["NeedsCleanup"]=true});return true;}return false;},cancellationToken:budget.Token);}catch{} throw;}
    }
    internal async Task Cancel(string roomId,string id,FirebaseBearerSession.Session session,CancellationToken ct){Enabled();await Account(session,ct);Id(id);var reference=Uploads.Document(id);await db.RunTransactionAsync(async tx=>{await Guard(tx,Room(roomId),session.Uid,false);var u=await tx.GetSnapshotAsync(reference);if(V(u,"RoomId","")!=roomId||V(u,"Owner","")!=session.Uid)throw new UnauthorizedAccessException();if(V(u,"Status","")=="Complete")throw new InvalidOperationException("sharing_committed");tx.Update(reference,new Dictionary<string,object>{["Status"]="Cancelled",["NeedsCleanup"]=true});return true;},cancellationToken:ct);}
    private static void Coordinates(double lat,double lon,double accuracy){if(!double.IsFinite(lat)||!double.IsFinite(lon)||!double.IsFinite(accuracy)||lat is <-90 or >90||lon is <-180 or >180||accuracy is <0 or >10000)throw new ArgumentException();}
    internal async Task<object> Location(string roomId,LocationIntent intent,FirebaseBearerSession.Session session,CancellationToken ct){
        Enabled();Coordinates(intent.Latitude,intent.Longitude,intent.Accuracy);if(intent.Minutes is not (0 or 1 or 5 or 15))throw new ArgumentException();await reveal.ExecuteAsync(roomId,session,"read",null,ct);var room=Room(roomId);var id=Key(session.Uid,roomId,intent.OperationId);var message=room.Collection("messages").Document(id);
        await db.RunTransactionAsync(async tx=>{await Guard(tx,room,session.Uid,true);var old=await tx.GetSnapshotAsync(message);if(old.Exists)return false;var now=Timestamp.GetCurrentTimestamp();var expiry=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(intent.Minutes==0?15:intent.Minutes));
            tx.Create(message,new Dictionary<string,object>{["SenderId"]=session.Uid,["Content"]="",["Kind"]=intent.Minutes==0?"Location":"LiveLocation",["CreatedAt"]=now,["Version"]=0L,["Latitude"]=intent.Latitude,["Longitude"]=intent.Longitude,["Accuracy"]=intent.Accuracy,["LocationAt"]=now,["ShareExpiresAt"]=expiry,["ShareLeaseUntil"]=intent.Minutes==0?expiry:Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(30)),["LiveStopped"]=false});
            tx.Create(Locations.Document(id),new Dictionary<string,object>{["RoomId"]=roomId,["LeaseUntil"]=intent.Minutes==0?expiry:Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(30))});tx.Update(room,"UpdatedAt",now);return true;},cancellationToken:ct);await Notify(roomId,id,0,session);return new{messageId=id};
    }
    internal async Task<object> UpdateLocation(string roomId,string id,LocationUpdate intent,bool stop,FirebaseBearerSession.Session session,CancellationToken ct){
        Enabled();await Account(session,ct);Id(id);Coordinates(intent.Latitude,intent.Longitude,intent.Accuracy);var room=Room(roomId);var reference=room.Collection("messages").Document(id);
        var version=await db.RunTransactionAsync(async tx=>{await Guard(tx,room,session.Uid,!stop);var m=await tx.GetSnapshotAsync(reference);if(!m.Exists||V(m,"SenderId","")!=session.Uid)throw new UnauthorizedAccessException();if(V(m,"Kind","")!="LiveLocation")throw new InvalidOperationException("sharing_not_live");if(stop&&V(m,"LiveStopped",false))return V(m,"Version",0L);if(!stop&&(V(m,"Recalled",false)||V(m,"LiveStopped",false)||V(m,"ShareExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime()<=DateTime.UtcNow||V(m,"ShareLeaseUntil",Timestamp.GetCurrentTimestamp()).ToDateTime()<=DateTime.UtcNow||V(m,"Version",0L)!=intent.ExpectedVersion))throw new InvalidOperationException("sharing_expired");
            var next=V(m,"Version",0L)+1;var now=Timestamp.GetCurrentTimestamp();var values=new Dictionary<string,object>{["Version"]=next,["LiveStopped"]=stop};
            if(stop){values["Latitude"]=FieldValue.Delete;values["Longitude"]=FieldValue.Delete;values["Accuracy"]=FieldValue.Delete;values["ShareLeaseUntil"]=now;}
            else{values["Latitude"]=intent.Latitude;values["Longitude"]=intent.Longitude;values["Accuracy"]=intent.Accuracy;values["LocationAt"]=now;values["ShareLeaseUntil"]=Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(30));}
            tx.Update(reference,values);tx.Set(Locations.Document(id),new Dictionary<string,object>{["RoomId"]=roomId,["LeaseUntil"]=stop?now:Timestamp.FromDateTime(DateTime.UtcNow.AddSeconds(30))});return next;},cancellationToken:ct);await Notify(roomId,id,version,session);return new{messageId=id,version};
    }
    internal async Task<object> Read(string roomId,string id,FirebaseBearerSession.Session session,CancellationToken ct){Enabled();await Account(session,ct);Id(id);return await db.RunTransactionAsync(async tx=>{await Guard(tx,Room(roomId),session.Uid,false);var m=await tx.GetSnapshotAsync(Room(roomId).Collection("messages").Document(id));if(!m.Exists||V(m,"Recalled",false))throw new KeyNotFoundException();var kind=V(m,"Kind","Text");var version=V(m,"Version",0L);if(kind is "Image" or "Video")return (object)new{messageId=id,kind,version,mime=V(m,"MediaMime",""),bytes=V(m,"MediaBytes",0L),width=V(m,"MediaWidth",0L),height=V(m,"MediaHeight",0L),duration=V(m,"MediaDuration",0d)};
        if(kind is not ("Location" or "LiveLocation"))throw new ArgumentException();var active=!V(m,"LiveStopped",false)&&V(m,"ShareExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime()>DateTime.UtcNow&&V(m,"ShareLeaseUntil",Timestamp.GetCurrentTimestamp()).ToDateTime()>DateTime.UtcNow;
        return new{messageId=id,kind,version,active,expiresAt=V(m,"ShareExpiresAt",Timestamp.GetCurrentTimestamp()).ToDateTime(),latitude=active?V<double?>(m,"Latitude",null):null,longitude=active?V<double?>(m,"Longitude",null):null,accuracy=active?V<double?>(m,"Accuracy",null):null};},cancellationToken:ct);}
    internal async Task<(Stream File,string Mime)> Download(string roomId,string id,FirebaseBearerSession.Session session,CancellationToken ct){await Read(roomId,id,session,ct);var u=await Uploads.Document(id).GetSnapshotAsync(ct);if(V(u,"RoomId","")!=roomId||V(u,"Status","")!="Complete")throw new KeyNotFoundException();return(File.OpenRead(files.FilePath(id)),V(u,"Mime","application/octet-stream"));}
    private async Task Notify(string room,string id,long version,FirebaseBearerSession.Session s){using var budget=new CancellationTokenSource(TimeSpan.FromSeconds(5));try{await connections.BroadcastAsync(room,new(s.Uid,s.AuthenticatedAt,s.ExpiresAt),(_,ids)=>hub.Clients.Clients(ids).SendAsync("SharingChanged",new{roomId=room,messageId=id,version},budget.Token),budget.Token).WaitAsync(budget.Token);}catch{/* REST fallback; never repeat a committed mutation. */}}
    public async Task<bool> Cleanup(CancellationToken ct){
        if(config["Sharing:Enabled"]!="true")return false;Enabled();
        var workAttempted = false;
        var expired=await Uploads.WhereLessThanOrEqualTo("ExpiresAt",Timestamp.GetCurrentTimestamp()).Limit(50).GetSnapshotAsync(ct);
        var dirty=await Uploads.WhereEqualTo("NeedsCleanup",true).Limit(50).GetSnapshotAsync(ct);
        foreach(var candidate in expired.Documents.Concat(dirty.Documents).DistinctBy(d=>d.Id)){
            var claimed=await db.RunTransactionAsync(async tx=>{
                var d=await tx.GetSnapshotAsync(candidate.Reference);
                if(!d.Exists||V(d,"EvidenceHeld",false))return false;
                var overdue=d.ContainsField("ExpiresAt")&&d.GetValue<Timestamp>("ExpiresAt").ToDateTime()<=DateTime.UtcNow;
                var status=V(d,"Status","");
                if(!overdue&&(!V(d,"NeedsCleanup",false)||status=="Uploading"))return false;
                tx.Update(d.Reference,new Dictionary<string,object>{["Status"]="Cleaning",["NeedsCleanup"]=true});return true;
            },cancellationToken:ct);
            if(!claimed)continue;
            // Keep the short retry cadence if local deletion or the final state
            // update fails. This changes scheduling only, never authorization.
            workAttempted = true;
            try{files.Delete(candidate.Id);await candidate.Reference.UpdateAsync(new Dictionary<string,object>{["Status"]=candidate.ContainsField("ExpiresAt")&&candidate.GetValue<Timestamp>("ExpiresAt").ToDateTime()>DateTime.UtcNow&&V(candidate,"Status","")=="Failed"?"Failed":"Expired",["ExpiresAt"]=candidate.ContainsField("ExpiresAt")&&candidate.GetValue<Timestamp>("ExpiresAt").ToDateTime()>DateTime.UtcNow?(object)candidate.GetValue<Timestamp>("ExpiresAt"):FieldValue.Delete,["NeedsCleanup"]=false},cancellationToken:ct);}catch(IOException){/* Active cancelled stream: bounded next cleanup cycle, never publish it. */}
        }
        var locations=await Locations.WhereLessThanOrEqualTo("LeaseUntil",Timestamp.GetCurrentTimestamp()).Limit(50).GetSnapshotAsync(ct);
        foreach(var d in locations.Documents){var removed=await db.RunTransactionAsync(async tx=>{var pointer=await tx.GetSnapshotAsync(d.Reference);if(!pointer.Exists||V(pointer,"LeaseUntil",Timestamp.GetCurrentTimestamp()).ToDateTime()>DateTime.UtcNow)return false;var reference=Room(V(pointer,"RoomId","")).Collection("messages").Document(d.Id);var m=await tx.GetSnapshotAsync(reference);if(m.Exists)tx.Update(reference,new Dictionary<string,object>{["LiveStopped"]=true,["Latitude"]=FieldValue.Delete,["Longitude"]=FieldValue.Delete,["Accuracy"]=FieldValue.Delete,["Version"]=V(m,"Version",0L)+1});tx.Delete(d.Reference);return true;},cancellationToken:ct);workAttempted |= removed;}
        return workAttempted;
    }

}
public sealed class SharingCleanupWorker(IServiceScopeFactory scopes, ILogger<SharingCleanupWorker> logger) : BackgroundService
{
    private readonly AdaptiveCleanupCadence cadence = new();

    protected override async Task ExecuteAsync(CancellationToken ct)
    {
        try
        {
            while (!ct.IsCancellationRequested)
            {
                await Task.Delay(cadence.Delay, ct);
                try
                {
                    using var operation = FirestoreReadGuard.Enter("sharing cleanup");
                    using var scope = scopes.CreateScope();
                    cadence.RecordSuccess(await scope.ServiceProvider.GetRequiredService<FirebaseSharingService>().Cleanup(ct));
                }
                catch (FirestoreQuotaException) { cadence.RecordFailure(); /* Guard logs the cooldown. */ }
                catch (Exception) when (!ct.IsCancellationRequested)
                {
                    cadence.RecordFailure();
                    logger.LogWarning("Sharing cleanup cycle unavailable.");
                }
            }
        }
        catch (OperationCanceledException) when (ct.IsCancellationRequested) { }
    }
}

internal sealed class AdaptiveCleanupCadence
{
    public const int MinimumMinutes = 1;
    public const int MaximumMinutes = 5;
    private int currentMinutes = MinimumMinutes;

    public TimeSpan Delay => TimeSpan.FromMinutes(currentMinutes);

    public void RecordSuccess(bool workAttempted) => currentMinutes = workAttempted
        ? MinimumMinutes
        : Math.Min(MaximumMinutes, currentMinutes + 1);

    public void RecordFailure() => currentMinutes = MinimumMinutes;
}
