# Phase 2D.1 — Offline Chat read adapters

This is the historical Phase 2D.1 record. The subsequent, still-unmounted
session-owned HTTP/SignalR composition and its fresh verification are documented
in [SESSION_CHAT_INTEGRATION.md](./SESSION_CHAT_INTEGRATION.md).

Unmounted, read-only preparation. No startup imports, network defaults, UI changes,
session activation, Keychain access, SignalR connections, send operation or writes.
All fixtures are synthetic. Existing source/work was preserved.

## Authoritative contracts inspected

Backend sources (repository-relative):

- `Backend/WebChatEIU/Controllers/FirebaseChatRoomsController.cs`: `ListRooms`,
  `GetRoomById`; both protected by the existing `FirebaseUser` policy.
- `Backend/WebChatEIU/Services/FirebaseChatRoomService.cs`: `ListForMemberAsync`
  queries either participant role, orders `CreatedAt` descending then document ID
  descending, takes pageSize + 1, returns an opaque base64url position cursor.
  Missing historical UpdatedAt falls back to CreatedAt on the server.
- `Backend/WebChatEIU/Controllers/FirebaseChatMessagesController.cs`: `GetMessages`;
  existing Firebase policy, profile eligibility and room membership checks.
- `Backend/WebChatEIU/Services/FirebaseChatMessageService.cs`: `GetMessagesAsync`
  checks membership, orders CreatedAt descending, uses the cursor message document
  snapshot, takes pageSize + 1. Closed history is readable for current members.
- `Backend/WebChatEIU/Program.cs`: default ASP.NET Core controller JSON conventions
  and existing Firebase bearer account/session validation. No backend changes made.

All paths below include the server `/api` prefix. The private port receives paths
**relative to that prefix**, matching the existing session transport convention.

| Request                                                           | Actual response                                                                                                               |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| GET `/api/firebase-chat-rooms?pageSize=20&cursor=...`             | `{rooms:[{roomId,status,createdAt,lastActivityAt,myRole,partnerNickname}],nextCursor}`                                        |
| GET `/api/firebase-chat-rooms/{roomId}`                           | `{roomId,status,matchMode,purpose,affinityScore,isRevealed,myRole,myNickname,partnerNickname,temporaryEndsAt,decisionEndsAt}` |
| GET `/api/firebase-chat-messages/{roomId}?pageSize=20&cursor=...` | `{messages:[{messageId,senderRole,content,createdAt}],nextCursor,hasMore}`                                                    |

camelCase follows the current default web JSON serializer. Page size is 1–50.
No status/filter query parameter exists. Room cursor is opaque; message cursor is
a real message ID, not an offset. A deleted message cursor currently returns 400;
the adapter keeps loaded messages and reports invalid_request, never fabricates a
replacement position. Room pagination does not require the cursor room to exist.

## API and state ownership

`createChatApi({authorizedRequest})` validates and allowlists response data. The
private injected port has this contract:

```js
// ONLY at a future trusted session-owned composition boundary:
// authorizedRequest({method: 'GET', path: '/firebase-chat-rooms?...', signal})
//   => Promise<{status: number, body: parsedJsonOrNull}>
const api = createChatApi({ authorizedRequest });
const store = createChatStore({ api, pageSize: 20 });
```

There is intentionally no default implementation. The future port must privately
obtain current credentials, use existing single-flight renewal and generation
guards, honor cancellation, check the initiating session generation before/after
I/O and retry, and return HTTP status without exposing raw errors. It must never
read a token or accountKey from route params/public Context. Do not bind the old
custom-JWT `services/api.js` helper. `firebaseChatApi.js` has a raw-token interface
and is left unchanged; `chatService.js` has legacy UID-query SignalR setup.
`firebaseSignalR.js` is a later integration candidate, not invoked here.

The store is NOT an authentication authority. At future composition, forward the
existing verified adapter's trusted `{status,accountKey}` snapshots to `setSession`
and wire `onAccountInvalidated` **synchronously** to `invalidateAccount` before
credential cleanup completes. Same-account reauthentication also requires this
invalidation hook. A current opaque accountKey alone proves no eligibility.
Do not wire these APIs to arbitrary UI/route data. On unmount, unsubscribe session
listeners and call `dispose`. No provider or adapter was changed in this phase.

Store methods:

- `loadRooms`, `loadNextRooms`, `setFilter('All'|'Active'|'Closed')`.
- `loadRoom(roomId)`; `loadMessages(roomId, {older})`.
- `loadClosedHistory(roomId, {older})`: freshly checks detail status is Closed;
  an Active room is never relabeled Closed. Each message page rechecks detail,
  then uses the server's message authorization. No write API exists even for Active
  rooms; future sending requires a separate authorization-aware integration.
- `setPrivateLabel(roomId, label)` accepts caller-owned text only. No numbering,
  identity changes or persistence; labels remain scoped to account + real roomId.
- `getSnapshot`, `subscribe`, `invalidateAccount`, `dispose`.

Snapshots are detached immutable copies with `list.rooms`, `list.nextCursor`,
`list.loaded/loading/error`, `rooms[roomId].room`,
`transcripts[roomId].messages/nextCursor/loaded/loading/error`, and
`privateLabelsByRoomId`. Subscribe callbacks signal changes; getSnapshot creates
a fresh copy, so do not pass it directly to useSyncExternalStore without a stable
snapshot wrapper. No React hook or production mount is supplied here.
Operations resolve `{accepted:true}` or `{accepted:false}` for obsolete work;
current errors reject with a sanitized `ChatDataError.code`, never server text.

## Pagination and presentation

- One explicit request per call; initial refresh supersedes earlier list work.
  Concurrent next-page calls share a promise. Null cursor stops I/O. Repeated
  identical next cursor is rejected before modifying loaded data.
