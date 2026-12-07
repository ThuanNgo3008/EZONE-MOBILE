# Phase 2D.2 — Session-owned Chat HTTP and SignalR lifecycle

Implemented and tested offline. **Unmounted**: no App/provider/navigation/QA-flag
changes, no native configuration or dependency changes, no real credentials,
Firebase, backend process, live SignalR connection, emulator launch or installation.
The known Android window-focus/native-runtime blocker remains unresolved.

## Verified server contracts

Read the current controllers, `Hubs/FirebaseChatHub.cs`,
`Hubs/FirebaseChatConnections.cs`, `Services/FirebaseChatMessageService.cs`,
`Services/FirebaseBearerSession.cs`, Program registrations and existing
`IntegrationTests/SignalRSecurity/SignalRScenario.cs` / `SignalRTransportTests.cs`.
All Backend paths are under `Backend/WebChatEIU/` except the tests under
`Backend/WebChatEIU.IntegrationTests/`. They were not modified or executed.

HTTP uses the existing `FirebaseUser` JWT policy, central account/revocation check,
profile eligibility and room membership checks. The existing read DTOs are in the
Phase 2D.1 README. This phase continues to use:

- GET `/api/firebase-chat-rooms?pageSize=...&cursor=...` -> `{rooms,nextCursor}`.
- GET `/api/firebase-chat-rooms/{roomId}` -> selected room detail/myRole.
- GET `/api/firebase-chat-messages/{roomId}?pageSize=...&cursor=...` ->
  `{messages:[{messageId,senderRole,content,createdAt}],nextCursor,hasMore}`.

SignalR is at `/firebaseChatHub`, **outside** `/api`:

| Direction | Exact contract |
| --- | --- |
| Invoke | `JoinRoom(roomId: string)` -> Task completion, no result DTO |
| Invoke | `LeaveRoom(roomId: string)` -> Task completion; removes only that connection's room subscription, not Unmatch |
| Invoke | `SendMessage(roomId: string, content: string)` -> Task completion, no message-ID acknowledgement |
| Invoke | `Ping()` -> `"pong"` (not used by the new manager) |
| Server event | `JoinedRoom(roomId: string)` |
| Server event | `ReceiveMessage({messageId,senderRole,content,createdAt})` — **no roomId** |

ASP.NET Core's current JSON protocol supplies camelCase properties. Join requires
current account/profile eligibility, room availability and membership. New product
live subscriptions are restricted locally to Active rooms; Closed uses REST
history only. Historical Temporary/AwaitingDecision compatibility on the server
is not promoted into new mobile flows.

Send persists through the Firestore transaction before broadcasting. Current
broadcasting revalidates recipients and uses process-local subscription tracking,
not simply stale SignalR group membership. Persistence can succeed while delivery
is suppressed/fails. The REST POST `/api/firebase-chat-messages` with
`{roomId,content}` returns the persisted message DTO but its controller does not
broadcast through the Hub. Neither send path is executed by this milestone.
`prepareChatSend(room,content)` only describes the existing Hub method/arguments;
it is not an authorization grant, network call, message acknowledgement or delivery
receipt. Future UI wiring must separately approve sending and handle ambiguous
persisted-but-not-delivered outcomes without unsafe automatic retries.

There is no server room-closed, membership-revoked or replay event, and no current
server producer for `PartnerDisconnected`. None was invented. Transport loss does
not change persistent room status. Server JWT validation and
`CloseOnAuthenticationExpiration` remain unchanged. The existing query-token
extraction is limited to the Hub route.

## Private session capability

`sessionAdapter.js` accepts an optional trusted `installPrivateChatPorts` callback.
It receives capabilities via composition only; the public adapter object and
VerifiedSessionProvider/Context snapshots gain no token or HTTP methods.
`privateChatPorts.js` has no default fetch/configuration/native imports.

Each HTTP operation captures the existing adapter's identity/storage generation,
account scope and principal. It checks the lease before/after every await and
retry. Tokens stay in closures. Paths are restricted to the three read Chat
surfaces, relative to the configured `/api` base; arbitrary URLs and writes are
rejected. Caller cancellation links to the existing bounded request controller.

Tokens within 30 seconds of expiry use the adapter's existing single-flight
refresh, secure persistence and `/firebase-session/me` validation. Concurrent
401 responses share refresh; a late rejection of an already-replaced token does
not trigger another renewal. One HTTP 401 retry is allowed, never an unlimited
loop. A captured SignalR token factory remains bound to the original generation
across reconnect and cannot provide a later account's credentials.

HTTP 401/403/404/5xx statuses survive empty/non-JSON error bodies. Network failure,
timeout, malformed success and session unavailability have sanitized categories.
Refresh/eligibility failure revokes access under the existing session model but
does not automatically delete recoverable credentials. No generic 403 is inferred
to mean email verification. No raw provider/server exception enters public state.

## Unmounted composition and ownership

