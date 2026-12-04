# Phase 2D.5 — Offline Random Match / Ready integration

Implemented and tested offline, **unmounted**. No App.jsx, navigation activation,
QA flag, Backend, native setting, dependency, animal master or product screen was
changed. No emulator, live Firebase, account, HTTP server or real SignalR service
was used. Existing modified/untracked work was preserved.

## Authoritative backend inspection

Read the current FirebaseRandomMatchController, FirebaseMatchReservationsController,
FirebaseRandomMatchQueueService, FirebaseMatchReservationService and matching
integration tests including MatchingConcurrencyTests and AuthEligibilityTests.
Controllers/services are under `Backend/WebChatEIU/Controllers` and `Services`;
tests are under `Backend/WebChatEIU.IntegrationTests/Matching`. No backend test
result is claimed freshly executed in this frontend-only phase.

All production matching endpoints use the existing FirebaseUser JWT policy and
derive the caller from verified claims, never a client-supplied UID. The current
client contracts use default ASP.NET Core camelCase JSON:

| Method/path (including `/api`) | Request | Actual successful response |
| --- | --- | --- |
| POST `/api/firebase-random-match/find` | No body | `{status:"Waiting"|"Reserved"|"NotSearching",reservationId:string|null}` |
| POST `/api/firebase-random-match/heartbeat` | No body | Same queue response |
| POST `/api/firebase-random-match/cancel` | No body, **no reservationId parameter** | `{status:"Cancelled"|"Expired"|"NotSearching"|"Matched"}` |
| POST `/api/firebase-match-reservations/{reservationId}/ready` | No body | `{status:"Waiting"|"Matched"|"Expired",roomId:string|null}` |

Find joins/reuses the queue and may reserve a candidate. Heartbeat calls
FindMatchAsync with joinIfNeeded false: it refreshes an existing queue entry and
can acquire a reservation, but does not join a missing queue. It is **not** a
read-only reservation status request. Waiting presence timeout is 60 seconds.
Reserved queue heartbeat updates LastSeenAt/UpdatedAt, not ReadyExpiresAt.

Reservation creation stores a server timestamp ReadyExpiresAt = now + 30 seconds.
Neither Find/Heartbeat nor Ready exposes that deadline or participant-ready flags.
There is **no reservation GET/status, scoped cancellation or rejection endpoint**.
Development test-create is intentionally excluded from the client capability.

Ready checks participants and current eligibility, then applies the Firestore
transaction. First Ready sets only that participant's boolean and returns Waiting.
Repeated Ready is idempotent for the **same participant/reservation**: it does not
extend the deadline; an already-Matched reservation returns the same RoomId.
Both Ready before expiry creates exactly one persistent Active anonymous room,
records match history, releases owned sessions and deletes reservation-owned queue
entries atomically. User1 is Anonymous Fox; User2 is Anonymous Panda. No temporary
chat or continuation-decision period is introduced. Repeat-pair protection stays
on the server; no client-side substitute or new algorithm was added.

Ready can itself return Expired when it transitions a still-PendingReady expired
reservation. If a worker/other operation already transitioned it, Ready instead
throws the generic conflict. Participant/user failures may also be conflicts.
Controllers return 400 for invalid arguments, 403 for nonparticipant Ready, 409 for
missing/unavailable reservations/business conflicts, plus existing middleware
401/403/503 behavior. Server error text is never parsed to guess a terminal cause.

Queue cancellation handles Waiting and Reserved entries transactionally. It can
cancel/expire the current reservation, release owned sessions, and may return the
other ready participant to Waiting. Expiry can also requeue a ready participant.
An already-Matched queue can return Matched, but successful Ready usually deletes
the queue, so concurrent cancellation can instead return NotSearching. These
responses do not expose a roomId or identify who cancelled/rejected.

## Private session boundary

The existing private port now shares its bounded transport implementation across
two separate allowlists. `authorizedRequest` remains Chat GET-only.
`authorizedMatchingRequest` accepts only the four exact matching POST surfaces;
it forwards no caller body, UID, arbitrary URL or headers. Existing POST Chat
sending and test-create remain forbidden. No credential capability was added to
public session objects, React Context, navigation params or matching state.

`sessionAdapter` adds an optional trusted installPrivateMatchingPort callback.
The existing Chat composition forwards this private installation seam only.
`createSessionMatchingIntegration` reuses that **one session and one Chat store**;
it does not instantiate another authentication owner alongside them. Credentials,
lease generations, renewal, storage serialization, timeout and abort behavior
remain owned by the existing adapter. Near-expiry matching and Chat requests share
its single-flight renewal and /me validation.

