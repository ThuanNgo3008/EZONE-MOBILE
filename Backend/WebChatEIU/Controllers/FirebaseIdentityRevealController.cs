using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using FirebaseAdmin.Auth;
using Grpc.Core;
using WebChatEIU.Services;
namespace WebChatEIU.Controllers;

[ApiController,Authorize(Policy=FirebaseAccessPolicy.User),Route("api/firebase-chat-rooms/{roomId}/reveal")]
public sealed class FirebaseIdentityRevealController(FirebaseIdentityRevealService service):ControllerBase
{
    private async Task<IActionResult> Execute(string roomId,string action,IdentityRevealRequest? request,CancellationToken ct,string? policy=null){
        if(HttpContext.Items[FirebaseBearerSession.ValidatedSessionKey] is not FirebaseBearerSession.Session session)return Unauthorized();
        Response.Headers.CacheControl="no-store";
        try{return Ok(await service.ExecuteAsync(roomId,session,action,request,ct,preferredPolicy:policy));}
        catch(ArgumentException){return BadRequest(new{code="invalid_reveal_request"});}
        catch(UnauthorizedAccessException){return Forbid();}
        catch(KeyNotFoundException){return NotFound();}
        catch(InvalidOperationException){return Conflict(new{code="reveal_state_changed"});}
        catch(Exception error)when(error is FirebaseAuthException or HttpRequestException or RpcException){return StatusCode(503,new{code="reveal_unavailable"});}
    }
    [HttpGet]public Task<IActionResult> Read(string roomId,[FromHeader(Name="X-EZone-Reveal-Policy")]string? policyVersion,CancellationToken ct)=>Execute(roomId,"read",null,ct,policyVersion);
    [HttpPost("consent")]public Task<IActionResult> Consent(string roomId,IdentityRevealRequest request,CancellationToken ct)=>Execute(roomId,"consent",request,ct);
    [HttpPost("cancel")]public Task<IActionResult> Cancel(string roomId,IdentityRevealRequest request,CancellationToken ct)=>Execute(roomId,"cancel",request,ct);
}
