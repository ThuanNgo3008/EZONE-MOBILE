# EZone moderation workspace

The Admin entry is `/admin.html` in the existing React/Vite web project. It is separate from both the legacy student web UI and the 26-screen mobile application. It uses the Firebase-authenticated moderation contracts, not the old localStorage/custom-JWT helper.

## Run locally

1. Build the existing integration host and start `EZone_API35_Standard` without changing its data/configuration.
2. Run the existing `Mobile/scripts/Start-LocalDemo.ps1` with the previously approved moderation model directory. The existing optional Smart model directory is needed only when exercising Smart Matching.
3. In a separate PowerShell terminal:

   ```powershell
   Set-Location Frontend/Chat
   $env:VITE_ADMIN_LOCAL_DEMO='true'
   node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 3000 --strictPort
   ```

4. Open `http://127.0.0.1:3000/admin.html`. **Prepare disposable local operator** creates a separate verified emulator identity with a server-managed reviewer role in the test host. It never elevates the mobile student. Then explicitly sign in. Credentials and bearer/refresh tokens stay in memory. Decline browser password saving.
5. Stop the demo with `pwsh -File Mobile/scripts/Start-LocalDemo.ps1 -Stop`, and stop the task-owned Vite terminal with Ctrl+C. Do not stop unrelated services. The demo has a bounded 30-minute lifetime, so a later session uses new disposable identities.

The lockfile dependencies were restored with owner-approved `npm ci --ignore-scripts --no-audit --no-fund`. No dependency versions, package.json or package-lock.json were changed.

## Workflow

- **AI review:** server-filtered PendingReview/Confirmed/Dismissed cases; private content, original model/revision and scores; explicit confirm/dismiss with policy category and a second confirmation step. AI scores are review signals, not a verdict.
- **Reports:** server-filtered reports with captured evidence, reporter references (Admin only), credibility review, and a separate explicit violation confirmation. Reporting still closes only the selected room.
- **Priority review:** backend High-priority targets with distinct human-reviewed credible-reporter counts. Three distinct credible reporters prioritize review; counts do not restrict or ban.
- **Warnings & restrictions:** per-account confirmed count, source-case history, authoritative current restriction state and UTC expiry. Expired restrictions remain distinguishable from active restrictions. They do not become bans.
- **Appeals:** message/restriction appeals and separate account-ban appeals, including pending and recorded review outcomes. Approve/deny uses the existing backend decision routes.
- **Audit log:** bounded backend decision records showing actor, source, reason and timestamps where recorded. The interface does not fabricate missing audit fields.
- **Ban / protective restriction:** shown only for a confirmed case and an enforcement-capable reviewer. Require a documented reason, bounded restriction duration when applicable, and explicit confirmation. One operation ID is retained for a manual retry; there is no automatic mutation retry after ambiguous failures.

All lists use bounded cursor pagination. User case history and captured report evidence have separate older-page controls. Dates are normalized by the backend to ISO timestamps before browser localization. Vietnamese and English UI catalogs have key parity; student-authored content is never translated.

## Authorization and release boundary

Every API request reuses `FirebaseModerator`/`FirebaseEnforcer`; Firebase JWT/session/account validation and fresh server-managed `administrators/{uid}` roles remain authoritative. Student login alone cannot grant Admin access. UI capability flags only hide unavailable actions; they do not replace backend checks. Role revocation/401/403 clears the browser session and private records. Late responses after logout/account change are fenced.

The disposable operator bootstrap is compiled only in the integration-test assembly and mounted only by the explicitly guarded Android bridge. It is absent from the normal API host. No signer is exported to the browser or mobile. No production role provisioning endpoint was added.

The local Vite proxy is enabled only for development with `VITE_ADMIN_LOCAL_DEMO=true`, targets loopback 5044/9099, and is not included as a production server. The disposable-operator UI callback is eliminated from the production Admin bundle. Production configuration is deliberately unset: it requires explicitly supplied `VITE_ADMIN_FIREBASE_API_KEY` and an HTTPS `VITE_ADMIN_BACKEND_URL`; absent configuration fails closed. This milestone does not authorize production access or deployment.

Tokens are never saved in localStorage/sessionStorage or exposed through React snapshots, navigation URLs or logs. React text rendering escapes report/message content. No external font, analytics or AI API is used by this Admin entry. Production deployment still requires protected role/rules/IAM provisioning, secure hosting, appropriate Admin MFA and retention/access-auditing decisions.

