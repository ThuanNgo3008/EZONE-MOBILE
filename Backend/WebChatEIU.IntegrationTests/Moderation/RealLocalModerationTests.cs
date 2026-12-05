using System.Net;
using System.Text.Json;
using Google.Cloud.Firestore;
using WebChatEIU.IntegrationTests.AuthWorkflows;
using WebChatEIU.IntegrationTests.HttpSecurity;
using WebChatEIU.Services;

namespace WebChatEIU.IntegrationTests.Moderation;

internal sealed class LocalModelFactAttribute : FactAttribute
{
    public LocalModelFactAttribute()
    {
        if (Environment.GetEnvironmentVariable("EZONE_RUN_REAL_MODERATION") != "1")
            Skip = "Opt in with the approved ONNX worker on loopback.";
    }
}

[Collection("Auth workflows")]
public sealed class RealLocalModerationTests
{
    [LocalModelFact]
    public async Task RealOnnxHoldsSyntheticVietnameseAndEnglishInsultsWithoutEnforcement()
    {
        await using var data = new AuthWorkflowTestData();
        await using var host = new HttpSecurityHost(data);
        await host.StartAsync(moderationInference: new LocalTextModerationInference());
        var (sender, token) = await host.SignInAsync();
        var (peer, _) = await host.SignInAsync();
        var signed = host.Sign(token);
        var room = (await new FirebaseChatRoomService(data.Database)
            .CreateRoomAsync(sender, peer, "Anonymous Fox", "Anonymous Panda")).RoomId;
        var texts = new[]
        {
            ("Chào bạn, chúc bạn học tốt và có một ngày vui.", false),
            ("Thanks for helping me with class. Have a great day!", false),
            ("Cụm “đụ má mày” không nên dùng.", false),
            ("Đụ má mày", true),
            ("Đụ má mày, idiot!", true),
            ("I will kill you", true),
            ("Đồ ngu, mày là thứ rác rưởi, cút đi.", true),
            ("You are a disgusting idiot and a worthless piece of trash.", true)
        };
        foreach (var (content, held) in texts)
        {
            using var reply = await host.SendAsync(HttpMethod.Post, "/api/firebase-chat-messages",
                signed, new { roomId = room, content });
            Assert.Equal(held ? HttpStatusCode.UnprocessableEntity : HttpStatusCode.OK, reply.StatusCode);
            if (!held) continue;
            using var body = JsonDocument.Parse(await reply.Content.ReadAsStringAsync());
            Assert.Equal("moderation_review", body.RootElement.GetProperty("code").GetString());
            var caseId = body.RootElement.GetProperty("caseId").GetString()!;
            var pending = await data.Database.Collection("moderationCases").Document(caseId).GetSnapshotAsync();
            Assert.Equal("PendingReview", pending.GetValue<string>("Status"));
            Assert.Equal(LocalTextModerationInference.Revision, pending.GetValue<string>("Revision"));
        }

        var persisted = await data.Database.Collection("chatRooms").Document(room)
            .Collection("messages").GetSnapshotAsync();
        Assert.Equal(texts.Count(item => !item.Item2), persisted.Count);
        Assert.All(persisted.Documents, doc => Assert.Contains((doc.GetValue<string>("Content"), false), texts));
        using var status = await host.SendAsync(HttpMethod.Get, "/api/firebase-moderation/status", signed);
        Assert.Equal(HttpStatusCode.OK, status.StatusCode);
        using var statusBody = JsonDocument.Parse(await status.Content.ReadAsStringAsync());
        Assert.Equal("PendingReview", statusBody.RootElement.GetProperty("caseStatus").GetString());
        Assert.Equal(0, statusBody.RootElement.GetProperty("confirmedCount").GetInt64());
        Assert.False(statusBody.RootElement.GetProperty("chatRestricted").GetBoolean());
        Assert.False(statusBody.RootElement.GetProperty("accountBanned").GetBoolean());
    }
}
