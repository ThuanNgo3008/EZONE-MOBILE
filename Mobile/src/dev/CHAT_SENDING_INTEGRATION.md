# Phase 2D.7 — Offline text-message sending

Status: implemented and verified offline, November 22, 2026. No production activation, live Firebase, backend traffic, real messages, emulator launch, or device verification occurred.

## Verified backend contract (source inspection, not a fresh backend test run)

- `Backend/WebChatEIU/Controllers/FirebaseChatMessagesController.cs`: `POST /api/firebase-chat-messages`, JSON `{roomId, content}`. Existing FirebaseUser JWT policy and central Firebase account/session validation apply; controller additionally requires an existing active, non-banned, non-deleted Firestore profile. Empty/whitespace content and content longer than 2000 .NET UTF-16 code units are rejected; moderation can also reject with 400.
- `Backend/WebChatEIU/Services/FirebaseChatMessageService.cs`: Firestore transaction independently checks current membership and room state, writes a server-allocated document ID with trimmed content, and advances room activity monotonically. `CreatedAt` is backend UTC application time captured before the transaction, not a Firestore commit timestamp or a client clock. The legacy valid Temporary interval is still supported by the service; this integration deliberately sends only to Active rooms. Closed/AwaitingDecision rooms are not writable through this integration.
- Success is HTTP 200 with `{messageId, senderRole, content, createdAt}`. No client-generated message ID, idempotency key, delivery receipt, recipient acknowledgement, or read receipt exists. The adapter validates ID, role against the freshly authorized room, trimmed content and timestamp before accepting confirmation.
- POST 400, 401, 403 and 409 represent rejection in the inspected path. Preflight failures mean no POST was dispatched. POST 404 is **ambiguous**: the controller performs another room lookup after message persistence and can return NotFound then. Network interruption, timeout, 5xx, unexpected status, unreadable/malformed response and invalid acknowledgement also remain uncertain. Raw response/error bodies are never exposed.
- `Backend/WebChatEIU/Hubs/FirebaseChatHub.cs`: `SendMessage(roomId, content)` returns Task, persists then attempts authorized `ReceiveMessage` broadcast. Its payload has no roomId. A failed/lost Hub completion cannot safely identify the persisted write.
- **REST POST does not broadcast.** This phase uses REST for its authoritative persistence response, never sends a second Hub write, and does not claim immediate delivery to the partner. A separately approved backend acknowledgement/idempotency and broadcast design is required before promising reliable live sending.
- Inspected existing tests: HTTP ChatRoomListingTests activity-after-send assertions; SignalRTransportTests membership, persistence, multi-room and Closed-room cases; ReportingTests evidence/closure cases; endpoint contract tests. Backend tests were not executed in this offline frontend milestone.

## Composition and ownership

The existing private session capability now has an exact POST-only send operation, forwarding only roomId/content. Session-owned token acquisition/renewal, generation leases, abort/timeout handling and sanitized failures remain in use. A POST is never automatically retried, including on 401. Existing GET retry behavior is unchanged.

`createSessionChatIntegration({enableSending: true, ...})` explicitly installs the send capability in the **existing** Chat API/store. The default integration and default store remain read-only, including absence of store.sendMessage. No second session, store or SignalR connection was created. Every send performs a fresh authorized detail GET, then checks Active status and ownership role. Backend transactions remain the final authority if membership/status changes between GET and POST; the preflight cannot remove this race.

The existing store owns per-room single-flight submissions and outcomes: not_submitted, sending, confirmed, rejected, uncertain. Generation invalidation aborts work and clears account data. A stale result produces only an unaccepted receipt and cannot update another account. Room access denial evicts content and prevents late history/send results from restoring it. Cancelling a dispatched send cannot undo server persistence.

Confirmed messages enter the transcript only by authoritative ID. Confirmation retention prevents an older in-flight history response from erasing them; subsequent REST/realtime-hint reconciliation deduplicates by that ID. Retained confirmations are account-memory-only and cleared on access/account invalidation, alongside existing transcript state. No persistent outbox or background resend exists.

`ChatUIProvider` requires an explicit development-only `sendingEnabled` opt-in; a release build ignores it. Containers additionally require the installed send method. Composer drafts remain per room, survive language changes and failures, and clear only after a current-view confirmation of the unchanged draft. Rapid taps are guarded in both the screen and store. Departure suppresses late UI callbacks without cancelling server state or moving drafts. Account changes remount the sensitive view and clear drafts. Existing connected-only composer behavior, multiline layout and keyboard layout are preserved.

An uncertain write preserves the draft and pauses **all further sends in that room for this in-memory account scope**. Other rooms remain usable. “Review recent messages” performs authorized REST reconciliation; it does not retry or unlock the send. There is deliberately no inferred match by content/time and no claim of complete missed-message recovery. The pause is not persisted across logout/restart and is not an idempotency guarantee. A separately approved resolution/persistence UX and backend correlation contract are still required for production.

## Isolated development access

`IsolatedChatNavigationQA` remains unmounted by App.jsx. Its new `sendingEnabled=false` prop is independent of existing matchingEnabled. Only explicitly rendering it with `enabled`, `sendingEnabled` (and optionally `matchingEnabled`) true activates the fake composition. The default port factory receives withSending=true, persists synthetic messages only in fixture memory and issues synthetic IDs. No global fetch fallback or native credentials are used. Existing Chat routes/provider/manager are reused.

