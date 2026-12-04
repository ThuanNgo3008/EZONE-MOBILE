# EZone final delivery

## 30 November handover

The current bundled delivery stays isolated to the guarded local stack. Both AI workers run on the host, the Android app runs without Metro, and the Admin UI builds separately. The verification table below distinguishes this delivery from earlier device runs.

| Area | Evidence and delivery status |
| --- | --- |
| Startup, session, Chat, Random and Smart Matching | The Standard AVD opened the bundled official UI, signed in through local Firebase, loaded an authorized room list, and signed out through Settings. The final exact build installed in place and reopened at Welcome signed out. Previous device runs observed Matching, Ready and Chat handoff. This run exercised genuine Smart inference on the host, without a fresh Android Smart handoff. |
| Edit/Recall and mutual Identity Reveal | Previously exercised on Android with disposable identities. Reveal requires both participants to consent to their room-specific name. The server protects ownership and history. |
| Media and location | Earlier Android runs observed gallery PNG/MP4 upload, image preview, video playback, one-time location and live Start/Stop. This pass prevents late reads from resurfacing expired coordinates or starting playback after recall, with focused UI and guarded HTTP tests. Fresh camera capture and a full device acceptance pass remain open. |
| Moderation, appeals and Admin | Local ONNX classification feeds human review. The mobile app has bilingual compact notices and a dedicated support route for appeals, including for banned accounts. The Standard AVD opened the dedicated Appeals screen. Appeal submission and a new enforcement decision were outside this device smoke. The separate Admin entry builds on Windows. |
| Profile, system bars and localization | All 13 self-avatar options are present. Fox/Panda room identities stay separate. The established Lavender safe-area layouts and saved language preference remain in place. |
| Voice and video | Native WebRTC transport and authenticated SignalR signaling are implemented. Separate Android accounts previously authenticated, mutually revealed and accepted a call. The corrected build includes the permission-dialog and network-state fixes. This pass verified one approved device. The other connected guest, EZone_API35_Standard_2, was outside the handover's approved list. No new joined ICE session, inbound audio or remote video was observed. Calling remains opt-in. |
| Production | Local demo delivery only. Production Firebase, signing, retention policy, deployment configuration and network-scale qualification remain open. |

The signed bundled artifacts are `ezone-final-localDemo-x86_64-86332CF7.apk` (SHA-256 `86332CF77D62FE0A829E66F5C005CC694005CCA1727C5BECA9977F0A270742F2`) and `ezone-final-localDemo-arm64-v8a-6BAE1795.apk` (SHA-256 `6BAE1795DE76F251D0C583CDFCC8E0B6EADD20EE2CB174356F88CDA43F9B3B92`). Both contain their intended WebRTC ABI and bundled JavaScript. Signature and 16 KB ZIP alignment passed. The final x86_64 APK installed and opened signed out after the Android smoke. ARM64 hardware acceptance remains open.

Fresh checks passed 405 focused Mobile tests, 23 guarded Firebase integration tests, and 13 Admin client tests, with zero failed or skipped in the final runs. The Windows Admin build, scoped lint and both bundled Gradle builds succeeded. Live localhost requests returned real Smart Matching rankings and moderation scores for synthetic bilingual inputs.

Follow [the demo runbook](EZONE_DEMO_RUNBOOK.md) for the artifact directory, launch and shutdown commands. Use [the defense guide](EZONE_DEFENSE_GUIDE.md) for source review and 20 defense questions. Older findings below retain their original evidence and dates.

## 29 November delivery record

This is a locally demonstrated delivery, not a production-release approval. All users, messages and decisions in this run were disposable Firebase emulator fixtures. No production Firebase, paid AI service, deployment or Git commit was used.

## Delivered changes

The normal React Native entry now mounts `OfficialApp`, reusing the existing RootNavigator, VerifiedSessionProvider, session-owned Matching coordinator, Chat store and SignalR manager. It no longer defaults to Developer Preview or the legacy UI. A single NavigationContainer owns the existing 26 routes. The existing disabled React Native screens workaround and native architecture were retained.

