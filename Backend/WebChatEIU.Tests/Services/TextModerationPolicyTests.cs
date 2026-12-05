using Microsoft.Extensions.Configuration;
using WebChatEIU.Services;
namespace WebChatEIU.Tests.Services;
public sealed class TextModerationPolicyTests
{
    private static TextModerationPrediction Prediction(double score) => new(LocalTextModerationInference.Model,
        LocalTextModerationInference.Revision,LocalTextModerationInference.Labels.ToDictionary(x=>x,_=>score),false);
    [Theory]
    [InlineData(.6,false)]
    [InlineData(.7999,false)]
    [InlineData(.8,true)]
    [InlineData(.99,true)]
    public void ScoresRequestReview_NotConfirmation(double score,bool review) => Assert.Equal(review,FirebaseTextModerationService.RequiresReview(Prediction(score)));
    [Theory]
    [InlineData("Đụ má mày", true)]
    [InlineData("Đu\u0323 ma\u0301 ma\u0300y, idiot!", true)]
    [InlineData("Địt mẹ mày!", true)]
    [InlineData("Từ “đụ má mày” có nghĩa gì?", false)]
    [InlineData("\"Đụ má mày\"", false)]
    [InlineData("Tao kể cho mày nghe", false)]
    [InlineData("Đụ má, quên chìa khóa rồi", false)]
    public void AdditionalReviewSignalRequiresADirectedAttack(string text, bool expected) =>
        Assert.Equal(expected, FirebaseTextModerationService.IsDirectedVietnameseAbuse(text));
    [Fact]
    public void EverySupportedClassifierCategoryCanRequestReview()
    {
        foreach(var label in LocalTextModerationInference.Labels)
        {
            var prediction=Prediction(.01); prediction.Scores[label]=.9;
            Assert.True(FirebaseTextModerationService.RequiresReview(prediction));
        }
    }
    [Fact]
    public void InvalidPredictionAndTruncationFailClosed()
    {
        Assert.Throws<ModerationRejectedException>(()=>FirebaseTextModerationService.RequiresReview(Prediction(double.NaN)));
        Assert.Throws<ModerationRejectedException>(()=>FirebaseTextModerationService.RequiresReview(Prediction(.1) with { Revision="wrong" }));
        Assert.Equal("moderation_length",Assert.Throws<ModerationRejectedException>(()=>FirebaseTextModerationService.RequiresReview(Prediction(.1) with {Truncated=true})).Code);
    }
    [Fact]
    public void FingerprintIsStableAndOwnerRoomScoped_AndAIIsDisabledByDefault()
    {
        Assert.Equal(FirebaseTextModerationService.CaseKey("a","room1"," hello "),FirebaseTextModerationService.CaseKey("a","room1","hello"));
        Assert.NotEqual(FirebaseTextModerationService.CaseKey("a","room1","hello"),FirebaseTextModerationService.CaseKey("b","room1","hello"));
        Assert.NotEqual(FirebaseTextModerationService.CaseKey("a","room1","hello"),FirebaseTextModerationService.CaseKey("a","room2","hello"));
        Assert.False(new FirebaseTextModerationService(null!,new ConfigurationBuilder().Build(),null!).Enabled);
    }
}
