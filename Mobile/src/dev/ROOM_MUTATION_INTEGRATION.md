# Phase 2D.8 — Offline Report and Unmatch integration

Implemented and verified offline on November 22, 2026. All real mutation paths remain unmounted and disabled by default. No Backend, App.jsx startup, native configuration, dependencies or approved artwork was changed. No Firebase, real SignalR, real messages/reports/Unmatch, emulator launch, commit or push occurred.

## Verified backend contracts

Source inspection only; this phase did not run backend/Firebase Emulator tests.

| Operation | Actual contract | Result and semantics |
|---|---|---|
| Unmatch | `POST /api/firebase-chat-rooms/{roomId}/unmatch`, no body | HTTP 200 `{status:"Closed", unmatched:boolean, message}`. False means already Closed, not failure. Existing persistent Active rooms require BecamePersistentAt. |
| Report User | `POST /api/firebase-chat-rooms/{roomId}/reports`, `{reportType:"User", reason, description?}` | HTTP 200 `{reportId, message, roomStatus:"Closed"}`. Creates Pending report and closes this room. |
| Report Message | Same reports endpoint, `{reportType:"Message", reason, description?, reportedMessageId}` | Same success DTO/closure, with counterpart-message validation and surrounding evidence capture. There is no separate message-report endpoint. |

Authoritative implementation paths: `Backend/WebChatEIU/Controllers/FirebaseChatRoomsController.cs`, `DTOs/CreateFirebaseReportDto.cs`, `Services/FirebaseReportService.cs`, `Services/FirebaseChatRoomService.cs`. Existing FirebaseUser policy, central JWT/account/session checks and current room membership apply. Unmatch's controller checks active/non-banned/non-deleted profile; the Report controller explicitly checks active/non-deleted but does not separately check IsBanned. This existing endpoint difference was not changed or represented as uniform server enforcement. The client remains behind the existing verified session owner.

ReportType is User or Message. Reason is a nonblank string up to 100 UTF-16 code units, not a backend category enum. Description is optional, at most 1000. Existing presentation reason codes remain UI choices. Message reports require an existing counterpart message in that room; own/foreign/missing messages are invalid. User reports capture up to ten recent messages; Message reports capture the selected message and up to four earlier/four later messages. The transaction rechecks evidence existence/current membership/availability, creates report and evidence, then sets Status=Closed, ClosedAt and UpdatedAt. A User report without messages still closes the room. Backend reporting accepts Active, historical Temporary and AwaitingDecision by status; it does not independently enforce their historical timer deadlines. The new frontend reporting composition allows only Active rooms.

Reports do not themselves impose an account ban or perform an admin review. Both participants lose Active conversation use in the selected room. Persistent messages and authorized Closed history are retained; historical non-persistent rooms may become CleanupPending after evidence capture. Newer reservations and unrelated rooms are not closed or released. Report retry after closure is a conflict, not an idempotency acknowledgement.

Unmatch checks membership transactionally, returns false for already Closed, otherwise requires persistent Active state. It updates only the selected room to Closed, preserves messages/history and sets CleanupPending=false; matching history remains. Session deletion is guarded by matching roomId and historical Temporary ownership, protecting newer reservations. Relevant existing tests inspected include Lifecycle/ReportingTests, ChatRoomLifecycleTests/ChatRoomConcurrencyTests and SignalRSecurity/SignalRTransportTests; their assertions were not changed.

400 validation, 401 authentication, 403 authorization and 409 business conflict are handled as rejection in the inspected mutation paths. Unexpected/malformed success, network failure, response loss, timeout, 5xx or unrecognized status are conservatively uncertain. Neither operation is automatically retried, including on 401. Although Unmatch is semantically idempotent for an existing Closed room, this phase does not infer completion from a timeout or replay it automatically. Report has no request correlation/idempotency/status API.

## Offline implementation and UI flow