Matching POSTs are **never automatically replayed**, including after a 401. Token
renewal may run before dispatch. Unknown mutation outcomes remain uncertain;
there is no invented exactly-once transport guarantee. Chat's existing bounded
GET 401 retry is preserved and its existing regression cases still pass.

## Coordinator state and operations

`createMatchingApi` provides find, heartbeat, cancel and ready through an injected
private authorized-request port. It validates exact supported status/ID pairs and
normalizes errors without returning server exception text.

`createMatchingCoordinator` keeps one active attempt per trusted eligible session:

- idle -> explicit start -> searching (server Waiting) or reserved (server Reserved).
- reserved -> explicit Ready consent -> waiting (server Waiting).
- Same consented reservation Ready can be repeated to observe waiting/Matched or
  recover an uncertain Ready response. No Ready call is made merely to inspect a
  reservation before consent.
- Matched + roomId -> resolving -> authorized GET room -> matched only if its exact
  ID, Active state and User1/User2 role validate. No local room is created.
- Explicit server Expired -> expired. Cancelled response -> cancelled. Generic
  conflict/network failure/ambiguous result -> uncertain, not fabricated expiry or
  partner rejection. Confirmed unauthorized/session loss fails closed.
- NotSearching with no known reservation and no ambiguous write returns to idle,
  permitting a fresh **explicit** start without automatically rejoining.

Methods include start, observe, ready(reservationId), cancel, retry, requestExit,
setForeground, completeHandoff, getSnapshot, subscribe, invalidate and dispose.
setSession is supplied by the trusted integration's subscription, not route data.
`attemptId` is only a local generation fence, never a server reservation identifier
or authorization grant. The actual reservationId is retained and never replaced
by a newer candidate under the same attempt. State contains no raw credentials,
Firebase UID, inferred identity, generated deadline or compatibility score.

Start, Ready and observation are single-flight. In-flight installation precedes
observer notification so reentrant subscribers cannot start a second request.
Cancellation waits behind in-flight writes rather than racing an unscoped cancel
against an earlier Find. A queued old-account cancel cannot target the next account.
Ready winning that race preserves its confirmed room; it is never Unmatched by a
frontend cancellation callback.

After known Ready consent, a cancel result Matched/NotSearching may recover the
same reservation's Matched room through idempotent Ready. Without that consent,
Ready is not used as a disguised read: the missing room remains unresolved.
Generic 409 after partner cancellation/rejection stays uncertain because the API
does not identify the cause. A known reservation never gets silently replaced.

## Heartbeat, lifecycle and error bounds

Searching uses one timer for the queue heartbeat. Waiting after acknowledged Ready
uses same-reservation Ready re-submission, because no read-only status API exists.
Reserved-before-consent has no automatic Ready polling. Default cadence is five
seconds, with at most 12 observations per budget. This is a **client load budget**,
not a backend expiry clock; exhaustion becomes uncertain/observation_limit. Retry
is explicit and starts a fresh bounded observation budget, never a hidden loop.

setForeground(false) pauses timers without cancelling the reservation; true can
resume existing eligible work. The future app lifecycle owner must forward these
events; no new native AppState/root wiring was activated. UI unmount detaches UI
listeners but does not cancel a valid reservation. The integration owner still
owns the attempt and must dispose on ownership termination. Logout/account switch
synchronously advance generations, abort local requests and remove timers/data.
Late results cannot update another attempt/account. A new process has no stored
reservation or claimed restoration; storage remains refresh-token-only.

Timeout/abort cannot prove a backend transaction stopped: these controllers do not
provide a correlated cancellation protocol. A cancellation after an unknown
mutation outcome therefore retains write_outcome_unknown and blocks unsafe fresh
starts instead of claiming that all server work stopped. Explicit heartbeat/Ready
recovery is possible only where the actual contract supplies evidence. Across
devices/process death, an unscoped queue cancel cannot be proven to target the
original reservation; robust recovery requires separately approved backend work.

## Presentation and authoritative Chat handoff

`MatchingExperience` is an unmounted presentation container for the unchanged
RandomMatchingScreen, ReadyConfirmationScreen and MatchSuccessScreen. It starts
nothing merely on import/mount; the owner/user must explicitly start an attempt.
It uses the existing Lavender, layout, animation and bilingual components.
Reduced Motion is forwarded. There is no precise countdown prop because no server
deadline is available. Before roles are returned, unknown artwork uses the existing
neutral fallback rather than pretending a Fox/Panda room role was assigned.
Success uses the fetched myRole and server-supported anonymous nickname.

