# Mutual Identity Reveal — local MVP

## Approved disclosure contract

The only revealable field is **displayName**. New handshakes use the registered EZone name from the authenticated participant’s Firestore profile (`Fullname`). The caller previews their own name before consenting. The server validates the live profile name in the consent transaction and rejects client-supplied names and stale previews. A missing or invalid name leads to profile completion. The disclosed name is an account profile name. Legal identity verification is a separate process. Email, phone, UID, private photos, student ID, preferences and moderation history are excluded from disclosure.

The existing Fox/Panda role assignments and anonymous room/message DTOs remain unchanged. A legacy IsRevealed flag alone does not authorize disclosure. Room listing and room details do not contain the shared name; reopening an Active room resolves the dedicated authorized reveal state before choosing Anonymous or Revealed Chat.

## HTTP and persistence

- GET `/api/firebase-chat-rooms/{roomId}/reveal`
- POST `/api/firebase-chat-rooms/{roomId}/reveal/consent`: `{epoch, policyVersion:"registered-profile-name-v2", nameVersion}`
- POST `/api/firebase-chat-rooms/{roomId}/reveal/cancel`: `{epoch, policyVersion:"registered-profile-name-v2"}`

Responses contain roomId, status (Anonymous/Pending/Revealed), epoch, revision, ownConsented, partnerConsented, policyVersion, disclosedFields `["displayName"]`, ownDisplayName (the caller's preview or frozen approval), nameVersion, and partnerProfile. **partnerProfile is null until mutual completion**, then contains only `{displayName}`. Client parsers also project this allowlist and ignore injected extra identity fields.

A Firestore transaction updates only the existing room's IdentityReveal map and, on completion, the existing IsRevealed/RevealedAt fields. Participant binding, policy version, handshake epoch and revision prevent cross-room/cross-policy/stale consent. Approvals are independent. Simultaneous approvals retry under Firestore transaction isolation and complete once. Duplicate approvals cannot replace the approved names or emit another state-change notification. No new room, message rewrite or history deletion occurs.

Cancel before completion clears **both** offers/names and advances epoch. Even cancelling an Anonymous handshake fences a concurrently issued old-epoch approval. Cancellation after completion returns 409. Before final confirmation, the UI explains that information already seen cannot be erased. Completed names are frozen for that room. Previously completed `room-display-name-v1` handshakes retain their aliases. Incomplete v1 handshakes are fenced with a new epoch and require fresh independent v2 approvals.

## Authorization and restrictions

Existing validated Firebase JWT/session and FirebaseUser policy are mandatory. Every reveal read/write checks actual membership in the same Active room, enabled/verified Firebase Auth accounts for both participants, eligible Firestore profiles and current moderation state. Pending approvals are checked against Firebase token-revocation cutoff timestamps; completed disclosure remains an information event, but each subsequent profile read is freshly authorized. Closed rooms reject reveal requests; their existing authorized message history remains available through Chat History.

Conservative MVP policy: if either participant is temporarily Restricted, all reveal/profile operations are unavailable (423); Banned/disabled/deleted/ineligible participants cannot approve or fetch identity. This does not turn Reveal into a workaround for restrictions or revoke ordinary authorized history access. Warning alone does not block consent. No enforcement policy or Report/Unmatch behavior was changed.

## Realtime and client ownership

The existing single-instance FirebaseChatConnections delivery authorization is reused. `IdentityRevealChanged` contains **only roomId, epoch and revision**, never names or private identity data. Notifications follow successful persistence, are best effort, and duplicate consent produces no new event. An invalid recipient/session is filtered by existing room and Firebase checks. Production multi-instance deployment remains unsupported until coordination is implemented.

The existing session-owned Chat store owns room-scoped reveal resources and ephemeral drafts. No second provider/store/SignalR manager is introduced. New private request capability strictly allows reveal endpoints, projects the request body, uses existing renewal/generation fences and never automatically replays a POST. Ambiguous results clear authorization and require authoritative REST reconciliation. Account invalidation clears names, drafts and pending work. Native navigation receives **roomId only**.

SignalR hints trigger authorized REST reconciliation only for watched rooms. Stale/duplicate/foreign hints are ignored; reconciliation after reconnect refreshes reveal state. Focused reveal/revealed screens have bounded 5-second REST refresh as a missed-event fallback. This creates nontrivial Auth/Firestore read amplification: a reveal request checks both accounts/profiles/moderation states; tune polling/coordination before production. Network failures fail closed for profile display.

The existing AffinityIdentityRevealScreen previews the caller's registered name. The consent sheet binds the reviewed name version to the current handshake epoch. A stale preview requires a fresh review. The 3.6-second sequence runs after authoritative mutual completion and respects Reduced Motion. Continue rechecks authorization before returning to the existing conversation. Both chat presentations retain room-specific drafts and role-based transcripts. Revealed avatars use local name initials under the same authorization gate. Existing call and sharing permission checks still apply.

Room typing reuses the same authorized socket. `SetTyping` accepts a roomId and boolean. `RoomTypingChanged` carries only roomId, senderRole and active, and is sent only to an authorized subscribed partner in that Active room. Typing is ephemeral, rate-limited and expires at the receiving client. Draft text stays on the device.

All integration remains behind the existing opt-in development composition. Local demo enables the capability explicitly. App.jsx, default startup, release authentication policy, native Android configuration, dependency versions and approved artwork were not changed.

## Verification and limitations

Focused verification and actual Android results are recorded below. Existing unrelated lifecycle report-retry test mismatches from the previous milestone remain unchanged; no full-regression or release-readiness claim is made.

Pending offers have no automatic expiry. Cancellation clears them and Closed-room authorization blocks access. Storage and backup retention for disclosure copies still requires institutional policy approval alongside chat retention. The verification entries below describe the previous alias workflow. Production Firebase configuration and distributed deployment remain separate validation work.

## Exact paths for this milestone

Created:
- Backend/WebChatEIU/Services/FirebaseIdentityRevealService.cs
- Backend/WebChatEIU/Controllers/FirebaseIdentityRevealController.cs
- Backend/WebChatEIU.IntegrationTests/IdentityReveal/IdentityRevealTests.cs
- Mobile/src/features/chat/integration/revealAccess.js
- Mobile/src/features/chat/data/__tests__/identityReveal.test.js
- Backend/PHASE_MUTUAL_IDENTITY_REVEAL.md

Modified:
- Backend/WebChatEIU/Program.cs
- Mobile/src/app/session/privateChatPorts.js
- Mobile/src/app/navigation/DevelopmentChatRoutes.jsx
- Mobile/src/features/chat/data/chatApi.js
- Mobile/src/features/chat/data/chatStore.js
- Mobile/src/features/chat/data/chatConnectionManager.js
- Mobile/src/features/chat/data/sessionChatIntegration.js
- Mobile/src/features/chat/integration/ChatContainers.jsx
- Mobile/src/features/chat/screens/AffinityIdentityRevealScreen.jsx
- Mobile/src/features/chat/screens/RevealedChatScreen.jsx
- Mobile/src/features/chat/screens/AnonymousChatScreen.jsx
- Mobile/src/features/chat/screens/ChatRoomDetailsScreen.jsx
- Mobile/src/dev/localAndroidPorts.js
- Mobile/src/dev/chatRouteComponents.jsx
- Mobile/src/shared/i18n/en.js
- Mobile/src/shared/i18n/vi.js
- Mobile/src/features/chat/data/__tests__/integrationFixtures.js
- Mobile/src/features/chat/data/__tests__/chatApi.test.js
- Mobile/src/features/chat/integration/__tests__/chatRoutes.test.jsx
- Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx
- Mobile/src/shared/ui/__tests__/remainingShells.test.jsx

Existing modified/untracked work from earlier milestones is preserved. Build output, screenshots and task-owned temporary logs are verification artifacts, not additional source changes.

## Next narrowly scoped milestone

For Message Edit/Recall, first approve a backend contract for sender ownership, edit/recall windows, transactionally versioned message mutation, idempotency and preservation of immutable moderation/report evidence; then extend the existing room-scoped event/reconciliation path. Do not implement it as a local bubble change or destructive history deletion.

## Final verification results

- Guarded localhost Firebase Auth/Firestore integration tests: **38 passed, 0 failed, 0 skipped** (10 Identity Reveal cases and 28 moderation regressions). Includes simultaneous consent, cancellation versus final approval, stale epoch rejection, allowlist/privacy, real room-scoped SignalR notification, and fresh disabled/deleted/restricted checks after completion.
- Distinct selected frontend tests executed during this milestone: **844 passed, 0 failed, 0 skipped**: Chat data 206; shared UI 235; Chat UI/routes 73; session 213; navigation contracts 71; i18n 27; local-demo/release isolation 19. Final affected shared-UI and route suites were rerun after the native consent-form correction; repeated executions are not added to this total. This is not the entire historical frontend suite.
- Scoped ESLint passed and Babel compiled all 22 listed JavaScript/JSX paths. .NET API/integration and unit-test project builds succeeded with zero warnings/errors. Android offline debug build succeeded (306 actionable tasks); final JavaScript was subsequently served by Metro and checked with Babel. Release APK behavior without Metro was not tested.
- No additional dependencies, native configuration, App.jsx/index.js startup changes, artwork changes, production access, commit or push. Existing QA activation flags remain false; the pre-existing development component-preview default was preserved.

## Actual Android local verification

Device: existing EZone_API35_Standard, emulator-5554, API 35 x86_64, 4096-byte pages, approximately 411dp at 100% font scale. Authentication and reveal calls used disposable localhost emulator identities and the existing approved development token exchange. No student account or production Firebase was used.

The Android participant explicitly entered the synthetic name LearnerAlpha, reviewed the disclosure and independently confirmed. A separately authenticated local HTTP partner read Pending with partnerProfile null. Android cancellation advanced the epoch to 1 and cleared the pending handshake. Android explicitly reviewed/approved again; the partner still received no profile until independently consenting as Local Learner Beta. The authoritative result was Revealed at epoch 1/revision 4. Android then displayed only the allowed partner display name and opened Revealed Chat in the same room, kBM1O7alWluUmVQijZik. Voice/video remained disabled and media/location were unavailable.

A draft containing DraftKeep remained intact when switching from English to Vietnamese; the disclosed partner name remained unchanged. Language was restored to English. Local logout returned to Welcome and disconnected Chat. No message was sent during this reveal-only native check. Message/history preservation, account-switch generation fences and duplicate navigation were verified in focused automated tests rather than claimed as newly performed Android actions.

Native observations exposed mutation-busy versus background-refresh interference and a name-entry/consent-sheet keyboard interaction. The final UI separates refresh from mutation state and collects the name before a keyboard-free review sheet; the corrected native consent/cancel/reapproval/handoff flow completed successfully. No new SIGSEGV or ANR was observed in this session. The crash buffer still contains older November 26 records; this milestone does not resolve historical intermittent native instability. No FPS, TalkBack, 150% font-scale or 360dp comparison claim is made.

Real SignalR room isolation and metadata-only payloads were exercised by the backend integration test. Android state synchronization was observed with SignalR connected and REST fallback enabled; transport-specific delivery was not isolated from that fallback.

Screenshots and logs are stored outside the repository under C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/, including reveal-android-waiting-final.png, reveal-android-mutual-final.png and reveal-android-chat-final.png. The local-demo launcher reports running=false; task-owned backend, Metro, Auth/Firestore and test-host services stopped, with no listeners remaining on their checked ports. The AVD was not shut down or reconfigured.

## Remaining boundaries

Ready for local product review, not a production release claim. The approved MVP shares only a user-chosen name, not a verified legal identity. Pending offers do not expire automatically. Completed disclosures remain frozen and irreversible; later sensitive reads still enforce current authorization. Restricting either participant conservatively hides the reveal resource for both. Read amplification, disclosure/backup retention, institutional privacy review, single-instance SignalR deployment, production configuration and release-without-Metro verification remain outstanding. The previously documented intermittent Random Match emulator transaction timeout remains unresolved and was not rerun in this focused milestone.