- The existing private session HTTP port gained a narrow POST capability for exactly room reports/unmatch. It forwards only verified DTO fields and owns token acquisition/renewal, generation leases and request cancellation. No caller headers, sender UID or arbitrary endpoint can pass through it. Default Chat integration/store remain read-only for room mutations.
- The existing Chat API performs input validation and a fresh authorized room detail read before dispatch. The one existing Chat Store owns the room-mutation coordinator state, same-room duplicate/conflicting-action protection, outcomes and account fences; no additional store/provider/SignalR manager was introduced. Mutation results contain no report description, private message excerpt or credential.
- Explicit Unmatch navigation opens the existing UnmatchConfirmation screen. Keep/Back does not mutate or use LeaveRoom as a substitute. Confirm dispatches one POST; only the actual Closed success DTO updates room state.
- Report opens the existing ReportUser screen, selects an existing UI reason and optional description, then requires a second deliberate confirmation. Bilingual warning: a successful report currently closes the conversation for both participants and does not automatically ban an account. Editing the reason/details resets confirmation. This additional confirmation is enabled only by the isolated integration prop; existing unmounted presentation callbacks remain compatible.
- Report Message uses the existing optional messageId route contract and authorized loaded transcript evidence; senderRole must differ from room.myRole. The backend validates again. The integration does not fetch an invented message-detail endpoint or scan unbounded pages. If a deep-linked message is not loaded/available in authorized history, submission remains unavailable. No new transcript context-menu feature was added.
- The existing development route boundary exposes ReportUser and UnmatchConfirmation only with mutationsEnabled=true in development. Details callbacks are supplied only in that opt-in. Routes pass authoritative roomId; success replaces the confirmation form with that room's read-only ChatHistory. Back, focus loss, logout or account switching suppress stale navigation and callbacks. Closure still updates the account store when a legitimate pending request completes after screen departure; leaving itself never mutates a room.
- Confirmed closure updates only that room and existing list rows, retains history/private labels, cancels stale room/message/list requests and prevents stale Active reads from resurrecting it. Acknowledged Closed status remains monotonic in the account scope because this backend has no reopen operation. Unrelated Active rooms remain usable.
- The shared connection manager blocks the closed room and orders LeaveRoom after any in-flight JoinRoom. Retry/reconnect cannot restore its subscription. Other watched rooms and the single shared connection remain intact. Leave failure is observable as room_leave_failed, and server-side recipient authorization remains essential.

## Uncertainty and session safeguards

Outcomes distinguish not_submitted, sending, confirmed, rejected and uncertain; an incompatible concurrent action returns busy without a POST. Pending/uncertain room mutations prevent text sending in that room. Uncertainty never sets Closed locally or triggers a successful report/closure callback. The form and warning remain available and repeat mutations are blocked for this in-memory authenticated store scope.

“Check conversation status” performs an authorized read, not another mutation. A Closed result is evidence of closure and stops its Active subscription, but does not prove that the report was created; the mutation outcome remains uncertain. An Active read also does not prove that a timed-out operation will never commit. There is no automatic unlocking/retry. Locks are not persisted across account invalidation/logout/restart; durable resolution and any production UX need separately approved contracts.

Logout/account switching abort and clear account state, invalidate callbacks and reject late results. Transient service failures do not log out the session or delete recoverable credentials. Preflight and commit can race with backend membership/status changes; final server transaction/middleware checks remain authoritative. The client does not send a follow-up Unmatch after reporting. Report content is held only by the existing local form and request; it never enters Navigation params, public store snapshots or debug output.

## Activation boundary

`IsolatedChatNavigationQA` remains absent from App.jsx startup. New `mutationsEnabled=false` controls route overrides, provider callbacks and fake-port withMutations=false; factory enableRoomMutations=false keeps the store method absent. Development-only explicit opt-in uses injected fake fetch/storage/SignalR ports only, not native credentials or global fetch. Release rejects the opt-in. Existing navigation/session QA constants remain false. The pre-existing shared-component preview flag is true and was preserved under the no-App.jsx-changes restriction; it does not mount this composition.

## Fresh verification

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Chat API/store/lifecycle/sending/room mutations | 181 | 0 | 0 |
| Chat UI and isolated routes | 68 | 0 | 0 |
| Matching and handoff | 74 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Shared UI/screens/release gate | 235 | 0 | 0 |
| Developer previews/catalog | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Total** | **968** | **0** | **0** |