Previously development-gated Chat/Matching route compositions were extracted into shared product modules; development wrappers remain gated. Real Login, Register, verification, Profile, Settings and logout callbacks are supplied by the root. Generic 403 responses never become verification evidence. The backend now supplies a subject-bound `email_verification_required` response for an enabled unverified account; this remains restricted access, not eligibility.

A self-only profile GET/PATCH endpoint validates editable fields and six existing original animal assets. Chosen self avatars are separate from immutable Fox/Panda room-role identities. Existing browser artwork masters were not changed. Profile save feedback requires an actual accepted save receipt. The root supplies dark status-bar icons on Lavender.

The explicitly named native `localDemo` variant bundles JavaScript, uses a separate application ID and reuses real emulator authentication plus the test-host token exchange. Normal builds default to localDemo=false and require an explicitly configured HTTPS backend and public Firebase API key; blank configuration fails closed. No private signing key is in Mobile. The test-host registration allowlist accepts only identities created by that run's real registration endpoint. It does not confer eligibility or Admin access.

## Feature completion matrix

“VERIFIED WORKING” below means the described local evidence, not universal release readiness. “IMPLEMENTED BUT NOT VERIFIED” means implementation exists but this milestone did not establish its full Android acceptance criteria.

| Feature | Backend / Mobile implementation | Status and actual verification | Remaining boundary |
|---|---|---|---|
| Official startup, tabs and protected routes | Existing architecture mounted once | VERIFIED WORKING: bundled APK installed, Welcome/Login/Home/Chats/Profile used; transparent/translucent status bar with dark contrast | Production configuration/signing absent |
| Login and restoration | Firebase REST, eligibility, serialized Keychain refresh credentials | VERIFIED WORKING: real Android login and two same-run process restorations | Across backend fixture restart, ephemeral signing/data expire |
| Register and Email Verification | Real endpoint, restricted verification adapter and callbacks | IMPLEMENTED BUT NOT VERIFIED on Android: new guarded HTTP and offline adapter tests pass | Fresh end-to-end registration/email-link UI not exercised |
| Random Matching / dual Ready | Existing transactional queue/reservations and authorized room handoff | VERIFIED WORKING: actual Android request, independent peer Ready, server Matched | No reservation-status GET or exposed authoritative deadline |
| AI Smart Matching | Local multilingual MiniLM ONNX, bounded candidates, same reservations | VERIFIED WORKING: Android English purpose/interests, genuine model worker and mutual Ready | Fresh Vietnamese preference entry not exercised; quality not clinically/statistically validated |
| Multiple rooms / list / Chat history | Authenticated cursor API, room-scoped state | VERIFIED WORKING: three Active rooms; Unmatch closed one, other two remained | Private room nicknames/numbering not persisted |
| Text Chat / SignalR | Existing persistence-and-notification path | VERIFIED WORKING: Android REST send, connected room, reconciliation and history | Bounded reconciliation cannot guarantee complete missed-message replay |
| Edit / Recall | Sender-only 15-minute window and retained case evidence | VERIFIED WORKING: actual Android Edit and Recall, guarded mutation tests | Mutation ambiguity/idempotency remains an integration limitation |
| Mutual Identity Reveal | Two server consents, explicit aliases, authorized projection | VERIFIED WORKING: Android first consent remained Pending; independent peer consent enabled revealed Chat | No AffinityScore, unilateral reveal or broader real-identity disclosure |
| Report | Existing room-specific report, evidence and idempotent contract | IMPLEMENTED BUT NOT VERIFIED freshly on Android; lifecycle and privacy tests pass | Report closes only selected room; native report submission not completed in this run |
| Unmatch | Explicit confirmation / selected room only | VERIFIED WORKING on Android | No automatic closure on screen exit/disconnect |
| AI Moderation | Local toxicity classifier; review signals and authorized enforcement | VERIFIED WORKING: Android message held, SafetyNotice banner, Settings appeal, Warning, Restricted, Banned and approved account appeal | Human decisions were authorized HTTP operator actions, not a fresh Admin browser walkthrough |
| Reusable Safety Notice Banner | Compact lavender safety notice in Chat & Settings | VERIFIED WORKING: Replaces plain red multi-line paragraphs, bilingual VI/EN, navigable to Appeals | Visual appeal & layout polished |
| Dedicated Appeals Screen | Standalone AppealsScreen with case history, status badges, and submission | VERIFIED WORKING: Extracted from Settings, support-only route for Banned users, bilingual VI/EN | Institutional administrative review required |
| Lavender Safe-Area Headers & Status Bar | ScreenContainer & ChatPresentationHeader unified lavender background with windowLightStatusBar | VERIFIED WORKING: Seamless lavender status/header bar, dark status bar icons on API 35 | Verified on Pixel_9 |
| Repeat penalties / dismiss / duplicate decisions | Existing policy and guarded emulator coverage | IMPLEMENTED BUT NOT VERIFIED freshly through Android for every branch | Protective restriction was tested; it must not be described as a new second-offense test |
| Image / video / one-time / live location | Existing protected private storage, FFmpeg validation, foreground leases and reveal gates | IMPLEMENTED BUT NOT VERIFIED freshly in this final APK: 14 sharing emulator tests pass; native integration existed before this task | Fresh camera/video/location permission and playback UI run still required; local storage gate remains |
| Profile / chosen self avatar | New self-only API and six original SVG assets | VERIFIED WORKING: Android GET, Cat selection and successful PATCH; privacy tests | Selection does not change existing or future Fox/Panda room assignments |
| VI/EN / language icon | Existing centralized provider and saved preference | VERIFIED WORKING: English screens, icon selection to Vietnamese and persistence after process restart | Full 360/412dp and 150% font-scale matrix not rerun |
| Logout / account switch | Existing generation fences, scoped stores, secure cleanup | IMPLEMENTED BUT NOT VERIFIED via final native logout; offline root/session/regression tests pass | Task shutdown force-stopped the app; this is not equivalent to logout |
| Admin Web | Existing React/Vite authorized case workspace | VERIFIED WORKING in focused tests/build (2071 modules, Vite built, ESLint passed); authorized HTTP decisions exercised | Fresh browser end-to-end workflow not repeated; institutional role provisioning/MFA needed |
| Voice / video calls | Shell and disabled controls only | BLOCKED / INCOMPLETE | No native WebRTC transport, authorized signaling or TURN infrastructure; SignalR is not media transport |
| Full 13-animal family | Fox/Panda/Cat/Bear/Owl/Koala available natively | BLOCKED / INCOMPLETE | Missing Bunny, Hamster, Penguin, Shiba, Raccoon, Red Panda, Capybara; concept-rabbit.svg exists in prototype |
| Production release / push notifications | Not deployed | BLOCKED / INCOMPLETE | Production environment, signing, indexes, IAM, operations and notification delivery not verified |

