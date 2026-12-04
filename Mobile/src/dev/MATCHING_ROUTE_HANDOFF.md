# Phase 2D.6 — Matching navigation and authorized Chat handoff

**New route integration implemented**, not a repeat of Phase 2D.5 verification.
The existing matching adapter/coordinator, MatchingExperience, Chat containers,
session adapter and production App.jsx were not rewritten or modified.
Everything remains isolated, offline and disabled by default.

## Explicit opt-in and unchanged architecture

The existing `IsolatedChatNavigationQA` now accepts `matchingEnabled=false` in
addition to `enabled=false`. An actual development owner must explicitly supply
both true; release returns null before creating any ports/providers. No App.jsx
import/mount or existing QA flag was changed. This milestone did not activate the
QA root, production navigation, live Firebase or real SignalR on Android.

The same hierarchy is reused: one VerifiedSessionProvider, one ChatUIProvider,
one session-owned Matching+Chat integration, one Chat store/connection manager,
one NavigationContainer and the existing Root/Authenticated/Tabs navigators.
There is no second navigator, authentication owner, matching store or Chat provider.

DevelopmentChatRoutes retains its original four Chat overrides. The three matching
overrides require the additional matching opt-in; unrelated routes cannot be
replaced. Root RouteScreen still enforces existing session and parameter contracts.
Its legacy matching removal handler is disabled only for an explicitly supplied
development override, whose coordinator-aware guard owns the same removal intent.
Default and release behavior retain the original legacy guard.

## Routes actually wired

| Route | Entry/transition and parameters |
| --- | --- |
| Home | Existing onRandomMatch navigates to existing RandomMatching through checked navigation; Smart Match stays unconnected |
| RandomMatching | Focused route entry explicitly starts the existing coordinator once; backend Waiting renders the original Searching screen |
| ReadyConfirmation | A known reservation replaces RandomMatching with `{reservationId}`; waiting/polls preserve exactly that ID |
| MatchSuccess | Only verified coordinator Matched replaces Ready with `{roomId}` after the existing authorized Active-room lookup |
| AnonymousChat | Continue freshly rechecks that exact room via the existing Chat API, consumes the completed local result and resets to Chats + `{roomId}` |

The existing route registry, 26-screen inventory, routeIdentity/getId and route
parameter contracts are unchanged. No raw result, token, participant UID, role
object or permission flag enters navigation params. reservationId is never used
as a roomId. The original Searching/Ready/Success presentation and animations are
rendered by the existing MatchingExperience; no screen or artwork was redesigned.

The matching route subscribes to the existing coordinator, rather than deriving
navigation from animation, timers, local Ready selection or fixture-control state.
Internal replace actions are admitted only when their exact reservation/room
target agrees with current coordinator evidence. They do not invoke cancellation.
Repeated publications cannot create duplicate replacements.

## Cancellation, Back and races

User Back during Searching/pending Find/Ready uses the coordinator's requestExit.
It waits for pending writes and the real queue-cancel contract; a confirmed terminal
result can remove the route. Ambiguous writes/cancellation stay on the matching
route with recoverable feedback. A page change is not silently treated as Unmatch.

Explicit Cancel producing Cancelled returns to the prior screen. Expired remains
an accurate Ready/expired presentation instead of fabricating success. Ready winning
a pending Cancel/Back race goes to MatchSuccess; it never cancels or closes the
already-created persistent room. The route guards admit this internal transition
even while an old exit request is settling.

Back on MatchSuccess follows the authorized handoff, so the user cannot return to
a completed Ready reservation. If the room has closed/become inaccessible, Back
may dismiss only the completed **local** result and return to the prior screen;
it does not open an unauthorized Active Chat, Unmatch, delete or alter the room.
Continue itself retains Success/feedback when fresh room verification fails.

## Verified handoff and ownership

The Phase 2D.5 coordinator already requires backend Matched + roomId and an
authorized Active-room resolution before reporting matched. Phase 2D.6 adds a
fresh `store.loadRoom(roomId)` at the actual navigation handoff. It requires exact
ID, Active status and valid role via the existing roomScope contract.

An account/attempt/focus lease is checked after that request. A pending handoff
promise is shared, and only one tightly scoped reset is allowed. The reset anchors
the Chats tab and opens AnonymousChat with the verified roomId, removing stale
matching pages from Back history. It consumes only local matching state; the
existing Chat store owns the room and the existing manager owns any subsequent
JoinRoom. Joining a socket never creates a room.

Chat then performs its existing room/message authorization checks and uses the
server-returned myRole/partnerNickname. Fox/Panda roles, bilingual UI, multiple
existing rooms and the Lavender presentation remain unchanged. Reset can remount
navigation pages; draft persistence remains the existing component-lifetime
contract, not a new cross-process or cross-reset persistence guarantee.

Logout/account switching synchronously invalidate the existing integration and
remove protected routes. Late Ready replies and stale Success callbacks cannot
open the previous account's room. Every route action checks current session scope,
attempt and focus/mount lifetime where needed. Matching and Chat reuse the one
underlying session and private authorized-request ports; no credentials are
exposed to navigation or public screen state.

## Offline ports and fixture controls

The existing `chatRouteQAPorts` factory gained a `withMatching=false` option. In
matching mode it constructs the existing createSessionMatchingIntegration rather
than a second Chat/session owner. Default Chat-only mode remains intact.

