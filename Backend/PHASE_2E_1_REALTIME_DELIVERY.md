# Phase 2E.1 — Post-persistence realtime notification

Implemented locally on November 22, 2026. Offline verification only. No deployment, production Firebase connection, live frontend activation, real message, Android emulator launch, dependency installation, commit or push occurred.

## Original gap and implementation

REST `POST /api/firebase-chat-messages` previously persisted through FirebaseChatMessageService but never broadcast. Only FirebaseChatHub.SendMessage attempted notification. Its ReceiveMessage event lacked roomId. The REST controller also read the room again after commit to derive senderRole; that read could return 404 after a successful write.

Both REST and Hub now call one scoped FirebaseChatMessageDispatcher. It uses the existing FirebaseChatMessageService transaction through IFirebaseChatMessageWriter, awaits an authoritative persistence result, creates a privacy-safe event, then attempts exactly one notification through IFirebaseChatMessageNotifier. The production notifier uses IHubContext<FirebaseChatHub> and the existing authorization-aware FirebaseChatConnections registry. This is a shared application operation, not another messaging system, database collection, queue or connection manager.

The persistence transaction is unchanged in its membership, Active/valid historical Temporary status validation, server-allocated Firestore message ID, trimmed content and monotonic UpdatedAt write. Its new PersistAsync result additionally captures senderRole from the same transaction. Existing SendMessageAsync callers still receive the same FirebaseChatMessage via a compatibility wrapper. No Firestore fields or schema were added. The REST post-commit room lookup is removed; its success DTO remains `{messageId, senderRole, content, createdAt}`. Backend UTC application time is still captured before the transaction, not a Firestore commit timestamp.

The controller requires the existing successful JWT middleware's validated-session evidence and matching UID before profile access; a hand-built principal alone is insufficient. Existing controller/profile/moderation checks and persistence authorization remain. The Hub retains account/session authorization, validation and moderation before dispatch. No signature, issuer, audience, lifetime, revocation or eligibility configuration was weakened. Program.cs changes only register the writer alias, dispatcher and notifier in the existing DI composition.

## Exact event contract

One event, no parallel legacy broadcast:

```text
ReceiveMessage
{
  roomId: string,
  messageId: string,
  senderRole: "User1" | "User2",
  content: string,
  createdAt: UTC ISO timestamp
}
```

All values come from the server persistence result. No sender UID, email, real name, hidden identity, credential, private report data, client-generated message ID or delivery/read receipt is included. REST does not issue a second Hub SendMessage. Hub still returns Task rather than a new acknowledgement DTO.

## Room authorization and isolation

The real Firebase Hub uses a process-local `byRoom` registry and explicit authorized connection IDs, not a literal SignalR Groups naming convention. The implementation preserves that model; it does not invent a group prefix or use Clients.All/Clients.User. A connection must already have joined the room through the existing authorized Hub operation to be a notification candidate. A user merely listing rooms does not receive a new global inbox subscription.

The existing room gate serializes recipient-registry observations. Broadcast revalidates each distinct candidate UID plus the sender, applies each socket's original auth_time/expiry against current Auth status, rereads Firestore profile eligibility, and reads the room before selecting recipients. HTTP origins are checked even without a registered sender socket; profile eligibility is also checked when all existing sockets for that UID belong to revoked sessions. Hub origins additionally require the same current registered socket/session. A revoked older session cannot invalidate a newer valid session merely by attempting delivery.

Recipients must still belong to the exact room registry, remain open/registered, satisfy their own current account cutoff, and be participants in an available room. Closed/missing rooms, removed sender membership, unavailable origin status, disabled/deleted/revoked/expired origins and invalid Hub sockets suppress delivery. Multiple sockets and multiple rooms remain independent. Sender echo is sent only when that sender has a valid room subscription, just as for other participants.

