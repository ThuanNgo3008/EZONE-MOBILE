# Secure media and location sharing local MVP

This milestone adds real protected media and finite location sharing to the existing session-owned Chat flow. Sharing is explicitly opt-in and fails closed outside the guarded local Firebase project. It is not production storage infrastructure or a release-readiness claim. Existing workspace changes were preserved; no commit, deployment, dependency upgrade or production Firebase access was performed.

## Access and storage

- `Sharing:Enabled=true`, Firestore project `demo-ezone-regression` and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8085` are all required. Default is disabled. Firebase Storage was not configured; the local MVP uses authenticated backend streaming from a private directory outside `wwwroot`.
- Existing Firebase JWT/session eligibility, current account status, room membership, Active status, participant profile eligibility and authoritative mutual Reveal consent are required. A legacy `IsRevealed` flag alone does not authorize sharing. Anonymous rooms expose no sharing controls or payloads. Restricted users cannot send uploads or points; Banned/disabled/revoked accounts cannot obtain protected content.
- Completed consent must match the current room participants, policy and binding. No client-supplied UID, URL, filename, object path or arbitrary message kind is accepted as authority.
- Object identifiers are server-derived SHA-256 values scoped to user, room and caller operation ID. Intent creation and persistence are transactional. A retry with the same operation ID does not create another message. Mutations are never automatically retried after an ambiguous response.
- Normal history DTOs contain safe typed metadata (`kind`, message ID, role, timestamps and mutation state), never coordinates, filesystem paths or public URLs. Sensitive content requires its own authenticated request. SignalR carries only `SharingChanged { roomId, messageId, version }`; clients reconcile authoritative REST state.
- JSON and binary responses are `no-store`; binary responses are `nosniff`. Downloads have no permanent public URL and do not redirect. Closed-room history retains typed message placeholders but cannot reopen media or precise points under this conservative MVP policy.

## HTTP contracts

All student routes are below `/api/firebase-chat-rooms/{roomId}/sharing` and require the existing Firebase user policy.

| Method and suffix | Request | Result |
| --- | --- | --- |
| POST `uploads` | `kind`, `mime`, `bytes`, `operationId` | `uploadId`, intent `expiresAt` |
| PUT `uploads/{uploadId}` | Raw bytes, authenticated octet stream | Persisted `messageId` after validation |
| POST `uploads/{uploadId}/cancel` | Empty object | Cancellation acknowledgement; a completed upload cannot be undone by cancellation |
| POST `location` | `latitude`, `longitude`, `accuracy`, `minutes`, `operationId` | Persisted `messageId` |
| POST `{messageId}/update` | Coordinates, accuracy, `expectedVersion` | New authoritative version |
| POST `{messageId}/stop` | Empty object | Stopped version; repeated stop is safe |
| GET `{messageId}` | None | Authorized media metadata or current unexpired point |
| GET `{messageId}/content` | None | Protected normalized image/video bytes |

Media limits are JPEG/PNG input up to 8 MiB, one image up to 4096 pixels per side and 16 MP. Images are decoded and re-encoded as PNG, with normalized output capped at 24 MiB. Video is MP4, H.264 with optional AAC, up to 24 MiB, 30 seconds and 1920 × 1080 pixels in either orientation. Full bounded decode validates the clip; stream-copy remux removes metadata and chapters without video transcoding. Unexpected streams and corrupt content are rejected. Two validation processes at a time, single decoder threads and 60-second process budgets bound local work. This is content-format validation, not malware scanning or AI image/video moderation.

The explicitly approved external tools are Gyan FFmpeg/FFprobe **9.1 essentials**. Publisher: <https://www.gyan.dev/ffmpeg/builds/>. The downloaded archive matched publisher SHA-256 `b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd`. Tools and GPLv3 notices remain outside the repository and APK. Distribution/licensing review is required before packaging these tools with another deliverable.

Upload intents expire after ten minutes. There is a conservative local cap of ten total intents per disposable account, without refunds; it is a storage guard, not a moderation penalty. Failed, cancelled and expired objects are swept in bounded batches. The worker claims objects transactionally before deletion so cleanup cannot remove a concurrent successful retry. Completed media has no arbitrary short expiry while its persistent message remains readable. Recall revokes new normal access immediately and schedules unheld bytes for deletion. Already downloaded bytes cannot be made unseen.

## Location consent and lifetime

One-time sharing is the default and requires explicit Preview, Android permission, a fresh coordinate preview, separate consent and Send. No location is acquired at Chat startup. The preview shows coordinates and accuracy without a public map URL, external geocoder or additional map service.

One-time point visibility is limited to 15 minutes. Live duration is explicitly 1, 5 or 15 minutes. These are conservative local MVP policy choices requiring product/institutional approval before production. The backend fixes the hard deadline at creation; updates cannot extend it. Live sharing also has a 30-second server lease renewed by foreground updates every ten seconds. Stopped, recalled, expired or stale-version writes cannot revive it. Only the latest point is stored; no route or breadcrumb history is accumulated.

Leaving the room, backgrounding, logout, account switching or losing authorization stops collection. Stop is best effort across network/session loss; the server lease bounds residual live access to 30 seconds. Expired reads return no coordinates even before the next one-minute cleanup pass physically scrubs them. The native module uses resumed lifecycle eligibility, not Activity window focus, because a foreground React Native attachment modal legitimately owns another window. Native pause cancels pending acquisition. Location needs Android API 30 or later; earlier Android versions fail safely for this feature.

## Moderation and retention

- Existing human-reviewed Warning / Restricted / Banned policy is unchanged. Media does not automatically generate a confirmed violation or penalty.
- A report explicitly targeting an image/video message can hold that exact object as evidence in the same transaction. Other contextual media is not automatically archived. Report-triggered closure still affects only the reported room.
- Admin binary evidence is available only through `POST /api/firebase-admin/moderation/reports/{caseId}/media/{messageId}/access`, using existing Admin authorization, explicit access purpose, case access audit and exact submitted-message/held-object checks. No arbitrary room-media browser was added.
- Recall cannot erase already held case evidence. Location coordinates are not automatically copied into report snapshots. Broader conversational/location context would require a separate approved, audited policy.
- The existing resolved-case access window is not a physical object-deletion policy. Institutional retention, deletion, legal holds, backups, storage quotas, consent disclosures and reviewer access procedures still require approval. Do not claim end-to-end encryption.
- Native transfer caches are private to the app and removed on room disposal, logout, viewer completion where applicable, and next module initialization. A crash can leave cache files until next initialization or Android eviction. The local launcher removes allowlisted object files from its own run after the backend exits; unexpected files remain for review.

## Verification

Focused results are distinct tests, not sums of repeated runs:

| Area | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Guarded backend Sharing + Moderation + Reveal + Edit/Recall integration | 66 | 0 | 0 |
| Focused backend unit regressions | 38 | 0 | 0 |
| Mobile Chat data | 221 | 0 | 0 |
| Mobile Chat UI and isolated routes | 83 | 0 | 0 |
| Mobile shared UI | 235 | 0 | 0 |
| Mobile session | 213 | 0 | 0 |
| Mobile navigation | 71 | 0 | 0 |
| Mobile i18n | 27 | 0 | 0 |
| Mobile local launcher and release isolation | 12 | 0 | 0 |
| Admin client | 13 | 0 | 0 |

Mobile distinct total: **862 passed**. Backend distinct focused total: **104 passed**. Admin: **13 passed**. After fresh account validation was added to sensitive sharing operations, all 14 new Sharing integration cases passed again; that repeat is not added to 66. The full repository regression suite and known intermittent Random Match emulator transaction timeout were not rerun or declared resolved.

All three .NET projects build. Android debug compilation passed, including the native lifecycle correction. Scoped Mobile ESLint and Babel compilation passed; Admin ESLint and Vite build passed; launcher PowerShell parsing passed. Running the release-isolation test from the repository root initially failed because its direct Babel call did not load the Mobile configuration; rerunning from `Mobile/` passed all 12 without weakening assertions.

The new guarded cases use real generated image/video bytes and real FFmpeg decode, including non-vacuous metadata removal, bad MIME/size/content, protected retrieval, anonymous/nonmember rejection, cancellation/retry/cleanup, recall, restrictions/bans, point ownership, stale versions, stop/expiry, independent rooms and audited case media. Worker cleanup service behavior is covered; sustained worker load, multi-batch shutdown and distributed storage were not certified.

### Android evidence

The existing `EZone_API35_Standard`, `emulator-5554`, API 35 x86_64, 4096-byte pages was used without changing AVD configuration or clearing application data. Real Android-originated requests uploaded a generated PNG and one-second H.264 MP4, persisted typed messages and downloaded both through authorized content routes. Full-screen image preview and native video playback were observed. The system photo picker requested no broad storage permission. One-time location acquisition, coordinate preview, independent consent and actual location POST succeeded after fixing the modal focus guard. A one-minute live share completed four acknowledged foreground updates and an acknowledged Stop. Its reopened preview displayed that sharing had ended and omitted coordinates. Vietnamese typed messages and sharing disclosures were also observed. These are actual Android/localhost results, distinct from fake-port tests and backend-only emulator tests.

An earlier logout followed by fresh APK startup returned to Welcome signed out. Final logout/cache and ADB reverse-mapping cleanup could not be confirmed: ADB commands stalled near the end of the bounded demo lifetime. The harness then completed its 30-minute lifetime and logged Firebase emulator shutdown. An attempted host cleanup was not executed because automatic approval review hit a usage limit; this was an approval-tool failure, not a finding that cleanup was unsafe. On resumption on 29 November, the old run directory and task-owned launcher/Metro/emulator processes were absent and none of ports 5044, 8081, 8085, 9099, 4405, 4505 or 9150 accepted a localhost connection. No AVD restart, reset or ADB-server restart was used to work around the stall. The two task-generated gallery fixtures and final on-device cache/mapping state remain unverified.

The launcher now bounds each shutdown ADB client to five seconds, terminates only that client on timeout, and continues host cleanup. It also closes its own Metro child workers and removes only allowlisted media objects in its validated disposable run directory after backend exit. On resumption, all 12 launcher/release-isolation tests passed again, scoped ESLint/Babel and PowerShell parsing passed, and executing the actual cleanup helper with an unavailable executable produced a recoverable warning without device access. The five-second timeout branch and full runtime shutdown were not repeated after the ADB stall. Repeated tests are not added to the totals above.

No native startup fix is claimed. The historical Fabric SIGSEGV remains unresolved, even though the controlled starts in this verification reached the UI. Camera capture, all duration expiries, large-file cancellation timing, accessibility service operation, all device sizes/font scales and release APK operation were not exhaustively tested on Android. Permission denial, expiration and stale-update protections additionally have offline/HTTP coverage.

## Local operation and remaining deployment work

Use the existing installed debug APK and the already running intended AVD. With ADB available on PATH, launch from repository root:

```powershell
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Serial emulator-5554 -MediaToolDirectory '<approved external FFmpeg bin directory>'
# Another terminal, after logout:
pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop
```

No source-entry edits are needed. Only the existing alternate development Metro entry enables disposable authentication; release and normal entry remain isolated. Credentials are in memory and process restart is signed out. No AI inference services are needed for sharing QA.

Production requires approved private durable object storage, upload/download deployment limits and monitoring, retention/deletion jobs, backup/legal-hold policy, rate limits, external-decoder hardening and a suitable production integration flag. Current local filesystem and explicit demo-project gate must not simply be relaxed. The inherited **single-backend-instance restriction** remains; SignalR membership/authorization coordination and media storage are not distributed. REST reconciliation is bounded and does not guarantee complete missed-message recovery. Polling of reveal, moderation and loaded sharing records adds Firestore reads and needs a production budget.

The shortest next step toward calling is a separately approved Voice/Video provider or local WebRTC signaling design, including authenticated room authorization, consent, session revocation, TURN/hosting/cost and privacy decisions. No calls were implemented or enabled here.

## Exact task file inventory

`New` means created in this milestone, independent of the repository's older untracked state.

| Status | Path |
| --- | --- |
| New | `Backend/WebChatEIU/Services/PrivateMediaFiles.cs` |
| New | `Backend/WebChatEIU/Services/FirebaseSharingService.cs` |
| New | `Backend/WebChatEIU/Controllers/FirebaseSharingController.cs` |
| New | `Backend/WebChatEIU.IntegrationTests/HttpSecurity/SharingHttpHost.cs` |
| New | `Backend/WebChatEIU.IntegrationTests/Sharing/SharingTests.cs` |
| New | `Mobile/android/app/src/main/java/com/mobile_frontend/SecureSharingModule.kt` |
| New | `Mobile/src/features/chat/data/nativeSharingIO.js` |
| New | `Mobile/src/features/chat/integration/useSecureSharing.jsx` |
| New | `Mobile/src/features/chat/data/__tests__/sharing.test.js` |
| New | `Backend/PHASE_MEDIA_LOCATION_SHARING.md` |
| Modified | `Backend/WebChatEIU/Program.cs` |
| Modified | `Backend/WebChatEIU/Models/Firestore/FirebaseChatMessage.cs` |
| Modified | `Backend/WebChatEIU/Controllers/FirebaseChatMessagesController.cs` |
| Modified | `Backend/WebChatEIU/Services/FirebaseMessageMutationService.cs` |
| Modified | `Backend/WebChatEIU/Services/FirebaseReportService.cs` |
| Modified | `Backend/WebChatEIU/Services/FirebaseAdminModerationService.cs` |
| Modified | `Backend/WebChatEIU/Controllers/FirebaseAdminModerationController.cs` |
| Modified | `Backend/WebChatEIU.IntegrationTests/HttpSecurity/HttpSecurityHost.cs` |
| Modified | `Mobile/android/app/src/main/java/com/mobile_frontend/MainApplication.kt` |
| Modified | `Mobile/android/app/src/main/AndroidManifest.xml` |
| Modified | `Mobile/src/app/session/sessionAdapter.js` |
| Modified | `Mobile/src/app/session/privateChatPorts.js` |
| Modified | `Mobile/src/features/chat/data/chatApi.js` |
| Modified | `Mobile/src/features/chat/data/chatStore.js` |
| Modified | `Mobile/src/features/chat/data/chatConnectionManager.js` |
| Modified | `Mobile/src/features/chat/data/sessionChatIntegration.js` |
| Modified | `Mobile/src/features/chat/components/ChatMessage.jsx` |
| Modified | `Mobile/src/features/chat/components/ChatTranscript.jsx` |
| Modified | `Mobile/src/features/chat/components/EditableChatTranscript.jsx` |
| Modified | `Mobile/src/features/chat/screens/AnonymousChatScreen.jsx` |
| Modified | `Mobile/src/features/chat/screens/RevealedChatScreen.jsx` |
| Modified | `Mobile/src/features/chat/integration/ChatContainers.jsx` |
| Modified | `Mobile/src/dev/localAndroidPorts.js` |
| Modified | `Mobile/scripts/Start-LocalDemo.ps1` |
| Modified | `Mobile/src/dev/__tests__/localDemoLauncher.test.jsx` |
| Modified | `Mobile/src/features/chat/data/__tests__/integrationFixtures.js` |
| Modified | `Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx` |
| Modified | `Mobile/src/shared/i18n/en.js` |
| Modified | `Mobile/src/shared/i18n/vi.js` |
| Modified | `Frontend/Chat/src/admin/adminClient.js` |
| Modified | `Frontend/Chat/src/admin/AdminApp.jsx` |
| Modified | `Frontend/Chat/src/admin/copy.js` |
| Modified | `Frontend/Chat/src/admin/adminClient.test.js` |