All HTTP, refresh-token storage and Hub operations are in-memory fixtures. Unknown
operations fail closed without a global fetch/native-credentials fallback. The
fixture models the actual empty POST Find/Heartbeat/Ready/Cancel envelopes and
authorized GET room/message responses. It is not a production backend or a full
Firestore transaction emulator.

The external QA rail's **Confirm synthetic partner** control manipulates only the
fake server's partner readiness. It does not publish a client Matched state or
navigate directly: the client still observes the existing Ready response and
authorized room GET. There is no fake production partner API/event. Test-only
controls also exercise expiry, rejection and denied/Closed room reads. No sending,
Report or Unmatch operation is accepted by this composition.

## Preserved limitations and blockers

- No authoritative Ready deadline is exposed, so no precise countdown is supplied.
- No reservation-status GET exists. Only the existing same-reservation idempotent
  Ready observation after consent is used; this phase adds no new poll protocol.
- Cancellation remains user-queue-scoped, not reservation-scoped. Ambiguous write
  outcomes cannot be declared safely cancelled or expired and remain uncertain.
- Generic conflicts still cannot identify partner rejection versus all expiry,
  eligibility or missing-reservation cases. Process death does not restore a
  client reservation automatically.
- Chat ReceiveMessage still lacks roomId; the existing authorized REST
  reconciliation is reused, with no guaranteed complete missed-message replay.
- Real sending still requires acknowledgement/idempotency review. Private labels
  are not persisted. Backend single-instance SignalR restriction remains.
- HTTP authorization and navigation are separate operations; access can change
  after any successful GET. Existing server enforcement and Chat revalidation
  remain mandatory. No permanent room access grant is inferred from Success.
- Android window-focus/native-runtime instability remains unresolved. Actual
  native navigation, hardware Back, restoration, animation smoothness and live
  Firebase/SignalR matchmaking are not claimed verified by offline tests.

## Fresh verification

| Selected suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Matching API/coordinator/UI + new route flow | 74 | 0 | 0 |
| Chat UI/isolated Chat routes | 46 | 0 | 0 |
| Chat data/HTTP/SignalR lifecycle | 115 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation contracts | 71 | 0 | 0 |
| Shared UI/presentation | 235 | 0 | 0 |
| Developer previews | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Total** | **880** | **0** | **0** |

**22 new Phase 2D.6 cases**, executed in matchingRoutes.test.jsx, cover:

1. Home/Random route entry and Searching.
2. Actual Searching -> Ready replacement with reservationId/no countdown.
3. Same-reservation local Ready/Waiting without success.
4. Backend Matched plus authorized room resolution -> actual Success route.
5. Fresh Active-room verification, correct roomId reset and duplicate prevention.
6. Room authorization denial blocks Success/Chat.
7. Room closure after Success blocks Active Chat handoff.
8. Explicit cancellation preserves existing rooms and does not Unmatch.
9. Hardware-Back intent cancels Ready before removing it.
10. Ambiguous cancellation retains the matching route.
11. Logout invalidates Waiting and old controls.
12. Account switch during pending Ready rejects the old result.
13. Old Success callback cannot open the previous account's room.
14. Language changes preserve the reservation and attempt.
15. Partner rejection/conflict cannot fabricate success.
16. Matching stays separately disabled in Chat-only QA.
17. Release rejects the opt-in before port creation.
18. Complete opted-in flow does not use global network fetch.
19. Back during pending Find waits, then cancels safely.
20. Ready winning queued Back/Cancel preserves the created room.
21. Back can dismiss an inaccessible completed result without mutation.
22. Actual backend Expired remains an expired Ready view, never Success.

Tests run real app providers, navigators, containers, matching coordinator and
session-owned transports, using deterministic native stack/tab/remove-guard mocks
and fake I/O. The mock navigation helper exercises replace/reset/Back intent; it
is not the native React Navigation implementation or an Android runtime test.
The scene is mocked in route tests; existing presentation/motion tests remain
intact and were rerun. All application timers are empty after owner disposal.
Existing tests were not weakened or edited.

Scoped ESLint passed with zero warnings; Babel compiled seven JS/JSX files.
`app:assembleDebug --offline --console=plain` succeeded. Existing Gradle/renderer
deprecation notices remain. No APK installation, emulator launch/restart, native
configuration change, live service or production credential access occurred.

## Exact files changed

Modified:

- `Mobile/src/app/navigation/DevelopmentChatRoutes.jsx`
- `Mobile/src/app/navigation/RouteScreen.jsx`
- `Mobile/src/dev/IsolatedChatNavigationQA.jsx`
- `Mobile/src/dev/chatRouteQAPorts.js`

Created:

- `Mobile/src/dev/matchingRouteComponents.jsx`
- `Mobile/src/dev/__tests__/matchingNavigationMock.js`
- `Mobile/src/features/matching/integration/__tests__/matchingRoutes.test.jsx`
- `Mobile/src/dev/MATCHING_ROUTE_HANDOFF.md`

Pre-phase source hashes confirm no other existing source files changed. The
Phase 2D.5 adapter/coordinator and all Backend/native/App.jsx/dependency/artwork
files are intact. Existing ENABLE_NAVIGATION_QA and ENABLE_SESSION_INTEGRATION_QA
remain false; QA enabled and matchingEnabled both default false.

Phase 2D.6 is ready for owner review as an implemented, tested offline navigation
milestone. Further work requires separate approval. Live activation remains
blocked by the runtime and recovery-contract limitations above. No commit, push,
dependency install, reset, clean or subsequent feature phase was performed.