## Backend read contracts completed for the workspace

Existing mutation routes under `/api/firebase-admin/moderation` were reused unchanged. Additional protected reads:

- `GET me`: current `canReview` / `canEnforce` flags derived from server-managed roles.
- `GET cases?status=PendingReview|Confirmed|Dismissed&appealsOnly=true`: filters applied by Firestore before pagination; appealsOnly includes Pending/Approved/Denied appeal records.
- `GET reports?status=Pending|Credible|Dismissed`.
- `GET states`, `GET audit`: bounded pages.
- `GET users/{uid}/summary`: current backend-computed active restriction, ban status and existing moderation state.
- `GET users/{uid}/cases`: bounded account history.
- Existing report evidence, priority and account-appeal reads are reused.

Verify required Firestore indexes before production: collection queries combine `Status`, `AppealStatus` (in-query), `UserId` or `Priority` equality/in filters with document-ID ordering. The emulator does not certify production index availability.

## Focused verification

This milestone's recorded tests/builds:

- 28 guarded backend tests passed: moderation policy, Admin reads, actual JWT role authorization and disposable-operator isolation. These software tests use fake inference where appropriate; they do not measure model accuracy.
- 10 Node Admin-client/localization tests passed: Firebase-only access denial, current role capabilities, local/release configuration isolation, safe snapshots, logout fencing, single-flight refresh, bounded paths and no automatic enforcement retries.
- Mobile Chat integration: 71 passed; Chat data: 199 passed; localization: 27 passed; development/release integration checks: 31 passed. Existing full-suite totals were not relabeled as fresh runs.
- Scoped ESLint and Babel checks passed. Production Admin/Vite build passed. Final Android `assembleDebug --offline` passed after the mobile feedback correction (2m 57s; 306 tasks; 24 executed, 282 up-to-date). The earlier build also passed.
- The Gradle blocker was sandbox access to the existing external lock at `D:/Programs/GradleHome/wrapper/dists/gradle-9.3.1-bin/23ovyewtku6u96viwx3xl3oks/gradle-9.3.1-bin.zip.lck`. The owner was `NGOTHETHUAN\ASUS`; Authenticated Users had Modify permission and no active Java/Gradle process was found before the build. Running the authorized build with host-cache access succeeded. No cache deletion, ACL/security change, SDK upgrade or Gradle upgrade was needed.
- Firebase test assertions passed and automatic Auth/Firestore/hub shutdown was logged. One test-launcher invocation emitted a post-teardown `An unexpected error has occurred`; this is not presented as a clean wrapper exit. The original 30-minute local-demo run ended successfully and recorded shutdown.

## Android runtime evidence

On the existing API 35 / 4 KB AVD, the original local-demo run demonstrated:

- Android-originated ONNX-held threat message; no automatic penalty.
- Real browser Admin confirmation of that case, followed by an Android first-violation warning; benign Android sending still persisted and produced a realtime event.
- Real browser one-minute protective restriction; Android displayed its policy category and server end time, disabled Send and both Random/Smart Matching controls, and retained history and Settings access.
- Natural backend expiry re-enabled both Matching actions without logout/restart.
- Android Settings appeal submission returned Pending review.
- A separately confirmed/protectively restricted partner produced only the approved neutral Vietnamese notice on Android. No partner reason, scores, violation count or reporter identity appeared.

The first launch in that run crashed in `com.mobile_frontend`, PID 8129, `mqt_v_js`, SIGSEGV/SEGV_ACCERR. The stack included `[anon:scudo:primary]` followed by `facebook::react::MountingCoordinator::pullTransaction` in `libreactnative.so`. A bounded retry ran the flows above. This is evidence of an unresolved native startup reliability problem, not proof that the Admin/session policy caused it. No speculative native fix was made.

A proven mobile presentation defect was corrected: an old moderation-review send error could remain after that same case was confirmed/dismissed. The allowlisted case ID now links feedback to the corresponding authoritative review status; unrelated cases cannot change that message's feedback. A dismissal does not send/retry the message automatically. Focused regression assertions passed. The resumed Android run actually showed the corrected confirmed-case message.

After the owner resumed the paused task, a new bounded Local Demo session used new disposable identities (the earlier emulator data/services had ended). The resumed Android process, PID 9096, demonstrated:

