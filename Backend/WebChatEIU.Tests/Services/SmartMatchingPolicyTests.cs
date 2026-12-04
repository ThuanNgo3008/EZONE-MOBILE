using Microsoft.Extensions.Configuration;
using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class SmartMatchingPolicyTests
{
    [Theory]
    [InlineData(.8, .9, true)]
    [InlineData(.1, .9, false)]
    [InlineData(.5, .5, true)]
    [InlineData(double.NaN, .9, false)]
    public void SemanticRetrievalPolicyIsExplicitAndFinite(double purpose, double interests, bool expected) =>
        Assert.Equal(expected, FirebaseSmartMatchService.Suitable(new(purpose, interests)));
    [Fact]
    public async Task InferenceIsDisabledByDefaultAndDoesNotCallNetwork() =>
        await Assert.ThrowsAsync<SmartInferenceUnavailableException>(() =>
            new LocalSmartMatchInference(new ConfigurationBuilder().Build()).EnsureReadyAsync(default));
    [Fact]
    public void PreferencesRejectMissingAndOversizedInput()
    {
        Assert.Throws<ArgumentException>(() => new SmartMatchPreferences("", ["music"]).Validate());
        Assert.Throws<ArgumentException>(() => new SmartMatchPreferences("music", []).Validate());
        Assert.Throws<ArgumentException>(() => new SmartMatchPreferences(new string('x', 161), ["music"]).Validate());
        var normalized = new SmartMatchPreferences(" Music ", [" guitar ", "GUITAR"]).Validate();
        Assert.Equal("Music", normalized.Purpose); Assert.Single(normalized.Interests);
    }
}
