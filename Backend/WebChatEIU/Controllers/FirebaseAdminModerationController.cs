using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Services;
namespace WebChatEIU.Controllers;
[ApiController,Authorize(Policy=FirebaseAccessPolicy.Moderator),Route("api/firebase-admin/moderation")]
public sealed class FirebaseAdminModerationController(FirebaseAdminModerationService service,Google.Cloud.Firestore.FirestoreDb db,PrivateMediaFiles media) : ControllerBase
{
    private string Actor=>((FirebaseBearerSession.Session)HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]!).Uid;
    private async Task<IActionResult> Run(Func<Task> action){try{await action();return Ok(new{applied=true});}catch(ArgumentException){return BadRequest();}catch(InvalidOperationException){return Conflict();}}
    private async Task<IActionResult> Page(Func<Task<object>> read){try{return Ok(await read());}catch(ArgumentException){return BadRequest();}catch(UnauthorizedAccessException){return Forbid();}catch(KeyNotFoundException){return NotFound();}catch(InvalidOperationException){return StatusCode(410);}}
    [HttpPost("reports/{id}/media/{messageId}/access")]
    public async Task<IActionResult> MediaEvidence(string id,string messageId,EvidenceAccess request,CancellationToken ct){
        try{
            FirebaseSharingService.Id(messageId);
            await service.CaseEvidenceAsync("reports",id,Actor,request.Purpose,false,ct);
            var report=await db.Collection("reports").Document(id).GetSnapshotAsync(ct);
            if(!report.ContainsField("ReportedMessageId")||report.GetValue<string>("ReportedMessageId")!=messageId)return Forbid();
            var evidence=await report.Reference.Collection("evidence").Document(messageId).GetSnapshotAsync(ct);
            if(!evidence.Exists||!evidence.ContainsField("MediaReference")||evidence.GetValue<string>("MediaReference")!=messageId)return NotFound();
            var upload=await FirebaseSharingService.UploadRecords(db).Document(messageId).GetSnapshotAsync(ct);
            if(!upload.Exists||!upload.ContainsField("EvidenceHeld")||!upload.GetValue<bool>("EvidenceHeld"))return NotFound();
            Response.Headers.CacheControl="no-store";Response.Headers["X-Content-Type-Options"]="nosniff";
            return File(System.IO.File.OpenRead(media.FilePath(messageId)),upload.GetValue<string>("Mime"));
        }catch(UnauthorizedAccessException){return Forbid();}catch(ArgumentException){return BadRequest();}catch(KeyNotFoundException){return NotFound();}catch(System.IO.FileNotFoundException){return NotFound();}catch(InvalidOperationException){return StatusCode(410);}
    }
    [HttpGet("me")] public Task<IActionResult> Me(CancellationToken cancellation)=>Page(()=>service.ContextAsync(Actor,cancellation));
    [HttpGet("cases")] public Task<IActionResult> Cases(int pageSize=20,string? cursor=null,string? status=null,bool appealsOnly=false,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("moderationCases",pageSize,cursor,cancellation,status,appealsOnly));
    [HttpGet("reports")] public Task<IActionResult> Reports(int pageSize=20,string? cursor=null,string? status=null,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("reports",pageSize,cursor,cancellation,status));
    [HttpGet("states")] public Task<IActionResult> States(int pageSize=20,string? cursor=null,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("moderationStates",pageSize,cursor,cancellation));
    [Authorize(Policy=FirebaseAccessPolicy.Enforcer),HttpGet("audit")] public Task<IActionResult> Audit(int pageSize=20,string? cursor=null,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("moderationAudit",pageSize,cursor,cancellation));
    // Removed unrestricted subject history and unaudited evidence reads.
    [HttpGet("users/{uid}/summary"),HttpGet("users/{uid}/cases"),HttpGet("reports/{id}/evidence")]
    public IActionResult RetiredRead()=>StatusCode(410);
    [HttpPost("{kind}/{id}/evidence-access")]
    public Task<IActionResult> Evidence(string kind,string id,EvidenceAccess request,CancellationToken ct)=>Page(()=>service.CaseEvidenceAsync(kind,id,Actor,request.Purpose,request.AdditionalContext,ct));
    [HttpGet("priorities")] public Task<IActionResult> Priorities(int pageSize=20,string? cursor=null,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("reportReviewTargets",pageSize,cursor,cancellation));
    [HttpGet("account-appeals")] public Task<IActionResult> AccountAppeals(int pageSize=20,string? cursor=null,CancellationToken cancellation=default)=>Page(()=>service.QueueAsync("accountAppeals",pageSize,cursor,cancellation));
    [HttpPost("cases/{id}/review")] public Task<IActionResult> Review(string id,ReviewDecision request,CancellationToken ct)=>Run(()=>service.ReviewCaseAsync(id,Actor,request.Confirmed,request.Category,ct,request.CorrectionVersion));
    [HttpPost("reports/{id}/review")] public Task<IActionResult> ReportReview(string id,CredibleDecision request,CancellationToken ct)=>Run(()=>service.ReviewReportAsync(id,Actor,request.Credible,ct));
    [HttpPost("reports/{id}/confirm-violation")] public Task<IActionResult> ConfirmReport(string id,ReviewDecision request,CancellationToken ct)=>Run(async()=>{if(!request.Confirmed)throw new ArgumentException("Explicit confirmation required.");await service.ConfirmReportViolationAsync(id,Actor,request.Category,ct);});
    [Authorize(Policy=FirebaseAccessPolicy.Enforcer),HttpPost("cases/{id}/ban")] public Task<IActionResult> Ban(string id,BanDecision request,CancellationToken ct)=>Run(()=>service.BanAsync(id,Actor,request.OperationId,request.Reason,ct));
    [Authorize(Policy=FirebaseAccessPolicy.Enforcer),HttpPost("cases/{id}/restrict")] public Task<IActionResult> Restrict(string id,RestrictionDecision request,CancellationToken ct)=>Run(()=>service.RestrictAsync(id,Actor,request.OperationId,request.Reason,request.Minutes,ct));
    [HttpPost("cases/{id}/appeal-review")] public Task<IActionResult> AppealReview(string id,AppealDecision request,CancellationToken ct)=>Run(()=>service.ResolveAppealAsync(id,Actor,request.Approved,ct));
    [Authorize(Policy=FirebaseAccessPolicy.Enforcer),HttpPost("account-appeals/{appealId}/review")] public Task<IActionResult> AccountAppealReview(string appealId,AppealDecision request,CancellationToken ct)=>Run(()=>service.ResolveAccountAppealAsync(appealId,Actor,request.Approved,ct));
}
public sealed record ReviewDecision(bool Confirmed,string Category,long? CorrectionVersion=null);
public sealed record CredibleDecision(bool Credible);
public sealed record BanDecision(string OperationId,string Reason);
public sealed record AppealDecision(bool Approved);
public sealed record RestrictionDecision(string OperationId,string Reason,int Minutes);

public sealed record EvidenceAccess(string Purpose,bool AdditionalContext=false);