Existing Auth/Firestore code remains the production lookup path. Offline tests invoke the same internal registry orchestration with injected fake lookup functions. Those internal test seams are visible only to WebChatEIU.Tests through InternalsVisibleTo; there is no runtime flag, test authentication handler, fake signing configuration or public HTTP bypass. Production BroadcastAsync always supplies real RevalidateAsync and ReadRoomAndEvictAsync.

Checks are point-in-time. Auth status/membership/room closure can change after a lookup, and a notification already queued cannot be recalled. Process-local gates do not atomically couple Firestore Report/Unmatch commits with all network delivery. Existing server recipient checks remain essential; this phase does not claim distributed or perfectly instantaneous revocation.

## Failure semantics

| Outcome | Behavior |
|---|---|
| Validation/authorization/persistence fails before an authoritative result | No notification is attempted; existing controller/Hub rejection semantics remain. |
| Persistence succeeds and notification succeeds | One attempt per send; REST returns the original persistence DTO. Recipient processing is not acknowledged. |
| Persistence succeeds; notification throws, times out or cannot authorize recipients | Keep persistence success. Do not turn it into a definitely-unsaved/retryable write failure. Log only a generic warning where applicable. |
| No joined recipients | No delivery and no replay queue; persistence still succeeds. |
| Request/socket cancels after an acknowledged commit | Notification has its own bounded budget rather than inheriting an already-cancelled request. It never repeats persistence. |
| Response/commit acknowledgement is lost | Outcome can still be uncertain; no automatic client retry or manufactured success. |

Notification awaiting is bounded by a five-second cancellation budget and WaitAsync, including authorization, registry/gate work and SignalR send. There is no retry loop, detached retry worker, outbox or new deployment infrastructure. Cancellation is passed through to underlying work; a dependency that ignores cancellation may finish later, so the five-second acknowledgement bound is not a hard guarantee of immediate resource termination. Cancellation and current authorization are checked before dispatch. Errors after a known commit are contained by the dispatcher, avoiding duplicate HTTP responses and false no-write claims. It does not log message content, credentials, IDs, recipient lists or exception bodies.

REST latency now includes notification work, up to the extra budget, and recipient authorization adds Auth/profile lookups per distinct UID plus a room read. Existing authSlots bounds concurrency. Multiple sockets for one UID share that lookup pass but retain per-session decisions. No performance/quota benchmark or new abuse/rate-limit policy was implemented; these are review items before live rollout.

## Frontend and compatibility

The existing event name and four prior payload fields are preserved; roomId is additive. Existing backend SignalRScenario.RoomMessage deserialization and legacy FirebaseChatRoomScreen JavaScript consumers ignore extra fields. The former is compile-compatible and additive JSON decoding is tested offline. The legacy screen's existing senderId-based ownership assumption was already inconsistent with senderRole and was not changed or advertised as corrected. Unrelated non-Firebase legacy Hub consumers were not migrated.

The EZone 2.0 connection manager accepts a scoped event only for a valid, currently watched, non-blocked room. It still treats it as a hint for the existing coalesced authorized REST reconciliation pass, not permission to insert event content or assign it to the visible room. That pass may refresh other watched rooms as before; authorization is checked independently per room. Unwatched/invalid scoped events are ignored. Legacy events with no roomId retain broad authorized reconciliation. Stale callbacks after logout are ignored. Authoritative REST/send results deduplicate by messageId inside each room transcript, including sender echo and overlapping/duplicate events. No second store or connection was added and no live frontend opt-in was enabled.

## Fresh verification

Backend offline tests: **135 passed, 0 failed, 0 skipped** (111 existing + 24 new).

