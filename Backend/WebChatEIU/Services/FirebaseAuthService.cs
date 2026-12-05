
using FirebaseAdmin.Auth;
using Google.Cloud.Firestore;
using WebChatEIU.DTOs;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services
{
    public class FirebaseAuthService
    {
        private readonly FirebaseUserService _userService;
        public FirebaseAuthService(FirebaseUserService userService)
        {
            _userService = userService;
        }

        public async Task<string> RegisterAsync(RegisterDto dto)
        {
            var args = new UserRecordArgs
            {
                Email = dto.Email,
                Password = dto.Password,
                DisplayName = dto.Fullname,
                EmailVerified = false,
                Disabled = false
            };

            // 1. Tạo tài khoản Firebase Authentication
            var authUser = await FirebaseAuth.DefaultInstance
                .CreateUserAsync(args);

            // 2. Tạo hồ sơ Firestore
            try
            {
                var user = new FirebaseUser
                {
                    UserId = authUser.Uid,
                    Email = dto.Email,
                    Fullname = dto.Fullname,
                    MajorCode = dto.MajorCode,
                    Cohort = dto.Cohort,
                    BirthYear = dto.BirthYear,
                    Interests = dto.Interests,
                    IsActive = false,
                    PendingEmailVerification = true,
                    CreatedDate = Timestamp.FromDateTime(
                        DateTime.UtcNow)
                };

                await _userService.CreateAsync(user);
            }
            catch
            {
                // Chỉ rollback Auth khi tạo Firestore thất bại
                await FirebaseAuth.DefaultInstance
                    .DeleteUserAsync(authUser.Uid);

                throw;
            }

            return authUser.Uid;
        }

        public async Task<bool> SyncEmailVerificationAsync(string uid)
        {
            // Kiểm tra tài khoản trên Firebase Authentication
            var authUser = await FirebaseAuth.DefaultInstance
                .GetUserAsync(uid);

            if (!FirebaseMatchEligibilityService.HasEligibleAuthAccount(authUser) ||
                !CloudDemoAccounts.IsEiuEmail(authUser.Email))
                return false;

            // Kiểm tra hồ sơ Firestore
            var user = await _userService.GetByIdAsync(uid);

            if (user == null || user.IsBanned || user.IsDeleted)
                return false;

            // Chỉ cập nhật trạng thái kích hoạt
            if (!user.IsActive)
            {
                return await _userService.ActivateVerifiedRegistrationAsync(uid, authUser.Email, requirePending: true);
            }

            return true;
        }



    }
}
