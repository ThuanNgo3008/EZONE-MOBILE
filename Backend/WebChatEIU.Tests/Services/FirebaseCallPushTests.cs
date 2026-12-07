using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class FirebaseCallPushTests
{
    [Fact]
    public void InvitationPayloadContainsOnlyOpaqueResumeHandleBindingLocaleAndExpiry()
    {
        var expires = new DateTime(2026, 12, 6, 12, 0, 0, DateTimeKind.Utc);
        var data = FirebaseChatPush.CallInvitationData(new string('a', 32), "device-binding", "vi", expires);

        Assert.Equal(new[] { "binding", "callId", "event", "expiresAt", "language", "type" }, data.Keys.Order());
        Assert.Equal("call", data["type"]);
        Assert.Equal("invite", data["event"]);
        Assert.Equal("device-binding", data["binding"]);
        Assert.DoesNotContain("room-id", data.Values);
        Assert.DoesNotContain("caller", data.Values);
        Assert.DoesNotContain("uid", data.Keys);
    }

    [Fact]
    public void CancellationPayloadContainsOnlyCallHandleAndInstallationBinding()
    {
        var data = FirebaseChatPush.CallCancellationData(new string('b', 32), "device-binding");

        Assert.Equal(new[] { "binding", "callId", "event", "type" }, data.Keys.Order());
        Assert.Equal("cancel", data["event"]);
        Assert.DoesNotContain("room-id", data.Values);
    }
}