## 26-screen inventory and integration

All 26 implementations remain under `Mobile/src/features/*/screens/`; stable identifiers live in `Mobile/src/app/navigation/routes.js`.

| # | Screen | Current role |
|---|---|---|
| 1 | Splash | Session/bootstrap surface; only approved logo/loading |
| 2 | Welcome | Real signed-out entry |
| 3 | Login | Real session sign-in; Banned support flow |
| 4 | Register | Real registration callback; native UI acceptance incomplete |
| 5 | EmailVerification | Restricted refresh/resend, no inferred eligibility |
| 6 | Home | Random / Smart / existing rooms |
| 7 | RandomMatching | Existing coordinator, actual local HTTP |
| 8 | SmartMatching | Real preference input / ONNX-backed requests |
| 9 | ReadyConfirmation | Actual reservation ownership; no invented server countdown |
| 10 | MatchSuccess | Server-confirmed result and verified Active-room handoff |
| 11 | ChatRoomList | All/Active/Closed, cursor contract |
| 12 | AnonymousChat | Authorized room, role ownership, real send/history |
| 13 | ChatRoomDetails | Scoped existing room presentation/actions |
| 14 | ChatHistory | Closed transcript, strictly read-only |
| 15 | UnmatchConfirmation | Actual selected-room mutation |
| 16 | ReportUser | Actual scoped report callback, not native-submitted in this run |
| 17 | AffinityIdentityReveal | Real mutual consent; “Affinity” route name does not mean a score exists |
| 18 | RevealedChat | Authorized aliases; protected attachment integration |
| 19 | VoiceVideoCall | Presentation-only, no real calling |
| 20 | MediaLocationSharing | Standalone shell; real sharing currently uses Chat attachment controls |
| 21 | MyProfile | Authenticated self projection |
| 22 | EditProfile | Actual PATCH and six self-avatar choices |
| 23 | Settings | Language, moderation notice, appeals, information/logout |
| 24 | LogoutConfirmation | Real sign-out action; offline tested |
| 25 | CommunityGuidelines | Existing bilingual safety disclosures |
| 26 | AboutEZone | Existing bilingual information |

