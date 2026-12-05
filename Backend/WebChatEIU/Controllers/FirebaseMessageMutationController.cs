using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using FirebaseAdmin.Auth;
using Grpc.Core;
using WebChatEIU.Services;
namespace WebChatEIU.Controllers;
[ApiController,Authorize(Policy=FirebaseAccessPolicy.User),Route("api/firebase-chat-messages/{roomId}/{messageId}")]
public sealed class FirebaseMessageMutationController(FirebaseMessageMutationService service):ControllerBase {
    private async Task<IActionResult> Run(string roomId,string messageId,string? action,MessageMutationRequest? request,CancellationToken ct){
        if(HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey] is not FirebaseBearerSession.Session session)return Unauthorized();
        try{return Ok(action is null?await service.ReadAsync(roomId,messageId,session.Uid,ct):await service.MutateAsync(roomId,messageId,action,request!,session,ct));}
        catch(ArgumentException){return BadRequest(new{code="invalid_message_mutation"});}
        catch(KeyNotFoundException){return NotFound();}
        catch(UnauthorizedAccessException){return Forbid();}
        catch(InvalidOperationException e){return Conflict(new{code=e.Message.StartsWith("message_")?e.Message:"message_state_changed"});}
        catch(ModerationRejectedException e){return StatusCode(e.Code=="chat_restricted"?423:e.Code=="moderation_unavailable"?503:422,new{code=e.Code,caseId=e.CaseId});}
        catch(Exception e)when(e is FirebaseAuthException or HttpRequestException or RpcException){return StatusCode(503,new{code="mutation_unavailable"});}
    }
    [HttpGet]public Task<IActionResult> Read(string roomId,string messageId,CancellationToken ct)=>Run(roomId,messageId,null,null,ct);
    [HttpPost("edit")]public Task<IActionResult> Edit(string roomId,string messageId,MessageMutationRequest request,CancellationToken ct)=>Run(roomId,messageId,"edit",request,ct);
    [HttpPost("recall")]public Task<IActionResult> Recall(string roomId,string messageId,MessageMutationRequest request,CancellationToken ct)=>Run(roomId,messageId,"recall",request,ct);
}
