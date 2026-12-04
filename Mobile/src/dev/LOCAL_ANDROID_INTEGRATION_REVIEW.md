# Local Android integration checkpoint — November 22, 2026

## Outcome

**Not complete as an Android end-to-end milestone.** The missing local composition has been implemented and guarded backend-client checks pass. Android crashed twice before local sign-in controls rendered, so there is no verified Android-originated Firebase authentication, eligibility request, Chat REST request, SignalR connection, sending, matching or restoration result from this run. Do not use the .NET client results below as Android proof.

The workspace remains on `frontend-rebuild`, HEAD `2bf77ddfedad7fa629f9580e1f03197f4e9d77f0`. It was already dirty, with substantial untracked frontend source and Antigravity test changes. All earlier work was preserved. Nothing was staged, committed, pushed, reset, cleaned, stashed or removed. No dependency/native/backend-production changes were made in this milestone.

## Android evidence and bounded attempts

- ADB initially had no connected device. Started the owner's existing **Pixel_9** using its existing configuration, without wiping, forcing a cold boot, changing an image, or creating an AVD.
- Serial `emulator-5554`, API 35, x86_64, page size **16384**; fingerprint identifies the existing Google APIs 16 KB image. Boot completion reached 1 and Activity Manager responded.
- Settings and Home could be launched, but the crash buffer also recorded a Settings native crash around 21:04 +07. This is separate from EZone and supports caution about the environment; it is not proof of EZone's cause.
- Started a local Metro instance and mapped Android loopback ports 8081, 9099 and 5044 with ADB reverse. Android reached Metro and displayed bundling progress.
- Temporarily mounted `LocalAndroidIntegration` using the existing entry registration and its `__DEV__` guard. The existing App import, native-screens workaround and URL polyfill order remained intact.
- **Attempt 1:** EZone PID 9879, thread `mqt_v_js`, SIGSEGV/SEGV_ACCERR at approximately 21:09:53 +07. Backtrace starts in an anonymous scudo region and proceeds through `MountingCoordinator::pullTransaction`, `FabricUIManagerBinding::schedulerDidFinishTransaction`, and React Native scheduler/UIManager paths.
- Preserved native, WindowManager/input and React Native logs, then made exactly **one app-only retry**. The AVD was not restarted.
- **Attempt 2:** EZone PID 10162, thread `mqt_v_js`, SIGSEGV/SEGV_MAPERR at 21:11:28 +07, fault address `0x10`; top symbol `art::ArtMethod::GetReturnTypeIndex()` followed by the ART interpreter.
- Stopped Android reproduction after this retry. `system_server` PID remained **719**; final Activity Manager evidence states **no ANR since boot**. These observations neither identify the root cause nor establish permanent system stability. No speculative native fix was applied.
- Read the installed APK without changing device data. Its SHA-256 equals the newly built debug APK: `E8AB4E7A5F725A06E6089913A50E0983EEFF2FA05643DB29E9DFE60E8FD603E2`. A stale native APK is not the explanation in this run. Debug JavaScript came from Metro.
- Keyboard avoidance, interactive navigation, background/foreground, activity recreation, logout, secure restoration and matching could not be newly verified. Earlier fake-transport QA remains historical evidence only.

The backend's sanitized request counters during Android attempts showed only host-harness bootstrap, the .NET partner's negotiation, and operator evidence reads. There was no Android `/firebase-session/me`, Chat REST, matching, token-exchange or Hub request. The bootstrap room had zero messages. No synthetic authentication or delivery success was substituted.

## Composition implemented

`LocalAndroidIntegration` is opt-in and unmounted. It delegates to the existing `IsolatedChatNavigationQA`, one `VerifiedSessionProvider`, one `ChatUIProvider`, existing route components and one session-owned Matching/Chat integration. Real AppState is injected for this local mode. The fake mode retains its original default ports and behavior.

`localAndroidPorts` injects a fail-closed destination-allowlisted fetch boundary:

1. Existing Firebase REST sign-in/renewal requests target Auth Emulator on Android loopback 9099 through ADB reverse; only `fake-api-key` is allowed.
2. The returned emulator ID token is exchanged at the loopback test host. This is necessary because Firebase Auth Emulator issues unsigned ID tokens; the actual backend's strict JWT handler rejects those tokens.
3. The test assembly verifies the emulator token through its guarded Admin client, requires the account to belong to this disposable bootstrap, checks enabled/verified status, and signs the verified claims with the existing process-local ephemeral key. The private key never enters Mobile or any response/configuration.
4. The existing session adapter privately validates `/api/firebase-session/me` before authenticated navigation and injects its token into Chat/Matching requests and the existing SignalR factory. No tokens are exposed through Context, navigation, Chat store, diagnostics or logs.
5. Refresh tokens use an isolated Keychain service, `ezone.demo.local-android.refresh.v1`, through the existing credential manager. This does not overwrite the production credential service. Logout and generation invalidation remain owned by the existing adapter. Language storage is unchanged.

The production Program.cs, authentication/authorization configuration and API contracts were not changed. The host is the existing integration-test Kestrel composition, **not production Program.Main**. Its signing-key substitution is test-only; these are not Google-signed production Firebase tokens.

The development rail supports local bootstrap/login, local logout, language selection, partner queue/Ready controls and sanitized realtime-event/connection diagnostics. Sending is explicitly opted in for this composition; Report/Unmatch mutations remain disabled. There is no automatic partner confirmation or synthetic matched result. The existing Matching coordinator still requires actual responses and an authorized Active room lookup before roomId handoff.

## Test-only host lifecycle and safety

