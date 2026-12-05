using Google.Cloud.Firestore;
using Microsoft.AspNetCore.DataProtection;
namespace WebChatEIU.Services;

public sealed class FirebaseAdminModerationService(FirestoreDb database, FirebaseTextModerationService moderation, IDataProtectionProvider protection)
{
    public static readonly string[] Categories = ["CommunityGuidelines","Harassment","Threat","Hate","Privacy","Scam","SexualContent","Other"];
    public const int PriorityThreshold = 3;
    private static Dictionary<string,object> Data(object value)=>value.GetType().GetProperties().ToDictionary(x=>x.Name,x=>x.GetValue(value)!);
    internal static void Id(string id) { if(string.IsNullOrWhiteSpace(id)||id.Length>128||id.Contains('/')) throw new ArgumentException("Invalid reference."); }
    public Task ReviewCaseAsync(string id,string actor,bool confirm,string category,CancellationToken ct,long? correctionVersion=null) => moderation.ReviewAsAdminAsync(id,actor,confirm,category,ct,correctionVersion);
    public async Task ReviewReportAsync(string id,string actor,bool credible,CancellationToken ct)
    {
        Id(id);
        await database.RunTransactionAsync(async tx => {
            var reportRef=database.Collection("reports").Document(id); var report=await tx.GetSnapshotAsync(reportRef);
            if(!report.Exists) throw new InvalidOperationException("Report unavailable.");
            if(report.GetValue<string>("Status")!="Pending") return false;
            var target=report.GetValue<string>("ReportedUserId"); var reporter=report.GetValue<string>("ReporterId");
            var targetRef=database.Collection("reportReviewTargets").Document(target);
            var uniqueRef=targetRef.Collection("credibleReporters").Document(reporter);
            var summary=await tx.GetSnapshotAsync(targetRef); var unique=await tx.GetSnapshotAsync(uniqueRef);
            var count=summary.Exists?summary.GetValue<long>("CredibleDistinctCount"):0;
            var now=Timestamp.GetCurrentTimestamp();
            tx.Update(reportRef,new Dictionary<string,object>{["Status"]=credible?"Credible":"Dismissed",["ReviewedBy"]=actor,["ReviewedAt"]=now});
            if(credible&&!unique.Exists){ count++;tx.Create(uniqueRef,Data(new{ReportId=id,CreatedAt=now})); }
            tx.Set(targetRef,new Dictionary<string,object>{["CredibleDistinctCount"]=count,["Priority"]=count>=PriorityThreshold?"High":"Normal",["UpdatedAt"]=now});
            tx.Create(database.Collection("moderationAudit").Document(),Data(new{Actor=actor,ReportId=id,Decision=credible?"ReportCredible":"ReportDismissed",At=now}));
            return true;
        },cancellationToken:ct);
    }
    public async Task<string> ConfirmReportViolationAsync(string id,string actor,string category,CancellationToken ct)
    {
        Id(id); if(!Categories.Contains(category))throw new ArgumentException("Invalid category.");
        var reportRef=database.Collection("reports").Document(id); var report=await reportRef.GetSnapshotAsync(ct);
        if(!report.Exists||report.GetValue<string>("Status")!="Credible")throw new InvalidOperationException("Evidence review required.");
        var uid=report.GetValue<string>("ReportedUserId");
        var incident=report.ContainsField("ReportedMessageId")?report.GetValue<string?>("ReportedMessageId"):null;
        // Incident identity is independent of retry/report document IDs, including historical reports.
        var key=FirebaseTextModerationService.CaseKey(uid,report.GetValue<string>("RoomId"),"reported-incident:"+(incident??"User"));
        var caseRef=database.Collection("moderationCases").Document(key);
        await database.RunTransactionAsync(async tx=>{
            var current=await tx.GetSnapshotAsync(reportRef); var existing=await tx.GetSnapshotAsync(caseRef);
            if(current.GetValue<string>("Status")!="Credible")throw new InvalidOperationException("Evidence review required.");
            if(!existing.Exists)tx.Create(caseRef,new Dictionary<string,object>{["UserId"]=uid,["RoomId"]=report.GetValue<string>("RoomId"),["SourceReportId"]=id,["Status"]="PendingReview",["CreatedAt"]=Timestamp.GetCurrentTimestamp()});
            return true;
        },cancellationToken:ct);
        await moderation.ReviewAsAdminAsync(key,actor,true,category,ct); return key;
    }
    public async Task BanAsync(string caseId,string actor,string operationId,string reason,CancellationToken ct)
    {
        Id(caseId); Id(operationId); if(string.IsNullOrWhiteSpace(reason)||reason.Trim().Length<10||reason.Length>1000)throw new ArgumentException("Document the evidence and decision.");
        var decisionRef=database.Collection("moderationAudit").Document(FirebaseTextModerationService.CaseKey(actor,"Ban",operationId));
        await database.RunTransactionAsync(async tx=>{
            var item=await tx.GetSnapshotAsync(database.Collection("moderationCases").Document(caseId));
            var decision=await tx.GetSnapshotAsync(decisionRef);
            if(!item.Exists||item.GetValue<string>("Status")!="Confirmed")throw new InvalidOperationException("Confirmed evidence required.");
            var uid=item.GetValue<string>("UserId");var fingerprint=FirebaseTextModerationService.CaseKey(uid,caseId,reason);
            var userRef=database.Collection("users").Document(uid);var user=await tx.GetSnapshotAsync(userRef);
            if(!user.Exists)throw new InvalidOperationException("Profile unavailable.");
            if(decision.Exists){if(decision.GetValue<string>("Fingerprint")!=fingerprint)throw new InvalidOperationException("Decision reference conflict.");return false;}
            if(user.ContainsField("IsBanned")&&user.GetValue<bool>("IsBanned"))throw new InvalidOperationException("Existing ban must be reviewed first.");
            tx.Update(userRef,new Dictionary<string,object>{["IsBanned"]=true,["BanSource"]="Admin",["BanCaseId"]=caseId,["BanDecisionId"]=decisionRef.Id});
            tx.Create(decisionRef,Data(new{Actor=actor,Decision="Ban",CaseId=caseId,UserId=uid,Reason=reason.Trim(),Fingerprint=fingerprint,At=Timestamp.GetCurrentTimestamp()}));
            return true;
        },cancellationToken:ct);
    }
    public async Task RestrictAsync(string caseId,string actor,string operationId,string reason,int minutes,CancellationToken ct)
    {
        Id(caseId);Id(operationId);if(minutes is <1 or >60||string.IsNullOrWhiteSpace(reason)||reason.Trim().Length<10||reason.Length>1000)throw new ArgumentException("Document a bounded protective decision.");
        var decisionRef=database.Collection("moderationAudit").Document(FirebaseTextModerationService.CaseKey(actor,"Restrict",operationId));
        await database.RunTransactionAsync(async tx=>{
            var item=await tx.GetSnapshotAsync(database.Collection("moderationCases").Document(caseId));var decision=await tx.GetSnapshotAsync(decisionRef);
            if(!item.Exists||item.GetValue<string>("Status")!="Confirmed")throw new InvalidOperationException("Confirmed evidence required.");
            var uid=item.GetValue<string>("UserId");var stateRef=database.Collection("moderationStates").Document(uid);var state=await tx.GetSnapshotAsync(stateRef);
            var fingerprint=FirebaseTextModerationService.CaseKey(uid,caseId,reason+"\0"+minutes);
            if(decision.Exists){if(decision.GetValue<string>("Fingerprint")!=fingerprint)throw new InvalidOperationException("Decision reference conflict.");return false;}
            // Keep independent protective decisions: an appeal for one case cannot clear another.
            var protections=state.Exists&&state.ContainsField("ProtectiveCases")?state.GetValue<Dictionary<string,Timestamp>>("ProtectiveCases"):new();
            var until=Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(minutes));
            if(protections.TryGetValue(caseId,out var previous))until=FirebaseTextModerationService.Later(previous,until)!.Value;
            protections[caseId]=until;
            var protective=protections.Values.Aggregate((Timestamp?)null,(current,value)=>FirebaseTextModerationService.Later(current,value));
            var repeated=FirebaseTextModerationService.RestrictionPart(state,"Repeated");
            tx.Set(stateRef,new Dictionary<string,object>{["RestrictedUntil"]=FirebaseTextModerationService.Later(repeated,protective)!,["RepeatedUntil"]=repeated!,["ProtectiveUntil"]=protective!,["ProtectiveCases"]=protections,["ProtectiveCaseId"]=caseId,["PolicyCategory"]=item.ContainsField("ConfirmedCategory")?item.GetValue<string>("ConfirmedCategory"):"CommunityGuidelines",["LatestCaseId"]=caseId,["RestrictionBasis"]="ProtectiveAdmin",["RestrictionCaseId"]=caseId},SetOptions.MergeAll);
            tx.Create(decisionRef,Data(new{Actor=actor,Decision="ProtectiveRestriction",CaseId=caseId,UserId=uid,Reason=reason.Trim(),Fingerprint=fingerprint,At=Timestamp.GetCurrentTimestamp()}));return true;
        },cancellationToken:ct);
    }
    public async Task ResolveAppealAsync(string caseId,string actor,bool approve,CancellationToken ct)
    {
        Id(caseId);var reference=database.Collection("moderationCases").Document(caseId);
        await database.RunTransactionAsync(async tx=>{
            var item=await tx.GetSnapshotAsync(reference);
            if(!item.Exists||!item.ContainsField("AppealStatus")||item.GetValue<string>("AppealStatus")!="Pending")return false;
            var stateRef=database.Collection("moderationStates").Document(item.GetValue<string>("UserId"));var state=await tx.GetSnapshotAsync(stateRef);
            var wasConfirmed=item.GetValue<string>("Status")=="Confirmed";
            tx.Update(reference,new Dictionary<string,object>{["AppealStatus"]=approve?"Approved":"Denied",["AppealReviewer"]=actor,["AppealReviewedAt"]=Timestamp.GetCurrentTimestamp(),["Status"]=approve?"Dismissed":item.GetValue<string>("Status")});
            if(approve&&wasConfirmed&&state.Exists){
                var count=Math.Max(0,state.GetValue<long>("ConfirmedCount")-1);
                var protections=state.ContainsField("ProtectiveCases")?state.GetValue<Dictionary<string,Timestamp>>("ProtectiveCases"):new();
                protections.Remove(caseId);
                var protective=protections.Values.Aggregate((Timestamp?)null,(current,value)=>FirebaseTextModerationService.Later(current,value));
                if(!state.ContainsField("ProtectiveCases")&&state.ContainsField("RestrictionCaseId")&&state.GetValue<string>("RestrictionCaseId")!=caseId)
                    protective=FirebaseTextModerationService.RestrictionPart(state,"Protective");
                var repeated=count<2?null:FirebaseTextModerationService.RestrictionPart(state,"Repeated");
                tx.Update(stateRef,new Dictionary<string,object>{["ConfirmedCount"]=count,["RepeatedUntil"]=repeated!,["ProtectiveUntil"]=protective!,["ProtectiveCases"]=protections,["RestrictedUntil"]=FirebaseTextModerationService.Later(repeated,protective)!,["PolicyCategory"]="CommunityGuidelines"});
            }
            tx.Create(database.Collection("moderationAudit").Document(),Data(new{Actor=actor,CaseId=caseId,Decision=approve?"AppealApproved":"AppealDenied",At=Timestamp.GetCurrentTimestamp()}));
            return true;
        },cancellationToken:ct);
    }
    public async Task ResolveAccountAppealAsync(string appealId,string actor,bool approve,CancellationToken ct)
    {
        Id(appealId);await database.RunTransactionAsync(async tx=>{
            var appealRef=database.Collection("accountAppeals").Document(appealId);var appeal=await tx.GetSnapshotAsync(appealRef);
            if(!appeal.Exists)throw new InvalidOperationException("Pending appeal required.");
            var uid=appeal.GetValue<string>("UserId");
            var userRef=database.Collection("users").Document(uid);var user=await tx.GetSnapshotAsync(userRef);
            if(!appeal.Exists||!user.Exists||appeal.GetValue<string>("Status")!="Pending")throw new InvalidOperationException("Pending appeal required.");
            var currentBan=user.ContainsField("BanDecisionId")?user.GetValue<string>("BanDecisionId"):"legacy";
            if(appeal.GetValue<string>("BanDecisionId")!=currentBan)throw new InvalidOperationException("Ban decision changed.");
            tx.Update(appealRef,new Dictionary<string,object>{["Status"]=approve?"Approved":"Denied",["Reviewer"]=actor,["ReviewedAt"]=Timestamp.GetCurrentTimestamp()});
            if(approve)tx.Update(userRef,"IsBanned",false);
            tx.Create(database.Collection("moderationAudit").Document(),Data(new{Actor=actor,UserId=uid,Decision=approve?"AccountAppealApproved":"AccountAppealDenied",At=Timestamp.GetCurrentTimestamp()}));return true;
        },cancellationToken:ct);
    }
    private static object? Normalize(object? value) => value switch
    {
        Timestamp timestamp => timestamp.ToDateTime(),
        IDictionary<string,object> map => map.ToDictionary(pair=>pair.Key,pair=>Normalize(pair.Value)),
        System.Collections.IEnumerable list when value is not string => list.Cast<object>().Select(Normalize).ToArray(),
        _ => value
    };
    public async Task<object> ContextAsync(string actor,CancellationToken ct)
    {
        var record=await database.Collection("administrators").Document(actor).GetSnapshotAsync(ct);
        var active=record.Exists&&record.ContainsField("IsActive")&&record.GetValue<bool>("IsActive");
        var roles=active&&record.ContainsField("Roles")?record.GetValue<string[]>("Roles"):[];
        return new{canReview=roles.Contains("moderator")||roles.Contains("enforcement_admin"),canEnforce=roles.Contains("enforcement_admin")};
    }
    // Only allowlisted summaries leave the server. Identity and content stay in case storage.
    private static readonly string[] SummaryFields = ["Status","CreatedAt","ReviewedAt","ConfirmedCategory","AppealStatus","AppealedAt","RestrictedUntil","ConfirmedCount","CredibleDistinctCount","Priority","UpdatedAt","Decision","At"];
    private static Dictionary<string,object?> Project(DocumentSnapshot document, params string[] fields) =>
        document.ToDictionary().Where(pair=>fields.Contains(pair.Key)).ToDictionary(pair=>pair.Key,pair=>Normalize(pair.Value));
    private static string Opaque(string id) => FirebaseTextModerationService.CaseKey("moderation-subject",id,"reference");
    public Task<object> QueueAsync(string collection,int pageSize,string? cursor,CancellationToken ct,string? status=null,bool appealsOnly=false)
    {
        if(!new[]{"moderationCases","reports","moderationStates","moderationAudit","reportReviewTargets","accountAppeals"}.Contains(collection))throw new ArgumentException("Invalid queue.");
        Query query=database.Collection(collection);
        if(collection=="reportReviewTargets")query=query.WhereEqualTo("Priority","High");
        if(status is not null){
            var allowed=collection=="moderationCases"?new[]{"PendingReview","Confirmed","Dismissed"}:collection=="reports"?new[]{"Pending","Credible","Dismissed"}:[];
            if(!allowed.Contains(status))throw new ArgumentException("Invalid status.");
            query=query.WhereEqualTo("Status",status);
        }
        if(appealsOnly){
            if(collection!="moderationCases")throw new ArgumentException("Invalid queue.");
            query=query.WhereIn("AppealStatus",new[]{"Pending","Approved","Denied"});
        }
        return ReadPageAsync(query,collection,pageSize,cursor,ct);
    }
    private async Task<object> ReadPageAsync(Query query,string collection,int pageSize,string? cursor,CancellationToken ct)
    {
        if(pageSize is <1 or >50)throw new ArgumentException("Invalid page size.");
        // Subject-keyed collections never expose Firebase UIDs, even in cursors.
        var subjectKeys=collection is "moderationStates" or "reportReviewTargets";
        query=query.OrderBy(FieldPath.DocumentId).Limit(pageSize+1);
        if(cursor is not null){
            if(cursor.Length>2048)throw new ArgumentException("Invalid cursor.");
            try{if(subjectKeys)cursor=protection.CreateProtector("moderation-subject-cursor-v1").Unprotect(cursor);Id(cursor);query=query.StartAfter(cursor);}
            catch(System.Security.Cryptography.CryptographicException){throw new ArgumentException("Invalid cursor.");}
        }
        var page=await query.GetSnapshotAsync(ct);
        return new{items=page.Documents.Take(pageSize).Select(x=>new{id=subjectKeys?Opaque(x.Id):x.Id,data=Project(x,collection=="moderationAudit"?[..SummaryFields,"Actor","CaseId","CaseKind","Purpose"]:SummaryFields)}),nextCursor=page.Count>pageSize?(subjectKeys?protection.CreateProtector("moderation-subject-cursor-v1").Protect(page.Documents[pageSize-1].Id):page.Documents[pageSize-1].Id):null};
    }
    public async Task<object> CaseEvidenceAsync(string kind,string id,string actor,string purpose,bool additionalContext,CancellationToken ct)
    {
        Id(id);Id(actor);
        if(additionalContext&&kind!="reports" || kind is not ("cases" or "reports" or "account-appeals") || string.IsNullOrWhiteSpace(purpose) || purpose.Trim().Length<10 || purpose.Length>500)throw new ArgumentException("A case-specific purpose is required.");
        var collection=kind=="cases"?"moderationCases":kind=="reports"?"reports":"accountAppeals";
        var reference=database.Collection(collection).Document(id);
        // Read only the bounded, immutable report evidence snapshot; never live conversation history.
        var captured=kind=="reports"?await reference.Collection("evidence").Limit(11).GetSnapshotAsync(ct):null;
        return await database.RunTransactionAsync(async tx=>{
            var reviewer=await tx.GetSnapshotAsync(database.Collection("administrators").Document(actor));
            var record=await tx.GetSnapshotAsync(reference);
            var roles=reviewer.Exists&&reviewer.ContainsField("Roles")?reviewer.GetValue<string[]>("Roles"):[];
            if(!reviewer.Exists||!reviewer.ContainsField("IsActive")||!reviewer.GetValue<bool>("IsActive")||(!roles.Contains("moderator")&&!roles.Contains("enforcement_admin"))||additionalContext&&!roles.Contains("enforcement_admin"))throw new UnauthorizedAccessException();
            if(!record.Exists)throw new KeyNotFoundException();
            var status=record.ContainsField("Status")?record.GetValue<string>("Status"):"";
            var pendingAppeal=record.ContainsField("AppealStatus")&&record.GetValue<string>("AppealStatus")=="Pending";
            // Do not expose old resolved evidence indefinitely. Appeals/legal holds retain the case.
            var held=record.ContainsField("LegalHold")&&record.GetValue<bool>("LegalHold");
            var resolved=status is "Confirmed" or "Dismissed" or "Credible" or "Approved" or "Denied";
            var lastReview=record.ContainsField("AppealReviewedAt")?record.GetValue<Timestamp>("AppealReviewedAt"):record.ContainsField("ReviewedAt")?record.GetValue<Timestamp>("ReviewedAt"):(Timestamp?)null;
            if(resolved&&!pendingAppeal&&!held&&(lastReview is null||lastReview.Value.ToDateTime().AddDays(30)<=DateTime.UtcNow))throw new InvalidOperationException("Evidence retention window ended.");
            var fields=kind=="cases"?new[]{"Content","CreatedAt","Status","Model","Revision","Scores","ConfirmedCategory","AppealStatus","AppealReason","SubmissionKind","ContentNotDelivered","AttemptedMessageVersion","CorrectionAction","CorrectedAt","CorrectionMessageVersion","CorrectionContextVersion","CorrectionScope","CorrectionDelaySeconds","CorrectionReviewGuidance"}:kind=="reports"?new[]{"ReportType","Reason","Description","CreatedAt","Status","ReportedMessageId"}:new[]{"Text","Reason","CreatedAt","Status"};
            var projected=Project(record,fields);
            var target=record.ContainsField("ReportedMessageId")?record.GetValue<string>("ReportedMessageId"):null;
            var messages=captured?.Documents.Take(10).Where(x=>additionalContext||x.Id==target).Select(x=>new{id=x.Id,data=Project(x,"Content","CreatedAt","Kind","MessageVersion","EditedAt","RecalledAt","Recalled")}).ToArray();
            var uidField=kind=="reports"?"ReportedUserId":"UserId";
            DocumentSnapshot? profile=null,state=null;
            if(record.ContainsField(uidField)){
                var uid=record.GetValue<string>(uidField);
                profile=await tx.GetSnapshotAsync(database.Collection("users").Document(uid));
                state=await tx.GetSnapshotAsync(database.Collection("moderationStates").Document(uid));
            }
            // The audit write must succeed before any content is released; no request-body identity is trusted.
            tx.Create(database.Collection("moderationAudit").Document(),Data(new{Actor=actor,CaseId=id,CaseKind=kind,Decision=additionalContext?"AdditionalEvidenceAccess":"EvidenceAccess",Purpose=purpose.Trim(),At=Timestamp.GetCurrentTimestamp()}));
            return (object)new{data=projected,items=messages??[],nextCursor=(string?)null,contextIncluded=additionalContext,summary=new{isBanned=profile?.Exists==true&&profile.ContainsField("IsBanned")&&profile.GetValue<bool>("IsBanned"),chatRestricted=state is not null&&FirebaseAccessPolicy.IsRestricted(state),state=state?.Exists==true?Project(state,"ConfirmedCount","RestrictedUntil"):null}};
        },cancellationToken:ct);
    }
}