- Pages merge by roomId/messageId, never animal, label, array position or UID.
  Server room ordering is retained. Messages are reversed/merged into chronological
  transcript order; no timestamp is created when absent. Equal/missing timestamp
  order follows page encounter order, not fabricated precision or IDs.
- Active/Closed filters apply to **loaded** rooms; they do not claim a complete
  account-wide filtered result. Filter changes abort pending list work and reject
  its eventual result even if the port ignores AbortSignal. Loaded pages/cursor
  remain available. No uncontrolled filtering/autofetch loop is implemented.
- Page failure retains prior data and cursor. Explicitly retry the same next/older
  method; no automatic retry loop. In a future UI binding, map an initial error
  (`!loaded`) to full-screen feedback and let page callback rejection use the
  existing inline pagination retry presentation, retaining visible rows.
- Existing ChatRoomList owns its local filter. Do not install a second competing
  filter in navigation; a future binding must coordinate any requested filter
  invalidation. A filtered empty page with a remaining cursor may need a bounded,
  user-triggered continuation treatment. No screen was changed to imply all pages
  were fetched, and no large Load More button was added.
- Room details/history are independently keyed by roomId. Per-room operation
  ordering prevents slower history detail metadata overwriting newer detail state.
- Ownership helper and existing ChatMessage use only valid
  `message.senderRole === room.myRole` (User1/User2). Chat text is unchanged,
  including Vietnamese; localization remains a UI responsibility.
- Only exact current anonymous Fox/Panda nicknames pass the data allowlist.
  Imported/unknown nicknames degrade to the existing neutral anonymous fallback.
  No real identity, reveal permission, affinity, timers, online state, unread
  counts, message previews, receipts or fabricated activity are supplied.

## Fail-closed cleanup

401 clears all account data/labels and suspends requests until the real owner
revalidates. List 403 does the same without inferring verification. Room-specific
403/404 evicts only that room's details/messages/list entry/label and cancels
in-flight detail, history and list requests that could resurrect it. Other rooms
remain. Network/5xx errors retain recoverable data. 400, malformed response and
unknown failures have safe categories; no credentials are deleted by this layer.

Logout, account switch, any non-authenticated session snapshot, synchronous account
invalidation and disposal advance the local generation, abort in-flight work and
drop every owned cache/label. Late success/failure cannot restore previous-account
data or clear a newer account. An operation invalidated before transport dispatch
does not initiate I/O. There is no disk cache, logger, timer or background fetch.
The trusted owner must actually forward invalidation; this is an unmounted contract,
not a claim that production lifecycle integration is already active.

## Remaining backend and activation boundaries

- List/detail DTOs differ: detail lacks creation/activity timestamps and includes
  future/reserved fields. Only real optional timestamps are retained; reserved
  fields do not grant reveal/media/call permissions. Private labels have no server
  storage contract. No renaming API, generated ordinal or persistence is invented.
- Message cursor validity depends on the referenced message still existing. The
  query has no separately encoded timestamp/ID cursor. Concurrent writes/deletes
  across pages are not a snapshot; client dedup cannot guarantee recovery of
  server-side pagination gaps. No backend/schema change is made here.
- Detail lookup, message lookup and its controller role lookup are separate reads;
  they are not an atomic room snapshot. Account/membership can change after any
  HTTP response. Sending/live receiving must still be authorized by the server.
- Detail/message Firestore failures do not all have listing's explicit 503 mapping;
  generic 5xx remain service_unavailable. Generic 403 never becomes verification
  required. The existing session contract's ambiguous returning-unverified flow
  remains separate and unresolved.
- Historical statuses are preserved; only Active/Closed fit current product room
  navigation. No migration or automatic timer-driven closure is implemented.
- No runtime/live-Firebase authentication or HTTP authorization claim is made by
  these fake-port tests. Android window-focus/native-runtime investigation remains
  unresolved; no emulator was started, restarted, installed to or launched.
- Existing single-instance SignalR deployment restriction remains unchanged.

Recommended next Phase 2D.2: separately approve a session-owned authorized HTTP
port and SignalR lifecycle integration, using private current-generation token
renewal, authorized room joins, sender-role events, stable message dedup against
REST, bounded reconnect/history reconciliation, multi-room subscriptions and
synchronous logout/account-switch teardown. Preserve server revalidation and
expiration behavior. Do not implement delivery receipts, reveal, Report/Unmatch
changes or UI successes based only on transport connection. Complete offline race
tests first, then a separately authorized guarded runtime verification. Nothing
in this milestone activates that next phase.

## Fresh verification

Results are recorded after this milestone's final source checks:

| Suite                                        | Passed | Failed | Skipped |
| -------------------------------------------- | -----: | -----: | ------: |
| New Chat API/store                           |     62 |      0 |       0 |
| Existing session                             |    211 |      0 |       0 |
| Existing navigation                          |     71 |      0 |       0 |
| Existing shared UI/chat/screens/preview gate |    235 |      0 |       0 |
| Existing developer preview                   |    103 |      0 |       0 |
| Existing localization                        |     25 |      0 |       0 |
| Total selected offline tests                 |    707 |      0 |       0 |

Scoped ESLint and Babel compilation cover the new JS files; Android debug build
`app:assembleDebug --offline --console=plain` succeeded (no emulator launch).
Gradle reported existing deprecation notices. Existing tests were not changed.
All verification is offline; no Backend/Firebase service was started or contacted.

Created paths (only this milestone): `chatApi.js`, `chatStore.js`, this `README.md`,
`__tests__/chatApi.test.js`, `__tests__/chatStore.test.js`,
`__tests__/fixtures.js`, `__tests__/jest.config.cjs`, all within this directory.
