using System.Net;
using System.Text.Json;
using Microsoft.AspNetCore.SignalR.Client;

namespace WebChatEIU.IntegrationTests.SignalRSecurity;

[Collection("Auth workflows")]
[Trait("Category", "LocalAndroidIntegration")]
public sealed class LocalAndroidBackendIntegrationTests
{
    [Fact]
    public async Task AndroidBackendIntegration_FullRealtimeLifecycle_AuthHttpSignalRReconciliation()
    {
        await using var scenario = new SignalRScenario();
        await scenario.StartAsync(5044);

        // 1. Verify provision endpoint creates disposable test users with signed tokens and room
        using var provisionResponse = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/provision");
        Assert.Equal(HttpStatusCode.OK, provisionResponse.StatusCode);
        using var provisionDoc = JsonDocument.Parse(await provisionResponse.Content.ReadAsStringAsync());
        var root = provisionDoc.RootElement;
        var userA = root.GetProperty("userA");
        var userB = root.GetProperty("userB");
        var uidA = userA.GetProperty("uid").GetString()!;
        var tokenA = userA.GetProperty("token").GetString()!;
        var uidB = userB.GetProperty("uid").GetString()!;
        var tokenB = userB.GetProperty("token").GetString()!;
        var roomId = root.GetProperty("roomId").GetString()!;

        Assert.NotEmpty(uidA);
        Assert.NotEmpty(tokenA);
        Assert.NotEmpty(uidB);
        Assert.NotEmpty(tokenB);
        Assert.NotEmpty(roomId);

        // 2. Verify Android-originated HTTP Authorization: GET /api/firebase-session/me
        using var meResponseA = await scenario.Host.SendAsync(HttpMethod.Get, "/api/firebase-session/me", tokenA);
        Assert.Equal(HttpStatusCode.OK, meResponseA.StatusCode);
        using var meDocA = JsonDocument.Parse(await meResponseA.Content.ReadAsStringAsync());
        Assert.True(meDocA.RootElement.GetProperty("success").GetBoolean());
        Assert.Equal(uidA, meDocA.RootElement.GetProperty("userId").GetString());

        // 3. Verify Room listing via HTTP
        using var roomsResponse = await scenario.Host.SendAsync(HttpMethod.Get, "/api/firebase-chat-rooms", tokenA);
        Assert.Equal(HttpStatusCode.OK, roomsResponse.StatusCode);
        using var roomsDoc = JsonDocument.Parse(await roomsResponse.Content.ReadAsStringAsync());
        var rooms = roomsDoc.RootElement.GetProperty("rooms");
        Assert.True(rooms.GetArrayLength() >= 1);

        // 4. Connect real SignalR peers over WebSocket to /firebaseChatHub
        var peerA = await scenario.ConnectAsync(tokenA);
        var peerB = await scenario.ConnectAsync(tokenB);

        // 5. Join Room on both sides
        await peerA.JoinAsync(roomId);
        await peerB.JoinAsync(roomId);

        // 6. User A sends message via REST POST /api/firebase-chat-messages
        const string sentContentA = "Hello from Android integration client UserA";
        using var sendResponseA = await scenario.Host.SendAsync(HttpMethod.Post, "/api/firebase-chat-messages", tokenA, new
        {
            roomId,
            content = sentContentA
        });
        Assert.Equal(HttpStatusCode.OK, sendResponseA.StatusCode);
        using var sendDocA = JsonDocument.Parse(await sendResponseA.Content.ReadAsStringAsync());
        var messageIdA = sendDocA.RootElement.GetProperty("messageId").GetString()!;
        Assert.Equal("User1", sendDocA.RootElement.GetProperty("senderRole").GetString());
        Assert.Equal(sentContentA, sendDocA.RootElement.GetProperty("content").GetString());

        // 7. Verify real-time SignalR delivery to partner (User B) and sender echo (User A)
        var receivedB = await peerB.ReceiveAsync();
        Assert.Equal(roomId, receivedB.RoomId);
        Assert.Equal(messageIdA, receivedB.MessageId);
        Assert.Equal("User1", receivedB.SenderRole);
        Assert.Equal(sentContentA, receivedB.Content);

        var echoA = await peerA.ReceiveAsync();
        Assert.Equal(roomId, echoA.RoomId);
        Assert.Equal(messageIdA, echoA.MessageId);
        Assert.Equal("User1", echoA.SenderRole);
        Assert.Equal(sentContentA, echoA.Content);

        // 8. Verify REST/SignalR message reconciliation: GET /api/firebase-chat-messages/{roomId}
        using var messagesResponse = await scenario.Host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-messages/{roomId}", tokenB);
        Assert.Equal(HttpStatusCode.OK, messagesResponse.StatusCode);
        using var messagesDoc = JsonDocument.Parse(await messagesResponse.Content.ReadAsStringAsync());
        var msgList = messagesDoc.RootElement.GetProperty("messages");
        Assert.True(msgList.GetArrayLength() >= 1);
        var firstMsg = msgList[0];
        Assert.Equal(messageIdA, firstMsg.GetProperty("messageId").GetString());
        Assert.Equal(sentContentA, firstMsg.GetProperty("content").GetString());

        // 9. Send message from partner User B via helper endpoint and verify both peers receive it
        const string sentContentB = "Reply from partner UserB";
        using var partnerSendResponse = await scenario.Host.SendAsync(HttpMethod.Post, "/api/test-dev-identity/send-as-partner", body: new
        {
            roomId,
            content = sentContentB
        });
        Assert.Equal(HttpStatusCode.OK, partnerSendResponse.StatusCode);

        // User A (User1) receives User2's message via SignalR broadcast
        var receivedA2 = await peerA.ReceiveAsync();
        Assert.Equal(roomId, receivedA2.RoomId);
        Assert.Equal("User2", receivedA2.SenderRole);
        Assert.Equal(sentContentB, receivedA2.Content);

        // User B (User2) also receives the echo of their own sent message via SignalR broadcast
        var echoB = await peerB.ReceiveAsync();
        Assert.Equal(roomId, echoB.RoomId);
        Assert.Equal("User2", echoB.SenderRole);
        Assert.Equal(sentContentB, echoB.Content);

        // 10. Verify room isolation: User C gets 403 on room access
        var (uidC, unsignedC) = await scenario.Host.SignInAsync();
        var tokenC = scenario.Host.Sign(unsignedC);
        using var deniedC = await scenario.Host.SendAsync(HttpMethod.Post, "/api/firebase-chat-messages", tokenC, new
        {
            roomId,
            content = "Intruder"
        });
        Assert.Equal(HttpStatusCode.Forbidden, deniedC.StatusCode);

        await peerA.AssertNoQueuedMessageAsync();
        await peerB.AssertNoQueuedMessageAsync();
    }

