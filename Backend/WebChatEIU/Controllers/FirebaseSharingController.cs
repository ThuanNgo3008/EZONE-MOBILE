using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Services;
using FirebaseAdmin.Auth;
using Grpc.Core;
namespace WebChatEIU.Controllers;
[ApiController,Authorize(Policy=FirebaseAccessPolicy.User),Route("api/firebase-chat-rooms/{roomId}/sharing")]
public sealed class FirebaseSharingController(FirebaseSharingService service):ControllerBase {
 private FirebaseBearerSession.Session Session=>(FirebaseBearerSession.Session)HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey]!;
 private async Task<IActionResult> Run(Func<Task<object>> f)
 {
     Response.Headers.CacheControl = "no-store";
     try { return Ok(await f()); }
     catch (ArgumentException) { return BadRequest(new { code = "invalid_sharing_request" }); }
     catch (UnauthorizedAccessException) { return Forbid(); }
     catch (KeyNotFoundException) { return NotFound(); }
     catch (FileNotFoundException) { return NotFound(); }
     catch (IdentityRevealInactiveRoomException) { return Conflict(new { code = "sharing_not_active" }); }
     catch (InvalidOperationException e) when (e.Message is "sharing_disabled" or "sharing_unavailable" or "sharing_quota" or
         "sharing_expired" or "sharing_conflict" or "sharing_not_active" or "sharing_not_live" or "sharing_committed")
     { return Conflict(new { code = e.Message }); }
     catch (ModerationRejectedException) { return StatusCode(423, new { code = "chat_restricted" }); }
     catch (Exception e) when (e is FirebaseAuthException or RpcException or HttpRequestException or IOException)
     { return StatusCode(503, new { code = "sharing_unavailable" }); }
 }
 [HttpPost("uploads")]public Task<IActionResult> Init(string roomId,UploadIntent body,CancellationToken ct)=>Run(()=>service.Initiate(roomId,body,Session,ct));
 [HttpPut("uploads/{id}"),RequestSizeLimit(25*1024*1024)]public Task<IActionResult> Upload(string roomId,string id,CancellationToken ct)=>Run(()=>service.Upload(roomId,id,Request.Body,Session,ct));
 [HttpPost("uploads/{id}/cancel")]public Task<IActionResult> Cancel(string roomId,string id,CancellationToken ct)=>Run(async()=>{await service.Cancel(roomId,id,Session,ct);return new{cancelled=true};});
 [HttpPost("location")]public Task<IActionResult> Location(string roomId,LocationIntent body,CancellationToken ct)=>Run(()=>service.Location(roomId,body,Session,ct));
 [HttpGet("operations/{operationId}")]public Task<IActionResult> Operation(string roomId,string operationId,CancellationToken ct)=>Run(()=>service.Operation(roomId,operationId,Session,ct));
 [HttpPost("{id}/update")]public Task<IActionResult> Update(string roomId,string id,LocationUpdate body,CancellationToken ct)=>Run(()=>service.UpdateLocation(roomId,id,body,false,Session,ct));
 [HttpPost("{id}/stop")]public Task<IActionResult> Stop(string roomId,string id,CancellationToken ct)=>Run(()=>service.UpdateLocation(roomId,id,new(0,0,0,0),true,Session,ct));
 [HttpGet("{id}")]public Task<IActionResult> Read(string roomId,string id,CancellationToken ct)=>Run(()=>service.Read(roomId,id,Session,ct));
 [HttpGet("{id}/content")]public async Task<IActionResult> Download(string roomId,string id,CancellationToken ct){Stream? file=null;string mime="";var result=await Run(async()=>{var value=await service.Download(roomId,id,Session,ct);file=value.File;mime=value.Mime;return new{ok=true};});if(file is null)return result;Response.Headers["X-Content-Type-Options"]="nosniff";Response.Headers.ContentDisposition="inline";return File(file,mime,enableRangeProcessing:false);}
}
