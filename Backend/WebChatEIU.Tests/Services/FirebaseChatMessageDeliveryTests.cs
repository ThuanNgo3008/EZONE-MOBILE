using Google.Cloud.Firestore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Logging;
using System.Text.Json;
using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using WebChatEIU.Controllers;
using WebChatEIU.Hubs;
using WebChatEIU.Models.Firestore;
using WebChatEIU.Services;

namespace WebChatEIU.Tests.Services;

public sealed class FirebaseChatMessageDeliveryTests
{
    [Fact]
    public void PushContainsOnlyRoutingBindingLocaleAndStableDeduplicationData()
    {
        var message = new FirebaseChatMessageEvent("roomA", "messageA", "User1", "private text", DateTime.UtcNow);
        var payload = FirebaseChatPush.NotificationData(message, "binding", "vi");
        Assert.Equal(new[] { "binding", "language", "messageId", "roomId", "type" }, payload.Keys.Order());
        Assert.Equal("messageA", payload["messageId"]);
        Assert.DoesNotContain("private text", payload.Values);
    }
    private static readonly DateTime AuthTime = DateTime.UtcNow.AddHours(-1);
    private static readonly FirebaseChatMessageSender Sender = new("user-a", AuthTime, DateTime.UtcNow.AddHours(1));
    private static FirebasePersistedMessage Saved() => new(new FirebaseChatMessage
    {
        MessageId = "server-message", SenderId = "user-a", Content = "Stored text",
        CreatedAt = Timestamp.FromDateTime(new DateTime(2026, 11, 22, 0, 0, 0, DateTimeKind.Utc))
    }, "room-ab", "User1");

