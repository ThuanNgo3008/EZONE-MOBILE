using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Security.Claims;
using WebChatEIU.Services;

namespace WebChatEIU.Controllers;

[ApiController, Authorize(Policy = "FirebaseUser"), Route("api/firebase-smart-match")]
public sealed class FirebaseSmartMatchController(FirebaseSmartMatchService smart, FirebaseRandomMatchQueueService queue) : ControllerBase
{
    private string? Uid => User.FindFirst("user_id")?.Value ?? User.FindFirst("sub")?.Value ?? User.FindFirst(ClaimTypes.NameIdentifier)?.Value;
    private async Task<IActionResult> Execute(Func<string, Task<object>> operation)
    {
        if (string.IsNullOrWhiteSpace(Uid)) return Unauthorized();
        try { return Ok(await operation(Uid)); }
        catch (ArgumentException) { return BadRequest(new { error = "Invalid matching preferences." }); }
        catch (SmartInferenceUnavailableException) { return StatusCode(503, new { error = "Smart matching is unavailable." }); }
        catch (InvalidOperationException) { return Conflict(new { error = "Matching state conflict." }); }
    }
    [HttpPost("find")]
    public Task<IActionResult> Find([FromBody] SmartMatchPreferences preferences, CancellationToken cancellation) =>
        Execute(async uid => await queue.DescribeAsync(uid, await smart.FindAsync(uid, preferences, true, cancellation), cancellation));
    [HttpPost("heartbeat")]
    public Task<IActionResult> Heartbeat(CancellationToken cancellation) =>
        Execute(async uid => await queue.DescribeAsync(uid, await smart.FindAsync(uid, null, false, cancellation), cancellation));
    [HttpPost("cancel")]
    public Task<IActionResult> Cancel() => Execute(async uid => new { Status = await queue.CancelWaitingAsync(uid, "Smart") });
}
