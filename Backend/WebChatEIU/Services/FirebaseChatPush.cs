using System.Security.Cryptography;
using System.Text;
using FirebaseAdmin.Auth;
using FirebaseAdmin.Messaging;
using Google.Cloud.Firestore;

namespace WebChatEIU.Services;

public sealed class FirebaseChatPush(FirestoreDb database, IConfiguration configuration, FirebaseAuth auth,
    ILogger<FirebaseChatPush> logger, CloudDemoAccounts? demo = null)
{
    public bool Enabled => configuration.GetValue<bool>("Notifications:Enabled") &&
        string.IsNullOrEmpty(Environment.GetEnvironmentVariable("FIRESTORE_EMULATOR_HOST")) &&
        database.ProjectId == "ezone-afa80";

    private CollectionReference Installations => database.Collection("chatPushInstallations");

    private DocumentReference Installation(string token) =>
        Installations.Document(Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))));

    public Task RegisterAsync(string uid, string token, string binding, string language, CancellationToken stop) =>
        Installation(token).SetAsync(new Dictionary<string, object>
        {
            ["UserId"] = uid,
            ["Token"] = token,
            ["Binding"] = binding,
            ["Language"] = language,
            ["ExpiresAt"] = Timestamp.FromDateTime(DateTime.UtcNow.AddDays(30))
        }, cancellationToken: stop);

    public Task UnregisterAsync(string uid, string token, string binding, CancellationToken stop) =>
        database.RunTransactionAsync(async transaction =>
        {
            var document = Installation(token);
            var current = await transaction.GetSnapshotAsync(document, stop);
            if (current.Exists && current.GetValue<string>("UserId") == uid &&
                current.GetValue<string>("Binding") == binding)
                transaction.Delete(document);
        }, cancellationToken: stop);

    internal static IReadOnlyDictionary<string, string> NotificationData(
        FirebaseChatMessageEvent chat, string binding, string language) => new Dictionary<string, string>
    {
        ["type"] = "chat",
        ["roomId"] = chat.RoomId,
        ["binding"] = binding,
        ["language"] = language,
        ["messageId"] = chat.MessageId
    };

    public async Task NotifyAsync(string recipientUid, FirebaseChatMessageEvent chat, CancellationToken stop)
    {
        if (!Enabled) return;
        var recipient = await database.Collection("users").Document(recipientUid).GetSnapshotAsync(stop);
        if (!recipient.Exists || !recipient.TryGetValue<bool>("IsActive", out var active) || !active ||
            (recipient.TryGetValue<bool>("IsBanned", out var banned) && banned) ||
            (recipient.TryGetValue<bool>("IsDeleted", out var deleted) && deleted))
        {
            logger.LogDebug("Chat FCM skipped: recipient profile is ineligible");
            return;
        }

        var now = Timestamp.GetCurrentTimestamp();
        var query = Installations.WhereEqualTo("UserId", recipientUid);
        // Local Cloud demo has at most two testers. Keep the deployed query indexed.
        if (demo?.Enabled != true) query = query.WhereGreaterThan("ExpiresAt", now);
        var snapshot = await query.Limit(20).GetSnapshotAsync(stop);
        var devices = snapshot.Documents.Where(device =>
            device.TryGetValue<Timestamp>("ExpiresAt", out var expires) && expires.CompareTo(now) > 0).ToArray();
        if (devices.Length == 0)
        {
            if (demo?.Enabled == true) logger.LogInformation("Chat FCM skipped: no current registration");
            return;
        }
        var recipientAccount = await auth.GetUserAsync(recipientUid, stop);
        if (!FirebaseMatchEligibilityService.HasEligibleAuthAccount(recipientAccount) || demo?.Allows(recipientAccount.Email) == false)
        {
            logger.LogDebug("Chat FCM skipped: recipient authentication is ineligible");
            return;
        }

        // Data-only. Android checks the active installation binding before posting
        // a generic, private notification. No sender identity or message body.
#pragma warning disable CS0618 // FirebaseMessaging.getToken() supplies the Android registration token.
        var messages = devices.Select(device => new Message
        {
            Token = device.GetValue<string>("Token"),
            Data = NotificationData(chat, device.GetValue<string>("Binding"), device.GetValue<string>("Language")),
            Android = new AndroidConfig
            {
                Priority = Priority.High,
                TimeToLive = TimeSpan.FromMinutes(2)
            }
        });
#pragma warning restore CS0618
        var batch = await FirebaseMessaging.DefaultInstance.SendEachAsync(messages, stop);
        if (demo?.Enabled == true)
            logger.LogInformation("Chat FCM submission: {Accepted} accepted, {Rejected} rejected", batch.SuccessCount, batch.FailureCount);
        for (var i = 0; i < devices.Length; i++)
        {
            var failure = batch.Responses[i].Exception;
            if (failure is null) continue;
            logger.LogWarning("Chat FCM submission rejected: {MessagingCode} ({Code})", failure.MessagingErrorCode, failure.ErrorCode);
            if (failure.MessagingErrorCode != MessagingErrorCode.Unregistered)
                continue;
            var sent = devices[i];
            await sent.Reference.DeleteAsync(Precondition.LastUpdated(sent.UpdateTime!.Value), stop);
        }
    }
}
