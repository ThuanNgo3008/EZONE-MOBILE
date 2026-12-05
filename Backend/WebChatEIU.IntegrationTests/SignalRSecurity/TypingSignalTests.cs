using System.Text.Json;
using System.Threading.Channels;
using Google.Cloud.Firestore;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;

namespace WebChatEIU.IntegrationTests.SignalRSecurity;

[Collection("Auth workflows")]
public sealed class TypingSignalTests
{
    [Fact]
    public async Task TypingRoutesBothWaysOnlyToTheSubscribedPartner_AndHonorsRoomClosure()
    {
        await using var scenario = new SignalRScenario();
        await scenario.StartAsync();
        var (a, ta) = await scenario.Host.SignInAsync();
        var (b, tb) = await scenario.Host.SignInAsync();
        var (c, tc) = await scenario.Host.SignInAsync();
        var room = await scenario.CreateRoomAsync(a, b);
        var other = await scenario.CreateRoomAsync(a, c);
        var first = scenario.CreateConnection(scenario.Host.Sign(ta));
        var second = scenario.CreateConnection(scenario.Host.Sign(tb));
        var unrelated = scenario.CreateConnection(scenario.Host.Sign(tc));
        var firstInbox = Channel.CreateUnbounded<JsonElement>();
        var secondInbox = Channel.CreateUnbounded<JsonElement>();
        var foreignInbox = Channel.CreateUnbounded<JsonElement>();
        first.On<JsonElement>("RoomTypingChanged", e => firstInbox.Writer.TryWrite(e));
        second.On<JsonElement>("RoomTypingChanged", e => secondInbox.Writer.TryWrite(e));
        unrelated.On<JsonElement>("RoomTypingChanged", e => foreignInbox.Writer.TryWrite(e));
        using var budget = new CancellationTokenSource(TimeSpan.FromSeconds(20));
        await Task.WhenAll(first.StartAsync(budget.Token), second.StartAsync(budget.Token), unrelated.StartAsync(budget.Token));
        await first.InvokeAsync("JoinRoom", room, budget.Token);
        await second.InvokeAsync("JoinRoom", room, budget.Token);
        await unrelated.InvokeAsync("JoinRoom", other, budget.Token);
        await Assert.ThrowsAsync<HubException>(() => unrelated.InvokeAsync("SetTyping", room, true, budget.Token));
        await first.InvokeAsync("SetTyping", room, true, budget.Token);
        AssertEvent(await secondInbox.Reader.ReadAsync(budget.Token), room, "User1", true);
        await first.InvokeAsync("SetTyping", room, true, budget.Token);
        await first.InvokeAsync("SetTyping", room, false, budget.Token);
        AssertEvent(await secondInbox.Reader.ReadAsync(budget.Token), room, "User1", false);
        Assert.False(firstInbox.Reader.TryRead(out _));
        Assert.False(foreignInbox.Reader.TryRead(out _));
        await second.InvokeAsync("SetTyping", room, true, budget.Token);
        AssertEvent(await firstInbox.Reader.ReadAsync(budget.Token), room, "User2", true);
        await scenario.Data.Database.Collection("moderationStates").Document(b).SetAsync(
            new { RestrictedUntil = Timestamp.FromDateTime(DateTime.UtcNow.AddMinutes(3)) });
        await second.InvokeAsync("SetTyping", room, false, budget.Token);
        Assert.False(firstInbox.Reader.TryRead(out _));
        await scenario.Data.Database.Collection("chatRooms").Document(room).UpdateAsync("Status", "Closed");
        await Task.Delay(1300, budget.Token);
        await first.InvokeAsync("SetTyping", room, true, budget.Token);
        Assert.False(secondInbox.Reader.TryRead(out _));
        Assert.False(foreignInbox.Reader.TryRead(out _));
    }

    private static void AssertEvent(JsonElement value, string room, string senderRole, bool active)
    {
        Assert.Equal(3, value.EnumerateObject().Count());
        Assert.Equal(room, value.GetProperty("roomId").GetString());
        Assert.Equal(senderRole, value.GetProperty("senderRole").GetString());
        Assert.Equal(active, value.GetProperty("active").GetBoolean());
    }
}