No Admin screen was added to mobile. Call and standalone sharing shells are not described as completed product workflows.

## Actual Android evidence

Device: existing `EZone_API35_Standard`, serial `emulator-5554`, API 35, x86_64, 4096-byte pages. No AVD configuration/data was reset. Metro port 8081 had no listener throughout bundled runtime QA.

- Fresh bundled install launched Welcome, then actual Firebase emulator Login and backend eligibility returned Home.
- Process restart renewed the securely stored refresh token and revalidated `/firebase-session/me`. Final reinstall preserved application data and Vietnamese preference and restored Home.
- Smart reservation `lv8cjcUu4l6ayQIMGiq0` produced authorized Active room `ebghNfmDf7zPNKhAE2Cu`. Android submitted preferences and Ready; another authorized local client submitted the partner's Ready. Chat navigation used roomId, never reservationId.
- Android message `NQqYnVATOOZbm9T4etTG` persisted, was edited and recalled. A draft survived Back/reopening. Android completed its reveal consent; independent peer consent was required before authorized alias `Local Beta` appeared.
- Independent Random flow produced room `mHJtZPrdQVk1ePqrCYaT`; existing Smart/bootstrap rooms survived. Explicit Unmatch closed only the Random room and displayed read-only history.
- Genuine local moderation inference held a synthetic threatening message without delivery. Authorized case-scoped HTTP review confirmed a warning. A separate explicit protective restriction disabled new Matching while retaining history/Settings. An explicit Admin Ban removed authenticated tabs; Android submitted an account appeal; authorized approval followed by access refresh restored Home.
- Native profile selected the original Cat asset; real PATCH succeeded. Saved feedback was added afterward and compiled into the final APK, but was not tapped again. Final screenshot confirms dark system-status icons and Vietnamese Home without clipping at the current AVD density.

Screenshots and HTTP/test artifacts are outside the repository at `C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/` (files named `final-*.png`, `final-android-http-evidence.json`, and `final-*.log`). No passwords/tokens are delivery artifacts. Synthetic room/message IDs are diagnostic references only.

Keyboard activation varied with emulator hardware-keyboard behavior. Back preserved the draft but sometimes navigated because no IME was visible. Do not infer exhaustive multiline/soft-keyboard accessibility, screen-reader, 360/412dp or 150% scaling acceptance from this run.

## Native crash investigation

The retained previous crash is dated **28 November 09:56**, in the original `com.mobile_frontend` process / x86_64 `libreactnative.so` Fabric path, including `MountingCoordinator::pullTransaction(bool) const` and `FabricUIManagerBinding::schedulerDidFinishTransaction`. It does not prove the later session code caused it. Earlier ART `PrettyMethod` evidence is also not an established initiating fault.

The new bundled package completed bounded cold starts, process restoration and a long interactive QA session without a newly observed SIGSEGV, system_server crash or no-focused-window ANR. Final `dumpsys activity lastanr` reported no ANR since boot; captured recent logs contained ordinary window-focus transitions and no new fatal markers. The final installed cold start reported Activity Manager success (3000 ms; not an FPS measurement). One stable NavigationContainer avoids unnecessary bootstrap container replacement, but there is no evidence establishing that this fixes the historical Fabric crash. No Hermes/Fabric switch, native library patch, SDK upgrade or cache deletion was performed. Root cause and residual intermittent native risk remain **unresolved**; broader release qualification remains blocked.

## Fresh checks and failures

| Check | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Backend units, final isolated run | 149 | 0 | 0 |
| Guarded Profile + Lifecycle integration | 43 | 0 | 0 |
| Guarded moderation / Reveal / Edit-Recall / Sharing / Android bridge | 71 | 0 | 0 |
| Mobile selected distinct regressions | 961 | 0 | 0 |
| Admin focused tests | 13 | 0 | 0 |

