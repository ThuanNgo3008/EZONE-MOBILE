using Google.Cloud.Firestore;

namespace WebChatEIU.Services
{
    public sealed class FirebaseRoomExpirationWorker : BackgroundService
    {
        private readonly FirestoreDb _firestoreDb;
        private readonly IServiceScopeFactory _scopeFactory;
        private readonly ILogger<FirebaseRoomExpirationWorker> _logger;

        public FirebaseRoomExpirationWorker(
            FirestoreDb firestoreDb,
            IServiceScopeFactory scopeFactory,
            ILogger<FirebaseRoomExpirationWorker> logger)
        {
            _firestoreDb = firestoreDb;
            _scopeFactory = scopeFactory;
            _logger = logger;
        }

        protected override async Task ExecuteAsync(
            CancellationToken stoppingToken)
        {
            while (!stoppingToken.IsCancellationRequested)
            {
                var workFound = false;
                try
                {
                    var now = Timestamp.FromDateTime(DateTime.UtcNow);

                    workFound |= await ProcessExpiredReservationsAsync(now, stoppingToken);

                    workFound |= await ProcessStaleWaitingAsync(stoppingToken);

                    workFound |= await ProcessPendingCleanupAsync(stoppingToken);
                }
                catch (OperationCanceledException)
                    when (stoppingToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to process expired chat rooms.");
                }

                try
                {
                    await Task.Delay(
                        FirestoreRoomExpirationSchedule.DelayAfterScan(workFound),
                        stoppingToken);
                }
                catch (OperationCanceledException)
                {
                    break;
                }
            }
        }


        private async Task<bool> ProcessPendingCleanupAsync(
            CancellationToken cancellationToken)
        {
            var snapshot = await _firestoreDb
                .Collection("chatRooms")
                .WhereEqualTo("Status", "Closed")
                .WhereEqualTo("CleanupPending", true)
                .Limit(100)
                .GetSnapshotAsync(cancellationToken);

            using var scope = _scopeFactory.CreateScope();
            var processed = 0;

            var cleanupService = scope.ServiceProvider
                .GetRequiredService<FirebaseTemporaryMessageCleanupService>();

            foreach (var document in snapshot.Documents)
            {
                if (cancellationToken.IsCancellationRequested)
                {
                    break;
                }

                try
                {
                    int deletedCount = await cleanupService
                        .DeleteTemporaryMessagesAsync(document.Id);

                    await document.Reference.UpdateAsync(
                        new Dictionary<string, object>
                        {
                            ["CleanupPending"] = false,
                            ["UpdatedAt"] = Timestamp.FromDateTime(
                                DateTime.UtcNow)
                        });
                    processed++;

                    _logger.LogInformation(
                        "Cleaned up room {RoomId}: {Count} messages.",
                        document.Id,
                        deletedCount);
                }
                catch (OperationCanceledException)
                    when (cancellationToken.IsCancellationRequested)
                {
                    break;
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to clean up room {RoomId}.",
                        document.Id);
                }
            }
            return processed > 0;
        }


        private async Task<bool> ProcessStaleWaitingAsync(
            CancellationToken cancellationToken)
        {
            var cutoff = Timestamp.FromDateTime(
                DateTime.UtcNow.AddSeconds(-60));

            var snapshot = await _firestoreDb
                .Collection("randomMatchQueue")
                .WhereEqualTo("Status", "Waiting")
                .WhereLessThanOrEqualTo("LastSeenAt", cutoff)
                .Limit(100)
                .GetSnapshotAsync(cancellationToken);

            using var scope = _scopeFactory.CreateScope();

            var queueService = scope.ServiceProvider
                .GetRequiredService<FirebaseRandomMatchQueueService>();
            var processed = 0;

            foreach (var document in snapshot.Documents)
            {
                if (cancellationToken.IsCancellationRequested)
                {
                    break;
                }

                try
                {
                    bool removed = await queueService
                        .TryRemoveStaleWaitingAsync(document.Id);

                    if (removed)
                    {
                        processed++;
                        _logger.LogInformation(
                            "Removed inactive user {UserId} from Random Match Queue.",
                            document.Id);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to remove inactive user {UserId}.",
                        document.Id);
                }
            }
            return processed > 0;
        }



        private async Task<bool> ProcessExpiredReservationsAsync(
            Timestamp now,
            CancellationToken cancellationToken)
        {
            var snapshot = await _firestoreDb
                .Collection("matchReservations")
                .WhereEqualTo("Status", "PendingReady")
                .WhereLessThanOrEqualTo("ReadyExpiresAt", now)
                .Limit(100)
                .GetSnapshotAsync(cancellationToken);

            using var scope = _scopeFactory.CreateScope();

            var reservationService = scope.ServiceProvider
                .GetRequiredService<FirebaseMatchReservationService>();
            var processed = 0;

            foreach (var document in snapshot.Documents)
            {
                if (cancellationToken.IsCancellationRequested)
                {
                    break;
                }

                try
                {
                    bool expired = await reservationService
                        .TryExpireReservationAsync(document.Id);

                    if (expired)
                    {
                        processed++;
                        _logger.LogInformation(
                            "Expired match reservation {ReservationId}.",
                            document.Id);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(
                        ex,
                        "Failed to expire match reservation {ReservationId}.",
                        document.Id);
                }
            }
            return processed > 0;
        }

    }

}

public static class FirestoreRoomExpirationSchedule
{
    public static TimeSpan DelayAfterScan(bool workFound) =>
        TimeSpan.FromSeconds(workFound ? 10 : 30);

    // FirestoreReadGuard estimates at least one read for each successful empty
    // collection query. This excludes documents processed by non-empty scans.
    public static int EstimatedQueryReadsPerMinute(bool workFound) =>
        3 * 60 / (int)DelayAfterScan(workFound).TotalSeconds;
}
