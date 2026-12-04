using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Services;
namespace WebChatEIU.Controllers;

[ApiController, Authorize(Policy="FirebaseSupport"), Route("api/firebase-moderation")]
public sealed class FirebaseModerationController(FirebaseTextModerationService moderation, Google.Cloud.Firestore.FirestoreDb database) : ControllerBase
{
    private string Uid => User.FindFirst("user_id")?.Value ?? User.FindFirst("sub")?.Value ?? User.FindFirst(ClaimTypes.NameIdentifier)!.Value;
    [HttpGet("status")]
    public Task<object> Status(CancellationToken cancellation) => moderation.StatusAsync(Uid, cancellation);
    [HttpGet("appeals")]
    public async Task<IActionResult> Appeals(CancellationToken cancellation)
    {
        Response.Headers.CacheControl = "no-store";
        try { return Ok(new { appeals = await moderation.AppealHistoryAsync(Uid, cancellation) }); }
        catch (Grpc.Core.RpcException) when (!cancellation.IsCancellationRequested)
        { return StatusCode(StatusCodes.Status503ServiceUnavailable); }
    }
    [Authorize(Policy=FirebaseAccessPolicy.User),HttpGet("rooms/{roomId}/availability")]
    public async Task<IActionResult> Availability(string roomId,CancellationToken ct)
    {
        if(string.IsNullOrWhiteSpace(roomId)||roomId.Contains('/'))return BadRequest();
        var snapshot=await database.Collection("chatRooms").Document(roomId).GetSnapshotAsync(ct);
        if(!snapshot.Exists)return NotFound();
        var room=snapshot.ConvertTo<WebChatEIU.Models.Firestore.FirebaseChatRoom>();
        if(room.User1Id!=Uid&&room.User2Id!=Uid)return Forbid();
        var other=room.User1Id==Uid?room.User2Id:room.User1Id;
        var profile=await database.Collection("users").Document(other).GetSnapshotAsync(ct);
        var state=await database.Collection("moderationStates").Document(other).GetSnapshotAsync(ct);
        var allowed=profile.Exists&&(!profile.ContainsField("IsBanned")||!profile.GetValue<bool>("IsBanned"));
        return Ok(new{partnerTemporarilyUnableToSend=room.Status=="Active"&&allowed&&FirebaseAccessPolicy.IsRestricted(state)});
    }
    [HttpPost("account-appeals")]
    public async Task<IActionResult> AccountAppeal(AppealRequest request,CancellationToken cancellation)
    {
        try { var status=await moderation.AccountAppealAsync(Uid,request.Reason,cancellation); return Ok(new {status}); }
        catch(ArgumentException){return BadRequest();} catch(InvalidOperationException){return Conflict();}
    }
    [HttpGet("cases/{caseId}")]
    public async Task<IActionResult> CaseStatus(string caseId, CancellationToken cancellation)
    {
        try { return Ok(await moderation.CaseStatusAsync(Uid,caseId,cancellation)); }
        catch (ArgumentException) { return BadRequest(); }
        catch (UnauthorizedAccessException) { return Forbid(); }
    }
    [HttpPost("cases/{caseId}/appeals")]
    public async Task<IActionResult> Appeal(string caseId, AppealRequest request, CancellationToken cancellation)
    {
        try { var status=await moderation.AppealAsync(Uid,caseId,request.Reason,cancellation); return Ok(new { status }); }
        catch (ArgumentException) { return BadRequest(); }
        catch (UnauthorizedAccessException) { return Forbid(); }
        catch (InvalidOperationException) { return Conflict(); }
    }
}
public sealed record AppealRequest(string Reason);