No App.jsx changes were made. Existing navigation/session QA constants remain false. The pre-existing shared component review flag is true and was preserved under the no-startup-changes restriction; it does not mount this sending composition. All newly introduced sending opt-ins default false.

## Report and Unmatch: inspected only, not activated

- `POST /api/firebase-chat-rooms/{roomId}/reports`, body `{reportType: "Message"|"User", reason, description?, reportedMessageId?}`. DTO reason max 100, description max 1000; Message reports require a valid counterpart message. FirebaseReportService checks participant/status and captures evidence (up to four before + selected + four after for a message, or ten recent for a user report). The transaction creates a Pending report/evidence and **closes the selected room**, including a User report without messages. Both participants lose Active sending in that room; it is not merely a private flag. Persistent messages remain; historical non-persistent rooms may receive CleanupPending after evidence capture. Closure does not itself constitute a global account ban, and does not close unrelated rooms.
- `POST /api/firebase-chat-rooms/{roomId}/unmatch`, no body. Current profile/membership checks apply. Persistent Active room with BecamePersistentAt closes transactionally, retains history and sets CleanupPending=false; already Closed returns `{status:"Closed", unmatched:false, message}`. New reservation-owned sessions/unrelated rooms are protected by existing ownership guards. Missing/non-persistent unavailable rooms return business conflict; membership denial is 403. No frontend mutation was connected.
- Next mutation milestone needs owner-approved confirmation copy explicitly explaining Report closure, evidence retention and the distinction from account moderation; Unmatch needs its existing separate confirmation. Do not silently promise that a successful Report leaves the room Active.

## Fresh verification

| Suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Chat API/store/session/connection + sending | 152 | 0 | 0 |
| Chat UI and isolated routes | 53 | 0 | 0 |
| Matching API/coordinator/UI/routes | 74 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Shared UI/screens/release gate | 235 | 0 | 0 |
| Development previews/catalog | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Total** | **924** | **0** | **0** |

39 test suites; 44 new cases (37 data/capability/fake-composition + 7 UI). Existing assertions remain intact. New cases cover actual DTO/role/ID/time, length/empty validation, no-write preflight failures, HTTP rejection, ambiguous 404/5xx/malformed response, timeout, no replay/unsafe retry, duplicate taps, old-history overlap, unscoped SignalR hints, room isolation, departure, logout/account races, token renewal, credential retention, narrow capabilities, global-network prohibition and release UI isolation. An initial run caught an async event-handler compatibility regression; the final handler stays synchronous and consumes its promise internally. All affected suites were rerun after correction.

Scoped ESLint: 14 JS/JSX files, zero warnings/errors. Babel: all 14 compiled. `app:assembleDebug --offline --console=plain`: BUILD SUCCESSFUL (37s, 234 tasks: 24 executed, 210 up-to-date). Existing React test-renderer/Gradle deprecation warnings remain. Debug Gradle compilation does not replace runtime JS or device testing; Babel/Jest cover this unmounted JS milestone.

Logs are outside the repository under `C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/ezone-phase2d7-*.log`. No emulator, installation, native/runtime recreation, Firebase Emulator or production backend was started. The historical emulator ANR/native crash remains unresolved and untested here.

## Exact phase-specific paths

Modified (13):

1. Mobile/src/app/session/privateChatPorts.js
2. Mobile/src/features/chat/data/chatApi.js
3. Mobile/src/features/chat/data/chatStore.js
4. Mobile/src/features/chat/data/sessionChatIntegration.js
5. Mobile/src/features/chat/data/__tests__/integrationFixtures.js
6. Mobile/src/features/chat/integration/ChatUIProvider.jsx
7. Mobile/src/features/chat/integration/ChatContainers.jsx
8. Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx
9. Mobile/src/features/chat/screens/AnonymousChatScreen.jsx
10. Mobile/src/dev/IsolatedChatNavigationQA.jsx
11. Mobile/src/dev/chatRouteQAPorts.js
12. Mobile/src/shared/i18n/en.js
13. Mobile/src/shared/i18n/vi.js

Created (2):

14. Mobile/src/features/chat/data/__tests__/sending.test.js
15. Mobile/src/dev/CHAT_SENDING_INTEGRATION.md

App startup, Backend, native configuration, dependencies, navigation activation, Matching implementation, artwork, approved browser prototype and all pre-existing modified/untracked work were preserved. No commit or push.

## Remaining boundaries and next milestone

Offline Phase 2D.7 is complete; live sending readiness is not claimed. Backend idempotency/correlation, REST broadcasting, room-scoped realtime events and complete recovery remain contract gaps. Production deployment retains the previously documented single-instance SignalR restriction. Private room labels are not persisted. HTTP/JWT/Firebase behavior was not freshly exercised here. Room preflight and commit retain unavoidable authorization/state races enforced finally by the server.

Recommended separately approved next milestone: offline Report/Unmatch integration with explicit closure confirmation, room-scoped invalidation, evidence/history protection and multi-room regression tests. Reliable live message delivery and ambiguous-write resolution require their own backend/product decision before activation. Stop here; no next milestone was started.