    private sealed class Writer : IFirebaseChatMessageWriter
    {
        public Func<string, string, string, CancellationToken, string?, Task<FirebasePersistedMessage>> Save = (_, _, _, _, _) => Task.FromResult(Saved());
        public int Calls;
        public string? LastIdempotencyKey;
        public Task<FirebasePersistedMessage> PersistAsync(string roomId, string uid, string content,
            CancellationToken token, string? idempotencyKey = null)
        { Calls++; LastIdempotencyKey = idempotencyKey; return Save(roomId, uid, content, token, idempotencyKey); }
    }
    private sealed class Notifier : IFirebaseChatMessageNotifier
    {
        public Func<FirebaseChatMessageSender, FirebaseChatMessageEvent, CancellationToken, Task> Send = (_, _, _) => Task.CompletedTask;
        public int Calls;
        public Task NotifyAsync(FirebaseChatMessageSender sender, FirebaseChatMessageEvent message, CancellationToken token)
        { Calls++; return Send(sender, message, token); }
    }
    private static FirebaseChatMessageDispatcher Dispatcher(Writer writer, Notifier notifier) =>
        new(writer, notifier, NullLogger<FirebaseChatMessageDispatcher>.Instance);
    private sealed class FailedLogger : ILogger<FirebaseChatMessageDispatcher>
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => true;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? error,
            Func<TState, Exception?, string> formatter) => throw new IOException("Log sink unavailable");
    }

    [Fact]
    public async Task LoggingFailureAfterNotificationFailureCannotTurnCommitIntoFailure()
    {
        var notifier = new Notifier { Send = (_, _, _) => Task.FromException(new IOException()) };
        var dispatcher = new FirebaseChatMessageDispatcher(new Writer(), notifier, new FailedLogger());
        Assert.Equal("server-message", (await dispatcher.SendAsync("room-ab", Sender, "text")).MessageId);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task ControllerRejectsAnonymousOrUnvalidatedClaimsBeforeAnyPersistence(bool claims)
    {
        var writer = new Writer(); var notifier = new Notifier();
        var controller = new FirebaseChatMessagesController(null!, null!, null!, null!, Dispatcher(writer, notifier)) {
            ControllerContext = new() { HttpContext = new DefaultHttpContext() }
        };
        if (claims) controller.HttpContext.User = new ClaimsPrincipal(new ClaimsIdentity(new[] { new Claim("user_id", "user-a") }, "untrusted"));
        var response = await controller.SendMessage(new() { RoomId = "room-ab", Content = "text" });
        Assert.IsType<UnauthorizedResult>(response);
        Assert.Equal(0, writer.Calls); Assert.Equal(0, notifier.Calls);
    }

    [Fact]
    public async Task PersistenceCompletesBeforeOneNotification_UsesOnlyAuthoritativeValues()
    {
        var gate = new TaskCompletionSource<FirebasePersistedMessage>(TaskCreationOptions.RunContinuationsAsynchronously);
        var writer = new Writer { Save = (room, uid, content, _, _) => {
            Assert.Equal("room-ab", room); Assert.Equal("user-a", uid); Assert.Equal("input text", content);
            return gate.Task;
        }};
        FirebaseChatMessageEvent? observed = null;
        var notifier = new Notifier { Send = (sender, message, _) => { observed = message; Assert.Equal(Sender, sender); return Task.CompletedTask; }};
        var pending = Dispatcher(writer, notifier).SendAsync("room-ab", Sender, "input text");
        Assert.Equal(0, notifier.Calls);
        gate.SetResult(Saved());
        var result = await pending;
        Assert.Equal(1, writer.Calls); Assert.Equal(1, notifier.Calls);
        Assert.Equal(result, observed);
        Assert.Equal(new FirebaseChatMessageEvent("room-ab", "server-message", "User1", "Stored text",
            new DateTime(2026, 11, 22, 0, 0, 0, DateTimeKind.Utc)), result);
        var json = JsonSerializer.Serialize(result, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Equal(new[] { "roomId", "messageId", "senderRole", "content", "createdAt" },
            JsonDocument.Parse(json).RootElement.EnumerateObject().Select(property => property.Name));
        Assert.DoesNotContain("user-a", json);
        Assert.Equal("ReceiveMessage", FirebaseChatMessageNotifier.EventName);
        var legacy = JsonSerializer.Deserialize<LegacyMessage>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        Assert.Equal("server-message", legacy!.MessageId);
        Assert.Equal("User1", legacy.SenderRole);
        Assert.Equal("Stored text", legacy.Content);
    }

    [Fact]
    public async Task IdempotentExistingMessageReturnsSameReceiptWithoutDuplicateNotification()
    {
        const string key = "0123456789abcdef0123456789abcdef";
        var existing = Saved() with
        {
            Message = new FirebaseChatMessage
            {
                MessageId = key,
                SenderId = "user-a",
                Content = "same text",
                CreatedAt = Timestamp.FromDateTime(new DateTime(2026, 11, 22, 0, 0, 0, DateTimeKind.Utc))
            },
            Created = false
        };
        var writer = new Writer { Save = (_, _, _, _, idempotencyKey) =>
        {
            Assert.Equal(key, idempotencyKey);
            return Task.FromResult(existing);
        }};
        var notifier = new Notifier();

        var receipt = await Dispatcher(writer, notifier).SendAsync(
            "room-ab", Sender, "same text", idempotencyKey: key);

        Assert.Equal(key, receipt.MessageId);
        Assert.Equal(key, writer.LastIdempotencyKey);
        Assert.Equal(1, writer.Calls);
        Assert.Equal(0, notifier.Calls);
    }
    private sealed record LegacyMessage(string MessageId, string SenderRole, string Content, DateTime CreatedAt);

    [Theory]
    [InlineData("unauthorized")]
    [InlineData("closed")]
    [InlineData("validation")]
    [InlineData("persistence")]
    public async Task FailedPersistenceOrRejectionNeverNotifies(string failure)
    {
        Exception error = failure switch {
            "unauthorized" => new UnauthorizedAccessException(),
            "closed" => new InvalidOperationException("Room is not accepting messages."),
            "validation" => new ArgumentException("Invalid message."),
            _ => new IOException("Store unavailable")
        };
        var writer = new Writer { Save = (_, _, _, _, _) => Task.FromException<FirebasePersistedMessage>(error) };
        var notifier = new Notifier();
        Assert.Same(error, await Assert.ThrowsAnyAsync<Exception>(() => Dispatcher(writer, notifier).SendAsync("room-ab", Sender, "text")));
        Assert.Equal(0, notifier.Calls);
    }

    [Theory]
    [InlineData("failure")]
    [InlineData("cancel")]
    [InlineData("hang")]
    public async Task PostCommitFailureRemainsPersistenceSuccessWithoutRetry(string failure)
    {
        var writer = new Writer();
        var notifier = new Notifier { Send = (_, _, token) => failure switch {
            "failure" => Task.FromException(new IOException("private transport detail")),
            "cancel" => Task.FromCanceled(new CancellationToken(true)),
            _ => Task.Delay(Timeout.Infinite, token)
        }};
        var result = await Dispatcher(writer, notifier).SendAsync("room-ab", Sender, "text");
        Assert.Equal("server-message", result.MessageId);
        Assert.Equal(1, writer.Calls); Assert.Equal(1, notifier.Calls);
    }

    [Fact]
    public async Task RequestCancellationAfterCommitDoesNotRepeatOrUndoPersistence()
    {
        using var cancelled = new CancellationTokenSource();
        var writer = new Writer { Save = (_, _, _, _, _) => { cancelled.Cancel(); return Task.FromResult(Saved()); } };
        var notifier = new Notifier { Send = (_, _, token) => { Assert.False(token.IsCancellationRequested); return Task.CompletedTask; } };
        Assert.Equal("server-message", (await Dispatcher(writer, notifier).SendAsync("room-ab", Sender, "text", cancelled.Token)).MessageId);
        Assert.Equal(1, writer.Calls);
    }

    private static FirebaseChatConnections Registry() => new(null!, null!, NullLogger<FirebaseChatConnections>.Instance);
    private static FirebaseChatConnections.Connection Socket(string id, string uid, DateTime? authenticated = null) =>
        new(id, new(uid, authenticated ?? AuthTime, DateTime.UtcNow.AddHours(1)), () => {}, CancellationToken.None);
    private static ValueTask<FirebaseBearerSession.AccountStatus> Allow(string uid, CancellationToken token) =>
        ValueTask.FromResult(new FirebaseBearerSession.AccountStatus(AuthTime.AddMinutes(-1)));
    private static Task<FirebaseChatRoom?> Room(string id, CancellationToken token) =>
        Task.FromResult<FirebaseChatRoom?>(new() { RoomId = id, User1Id = "user-a", User2Id = "user-b", Status = "Active" });

    [Fact]
    public async Task ActualRoomRegistryTargetsOnlyAuthorizedRoomSocketsIncludingSenderEcho()
    {
        using var registry = Registry();
        var a = Socket("a-socket", "user-a"); var b = Socket("b-socket", "user-b");
        var other = Socket("other-room", "user-b"); var outsider = Socket("outsider", "user-c");
        foreach (var socket in new[] { a, b, other, outsider }) registry.Add(socket);
        registry.Join(a, "room-ab"); registry.Join(b, "room-ab"); registry.Join(outsider, "room-ab");
        registry.Join(other, "room-other");
        string[]? targets = null;
        await registry.BroadcastCoreAsync("room-ab", Sender, (role, ids) => {
            Assert.Equal("User1", role); targets = ids.ToArray(); return Task.CompletedTask;
        }, CancellationToken.None, Allow, Room);
        Assert.Equal(new[] { "a-socket", "b-socket" }, targets!.Order());
    }

    [Theory]
    [InlineData("closed")]
    [InlineData("removed-sender")]
    [InlineData("expired-sender")]
    [InlineData("revoked-sender")]
    [InlineData("lookup-unavailable")]
    [InlineData("disconnected-sender")]
    [InlineData("disabled-sender")]
    [InlineData("deleted-sender")]
    [InlineData("ineligible-profile")]
    public async Task NoUnauthorizedOrUnavailableOriginCanBroadcast(string failure)
    {
        using var registry = Registry();
        var b = Socket("b", "user-b"); registry.Add(b); registry.Join(b, "room-ab");
        var sender = failure == "expired-sender" ? Sender with { ExpiresAt = DateTime.UtcNow.AddSeconds(-1) }
            : failure == "disconnected-sender" ? Sender with { ConnectionId = "missing" } : Sender;
        var calls = 0;
        await registry.BroadcastCoreAsync("room-ab", sender, (_, _) => { calls++; return Task.CompletedTask; }, CancellationToken.None,
            (uid, token) => uid == "user-a" && failure == "revoked-sender"
                ? ValueTask.FromResult(new FirebaseBearerSession.AccountStatus(AuthTime.AddMinutes(1)))
                : uid == "user-a" && failure is "lookup-unavailable" or "disabled-sender" or "deleted-sender" or "ineligible-profile"
                ? ValueTask.FromResult(new FirebaseBearerSession.AccountStatus(null, failure == "lookup-unavailable")) : Allow(uid, token),
            (id, token) => Task.FromResult<FirebaseChatRoom?>(new() { RoomId = id,
                User1Id = failure == "removed-sender" ? "changed" : "user-a", User2Id = "user-b",
                Status = failure == "closed" ? "Closed" : "Active" }));
        Assert.Equal(0, calls);
    }

    [Fact]
    public async Task RevocationIsPerSocket_NewAuthenticatedSessionCanReceive()
    {
        using var registry = Registry();
        var old = Socket("old", "user-b"); var fresh = Socket("fresh", "user-b", AuthTime.AddMinutes(10));
        registry.Add(old); registry.Add(fresh); registry.Join(old, "room-ab"); registry.Join(fresh, "room-ab");
        var ids = new List<string>();
        await registry.BroadcastCoreAsync("room-ab", Sender, (_, targets) => { ids.AddRange(targets); return Task.CompletedTask; },
            CancellationToken.None, (uid, token) => uid == "user-b"
                ? ValueTask.FromResult(new FirebaseBearerSession.AccountStatus(AuthTime.AddMinutes(1))) : Allow(uid, token), Room);
        Assert.Equal(new[] { "fresh" }, ids);
    }

    [Fact]
    public async Task DisconnectedRecipientsAreBestEffort_NoReplayQueueOrCrossRoomLookup()
    {
        using var registry = Registry();
        var b = Socket("b", "user-b"); registry.Add(b); registry.Join(b, "other-room");
        var lookups = 0;
        await registry.BroadcastCoreAsync("room-ab", Sender, (_, _) => throw new Exception("must not send"),
            CancellationToken.None, (uid, token) => { lookups++; return Allow(uid, token); }, Room);
        Assert.Equal(0, lookups);
    }
}