`AndroidLocalRuntimeTests` is an operator harness with an explicit `EZONE_ANDROID_LOCAL_RUNTIME=1` gate, an absolute external stop-file path and a 30-minute maximum lifetime. Without opt-in it starts nothing. Its single successful harness execution is **not** counted as an Android integration pass.

Host requirements remain the guarded `demo-ezone-regression` project, Firestore `127.0.0.1:8085`, Auth `127.0.0.1:9099`, no inherited service-account credentials, and Kestrel bound to **127.0.0.1:5044**. New bridge endpoints exist only when explicitly enabled in the test assembly. Bootstrap initialization is serialized; partially failed bootstrap does not publish a complete identity. Test-host shutdown deletes only bridge-owned rooms/messages, reservations and sessions; existing fixture disposal owns disposable accounts/profiles/queues.

This is a **trusted local operator tool**, not an authentication service suitable for deployment. Local processes can reach provisioning/signing/partner controls. Never bind it to a LAN interface, deploy the test assembly, expose these endpoints publicly, accept real accounts, or embed signing keys in Mobile. Emulator identity verification does not give unsigned tokens production cryptographic authenticity.

## Fresh verification

| Check | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Frontend Session | 211 | 0 | 0 |
| Chat data/lifecycle | 188 | 0 | 0 |
| Chat UI/routes | 68 | 0 | 0 |
| Matching/handoff | 75 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Developer previews, including seven new local-boundary cases | 110 | 0 | 0 |
| Shared UI/release gates | 235 | 0 | 0 |
| **Unique selected frontend total** | **958** | **0** | **0** |
| Backend offline suite | 135 | 0 | 0 |
| Guarded backend integration: two preserved handover cases + two bridge cases | 4 | 0 | 0 |

The four backend integration cases verify real .NET-client authentication/HTTP/WebSockets, persistence, sender echo consumption, foreign access rejection and two-user queue/heartbeat/Ready with actual User1/User2 assignment. The new bridge cases verify unsigned-token rejection by the JWT middleware, successful signed exchange, malformed/foreign/disabled rejection, and absence of bridge routes in the ordinary host. They do not verify Android networking. The two bridge cases were rerun after partial-bootstrap hardening; reruns are not additional unique tests.

Scoped ESLint passed; Babel compiled the four relevant frontend files plus the restored entry. Backend/integration projects built with zero warnings/errors. Backend unit tests ran with `--no-build --no-restore`. Android `app:assembleDebug --offline --console=plain` succeeded in **3m 4s**, 234 tasks (24 executed, 210 up-to-date). Existing Gradle deprecation warnings remain. This was not a complete emulator regression suite or a fresh run of all 976 historical frontend tests. The known intermittent Random Match emulator lock timeout is not resolved by these focused passes.

## Exact milestone paths

Modified:

1. `Backend/WebChatEIU.IntegrationTests/HttpSecurity/HttpSecurityHost.cs` — partial test host, explicit bridge opt-in and owned cleanup hook; all handover endpoints preserved.
2. `Mobile/src/dev/IsolatedChatNavigationQA.jsx` — injected AppState/local operator controls and sanitized diagnostics; original fake defaults retained.

Created:

3. `Backend/WebChatEIU.IntegrationTests/HttpSecurity/AndroidLocalBridge.cs`
4. `Backend/WebChatEIU.IntegrationTests/SignalRSecurity/AndroidLocalRuntimeTests.cs`
5. `Backend/WebChatEIU.IntegrationTests/SignalRSecurity/AndroidLocalBridgeTests.cs`
6. `Mobile/src/dev/localAndroidPorts.js`
7. `Mobile/src/dev/LocalAndroidIntegration.jsx`
8. `Mobile/src/dev/__tests__/localAndroid.test.jsx`
9. `Mobile/src/dev/LOCAL_ANDROID_INTEGRATION_REVIEW.md`

`Mobile/index.js` was temporarily modified and then restored **byte-for-byte**, with a hash guard to protect independent edits. App.jsx was not edited. Its pre-existing component-preview flag stays true; Navigation and Session QA flags stay false. The new local component defaults to disabled and is not registered at startup. Existing Antigravity assertion changes were not overwritten or weakened.

## Shutdown, evidence and next step

Auth/Firestore/test-host sessions shut down through emulators:exec. Ports **5044, 8085, 9099, 4405, 4505 and 9150** were verified released after testing. Pixel_9 was left running at Android Home; Metro remains local. No further EZone launch was attempted after the bounded crash reproduction.

Evidence directory, outside the repository:

`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/`

Key files: `local-crash-final.log`, `local-startup-logcat.log`, `local-input.log`, `local-window-final.log`, `local-anr-final.log`, `local-apk-comparison.json`, `local-android-host.log`, `local-bridge-integration-tests.log`, `local-bridge-final-tests.log`, `local-android-build.log`, and `local-*-tests.log`. Screenshots show bundling and return to Home, not successful local login.

The shortest next step is a separately bounded, symbolized investigation of the two captured native stacks and preceding JNI/Java events on this existing emulator, using the now-confirmed current APK. Do not change the session or navigation architecture or repeat broad recovery loops. Once a stable render is demonstrated, start this guarded host, reverse 5044/9099, explicitly mount `LocalAndroidIntegration enabled` in development, and verify actual Android sign-in, room subscription, REST send/echo/deduplication, logout and only then Matching/Ready. Keep restoration of the entry and automatic host shutdown mandatory.

The local composition is ready for review, **not certified end-to-end**. Persistent rooms, backend role assignment, uncertain-write restrictions, no guaranteed complete backfill/idempotency, private-label persistence gap, reporting-policy question and single-instance deployment restriction remain unchanged. No AI, production root activation or next feature milestone was started.