    [Fact]
    public async Task AndroidBackendIntegration_TwoUserRandomMatching_AndReadyConfirmation()
    {
        await using var scenario = new SignalRScenario();
        await scenario.StartAsync(5044);

        // Create disposable test accounts for User A and User B
        var (uidA, unsignedA) = await scenario.Host.SignInAsync();
        var (uidB, unsignedB) = await scenario.Host.SignInAsync();
        var tokenA = scenario.Host.Sign(unsignedA);
        var tokenB = scenario.Host.Sign(unsignedB);

        // User A enters matching queue
        using var findA = await scenario.Host.SendAsync(HttpMethod.Post, "/api/firebase-random-match/find", tokenA);
        Assert.Equal(HttpStatusCode.OK, findA.StatusCode);
        using var findDocA = JsonDocument.Parse(await findA.Content.ReadAsStringAsync());
        Assert.Equal("Waiting", findDocA.RootElement.GetProperty("status").GetString());

        // User B enters matching queue -> matched pair reserved!
        using var findB = await scenario.Host.SendAsync(HttpMethod.Post, "/api/firebase-random-match/find", tokenB);
        Assert.Equal(HttpStatusCode.OK, findB.StatusCode);
        using var findDocB = JsonDocument.Parse(await findB.Content.ReadAsStringAsync());
        Assert.Equal("Reserved", findDocB.RootElement.GetProperty("status").GetString());
        var reservationId = findDocB.RootElement.GetProperty("reservationId").GetString()!;
        Assert.NotEmpty(reservationId);

        // User A heartbeats and receives the Reserved status with the same reservationId
        using var heartbeatA = await scenario.Host.SendAsync(HttpMethod.Post, "/api/firebase-random-match/heartbeat", tokenA);
        Assert.Equal(HttpStatusCode.OK, heartbeatA.StatusCode);
        using var heartbeatDocA = JsonDocument.Parse(await heartbeatA.Content.ReadAsStringAsync());
        Assert.Equal("Reserved", heartbeatDocA.RootElement.GetProperty("status").GetString());
        Assert.Equal(reservationId, heartbeatDocA.RootElement.GetProperty("reservationId").GetString());

        // User A submits Ready Confirmation -> status Waiting
        using var readyA = await scenario.Host.SendAsync(HttpMethod.Post, $"/api/firebase-match-reservations/{reservationId}/ready", tokenA);
        Assert.Equal(HttpStatusCode.OK, readyA.StatusCode);
        using var readyDocA = JsonDocument.Parse(await readyA.Content.ReadAsStringAsync());
        Assert.Equal("Waiting", readyDocA.RootElement.GetProperty("status").GetString());

        // User B submits Ready Confirmation -> status Matched with authoritative roomId!
        using var readyB = await scenario.Host.SendAsync(HttpMethod.Post, $"/api/firebase-match-reservations/{reservationId}/ready", tokenB);
        Assert.Equal(HttpStatusCode.OK, readyB.StatusCode);
        using var readyDocB = JsonDocument.Parse(await readyB.Content.ReadAsStringAsync());
        Assert.Equal("Matched", readyDocB.RootElement.GetProperty("status").GetString());
        var createdRoomId = readyDocB.RootElement.GetProperty("roomId").GetString()!;
        Assert.NotEmpty(createdRoomId);

        // User A repeats Ready (idempotent observation) -> receives Matched with the SAME roomId!
        using var readyA2 = await scenario.Host.SendAsync(HttpMethod.Post, $"/api/firebase-match-reservations/{reservationId}/ready", tokenA);
        Assert.Equal(HttpStatusCode.OK, readyA2.StatusCode);
        using var readyDocA2 = JsonDocument.Parse(await readyA2.Content.ReadAsStringAsync());
        Assert.Equal("Matched", readyDocA2.RootElement.GetProperty("status").GetString());
        Assert.Equal(createdRoomId, readyDocA2.RootElement.GetProperty("roomId").GetString());

        // Both users can access the new Active room through GET /api/firebase-chat-rooms/{roomId}
        using var roomGetA = await scenario.Host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{createdRoomId}", tokenA);
        Assert.Equal(HttpStatusCode.OK, roomGetA.StatusCode);
        using var roomDocA = JsonDocument.Parse(await roomGetA.Content.ReadAsStringAsync());
        Assert.Equal("Active", roomDocA.RootElement.GetProperty("status").GetString());
        // User A entered the queue first (Waiting). User B found User A as a candidate and created
        // the reservation with userId=B (User1Id) and candidateId=A (User2Id).
        // Therefore User A's role in the room is "User2", User B's role is "User1".
        Assert.Equal("User2", roomDocA.RootElement.GetProperty("myRole").GetString());

        using var roomGetB = await scenario.Host.SendAsync(HttpMethod.Get, $"/api/firebase-chat-rooms/{createdRoomId}", tokenB);
        Assert.Equal(HttpStatusCode.OK, roomGetB.StatusCode);
        using var roomDocB = JsonDocument.Parse(await roomGetB.Content.ReadAsStringAsync());
        Assert.Equal("Active", roomDocB.RootElement.GetProperty("status").GetString());
        Assert.Equal("User1", roomDocB.RootElement.GetProperty("myRole").GetString());
    }
}
