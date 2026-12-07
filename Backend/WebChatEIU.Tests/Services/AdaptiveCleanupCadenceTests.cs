using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class AdaptiveCleanupCadenceTests
{
    [Fact]
    public void EmptyCyclesBackOffToFiveMinutesAndNeverExceedTheBound()
    {
        var cadence = new AdaptiveCleanupCadence();

        Assert.Equal(TimeSpan.FromMinutes(1), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(2), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(3), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(4), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(5), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(5), cadence.Delay);
    }

    [Fact]
    public void CleanupWorkAndFailuresReturnToOneMinute()
    {
        var cadence = new AdaptiveCleanupCadence();
        for (var i = 0; i < 8; i++) cadence.RecordSuccess(workAttempted: false);
        Assert.Equal(TimeSpan.FromMinutes(5), cadence.Delay);

        cadence.RecordSuccess(workAttempted: true);
        Assert.Equal(TimeSpan.FromMinutes(1), cadence.Delay);
        cadence.RecordSuccess(workAttempted: false);
        cadence.RecordFailure();
        Assert.Equal(TimeSpan.FromMinutes(1), cadence.Delay);
    }
}