40 suites. All previous 924 tests remain; 44 new cases comprise 29 data/capability/lifecycle cases and 15 UI/route cases. Coverage includes confirmation/cancel, actual DTOs, report validation/authorized evidence, rejection/uncertainty/timeout, no retry, duplicate/conflicting actions, multiple rooms, Closed history, old requests, late Join, reconnect, account/logout races, stale/unfocused callbacks, bilingual warning and production/default isolation. The old exact route-registry assertion now explicitly includes the two approved new routes; new tests separately enforce the disabled-by-default/release boundary. No security assertion was weakened.

An initial UI run found the generic error component hid the uncertainty notice. The container now supplies the explicit uncertainty notice instead; affected suites passed on rerun. Scoped ESLint: 19 JS/JSX files, zero warnings/errors after correcting a test helper's shadowed parameter. Babel compiled all 19. Offline Android debug build: BUILD SUCCESSFUL in 8s; 234 tasks, 24 executed/210 up-to-date. Existing React test-renderer/Gradle deprecation warnings remain.

Logs: `C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/ezone-phase2d8-*.log`, outside the repository. Native runtime, Firebase/HTTP/JWT server enforcement and actual SignalR delivery were not freshly exercised. No emulator or test server was started. The historical emulator ANR/native crash remains unresolved.

## Exact phase-specific paths

Modified (18):

1. Mobile/src/app/session/privateChatPorts.js
2. Mobile/src/app/navigation/DevelopmentChatRoutes.jsx
3. Mobile/src/features/chat/data/chatApi.js
4. Mobile/src/features/chat/data/chatStore.js
5. Mobile/src/features/chat/data/chatConnectionManager.js
6. Mobile/src/features/chat/data/sessionChatIntegration.js
7. Mobile/src/features/chat/data/__tests__/integrationFixtures.js
8. Mobile/src/features/chat/integration/ChatUIProvider.jsx
9. Mobile/src/features/chat/integration/ChatContainers.jsx
10. Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx
11. Mobile/src/features/chat/integration/__tests__/chatRoutes.test.jsx
12. Mobile/src/features/chat/screens/ReportUserScreen.jsx
13. Mobile/src/features/chat/screens/UnmatchConfirmationScreen.jsx
14. Mobile/src/dev/IsolatedChatNavigationQA.jsx
15. Mobile/src/dev/chatRouteQAPorts.js
16. Mobile/src/dev/chatRouteComponents.jsx
17. Mobile/src/shared/i18n/en.js
18. Mobile/src/shared/i18n/vi.js

Created (3):

19. Mobile/src/features/chat/data/__tests__/roomMutations.test.js
20. Mobile/src/dev/ROOM_MUTATION_INTEGRATION.md
21. Mobile/src/dev/REALTIME_DELIVERY_BACKEND_PROPOSAL.md

All pre-existing modified/untracked work is preserved. Backend, App.jsx, native configuration, dependency files, Matching implementation, artwork and browser prototype remain unchanged during this phase.

## Product decision and remaining blockers

Before real reporting activation the owner must choose whether to retain current automatic room closure or approve a separately implemented backend policy change. That decision must cover both User/Message reports, confirmation copy, history/evidence retention, retry resolution and moderation workflow. This phase does not accept that policy on the owner's behalf. Admin review, banning and appeals review stay Web Admin scope, not new mobile screens.

The separate REALTIME_DELIVERY_BACKEND_PROPOSAL.md describes the actual persistence path, a shared authenticated post-commit broadcast, authoritative roomId events, exact authorized recipients, idempotency/outbox options, failure semantics and bounded/backfill recovery requirements. None is implemented. REST sends still do not broadcast, unscoped ReceiveMessage remains a reconciliation hint, and complete missed-message recovery is not guaranteed. Retain the single-instance SignalR deployment restriction until distributed authorization coordination is approved.

Other blockers: reliable runtime QA on the existing Android environment, separately approved live/emulator integration, unresolved ambiguous mutation persistence/status contracts, and unpersisted private room labels. No live root or next milestone was activated. Phase 2D.8 is complete as an offline milestone only; stop for review.