- Genuine ONNX hold, followed by human confirmation through the Admin browser and correct updated send feedback.
- A separate Admin Ban decision caused the already-valid Android session to lose social routes and disconnect SignalR. Fresh login for the banned account still reached only support.
- The Android support-only form submitted an account appeal and showed Pending. The browser Admin approved that exact account-ban appeal. Only explicit Android access refresh against the backend restored authenticated Home.
- Android logout returned to Welcome, with protected tabs removed and SignalR disconnected. Hardware Back from the support Activity exited it; returning recreated a signed-out demo root without leaking an authenticated fixture. The test device did not always show a soft keyboard, so Back was not treated as an unconditional IME dismissal.
- No new SIGSEGV or ANR was observed in the resumed run. Earlier crash-buffer entries remained present and were not mistaken for new crashes. Native startup reliability remains unresolved because of the earlier failure in this milestone.

The actual Admin browser also verified captured report-message evidence from a separate authenticated local-client fixture, explicit benign-report dismissal, message-appeal denial, account-ban appeal approval, genuine audit records, bilingual switching and logout clearing private records. The separate report fixture closed only its own room. Desktop DOM measurements at a 1280px viewport found no horizontal document overflow; the smaller default viewport was visually inspected as well. Some decision paths (three-credible-reporter priority and repeated-confirmation restrictions) have focused backend coverage rather than a newly repeated Android run.

One browser keyboard sequence was rejected by automatic approval review because focus/category were insufficiently verified. It was not retried blindly or routed through another mutation mechanism. The exact visible field, case, category and final confirmation were inspected before safe single-control interactions continued.

## Exact milestone source paths

```text
Backend/WebChatEIU/Services/FirebaseAdminModerationService.cs
Backend/WebChatEIU/Controllers/FirebaseAdminModerationController.cs
Backend/WebChatEIU.IntegrationTests/HttpSecurity/AndroidLocalBridge.cs
Backend/WebChatEIU.IntegrationTests/SignalRSecurity/AndroidLocalBridgeTests.cs
Backend/WebChatEIU.IntegrationTests/Moderation/AdminWorkspaceTests.cs
Frontend/Chat/vite.config.js
Frontend/Chat/admin.html
Frontend/Chat/admin.eslint.config.js
Frontend/Chat/src/admin/AdminApp.jsx
Frontend/Chat/src/admin/adminClient.js
Frontend/Chat/src/admin/adminClient.test.js
Frontend/Chat/src/admin/copy.js
Frontend/Chat/src/admin/main.jsx
Frontend/Chat/src/admin/admin.css
Frontend/Chat/ADMIN.md
Mobile/src/features/chat/data/chatApi.js
Mobile/src/features/chat/data/chatStore.js
Mobile/src/features/chat/integration/ChatContainers.jsx
Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx
Mobile/src/shared/i18n/en.js
Mobile/src/shared/i18n/vi.js
```

All earlier modified/untracked work is preserved. No Mobile entry, native configuration, backend business policy, approved artwork, package versions or Git history was changed in this milestone.

## Remaining product work

The new Root/Session/Chat/Matching composition remains explicitly development-only; default release startup still uses the legacy navigator. A usable non-preview APK needs a separately reviewed root activation, explicit environment/session configuration, bundled release verification without Metro and release signing/configuration. Never turn the disposable local operator exchange into production authentication.

Identity Reveal/affinity, revealed-only media/location/calls, message editing/recall, complete profile editing and custom animal selection remain unfinished backend/product integrations. Native animal artwork currently includes Fox and Panda. Production Firebase/SMTP/rules/index/rotation verification, moderation operations hardening and the inherited single-instance SignalR restriction remain. The known intermittent Random Match emulator lock timeout is not declared fixed.


## Case evidence privacy update

Queues now contain metadata only. Select a case, enter a specific review purpose, then choose **Open case evidence**. Every successful access is audited. Only an enforcement administrator can explicitly request additional captured report context. Arbitrary user-history reads and old evidence GET calls are retired. No live conversation browsing is available. Audit queue is enforcement-only. See `Backend/MODERATION_PRIVACY_BOUNDARIES.md` for the response boundary, provisional resolved-evidence access cutoff and the still-required institutional retention/deletion process.

Language selection uses a globe with explicit VI/EN choices; student app entry and Settings share one native control backed by the existing persisted LanguageProvider. Developer-only fixture controls are separate from product controls.