`createSessionChatIntegration({sessionOptions,hubUrl,createConnection?,connectionOptions?})`
creates **one existing Firebase session adapter**, one existing Chat store and one
manager, all inert. Nothing reads credentials, calls a service, connects or starts
a timer merely on import/creation. Session operations and connection.start are
explicit. No mocked authenticated principal or competing session model exists.

The composition supplies private HTTP capabilities to createChatApi and forwards
trusted session snapshots to the store/manager. Synchronous account invalidation
clears the store and fences/detaches the connection before credential cleanup.
Pending authenticated notifications cannot reopen a suspended Chat scope. A final
Chat 401/list 403 also immediately suspends the manager without inventing a new
session classification or deleting credentials. Resumption requires fresh settled
verified session evidence and explicit connection startup.

The returned `{session,store,connection,dispose}` contains no raw tokens. Configure
these dependencies only at a trusted application owner, never via route params.
Do not create a second session adapter beside VerifiedSessionProvider. Future
native mounting must reuse the one credential manager/serialized Keychain queue
and supply this exact session instance through the provider's existing factory
seam, or minimally extend that native composition under separate approval. The
native factory/provider/root were not changed here.

## Connection and room lifecycle

- Real client factory uses the installed `@microsoft/signalr`, explicit Hub URL,
  private accessTokenFactory, logging disabled, and automatic reconnect delays
  `[0,2000,10000]`. It imports no production URL. The existing service helper is
  unchanged because it hardcodes configuration and uses its own default policy.
- Only an eligible authenticated scope permits `start`. Start is single-flight.
  If SignalR exhausts its short retry policy, the manager resumes only while an
  authorized room is actively watched and the app is foregrounded. It uses one
  retry timer with delays `1, 2, 4, 8, 16, 30` seconds, capped at 30 seconds.
  Backgrounding, releasing the last active room, logout/account switch, or an
  authorization denial prevents further automatic attempts. No rapid retry loop
  competes with SignalR.
- Public transport states: disconnected, connecting, connected, reconnecting,
  failed. Errors are safe categories. No connection state implies room closure.
- `watchRoom(roomId)` returns `{ready,release}`. Multiple watchers share one join;
  multiple distinct rooms remain independent. Last release calls only LeaveRoom,
  ordered behind any pending join. It preserves room/history cache and invokes
  no Unmatch, Report or room-management API. Unknown JoinedRoom notices never
  grant access. Reconnect explicitly rejoins interested authorized Active rooms;
  event handlers are registered once per physical connection.
- Hub failures have no structured status. Join failures consult the actual REST
  room contract once rather than treating exception text as authorization.
  Confirmed 403/404 evicts only that room's cached data, leaves its subscription
  and blocks automatic rejoin. Closed is not joined; an observed closure leaves
  that room only. Other authorized rooms remain usable. Explicit retryRoom can
  recheck a blocked room using the server.
- Protected operations have bounded waits. A Hub invocation timeout retires its
  socket, preventing a late remote Join from undoing a local Leave intent.
  Cleanup detaches server-event handlers and calls stop. SignalR offers no public
  removal API for lifecycle callbacks; those callbacks are generation-guarded and
  the retired connection is released after stop. Disposal owns no polling task.
- Stop failure is reported as `cleanupError` and `{cleanupComplete:false}`;
  replacement is blocked while an old socket has unconfirmed cleanup. Explicit
  retryCleanup can retry. Logout/account switch remain locally fenced regardless
  of transport cleanup failure. A start resolving after cancellation is stopped
  again. Server-side socket termination cannot be guaranteed when stop fails.

## Safe realtime reconciliation and limitations

The manager validates required message fields and timestamp, then treats each
event only as a hint. A valid roomId may select only a room already watched by
this session; the subsequent room-scoped REST history request still performs
server authorization. Legacy events without roomId reconcile all currently
joined rooms. Event content is never directly appended. This keeps events for A
out of B and works with multiple same-animal rooms. Malformed/stale account
events are ignored. Existing ChatMessage and isOwnMessage retain
senderRole === myRole exclusively.

`store.reconcileMessages(roomId)` merges the newest REST window by authoritative
messageId without losing older loaded history or its pagination cursor. Overlap
between HTTP and event-triggered history cannot duplicate IDs. No timestamp,
receipt, preview, identity, online state or optimistic message is fabricated.
The server currently exposes newest-page pagination rather than a delta cursor;
recovery therefore reads one bounded latest page and the store adds only missing
IDs. Message documents in that page are no longer fetched again individually.
If the user had paginated into older history, those older loaded documents are
still refreshed individually after reconnect so an edit/recall event missed while
offline cannot leave stale text visible.

