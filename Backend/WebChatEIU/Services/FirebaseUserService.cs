using Google.Cloud.Firestore;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services
{
    public class FirebaseUserService
    {
        private readonly CollectionReference _users;
        private readonly FirestoreDb _firestore;

        public FirebaseUserService(FirestoreDb firestore)
        {
            _firestore = firestore;
            _users = firestore.Collection("users");
        }


        // Lấy thông tin người dùng theo Firebase UID
        public async Task<FirebaseUser?> GetByIdAsync(string uid, CancellationToken cancellationToken = default)
        {
            var snapshot = await _users.Document(uid).GetSnapshotAsync(cancellationToken);

            if (!snapshot.Exists)
                return null;

            return snapshot.ConvertTo<FirebaseUser>();
        }

        internal async Task<FirebaseUser?> ReadCallerAsync(HttpContext http, string uid, CancellationToken stop)
        {
            var snapshot = await FirebaseAccessPolicy.ReadCallerProfileAsync(http, _firestore, uid, stop);
            return snapshot.Exists ? snapshot.ConvertTo<FirebaseUser>() : null;
        }

        // Tạo hồ sơ người dùng mới
        public async Task CreateAsync(FirebaseUser user)
        {
            if (string.IsNullOrWhiteSpace(user.UserId))
                throw new ArgumentException("UserId is required.");

            var document = _users.Document(user.UserId);

            await document.CreateAsync(user);
        }


        public Task ActivateUserAsync(string uid) => _users.Document(uid).UpdateAsync("IsActive", true);

        internal Task<bool> ActivateVerifiedRegistrationAsync(string uid, string email, bool requirePending,
            CancellationToken cancellationToken = default) => _firestore.RunTransactionAsync(async transaction =>
        {
            var reference = _users.Document(uid);
            var snapshot = await transaction.GetSnapshotAsync(reference, cancellationToken);
            if (!snapshot.Exists) return false;
            var profile = snapshot.ConvertTo<FirebaseUser>();
            if (profile.IsBanned || profile.IsDeleted ||
                !string.Equals(profile.Email, email, StringComparison.OrdinalIgnoreCase)) return false;
            if (profile.IsActive) return true;
            if (requirePending && !profile.PendingEmailVerification) return false;
            transaction.Update(reference, new Dictionary<string, object>
            {
                ["IsActive"] = true,
                ["PendingEmailVerification"] = FieldValue.Delete,
            });
            return true;
        }, cancellationToken: cancellationToken);

    }
}
