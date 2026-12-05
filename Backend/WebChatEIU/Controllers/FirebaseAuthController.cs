using Microsoft.AspNetCore.Mvc;
using FirebaseAdmin.Auth;
using WebChatEIU.DTOs;
using WebChatEIU.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.RateLimiting;

namespace WebChatEIU.Controllers
{
    [ApiController]
    [Route("api/firebase-auth")]
    public class FirebaseAuthController : ControllerBase
    {
        private readonly FirebaseAuthService _authService;
        private readonly CloudDemoAccounts? _demoAccounts;

        public FirebaseAuthController(
            FirebaseAuthService authService, CloudDemoAccounts? demoAccounts = null)
        {
            _authService = authService;
            _demoAccounts = demoAccounts;
        }

        [HttpPost("register")]
        [EnableRateLimiting("Registration")]
        public async Task<IActionResult> Register([FromBody] RegisterDto dto)
        {
            if (_demoAccounts?.Allows(dto.Email) == false)
                return StatusCode(StatusCodes.Status403Forbidden, new { code = "registration_not_allowed" });
            try
            {
                var uid = await _authService.RegisterAsync(dto);

                return Ok(new
                {
                    message = "Account created successfully.",
                    userId = uid,
                    emailVerificationRequired = true,
                    verificationEmailSent = false
                });
            }
            catch (FirebaseAuthException ex) when (ex.AuthErrorCode == AuthErrorCode.EmailAlreadyExists)
            {
                return Conflict(new { code = "email_already_registered" });
            }
            catch (FirebaseAuthException ex)
            {
                return BadRequest(new
                {
                    message = "Registration failed.",
                    error = ex.AuthErrorCode.ToString()
                });
            }
        }


        [Authorize(Policy = FirebaseAccessPolicy.Onboarding)]
        [HttpPost("sync-verification")]
        public async Task<IActionResult> SyncVerification()
        {
            // Lấy UID từ Firebase ID Token đã xác thực
            var uid = User.FindFirst("user_id")?.Value;

            if (string.IsNullOrEmpty(uid))
            {
                return Unauthorized(new
                {
                    message = "Invalid Firebase token."
                });
            }

            // Kiểm tra email và đồng bộ IsActive
            bool isVerified;
            try
            {
                isVerified = await _authService.SyncEmailVerificationAsync(uid);
            }
            catch (FirebaseAuthException ex) when (ex.AuthErrorCode == AuthErrorCode.UserNotFound)
            {
                return Unauthorized(new { message = "Firebase account is unavailable." });
            }

            if (!isVerified)
            {
                return BadRequest(new
                {
                    success = false,
                    message = "Email is not verified or account is unavailable."
                });
            }

            return Ok(new
            {
                success = true,
                message = "Account activated successfully."
            });
        }

    }
}