Mobile breakdown: runtime 12, sessions 215, Chat data 221, Chat UI/routes 84, navigation 71, Matching 84, shared UI 235, i18n 27, launcher 12. Repeated runs are not added twice. This is not a fresh entire-repository test count. React test renderer emits deprecation/act-environment warnings in runtime tests; they passed but those warnings remain test-harness debt.

An earlier unit run was **148 passed, 1 failed, 0 skipped**: `SmartInferenceProtocolTests.RankUsesBoundedContentLengthJsonAcceptedByLocalWorker` binds port 5055 while the actual Smart worker was running there. After owned services stopped, all 149 passed. No timeout/assertion/production endpoint was weakened. The first offline Gradle attempt also failed because declared transitive `co.touchlab:kermit-android:2.0.4` was not cached; restoring that existing dependency succeeded without version changes. The final offline cached APK build succeeded in 1m9s.

The three report lifecycle theory failures from earlier work were obsolete expectations that an idempotent retry must throw. Review confirmed the existing service returns the original report. Tests now assert the same report ID, original reason, unchanged evidence and single record. Behavior was not changed to satisfy tests.

API, unit and integration .NET projects built successfully. Scoped ESLint, Babel (48 application/profile/artwork modules, plus final two edited modules), PowerShell parsing, Admin lint/Vite build and Android bundled compilation passed. No new dependency versions were added in this task. No new full Random Match concurrency repeat series was run: the previously intermittent Firestore emulator transaction lock timeout remains unresolved; a passing native Random flow does not erase that finding.

## APK artifact

`Mobile/android/app/build/outputs/apk/localDemo/app-localDemo.apk`

- Type: **nondebuggable localDemo build, signed with the existing Android debug certificate**, x86_64, application ID `com.mobile_frontend.localdemo`, label `EZone Local Demo`.
- Not a production-signed release. Production signing was unavailable and no key was invented.
- Embedded `assets/index.android.bundle`: 2,209,292 bytes. No Metro required; backend/emulators/inference are still required.
- SHA-256: `42D32FFE8A3872C91FC9568EA2E0963E862774F131E06AAEAD2C1C51BDE0A933`.
- `apksigner verify` passed; certificate subject is Android Debug. Actual `adb install -r` and cold launch succeeded without clearing application data.
- x86_64 only; this artifact is intended for the authorized AVD, not an ARM phone distribution.

## Security, privacy and production limits

- Existing Firebase JWT/account eligibility, per-socket auth_time/revocation/expiry, room membership and authoritative moderation checks remain. UI flags are never authorization.
- Admin evidence stays case-scoped, purpose-bound and audited; student authentication does not grant Admin roles. No unrestricted full-conversation browser was introduced. EZone is **not end-to-end encrypted**.
- Reports close only the reported room. AI scores and three credible distinct reporters never automatically ban. Confirmed first warning, repeated restrictions and separate authorized bans remain distinct.
- Current server connection/group coordination requires **single-instance deployment**. Distributed revocation/subscription coordination is missing. Auth lookup/polling cost and partial notification failures require monitoring.
- Cursor indexes, Firebase rules/IAM, authorized Admin role provisioning/MFA, HTTPS, reliable model service supervision, observability and institutional retention/legal-hold/deletion policy still need production approval and deployment. No production project/data/index migration occurred.
- Media is private local storage behind the existing demo-project gate. FFmpeg/FFprobe are external approved tools; distribution/license review and durable production storage are pending. Foreground location has finite expiry/lease; it is not background tracking.
- Calls, missing artwork, private room label persistence, push notifications and complete release qualification remain unfinished. No feature animations were represented as successful calls/uploads.

## Shortest next completion path

1. Rehearse the bundled local runbook and retain this APK/hash plus a fallback recording of the verified flow. Finish fresh native Register/verification, Report, normal logout/account switching, attachment/location and IME/font-scale checks.
2. Review the core ownership/security code using the defense guide before changing optional features. Preserve the known Random emulator timeout and Fabric risk.
3. Provision approved HTTPS/Firebase deployment configuration, indexes, private storage, institutional retention and signing; then qualify an ARM release without Metro separately.
4. Calling needs separately reviewed compatible native WebRTC integration, authorized room signaling and TURN/connectivity/permission/cleanup tests. Do not bolt untested media infrastructure onto the stable demonstration build.
5. Finish the seven original animal assets and approve whether chosen avatars may affect future room identity contracts; implement persisted private conversation labels separately.

