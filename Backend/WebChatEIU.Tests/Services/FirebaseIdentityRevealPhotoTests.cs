using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class FirebaseIdentityRevealPhotoTests
{
    [Fact]
    public void MutualRevealAutomaticallyUsesCurrentProfileAvatarWithoutPhotoConsentMarker()
    {
        var state = MutualState();
        const string replacement = "data:image/jpeg;base64,/9j/replacement";

        Assert.Equal(replacement,
            FirebaseIdentityRevealService.AuthorizedCurrentPhoto(state, replacement));
    }

    [Theory]
    [InlineData(false, false, false)]
    [InlineData(true, false, false)]
    [InlineData(true, true, false)]
    public void IncompleteOrOneSidedRevealNeverSharesProfileAvatar(bool completed, bool one, bool two)
    {
        var state = new Dictionary<string, object>
        {
            ["Completed"] = completed,
            ["OneConsent"] = one,
            ["TwoConsent"] = two,
        };

        Assert.Null(FirebaseIdentityRevealService.AuthorizedCurrentPhoto(
            state, "data:image/jpeg;base64,/9j/private"));
    }

    [Fact]
    public void RemovedProfileAvatarFallsBackToInitialAfterMutualReveal()
    {
        Assert.Null(FirebaseIdentityRevealService.AuthorizedCurrentPhoto(MutualState(), null));
    }

    private static Dictionary<string, object> MutualState() => new()
    {
        ["Completed"] = true,
        ["OneConsent"] = true,
        ["TwoConsent"] = true,
    };
}
