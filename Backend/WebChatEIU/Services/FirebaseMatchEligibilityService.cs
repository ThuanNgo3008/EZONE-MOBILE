using FirebaseAdmin.Auth;
using WebChatEIU.Models.Firestore;

namespace WebChatEIU.Services;

// Auth is checked outside Firestore transactions; profile eligibility is checked inside.
public sealed class FirebaseMatchEligibilityService(FirebaseAuth auth, CloudDemoAccounts? demo = null)
{
    public bool IsCloudDemo => demo?.RestrictsToDemoAccounts == true;

    public async Task<string?> FindDemoPeerAsync(string requester, CancellationToken stop = default)
    {
        if (demo?.Enabled != true) return null;
        foreach (var email in demo.Emails)
        {
            try
            {
                var user = await auth.GetUserByEmailAsync(email, stop);
                if (user.Uid != requester && HasEligibleAuthAccount(user)) return user.Uid;
            }
            catch (FirebaseAuthException error) when (error.AuthErrorCode == AuthErrorCode.UserNotFound)
            {
                // The second tester may still be registering.
            }
        }
        return null;
    }

    public static bool HasEligibleAuthAccount(UserRecord user) =>
        user.EmailVerified && !user.Disabled;

    public static bool HasEligibleProfile(FirebaseUser? user) =>
        user is { IsActive: true, IsBanned: false, IsDeleted: false };

    public async Task<bool> IsAuthEligibleAsync(string userId)
    {
        try
        {
            var user = await auth.GetUserAsync(userId);
            return HasEligibleAuthAccount(user) && demo?.Allows(user.Email) != false;
        }
        catch (FirebaseAuthException ex) when (ex.AuthErrorCode == AuthErrorCode.UserNotFound)
        {
            return false;
        }
        catch (Exception ex) when (ex is FirebaseAuthException or HttpRequestException or TaskCanceledException)
        {
            // An unavailable Auth service is never interpreted as an eligible account.
            throw new InvalidOperationException("Unable to verify matching eligibility.", ex);
        }
    }

    public async Task EnsureAuthEligibleAsync(string userId)
    {
        if (!await IsAuthEligibleAsync(userId))
            throw new InvalidOperationException("User is not eligible for matching.");
    }
}