Reconciliation is sequential by selected room and coalesced into at most two
passes per running batch. A transient reconciliation or room-rejoin failure is
retried with the foreground capped exponential policy, at most twice per minute
after the cap; authorization/session denial follows the existing fail-closed path
and is not retried. Bursts or hints arriving during an initial room job remain
queued for a bounded subsequent pass. Reconnect performs one join/recent-window
recovery per interested room. `historyGapPossible=true` explicitly records that
it is **not** a
guaranteed replay/backfill. More than one page of missed messages can leave a gap;
the backend offers neither a replay cursor nor a snapshot across page requests.
Future UI must not present that gap as complete history. A separately approved
bounded backfill/reset workflow is required before claiming complete recovery.

No closure/membership notification exists. Silent room changes are discovered on
subsequent authorized HTTP/rejoin/reconciliation, not immediately by a nonexistent
event. The server's existing recipient/account/membership revalidation remains the
security boundary; frontend cache checks cannot eliminate HTTP time-of-check races.

## Load, cost and deployment risks

- Normal HTTP token retrieval is local; renewal plus /me occurs near expiry or on
  a 401. It reuses the existing refresh coordinator and does not perform an Auth
  lookup separately for every client token request.
- Each room join/rejoin currently uses one detail GET plus a Hub Join, then
  reconciliation's detail + messages GETs. Each HTTP/Hub operation also invokes
  existing server eligibility/membership checks. The current backend includes
  roomId on ReceiveMessage, so a normal live message hint causes the two
  authorized GETs for that room only. Legacy unscoped hints may still cause two
  GETs per joined room. Coalescing and the capped foreground recovery schedule
  bound retries, but sustained traffic can still amplify Auth/Firestore latency,
  quota and cost. Only retain rooms the UI needs; there is no periodic polling.
- Structured closure/access-loss notifications and a replay cursor/snapshot are
  still absent. Reconnect fetches the newest page per watched room and cannot
  guarantee full recovery when more messages were missed than fit on that page.
  The existing send acknowledgement/idempotency behavior remains unchanged.
- Preserve the existing **single-instance backend deployment restriction**.
  Process-local server subscriptions/revalidation cannot become distributed-safe
  merely by adding this client manager. No backplane or distributed fix was added.
- Runtime behavior, actual WebSocket transport, real Firebase sign-in/token
  renewal and Android message presentation remain unverified. The offline fake
  Hub does not prove production JWT validation or backend security (existing
  backend tests are source references only in this phase).

## Fresh verification

| Selected suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Chat API/store + new HTTP/SignalR lifecycle | 115 | 0 | 0 |
| Existing session regression | 211 | 0 | 0 |
| Existing navigation contracts | 71 | 0 | 0 |
| Existing shared UI/chat/presentation | 235 | 0 | 0 |
| Existing developer previews | 103 | 0 | 0 |
| Existing localization | 25 | 0 | 0 |
| **Total** | **760** | **0** | **0** |

53 new cases were added to the previous 707. Existing tests were not weakened or
edited. Fake network, storage and Hub transports only; tests include real session
adapter/store composition, renewal sharing, stale-account responses/events,
reconnect/rejoin, invalid events, multi-room isolation, dedup, cleanup failure,
expiration, timeout and pending Join/release races. Fake timers are empty after
test teardown.

Scoped ESLint passed with zero warnings. Babel compiled 15 JavaScript files.
`app:assembleDebug --offline --console=plain` succeeded without installing or
launching the APK. Existing Gradle and react-test-renderer deprecation notices
remain. No emulator, native setting, backend or real account was touched.

## Exact milestone paths and next approval

Modified (4):

- `Mobile/src/app/session/sessionAdapter.js`
- `Mobile/src/features/chat/data/chatApi.js`
- `Mobile/src/features/chat/data/chatStore.js`
- `Mobile/src/features/chat/data/README.md` (historical record/link and formatting)

Created (10):

- `Mobile/src/app/session/privateChatPorts.js`
- `Mobile/src/features/chat/data/chatConnectionManager.js`
- `Mobile/src/features/chat/data/sessionChatIntegration.js`
- `Mobile/src/features/chat/data/signalRConnection.js`
- `Mobile/src/features/chat/data/sendIntent.js`
- `Mobile/src/features/chat/data/__tests__/integrationFixtures.js`
- `Mobile/src/features/chat/data/__tests__/sessionChatIntegration.test.js`
- `Mobile/src/features/chat/data/__tests__/chatLifecycle.test.js`
- `Mobile/src/features/chat/data/__tests__/signalRConnection.test.js`
- `Mobile/src/features/chat/data/SESSION_CHAT_INTEGRATION.md`

Recommended Phase 2D.3: first approve the event-routing/backfill contract boundary,
then wire existing Chat list/detail/history and subscription callbacks to this
one session-owned composition in isolated tests. Preserve drafts, per-room routing,
role ownership, pagination and Closed read-only behavior. Explicitly design failure
and incomplete-history UI. Sending needs separate intent/result handling; do not
equate Hub completion with delivery. Keep the composition unmounted until Android
stability and live authentication/runtime testing receive separate approval.
Do not activate production services or proceed automatically from this milestone.
