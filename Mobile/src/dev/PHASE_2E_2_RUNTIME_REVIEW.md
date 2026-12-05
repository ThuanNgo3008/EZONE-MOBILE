# Phase 2E.2 — Controlled Android and local integration validation

Actual validation on November 22, 2026. Production services were not used. No AVD was created, reconfigured, wiped, cold-reset or restarted. No dependencies, system images, Hermes settings or native configuration were changed. No deployment, commit or push.

## Device and startup evidence

The owner authorized starting the existing Pixel_9, but discovery found it already running. The selected serial was explicitly `emulator-5554`, AVD name Pixel_9, API 35, x86_64, actual page size **16384 bytes**. Boot completion was 1; ADB and Activity Manager responded. Android Home and Settings rendered, Home acquired focus, and input dispatch was enabled/unfrozen. system_server PID 719 remained the same through validation.

The baseline crash buffer already contained native SIGSEGVs for Google Search at approximately 10:01:13 and Android Settings at 10:01:55 (device +07 time). These preceded EZone testing. They are evidence of other-process instability, not an EZone root cause. A subsequent bounded Settings launch succeeded. No new EZone SIGSEGV, system_server crash or ANR was observed during this run. Final `dumpsys activity lastanr` stated no ANR since boot. Prior historical libart/no-focused-window failures are not thereby proven fixed.

EZone was not installed in this connected AVD. Installed the existing `app-debug.apk` with `adb install -r` as `com.mobile_frontend`; no uninstall or data clear occurred. Started one local Metro server bound to 127.0.0.1:8081 and an ADB reverse for 8081. The unchanged default component preview bundled and rendered on Android. The app's Activity and WindowManager focus pointed to com.mobile_frontend/.MainActivity. Its default preview reported approximately 411dp width and 1.00 font scale. No FPS or performance benchmark was measured.

## Temporary activation and restoration

Temporarily replaced only the entry registration callback in Mobile/index.js with a development-only mount of the **existing** IsolatedChatNavigationQA, `enabled=true`, `matchingEnabled=true`. The existing App module import/native-screens workaround and URL polyfill order remained. Sending and room mutations stayed disabled. Existing fake session/storage/HTTP/SignalR ports were reused; there was no real Firebase login, Keychain access, server matching, real send or Report from Android.

The original entry bytes were backed up outside the repository. Restoration checked that the temporary file had not been changed independently, then restored the exact original bytes. Final SHA-256 comparison passed. App.jsx was never modified in this phase and its hash also matched the pre-fix snapshot. Navigation/session QA constants remain false; matching/sending/mutation opt-ins default false. The pre-existing shared-component preview preference is true and was preserved, rather than switching startup to legacy authentication/navigation.

The final app process was launched again with the original entry and rendered the default component preview. The existing Pixel_9 and local Metro server were left running so that preview remains interactive. No authenticated QA fixture remains mounted. This is not production-root activation.

## Android runtime results

| Check | Actual result |
|---|---|
| Default development startup | Passed: real native component preview rendered after Metro bundling. |
| Welcome → Login → Android Back → Register | Passed: actual shells rendered; no real login or registration submitted. |
| Verified session fixture | Fixture A reached authenticated Home via the existing fake adapter/provider. This does not verify real Firebase authentication. |
| Home / Chats / Profile | All three native tabs rendered. Profile correctly showed unavailable optional profile data rather than fabricated personal details. |
| Conversation list | Two existing Active Fox rooms and a Closed Panda room rendered. Closed room opened read-only transcript without a composer. |
| Active Chat | Existing Active room opened with authorized fixture history and a connected fake transport presentation. Send remained disabled. |
| Language | English and Vietnamese screen copy switched on-device; user-generated fixture messages were unchanged. |
| Keyboard and multiline | A synthetic two-line draft was entered and composer growth rendered. This AVD presented a stylus tutorial/handwriting toolbar and then floating Gboard. Tutorial was cancelled and the normal on-screen keyboard control selected without changing app/native configuration. Docked-keyboard avoidance was **not fully verified**. Draft retention across language switching was not conclusively captured after IME/Back transitions; existing automated tests cover it. |
| Searching / Ready | Native Searching and reserved Ready states rendered; no fabricated success from animation. Neutral cards before matching reflect unavailable authorized animal metadata; Fox/Panda appeared after room authorization. No server deadline was invented. |
| Reservation expiry | First reservation expired during screenshot inspection; the unchanged fake 30-second deadline was enforced. |
| Match Success → Chat | After the small route fix described below, a fresh prompt mutual-Ready fixture flow reached Match Success with Fox/Panda, two confirmation indicators and interlocking bubbles. Continue opened the verified Active room through the existing handoff. |
| Multiple rooms after match | Returning to Chats showed three separate Active rows plus the original Closed room; existing rooms were retained. |
| Background / foreground | Android Home then `am start` returned the same task with HOT launch state; chat remained available. Fake QA AppState ports do not prove real session renewal/lifecycle networking. |
| Logout / route reset | Logout fixture returned to Welcome and removed protected navigation. |
| Basic process restoration | Restarting the EZone app process returned the isolated QA to signed-out Welcome; authenticated in-memory fixture state was not restored. This was not a full saved-activity-recreation/rotation test. |

No unlimited emulator recovery loop occurred. App launches were for default startup, isolated QA, the requested process-restoration check and restored-default verification. The AVD itself was not restarted. Navigation emitted an existing deprecated object-form navigate warning; a development warning overlay appeared. This was not an ANR and was not treated as a reason for speculative native changes.

## Proven defect and minimal fix