Only a backend Matched response followed by authorized Active room resolution can
render success. Local Ready and animation completion cannot. Continue passes only
the confirmed roomId to caller-owned Chat navigation; it does not join SignalR or
create a room. Duplicate/pending Continue is guarded, rejected navigation retains
the confirmed result, and stale account/attempt/view callbacks are ignored.
completeHandoff releases only local matching presentation state, allowing explicit
new matching while existing Active rooms remain in the shared Chat store.

The caller must connect onConfirmedRoom to the existing checked Chat composition
under a separately approved mount. A room can change after a GET; Chat must still
revalidate authorization/status when opened. This is not an atomic navigation or
permanent membership grant. No production or development route was activated.
Report, Unmatch, live sending, Smart Match AI and custom avatar assignment remain
unconnected/out of scope. Existing Active rooms are not altered by cancellation.

## Remaining backend/runtime gaps

1. No reservation detail/status endpoint, authoritative deadline/ready-flags DTO,
   durable client-attempt recovery or explicit cancellation/rejection cause.
2. Cancel is user-queue-scoped rather than reservation/attempt-scoped. Retrying it
   after ambiguous writes or across devices cannot provide exactly-once ownership.
3. Ready status polling is a mutating idempotent operation after consent. A future
   read-only, membership-authorized status contract would avoid these writes.
4. Generic conflicts cannot reliably distinguish expiry, cancellation, missing
   reservation and eligibility failure. Already-Expired is not always 200 Expired.
5. Server expiry/cancellation may requeue ready participants. Stopping the local
   timer does not guarantee immediate removal from every server queue; an explicit
   queue cancel can itself have the correlation limitations above.
6. Server work may commit after logout/HTTP timeout. Local fencing prevents UI
   leakage but does not undo transactions or delete persistent rooms.
7. Existing Chat gaps (event missing roomId, incomplete replay, sending outcome,
   private-label persistence, single-instance deployment) remain unchanged.
8. Android ANR/native-runtime issue remains unresolved. No real matchmaking,
   real Firebase account eligibility, native motion, keyboard or actual Android
   navigation handoff was verified in this offline milestone.

## Fresh verification

| Selected suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| New matching adapter/coordinator/UI | 52 | 0 | 0 |
| Chat UI/isolated routes | 46 | 0 | 0 |
| Chat data/lifecycle | 115 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation | 71 | 0 | 0 |
| Shared UI/presentation | 235 | 0 | 0 |
| Developer previews | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Total** | **858** | **0** | **0** |

52 cases were added to the previous 806. Tests use real backend DTO shapes, injected
fake clocks/network/storage and the existing session adapter/Chat store; screen
tests render the existing screens with a scene/native mock, not native animation.
Coverage includes duplicate/reentrant starts, reservation identity, heartbeat,
local/partner readiness, confirmed-room authorization/role ownership, cancellation
races, ambiguous writes, generic partner rejection/expiry conflicts, logout/account
switch, background/foreground, observation budgets, stale callbacks, bilingual
state and no premature Chat connection. Existing assertions were not weakened.
Timers are empty after owner disposal; React microtasks are drained separately.

Scoped ESLint passed with zero warnings, Babel compiled 11 JS/JSX files, and offline
Android app:assembleDebug succeeded. Existing renderer/Gradle deprecation notices
remain. No emulator was queried, launched, restarted or installed to. No backend
process, Firebase Emulator, real service or credential was used by these tests.

## Exact paths

Created:

- `Mobile/src/features/matching/data/matchingApi.js`
- `Mobile/src/features/matching/data/matchingCoordinator.js`
- `Mobile/src/features/matching/data/sessionMatchingIntegration.js`
- `Mobile/src/features/matching/data/__tests__/jest.config.cjs`
- `Mobile/src/features/matching/data/__tests__/matching.test.js`
- `Mobile/src/features/matching/data/README.md`
- `Mobile/src/features/matching/integration/MatchingExperience.jsx`
- `Mobile/src/features/matching/integration/__tests__/matchingUI.test.jsx`

Modified:

- `Mobile/src/app/session/privateChatPorts.js`
- `Mobile/src/app/session/sessionAdapter.js`
- `Mobile/src/features/chat/data/sessionChatIntegration.js`
- `Mobile/src/shared/i18n/en.js`
- `Mobile/src/shared/i18n/vi.js`

Minimal existing-module changes add the private matching capability and two paired
localized notices; Chat GET behavior, session policy and original presentations
are preserved. App.jsx and existing QA flags remain unchanged/false. No commit,
push, reset, clean, package install, native or Backend change was made.

Recommended next milestone: review the recovery/cancellation/status gaps first,
then separately approve isolated Matching/Ready route wiring and a checked Chat
handoff using this owner. A backend proposal for authoritative reservation status,
deadline and scoped/idempotent cancellation should precede claims of robust live
recovery. Keep live Firebase, production root activation and Smart Match off.
