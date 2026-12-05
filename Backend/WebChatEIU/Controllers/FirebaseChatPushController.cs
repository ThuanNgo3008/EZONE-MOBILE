using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using WebChatEIU.Services;

namespace WebChatEIU.Controllers;

[ApiController]
[Authorize(Policy = FirebaseAccessPolicy.User)]
[Route("api/firebase-chat-push")]
public sealed class FirebaseChatPushController(
    FirebaseChatPush push, FirebaseMatchEligibilityService eligibility,
    FirebaseUserService users) : ControllerBase
{
    public sealed record Registration(string? Token, string? Binding, string? Language);
    public sealed record Removal(string? Token, string? Binding);

    private static bool ValidToken(string? token) => token is { Length: >= 16 and <= 4096 } &&
        token.All(c => char.IsAsciiLetterOrDigit(c) || c is ':' or '-' or '_' or '.');

    [HttpPut]
    [EnableRateLimiting("ChatPush")]
    public async Task<IActionResult> Register(Registration registration, CancellationToken stop)
    {
        if (!push.Enabled) return NotFound();
        if (!ValidToken(registration.Token) ||
            !Guid.TryParseExact(registration.Binding, "D", out var binding) ||
            registration.Language is not ("en" or "vi"))
            return BadRequest();
        var uid = User.FindFirst("user_id")?.Value;
        if (uid is null) return Unauthorized();
        if (!await eligibility.IsAuthEligibleAsync(uid) ||
            !FirebaseMatchEligibilityService.HasEligibleProfile(await users.GetByIdAsync(uid, stop)))
            return Forbid("Firebase");
        await push.RegisterAsync(uid, registration.Token!, binding.ToString("D"), registration.Language, stop);
        return NoContent();
    }

    [HttpDelete]
    [EnableRateLimiting("ChatPush")]
    public async Task<IActionResult> Unregister(Removal removal, CancellationToken stop)
    {
        if (!push.Enabled) return NotFound();
        if (!ValidToken(removal.Token) || !Guid.TryParseExact(removal.Binding, "D", out var binding))
            return BadRequest();
        var uid = User.FindFirst("user_id")?.Value;
        if (uid is null) return Unauthorized();
        await push.UnregisterAsync(uid, removal.Token!, binding.ToString("D"), stop);
        return NoContent();
    }
}
