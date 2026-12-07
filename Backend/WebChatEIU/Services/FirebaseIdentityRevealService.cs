using FirebaseAdmin.Auth;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using WebChatEIU.Hubs;

namespace WebChatEIU.Services;

public sealed record IdentityRevealRequest(long Epoch, string PolicyVersion, string? NameVersion,
    string? DisplayName = null, string[]? Fields = null);
public sealed record IdentityRevealProfile(string DisplayName,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? MajorCode = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] int? BirthYear = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? Cohort = null,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] string? ProfilePhoto = null);
public sealed record IdentityRevealView(string RoomId, string Status, long Epoch, long Revision,
    bool OwnConsented, bool PartnerConsented, string PolicyVersion, string[] DisclosedFields,
    string? OwnDisplayName, IdentityRevealProfile? PartnerProfile, string? NameVersion,
    [property: JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)] IdentityRevealProfile? OwnProfile = null);
public sealed record IdentityRevealChanged(string RoomId, long Epoch, long Revision);
internal sealed class IdentityRevealInactiveRoomException : InvalidOperationException;

public sealed class FirebaseIdentityRevealService(FirestoreDb database, FirebaseAuth auth,
    FirebaseChatConnections connections, IHubContext<FirebaseChatHub> hub,
    ILogger<FirebaseIdentityRevealService> logger)
{
    public const string Policy = "registered-profile-name-v2";
    public const string DetailsPolicy = "registered-profile-details-v3";
    public const string LegacyVisualPolicy = "registered-profile-visual-v4";
    public const string VisualPolicy = "registered-profile-visual-v5";
    public const string LegacyPolicy = "room-display-name-v1";
    private static T Value<T>(DocumentSnapshot doc,string key,T fallback) => doc.ContainsField(key)?doc.GetValue<T>(key):fallback;
    private static T Field<T>(Dictionary<string,object> map,string key,T fallback) => map.TryGetValue(key,out var value)&&value is T typed?typed:fallback;
    private static void Id(string value){if(string.IsNullOrWhiteSpace(value)||value.Length>128||value.Contains('/'))throw new ArgumentException();}
    private static string? ProfileName(DocumentSnapshot profile)
    {
        var name = Value(profile, "Fullname", "").Trim();
        return name.Length is > 0 and <= 100 && !name.Contains('@') && !name.Any(char.IsControl)
            ? name : null;
    }
    private static string? NameVersion(string? name) =>
        name is null ? null : Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(name)));
    private static bool IncludesDetails(string policy) => policy is DetailsPolicy or LegacyVisualPolicy or VisualPolicy;
    private static bool IncludesCohort(string policy) => policy is LegacyVisualPolicy or VisualPolicy;
    private static string? ProfilePhoto(DocumentSnapshot profile) =>
        PrivateMediaFiles.StoredProfilePhoto(Value(profile,"ProfilePhoto",(string?)null));
    private static string? ProfileCode(string code) =>
        code.Length is > 0 and <= 20 && code.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_') ? code : null;
    private static IdentityRevealProfile? Profile(DocumentSnapshot profile, string policy)
    {
        if (ProfileName(profile) is not { } name) return null;
        if (!IncludesDetails(policy)) return new(name);
        var code = Value(profile, "MajorCode", "").Trim();
        var year = Value(profile, "BirthYear", (long?)null);
        return new(name,
            ProfileCode(code), year >= 1900 && year <= DateTime.UtcNow.Year ? (int?)year : null,
            IncludesCohort(policy) ? ProfileCode(Value(profile,"Cohort","").Trim()) : null,
            policy == LegacyVisualPolicy ? ProfilePhoto(profile) : null);
    }
    private static string? PreviewVersion(IdentityRevealProfile? profile, string policy) =>
        NameVersion(IncludesDetails(policy) && profile != null ? JsonSerializer.Serialize(profile) : profile?.DisplayName);
    private static string[] SharedFields(IdentityRevealProfile? profile) =>
        ["displayName", ..(profile?.MajorCode is null ? Array.Empty<string>() : ["majorCode"]),
         ..(profile?.BirthYear is null ? Array.Empty<string>() : ["birthYear"]),
         ..(profile?.Cohort is null ? Array.Empty<string>() : ["cohort"]),
         ..(profile?.ProfilePhoto is null ? Array.Empty<string>() : ["profilePhoto"])];
    internal static string? AuthorizedCurrentPhoto(Dictionary<string, object> state, string? currentPhoto)
    {
        return Field(state,"Completed",false) &&
            Field(state,"OneConsent",false) && Field(state,"TwoConsent",false)
            ? currentPhoto : null;
    }
    internal static bool MatchesAuthorizedParticipants(string roomUser1, string roomUser2,
        string expectedUser1, string expectedUser2, string? expectedPeer, string sessionUid)
    {
        if (string.IsNullOrWhiteSpace(roomUser1) || string.IsNullOrWhiteSpace(roomUser2) || roomUser1 == roomUser2)
            return false;
        return expectedPeer is null
            ? roomUser1 == expectedUser1 && roomUser2 == expectedUser2
            : expectedPeer != sessionUid &&
              ((roomUser1 == sessionUid && roomUser2 == expectedPeer) ||
               (roomUser2 == sessionUid && roomUser1 == expectedPeer));
    }
    private static IdentityRevealProfile SharedProfile(Dictionary<string,object> state, string slot, string policy, string? currentPhoto = null) =>
        new(Field(state,slot+"Name",""),
            IncludesDetails(policy) ? Field(state,slot+"MajorCode",(string?)null) : null,
            IncludesDetails(policy) && Field(state,slot+"BirthYear",0L) is >= 1900 and <= 9999 and var year ? (int)year : null,
            IncludesCohort(policy) ? Field(state,slot+"Cohort",(string?)null) : null,
            AuthorizedCurrentPhoto(state,currentPhoto));
    internal static bool SupportedPolicy(object? policy) => policy is Policy or LegacyPolicy or DetailsPolicy or LegacyVisualPolicy or VisualPolicy;
    private static bool AllowedField(string policy, string field) =>
        field is "displayName" or "majorCode" or "birthYear" ||
        (policy is LegacyVisualPolicy or VisualPolicy) && field == "cohort" ||
        policy == LegacyVisualPolicy && field == "profilePhoto";
    internal async Task<IdentityRevealView> ExecuteAsync(string roomId,FirebaseBearerSession.Session session,
        string action,IdentityRevealRequest? request,CancellationToken ct,string? expectedPeer=null,string? preferredPolicy=null)
    {
        Id(roomId);
        if(action is not ("read" or "consent" or "cancel"))throw new ArgumentException();
        if(action!="read"&&(request is null||request.Epoch<0||request.PolicyVersion is not (Policy or DetailsPolicy or LegacyVisualPolicy or VisualPolicy)||request.DisplayName is not null))throw new ArgumentException();
        if(action=="consent"&&request!.NameVersion?.Length!=64)throw new ArgumentException();
        if(request?.Fields is { } fields && (action != "consent" || !IncludesDetails(request.PolicyVersion) ||
           fields.Length is < 1 or > 5 || fields.Distinct(StringComparer.Ordinal).Count() != fields.Length ||
           !fields.Contains("displayName") || fields.Any(field => !AllowedField(request.PolicyVersion,field))))
            throw new ArgumentException();
        if (action == "consent" && IncludesDetails(request!.PolicyVersion) && request.Fields is null) throw new ArgumentException();
        var reference=database.Collection("chatRooms").Document(roomId);
        string expectedUser1;
        string expectedUser2;
        if (expectedPeer is null)
        {
            var initial=await reference.GetSnapshotAsync(ct);
            if(!initial.Exists)throw new KeyNotFoundException();
            expectedUser1=Value(initial,"User1Id","");
            expectedUser2=Value(initial,"User2Id","");
            if(expectedUser1==expectedUser2||string.IsNullOrWhiteSpace(expectedUser1)||
               string.IsNullOrWhiteSpace(expectedUser2)||session.Uid!=expectedUser1&&session.Uid!=expectedUser2)
                throw new UnauthorizedAccessException();
        }
        else
        {
            // Call signaling already owns this peer pair from its server-authorized
            // call state. Let the transaction validate the room against that pair
            // instead of reading the room once here and again inside the transaction.
            if(string.IsNullOrWhiteSpace(expectedPeer)||expectedPeer==session.Uid)
                throw new UnauthorizedAccessException();
            expectedUser1=session.Uid;
            expectedUser2=expectedPeer;
        }
        // Per-request Firebase checks fail closed; saved pending consent is revocation checked below.
        var accountResults=await Task.WhenAll(new[]{expectedUser1,expectedUser2}.Select(async uid=>{
            var status=await FirebaseBearerSession.GetAccountStatusAsync(auth,uid,ct);
            if(status.Unavailable)throw new HttpRequestException();
            if(status.ValidAfter is null)throw new UnauthorizedAccessException();
            var account=await auth.GetUserAsync(uid,ct);
            if(account.Disabled||!account.EmailVerified)throw new UnauthorizedAccessException();
            return (Uid:uid,Status:status);
        }));
        var accounts=accountResults.ToDictionary(x=>x.Uid,x=>x.Status,StringComparer.Ordinal);
        if(session.ExpiresAt<=DateTime.UtcNow||!accounts[session.Uid].Allows(session))throw new UnauthorizedAccessException();
        var result=await database.RunTransactionAsync(async tx=>{
            var room=await tx.GetSnapshotAsync(reference);
            if(!room.Exists)throw new UnauthorizedAccessException();
            var u1=Value(room,"User1Id","");var u2=Value(room,"User2Id","");
            if(!MatchesAuthorizedParticipants(u1,u2,expectedUser1,expectedUser2,expectedPeer,session.Uid)||
               !accounts.ContainsKey(u1)||!accounts.ContainsKey(u2))throw new UnauthorizedAccessException();
            if(Value(room,"Status","")!="Active")throw new IdentityRevealInactiveRoomException();
            var profiles=await Task.WhenAll(new[]{u1,u2}.Select(uid=>tx.GetSnapshotAsync(database.Collection("users").Document(uid))));
            foreach(var member in profiles)if(!member.Exists||!Value(member,"IsActive",false)||Value(member,"IsDeleted",false)||Value(member,"IsBanned",false))throw new UnauthorizedAccessException();
            var restricted=await Task.WhenAll(new[]{u1,u2}.Select(uid=>FirebaseAccessPolicy.RestrictedAsync(tx,database,uid)));
            if(restricted.Any(value=>value))throw new ModerationRejectedException("chat_restricted");
            var binding=FirebaseTextModerationService.CaseKey(u1,roomId,u2);
            var state=Value(room,"IdentityReveal",new Dictionary<string,object>());
            var policy=Field(state,"PolicyVersion",(request?.PolicyVersion ?? preferredPolicy) switch {
                VisualPolicy => VisualPolicy, LegacyVisualPolicy => LegacyVisualPolicy, DetailsPolicy => DetailsPolicy, _ => Policy });
            if(state.Count>0&&(Field(state,"Binding","")!=binding||!SupportedPolicy(policy)))throw new UnauthorizedAccessException();
            // A legacy IsRevealed flag without the new consent record is not proof of mutual consent.
            var epoch=Field(state,"Epoch",0L);var revision=Field(state,"Revision",0L);
            var revealed=Field(state,"Completed",false);
            if(revealed&&(!Field(state,"OneConsent",false)||!Field(state,"TwoConsent",false)||
                string.IsNullOrWhiteSpace(Field(state,"OneName",""))||
                string.IsNullOrWhiteSpace(Field(state,"TwoName",""))))throw new UnauthorizedAccessException();
            var slot=session.Uid==u1?"One":"Two";var other=slot=="One"?"Two":"One";
            if(policy==LegacyPolicy&&!revealed){
                // Pending alias consent never authorizes a registered name.
                policy=Policy;
                state=new(){["Epoch"]=++epoch,["Revision"]=++revision};
            }
            var ownIndex = session.Uid==u1?0:1;
            var profile = Profile(profiles[ownIndex], policy);
            if(action!="read"&&(request!.Epoch!=epoch||request.PolicyVersion!=policy))throw new InvalidOperationException();
            bool changed=false;
            if(action=="cancel"){
                if(revealed)throw new InvalidOperationException();
                // Even a cancellation from Anonymous advances the epoch: a concurrent stale approval cannot survive it.
                // An empty consent epoch can negotiate either supported client policy on its next read.
                state=new(){["Binding"]=binding,["Epoch"]=epoch+1,["Revision"]=revision+1};changed=true;
            }else if(action=="consent"&&!revealed){
                if(Field(state,slot+"Consent",false)){
                    var savedFields=SharedFields(SharedProfile(state,slot,policy)).ToHashSet(StringComparer.Ordinal);
                    if(policy==LegacyVisualPolicy&&Field(state,slot+"PhotoVersion","").Length>0)savedFields.Add("profilePhoto");
                    if(Field(state,slot+"PreviewVersion",NameVersion(Field(state,slot+"Name","")))!=request!.NameVersion ||
                       IncludesDetails(policy) && !savedFields.SetEquals(request.Fields!))
                        throw new InvalidOperationException();
                }else{
                    if(profile is null||PreviewVersion(profile,policy)!=request!.NameVersion)throw new InvalidOperationException();
                    if(request.Fields?.Except(SharedFields(profile),StringComparer.Ordinal).Any() == true)throw new InvalidOperationException();
                    state["Binding"]=binding;state["PolicyVersion"]=policy;state["Epoch"]=epoch;state["Revision"]=revision+1;
                    state[slot+"Consent"]=true;state[slot+"Name"]=profile.DisplayName;
                    if(IncludesDetails(policy)) {
                        state[slot+"PreviewVersion"]=request.NameVersion!;
                        if(request.Fields!.Contains("majorCode"))state[slot+"MajorCode"]=profile.MajorCode!;
                        if(request.Fields!.Contains("birthYear"))state[slot+"BirthYear"]=(long)profile.BirthYear!.Value;
                        if(request.Fields!.Contains("cohort"))state[slot+"Cohort"]=profile.Cohort!;
                        // Accepted only for clients using the previous v4 policy. New clients
                        // use v5, where an avatar is shared automatically after mutual Reveal.
                        if(policy==LegacyVisualPolicy&&request.Fields!.Contains("profilePhoto"))state[slot+"PhotoVersion"]=NameVersion(profile.ProfilePhoto)!;
                    }
                    state[slot+"AuthTime"]=Timestamp.FromDateTime(session.AuthenticatedAt);changed=true;
                }
            }
            if(!revealed){
                foreach(var index in new[]{0,1}){
                    var prefix=index==0?"One":"Two";
                    if(Field(state,prefix+"Consent",false)){
                        var time=Field(state,prefix+"AuthTime",(Timestamp?)null);
                        if(time is null||time.Value.ToDateTime()<accounts[index==0?u1:u2].ValidAfter)throw new UnauthorizedAccessException();
                    }
                }
                if(action=="consent"&&Field(state,"OneConsent",false)&&Field(state,"TwoConsent",false)){
                    state["Completed"]=true;state["CompletedAt"]=Timestamp.GetCurrentTimestamp();
                    // Session timestamps are needed only to validate pending approvals.
                    state.Remove("OneAuthTime");state.Remove("TwoAuthTime");revealed=true;
                    state.Remove("OnePreviewVersion");state.Remove("TwoPreviewVersion");
                }
            }
            if(changed){
                var update=new Dictionary<string,object>{["IdentityReveal"]=state};
                if(revealed){update["IsRevealed"]=true;update["RevealedAt"]=state["CompletedAt"];}
                tx.Update(reference,update);
            }
            var own=Field(state,slot+"Consent",false);var partner=Field(state,other+"Consent",false);
            // The room's completed mutual Reveal authorizes the current profile avatar.
            // Removing the photo suppresses it; replacement is observed on the next authorized read.
            var ownProfile = revealed
                ? SharedProfile(state,slot,policy,ProfilePhoto(profiles[ownIndex]))
                // The authenticated participant needs their own profile in the consent preview.
                // This does not disclose partner data; partnerProfile stays null until mutual consent.
                : profile;
            var partnerProfile = revealed
                ? SharedProfile(state,other,policy,ProfilePhoto(profiles[1-ownIndex]))
                : null;
            return (View:new IdentityRevealView(roomId,revealed?"Revealed":own||partner?"Pending":"Anonymous",
                Field(state,"Epoch",0L),Field(state,"Revision",0L),own,partner,policy,SharedFields(partnerProfile),
                ownProfile?.DisplayName,partnerProfile,
                revealed ? null : Field(state,slot+"PreviewVersion",PreviewVersion(ownProfile,policy)),
                ownProfile),Changed:changed);
        },cancellationToken:ct);
        if(result.Changed){
            using var budget=new CancellationTokenSource(TimeSpan.FromSeconds(5));
            try{
                var sender=new FirebaseChatMessageSender(session.Uid,session.AuthenticatedAt,session.ExpiresAt);
                await connections.BroadcastAsync(roomId,sender,(_,recipients)=>hub.Clients.Clients(recipients).SendAsync("IdentityRevealChanged",new IdentityRevealChanged(roomId,result.View.Epoch,result.View.Revision),budget.Token),budget.Token);
            }catch(Exception){logger.LogWarning("Reveal notification unavailable; REST state remains authoritative.");}
        }
        return result.View;
    }
}