See `EZONE_DEMO_RUNBOOK.md`, `EZONE_DEFENSE_GUIDE.md` and `../Mobile/LOCAL_DEMO.md`. Services owned by this task were stopped; ports 5044, 8085, 9099, 5055, 5056, 4405, 4505 and 9150 were checked closed. Metro 8081 was also closed. The AVD was left intact. All three source QA flags remain false. Existing dirty/untracked work remains, with no commit/push.

## Exact files changed in this task

Inventory is compared against a SHA-256 source manifest captured at the start of this task, not against Git HEAD (which also contains extensive earlier uncommitted work). Build outputs and external QA artifacts are excluded. The list follows below.

Total: **44 paths**.

- `Backend/WebChatEIU.IntegrationTests/HttpSecurity/AndroidLocalBridge.cs`
- `Backend/WebChatEIU.IntegrationTests/HttpSecurity/HttpSecurityHost.cs`
- `Backend/WebChatEIU.IntegrationTests/Lifecycle/ReportingTests.cs`
- `Backend/WebChatEIU.IntegrationTests/Profile/ProfileTests.cs`
- `Backend/WebChatEIU.IntegrationTests/SignalRSecurity/AndroidLocalBridgeTests.cs`
- `Backend/WebChatEIU/Controllers/FirebaseProfileController.cs`
- `Backend/WebChatEIU/Controllers/FirebaseSessionController.cs`
- `docs/EZONE_DEFENSE_GUIDE.md`
- `docs/EZONE_DEMO_RUNBOOK.md`
- `docs/EZONE_FINAL_DELIVERY_REPORT.md`
- `Mobile/android/app/build.gradle`
- `Mobile/android/app/src/main/java/com/mobile_frontend/EZoneEnvironmentModule.kt`
- `Mobile/android/app/src/main/java/com/mobile_frontend/SecureSharingModule.kt`
- `Mobile/App.jsx`
- `Mobile/LOCAL_DEMO.md`
- `Mobile/scripts/Start-LocalDemo.ps1`
- `Mobile/src/app/navigation/ChatRoutes.jsx`
- `Mobile/src/app/navigation/MatchingRoutes.jsx`
- `Mobile/src/app/navigation/RootNavigator.jsx`
- `Mobile/src/app/navigation/RouteScreen.jsx`
- `Mobile/src/app/OfficialApp.jsx`
- `Mobile/src/app/runtime/createOfficialIntegration.js`
- `Mobile/src/app/runtime/environment.js`
- `Mobile/src/app/runtime/environment.test.js`
- `Mobile/src/app/runtime/jest.config.cjs`
- `Mobile/src/app/runtime/OfficialApp.test.jsx`
- `Mobile/src/app/session/__tests__/verificationEvidence.test.js`
- `Mobile/src/app/session/privateChatPorts.js`
- `Mobile/src/app/session/responses.js`
- `Mobile/src/dev/chatRouteComponents.jsx`
- `Mobile/src/dev/matchingRouteComponents.jsx`
- `Mobile/src/features/chat/data/sessionChatIntegration.js`
- `Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx`
- `Mobile/src/features/chat/integration/ChatContainers.jsx`
- `Mobile/src/features/chat/integration/ChatUIProvider.jsx`
- `Mobile/src/features/profile/screens/EditProfileScreen.jsx`
- `Mobile/src/features/profile/screens/MyProfileScreen.jsx`
- `Mobile/src/shared/artwork/AnimalArtwork.jsx`
- `Mobile/src/shared/artwork/ConceptArtwork.jsx`
- `Mobile/src/shared/artwork/conceptSources.js`
- `Mobile/src/shared/i18n/en.js`
- `Mobile/src/shared/i18n/vi.js`
- `Mobile/src/shared/ui/__tests__/previewGate.test.jsx`
- `Mobile/src/shared/ui/__tests__/remainingShells.test.jsx`