New backend cases use fake persistence/notifiers and the actual room-registry orchestration with fake Auth/profile/room lookup results. They verify persistence-before-notification, exact event fields/name and legacy JSON compatibility, unauthorized/unvalidated controller claims, persistence/validation/Closed rejection without notification, post-commit throw/cancellation/bounded timeout, no duplicate write, room-specific recipient IDs, sender echo, removed/closed/expired/revoked/disabled/deleted/unavailable origins, newer per-socket sessions, and disconnected recipients. Final review also hardened and tested a failed logging sink after notification failure: it cannot escape and turn the known commit into an error. These are orchestration/contract tests, not fresh actual Firestore transaction or real JWT/SDK/transport integration tests.

| Frontend suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Chat data/lifecycle/sending/mutations | 188 | 0 | 0 |
| Chat UI/routes | 68 | 0 | 0 |
| Matching/handoff | 74 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Shared UI/screens | 235 | 0 | 0 |
| Developer previews | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Frontend total** | **975** | **0** | **0** |

All prior 968 frontend cases remain; seven new cases cover room-scoped and legacy hints, cross-room/malformed event rejection, duplicate notifications, sender echo before HTTP acknowledgement, no Hub resend, logout and bounded reconnect recovery. Existing assertions were not weakened.

All three .NET projects built with zero warnings/errors using --no-restore. The guarded emulator integration project was **compiled, not executed**. Scoped ESLint passed with zero warnings/errors; Babel compiled both changed frontend files. Offline Android debug build succeeded in 38s (234 tasks: 24 executed, 210 up-to-date). Existing React test-renderer and Gradle deprecation warnings remain. No native runtime or live realtime delivery was verified. Logs are outside the repository at `C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/ezone-phase2e1-*.log`.

## Exact phase-specific files

Modified (7):

1. Backend/WebChatEIU/Controllers/FirebaseChatMessagesController.cs
2. Backend/WebChatEIU/Services/FirebaseChatMessageService.cs
3. Backend/WebChatEIU/Hubs/FirebaseChatHub.cs
4. Backend/WebChatEIU/Hubs/FirebaseChatConnections.cs
5. Backend/WebChatEIU/Program.cs — DI registrations only
6. Mobile/src/features/chat/data/chatConnectionManager.js
7. Mobile/src/features/chat/data/__tests__/chatLifecycle.test.js

Created (4):

8. Backend/WebChatEIU/Services/FirebaseChatMessageDelivery.cs
9. Backend/WebChatEIU/Properties/AssemblyInfo.cs
10. Backend/WebChatEIU.Tests/Services/FirebaseChatMessageDeliveryTests.cs
11. Backend/PHASE_2E_1_REALTIME_DELIVERY.md

Pre-existing modified/untracked work is preserved. App.jsx, Android native configuration, dependencies, product screens/artwork, Matching, Report/Unmatch semantics, Firebase assignments, schemas and authentication configuration are unchanged in this phase. The historical Phase 2D.8 proposal/reports remain historical documents; this report supersedes their description of the unimplemented REST broadcast gap only.

## Remaining limits and recommendation

There is no idempotency key, durable delivery/outbox, complete missed-message backfill, delivery/read acknowledgement or exactly-once network guarantee. Duplicate HTTP/Hub requests can still persist separate messages; client automatic POST replay remains forbidden. A lost commit/response acknowledgement remains ambiguous. Recent-history reconciliation can miss older gaps/deleted cursors; historyGapPossible remains meaningful. This milestone does not implement the later outbox/catch-up proposals.

Retain the **single-instance deployment restriction**: connection membership, room gates and revocation observations remain process-local. A backplane alone would not coordinate authorization correctly. Report still closes the selected room, and that product-policy choice remains unresolved; no related behavior was changed. The historical Android ANR/native instability is not resolved by compilation.

Ready for code review and a separately approved guarded loopback Auth/Firestore Emulator HTTP-to-WebSocket verification milestone, before controlled real-account/live rollout. That next step should verify actual DI/middleware, Firestore commit/role, REST-originated delivery to two subscribed clients, Closed/Unmatch/Report and lookup-failure races, and latency under the new budget. Android QA remains separate and must not be assumed successful. No such integration, deployment or next phase was started here.
