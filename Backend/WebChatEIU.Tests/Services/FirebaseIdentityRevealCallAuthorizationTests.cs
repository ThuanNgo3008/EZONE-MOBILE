using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class FirebaseIdentityRevealCallAuthorizationTests
{
    [Fact]
    public void TransactionAcceptsOnlyTheSameTwoServerAuthorizedParticipants()
    {
        Assert.True(FirebaseIdentityRevealService.MatchesAuthorizedParticipants(
            "user-a", "user-b", "user-a", "user-b", "user-b", "user-a"));
        Assert.True(FirebaseIdentityRevealService.MatchesAuthorizedParticipants(
            "user-b", "user-a", "user-a", "user-b", "user-b", "user-a"));
        Assert.False(FirebaseIdentityRevealService.MatchesAuthorizedParticipants(
            "user-a", "user-c", "user-a", "user-b", "user-b", "user-a"));
        Assert.False(FirebaseIdentityRevealService.MatchesAuthorizedParticipants(
            "user-a", "user-a", "user-a", "user-b", "user-b", "user-a"));
        Assert.False(FirebaseIdentityRevealService.MatchesAuthorizedParticipants(
            "user-a", "user-c", "user-a", "user-b", null, "user-a"));
    }
}
