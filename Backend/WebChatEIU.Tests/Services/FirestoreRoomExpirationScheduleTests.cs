using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class FirestoreRoomExpirationScheduleTests
{
    [Fact]
    public void EmptySweepsBackOffWithoutChangingWorkCadence()
    {
        Assert.Equal(TimeSpan.FromSeconds(30), FirestoreRoomExpirationSchedule.DelayAfterScan(false));
        Assert.Equal(TimeSpan.FromSeconds(10), FirestoreRoomExpirationSchedule.DelayAfterScan(true));

        // Three guarded collection queries per sweep. An empty successful query
        // is estimated as at least one read by FirestoreReadGuard.
        Assert.Equal(18, FirestoreRoomExpirationSchedule.EstimatedQueryReadsPerMinute(true));
        Assert.Equal(6, FirestoreRoomExpirationSchedule.EstimatedQueryReadsPerMinute(false));
    }
}