Restarting an expired reservation started a new coordinator attempt while leaving the old reservationId in the Ready route. When the new ID arrived, the alignment guard correctly refused the stale route and displayed access unavailable. This was a navigation presentation defect, not a native crash or Firebase authorization problem.

Added an optional restart callback to the existing MatchingExperience. The development route now replaces an expired Ready route with RandomMatching; that route starts the next attempt through the same coordinator, and then replaces itself with Ready using the new authoritative reservationId. A stale restart callback cannot start a later attempt. Matching/Ready deadline, cancellation, session generation and Chat authorization rules were not changed.

One new regression test exercises expiry, restart, new route/ID alignment, stale callback rejection and authorized Success-to-Chat handoff. All 75 matching cases passed. A fresh complete native matching/handoff succeeded after the fix; expired-restart itself was specifically verified by the automated route regression rather than another long on-device expiry cycle.

## Guarded local backend verification

Available infrastructure was inspected before execution: cached Firebase CLI/JAR, Java 21, fixed demo project and fail-closed emulator fixtures. Started only Auth `127.0.0.1:9099` and Firestore `127.0.0.1:8085` for **demo-ezone-regression** through emulators:exec. Inherited service-account/Firebase token variables were cleared for that child process and restored afterward. No production Program.Main or Firebase credentials were used.

Ran exactly two focused loopback Kestrel/WebSocket tests: the existing multi-room/membership/Unmatch transport test and one added REST-originated delivery test. Actual Firebase Emulator accounts and disposable Firestore rooms/messages were used. The existing test host signs emulator identity claims with its ephemeral test key while preserving the real JwtBearer validation path; unsigned emulator tokens are not accepted by weakening production JWT validation.

The new test verified REST persistence before observable notification, authoritative roomId/messageId/content/role/time, sender echo, one persisted message, no unrelated-room notification, no duplicate queued event, outsider 403 without notification, Closed-room 409 without another message, and preservation of the other Active room. Tests clean only their owned fixture data. Both tests passed and both Firebase emulators shut down automatically. All five listener ports (8085, 9099, 4405, 4505, 9150) were released.

This is **real local .NET HTTP-to-WebSocket verification**, not Android-to-backend delivery. Android-to-host Metro connectivity was verified separately. Android continued using fake ports; no real backend subscription/write or live frontend reconciliation occurred on the device. Existing offline frontend tests cover room-scoped reconciliation/deduplication. No new Android signing/token bootstrap or network adapter was created to bridge this gap.

## Fresh checks

| Check | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Backend offline unit/contract suite | 135 | 0 | 0 |
| Focused guarded backend integration tests | 2 | 0 | 0 |
| Frontend Chat data/lifecycle | 188 | 0 | 0 |
| Frontend Chat UI/routes | 68 | 0 | 0 |
| Matching/handoff (one new regression) | 75 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Shared UI/release gate | 235 | 0 | 0 |
| Developer preview tests | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Frontend total** | **976** | **0** | **0** |

The complete Firebase integration suite was not rerun. Prior broader counts and the intermittent Random Match emulator lock timeout are not presented as freshly resolved. Scoped ESLint passed without warnings/errors. Babel compiled the three changed frontend files and restored index.js. The integration project built with zero warnings/errors. Offline Android debug build passed in 13s (234 tasks: 24 executed/210 up-to-date); no native-source fix or second APK installation was required. Development/release isolation regression tests passed.

## Exact persistent source changes

1. Mobile/src/dev/matchingRouteComponents.jsx — expired restart returns through RandomMatching and receives the new Ready route ID.
2. Mobile/src/features/matching/integration/MatchingExperience.jsx — optional caller-owned restart callback, retaining existing standalone behavior.
3. Mobile/src/features/matching/integration/__tests__/matchingRoutes.test.jsx — expiry/restart/stale callback/handoff regression.
4. Backend/WebChatEIU.IntegrationTests/SignalRSecurity/SignalRScenario.cs — optional roomId in the test receiver DTO.
5. Backend/WebChatEIU.IntegrationTests/SignalRSecurity/SignalRTransportTests.cs — one guarded REST notification integration case.
6. Mobile/src/dev/PHASE_2E_2_RUNTIME_REVIEW.md — this report.

Mobile/index.js was temporarily edited and restored byte-for-byte, so it has no net change. No Backend production code, App.jsx, Android configuration, package files, authentication policy or business rules were changed in this phase. Existing modified/untracked work remains.

## Evidence and shortest path to a development demo

Screenshots/logs/backups are outside Git under:
`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/`

Useful evidence: phase2e2-default-ready.png, phase2e2-login-settled.png, phase2e2-register.png, phase2e2-chats-settled.png, phase2e2-closed-history.png, phase2e2-keyboard-qwerty.png, phase2e2-matched-confirmed.png, phase2e2-handoff-chat.png, phase2e2-post-match-list.png, phase2e2-logout-confirmed.png, phase2e2-restored-signedout.png, phase2e2-final-rendered.png; crash-before/crash-final, window/input, React and ANR logs; phase2e2-local-integration.log and regression/build logs.

EZone can be used interactively on this emulator for the isolated fixture demo. It is not yet an authenticated real-network development build. Keep production activation off. The shortest next separately approved step is a development-only local-port composition with trusted short-lived test identity provisioning for the strict test host, then one Android REST send/subscribed receive/reconciliation check against the same guarded demo emulators. Do not accept unsigned Firebase Emulator tokens in production or copy test signing keys into Mobile. Retain the single-instance backend restriction, existing idempotency/backfill limitations and unresolved Report-closure policy.

Also finish docked-keyboard/draft-state QA and a bounded activity-recreation check. Native/system instability remains a historical risk, not a diagnosed project defect from this run. No new phase was started after validation.
