# EZone 2.0 backend

ASP.NET Core 8 Web API using Firebase Authentication, Google Cloud Firestore,
SignalR, and Swagger. Firebase ID tokens are validated by the `Firebase`
JWT bearer scheme and `FirebaseUser` authorization policy.

## Configuration

Use `WebChatEIU/appsettings.example.json` as the non-secret configuration template.
Email verification messages are requested from Firebase Authentication by the
client; the backend synchronizes verified status before granting eligibility.
There is no Gmail SMTP/App Password configuration in the current Backend source.
Firebase Admin and Firestore use Application Default Credentials. The current
project ID is `ezone-afa80` in Program.cs. Never commit service-account credentials.
Local configuration and existing uploaded avatars are preserved.

## Build and local tests

```powershell
dotnet build Backend/WebChatEIU/WebChatEIU.csproj
dotnet build Backend/WebChatEIU.Tests/WebChatEIU.Tests.csproj
dotnet test Backend/WebChatEIU.Tests/WebChatEIU.Tests.csproj --no-build --no-restore
```

These local tests do not start the application or worker. Starting the API also
starts its Firestore worker; use an explicitly isolated environment for runtime
verification. No Firebase end-to-end verification is implied by the local tests.
Swagger is enabled in Development and Docker environments.

## Launch profiles and Admin workspace

Run commands from `Backend/WebChatEIU`:

| Profile | Purpose | Command |
| --- | --- | --- |
| `https` (default) | Standard Development API for the Admin workspace. Binds only `https://localhost:7281`; Cloud Demo is explicitly off and Firebase emulator host variables are cleared for this process. | `dotnet run` or `dotnet run --launch-profile https` |
| `http` | Legacy/plain-HTTP development endpoint on port 5044. Use only for workflows that explicitly require it; it is not the Admin API target. | `dotnet run --launch-profile http` |
| `IIS Express` | Visual Studio IIS Express development hosting. | In Visual Studio, select **IIS Express** and press F5; it is not a `dotnet run` project profile. |
| `Container (Dockerfile)` | Visual Studio Container Tools profile, using the configured container ports. | In Visual Studio, select **Container (Dockerfile)** and start/debug the container. |

The Local Demo and Real Firebase Demo are separate, script-managed environments,
not `dotnet run` profiles. Their launchers and ports are intentionally unchanged:

```powershell
# Isolated Local Demo (requires its approved emulator/test setup)
pwsh -NoProfile -File Mobile/scripts/Start-LocalDemo.ps1 -Bundled -Serial emulator-5554

# Real Firebase Cloud Demo (requires the existing authorized local service-account setup)
pwsh -NoProfile -File Mobile/scripts/Start-RealFirebaseDemo.ps1 -SingleAvd -Serial emulator-5554
```

For the real Admin workspace, start the default HTTPS profile in Terminal 1.
Trust the local ASP.NET development certificate on this computer if needed:
`dotnet dev-certs https --trust`. In Terminal 2, set the existing Firebase Web
API key locally (do not commit it), then start Vite with the Cloud backend origin:

```powershell
Set-Location Frontend/Chat
$env:VITE_ADMIN_LOCAL_DEMO = "false"
$env:VITE_ADMIN_BACKEND_URL = "https://localhost:7281"
$env:VITE_ADMIN_FIREBASE_API_KEY = "<Firebase Web API key for ezone-afa80>"
npm run dev -- --host localhost --port 3000 --strictPort
```

Open `http://localhost:3000/admin.html`. The Admin client sends its moderation
requests to `https://localhost:7281/api/firebase-admin/moderation/...`; Firebase
sign-in uses the configured Cloud Firebase Web API key. The backend still
requires a legitimately provisioned, verified moderator whose server-managed
`administrators/{uid}` role grants access. A student account is not elevated.
These instructions do not start services or imply a live Cloud verification.

## API surface

| Base route | Operations |
| --- | --- |
| `/api/firebase-auth` | register, sync-verification, resend-verification |
| `/api/firebase-session` | me |
| `/api/firebase-chat-rooms` | room detail, reports, unmatch, historical end-chat |
| `/api/firebase-chat-messages` | send and cursor-paginated history |
| `/api/firebase-random-match` | find, heartbeat, cancel |
| `/api/firebase-match-reservations` | two-sided ready confirmation |
| `/api/firebase-auth-test` | authenticated diagnostic identity |

Development-only room creation, manual cleanup, and reservation creation endpoints
remain available. SignalR is mapped at `/firebaseChatHub`; it retains Ping,
JoinRoom, SendMessage, LeaveRoom, JoinedRoom, and ReceiveMessage behavior.
REST sending persists a message; the hub send path also broadcasts it.

## Persistence and lifecycle

Collections remain `users`, `chatRooms`, `matchReservations`, `matchSessions`,
`randomMatchQueue`, `matchHistory`, `roomDecisions`, and `reports`. Messages remain
under `chatRooms/{roomId}/messages`; evidence remains under
`reports/{reportId}/evidence`. Serialized fields and pair-ID hashing are unchanged.

Reservations have a 30-second ready deadline. Both Ready atomically creates one
persistent Active anonymous room, records match history, removes owned queue
entries, and releases the reservation-owned matchSessions. Active chats do not
block another Random Match: each user can maintain multiple independent rooms.
There is no chat deadline or continuation decision. Unmatch and Report explicitly
close only the selected room; persistent messages remain available as history.
Moderation and email-verification delivery are retained.

Random Match requires both an existing, enabled Firebase Auth account with verified
email and an active/non-banned/non-deleted Firestore profile. Both users are checked
before reservation and again before new Ready/match writes. Auth lookups run outside
Firestore transactions; profiles and ownership remain checked inside them. See
[eligibility review and remaining race](PHASE_2D_1_MATCH_ELIGIBILITY.md).

FirebaseRoomExpirationWorker now has three stages: reservation expiration, stale
waiting cleanup, and historical closed-temporary message cleanup. Its delay
remains ten seconds. Reporting captures evidence; cleanup rejects Active and
persistent rooms and protects unconfirmed evidence. No automatic room closure or
Temporary-to-AwaitingDecision transition remains.

Existing Temporary/AwaitingDecision documents are not automatically converted.
Their fields, explicit end-chat/report handling, and closed-temporary cleanup are
retained for historical compatibility. The continuation decision endpoint is
removed; development test-create now creates only persistent Active rooms.
See [lifecycle refactor review and migration plan](CHAT_LIFECYCLE_REFACTOR.md).

## Scope

The existing frontend sources require rebuilding against this API. Profile editing,
account deletion, admin report management, and identity reveal do not currently
have equivalent Firebase API implementations. Do not infer these features from
model fields. Phase 2A baseline documentation is historical checkpoint evidence.
