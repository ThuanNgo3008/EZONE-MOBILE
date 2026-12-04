# Phase 2D.4 — Isolated Chat route wiring

Implemented for explicit development opt-in only. **Not mounted by App.jsx.**
Default startup, production navigation, native settings, Backend, dependencies,
approved screens/artwork and existing modified/untracked work are unchanged.

## Activation boundary and ownership

`IsolatedChatNavigationQA` defaults `enabled` to false. Both `__DEV__` and the
literal `enabled={true}` are required before any provider/fixture is created.
Release renders null even with explicit opt-in. App.jsx does not import this
component; no existing flag was enabled. This is a prepared entry point for a
future approved development mount, not instructions to change startup now.

The isolated hierarchy reuses:

```
SafeAreaProvider > LanguageProvider > VerifiedSessionProvider
  > ChatUIProvider > DevelopmentChatRoutes
    > one NavigationContainer > existing RootNavigator
```

No new navigator, Chat store, Chat business provider or authentication architecture
was introduced. DevelopmentChatRoutes is only a four-route component override
context; it owns no credentials or data. RouteScreen consults it only after its
existing route/session/parameter checks and all existing hooks. With no enabled
development boundary (including release/undefined __DEV__), it returns the
original registered presentation. It cannot replace any non-Chat route.

The existing VerifiedSessionProvider creates the existing session-owned Chat
integration through its factory seam. The same underlying Firebase session adapter
is used by provider actions, Chat HTTP and SignalR lifecycle. Its disposal facade
owns integration.dispose; it is not a second adapter or authentication model.
ChatUIProvider subscribes to that integration once. StrictMode effect replay keys
the replacement UI owner correctly and disposes the obsolete integration.

## Ports and fixture safety

The default `createChatRouteQAPorts` creates the existing integration with an
in-memory fake fetch function, memory-only credential storage and fake connection.
It never calls global fetch, native configuration, Keychain, Firebase, an emulator,
SMTP or a real HubConnection. Unknown destinations/paths and mutation operations
fail closed rather than falling back to network. The fake Hub accepts Join/Leave
only, checks its synthetic session/room identity, and refuses SendMessage.

The actual existing session adapter still follows sign-in -> eligibility ->
credential save before publishing authenticated. Fake responses are **not** proof
of live Firebase authentication/JWT validation. Fixture inputs use example.invalid
addresses and deliberately nonproduction token strings, all private to fake ports.
No token is supplied through navigation params, screen state, Context snapshots or
logs. A fresh QA owner starts with empty storage and does not auto-sign-in.

The external QA rail explicitly identifies synthetic data. Fixture A/B and Logout
invoke the real adapter/provider operations against these fake ports only. VI/EN
uses the existing LanguageProvider. The factory may be injected with deterministic
fake ports for tests; do not inject a native/live factory into this QA entry point.
The app-state port is also in-memory; no emulator lifecycle operation is needed.

## Existing route wiring

| Route | Existing container | Behavior |
| --- | --- | --- |
| Chats tab / ChatRoomList | ChatRoomListContainer | Fetches authorized room pages; preserves loaded filters/private labels; safe-area bottom is tab-owned |
| AnonymousChat `{roomId}` | AnonymousChatContainer | Active room transcript and local draft; Send remains unconnected |
| ChatRoomDetails `{roomId}` | ChatRoomDetailsContainer | Same selected room; no Report/Unmatch mutations |
| ChatHistory `{roomId}` | ChatHistoryContainer | Closed room read-only history; no composer or write controls |

Selection uses the authoritative roomId. Active opens AnonymousChat; Closed opens
ChatHistory. Details/history callbacks use that room only, through existing route
contracts and navigateChecked. Additional status checks prevent an Active room
being directed to Closed history or a Closed room being selected for active chat.
The containers still perform their own authorized HTTP checks; cached route data
is never an authorization grant. Missing/inaccessible data does not become a
fabricated room or disclosed identity.

Existing RootNavigator/AuthenticatedNavigator/MainTabsNavigator and routeIdentity
remain the navigator architecture. No routes/product screens were added. Existing
stack getId behavior distinguishes independent rooms. Back uses goBack rather
than reconstructing routes or resetting the Chat state. A retained native-stack
Chat component can keep its local draft while Details/another room is above it.
Popping/unmounting that Chat component still drops its local draft; no draft
persistence was invented. Room IDs and private labels are not derived from indices.

Navigation callbacks check mount lifetime, the current verified account scope and
navigation.isFocused at invocation. A callback retained by a blurred list/Details
view cannot redirect the foreground Chat. The existing container tickets and
session generations also reject stale data callbacks. Logout removes the whole
protected route tree; account switching resets route identity and cached Chat data.

Leaving a view releases subscriptions only under the existing manager/provider
lifetime. Native stacks can retain background Chat views, so their watchers may
remain until those views are actually removed. The shared manager reference-counts
rooms and uses one connection per integration. Provider/root disposal stops it and
detaches handlers. LeaveRoom does not Unmatch or delete a persistent room.

## Preserved contracts and remaining gaps

- ReceiveMessage has no roomId. Only the existing authorized REST reconciliation
  is used; no event gets assigned to the currently visible room or animal.
- Recent-window reconciliation cannot guarantee all missed messages were loaded.
  Existing historyGapPossible/reconciliationPending limitations and read
  amplification remain. No replay or new event payload is fabricated.
- Real sending is still disabled. Hub SendMessage returns Task completion, not
  a message-ID/delivery acknowledgement; ambiguous persistence and idempotency
  behavior needs separate approval before sending can be enabled.
- Private labels remain caller-provided/account-scoped and are not persisted.
- Backend single-instance SignalR deployment restriction remains unchanged.
- Report/Unmatch are unconnected. The backend's successful-report room closure
  behavior is unchanged and must be reflected by a later approved integration.
- Other product integrations (including matching, registration and verification
  callbacks in this QA root) remain unconnected. No fake matching success occurs.
- The emulator window-focus ANR/native-runtime issue is unresolved. Actual
  Android back handling, stack restoration, keyboard behavior, live Firebase
  sign-in and real-time WebSocket transport are not verified by these tests.

## Fresh verification

| Selected suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Chat UI + isolated route composition | 46 | 0 | 0 |
| Chat data/HTTP/SignalR lifecycle | 115 | 0 | 0 |
| Session | 211 | 0 | 0 |
| Navigation contracts | 71 | 0 | 0 |
| Shared UI/chat presentation | 235 | 0 | 0 |
| Developer previews | 103 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| **Total** | **806** | **0** | **0** |

19 new route cases supplement the previous 787. Tests run the actual Root,
Authenticated, Tabs, RouteScreen, providers, containers and Chat presentations
with deterministic mocked native stack/tab primitives. The stack harness retains
route instances, passes focus and supports Back; it is **not the native navigator
or an Android runtime test**. Unrelated product screens are represented by test
stand-ins. Assertions cover route selection/IDs, Back/drafts, Closed read-only,
login/logout, account switch with pending I/O, stale callbacks, single connection,
StrictMode ownership, cleanup, language, no global fetch and opt-in/release guards.
No existing tests were weakened. Application timers are empty after disposal;
only React act microtasks are drained, not application timeouts cleared to hide
leaks. Existing react-test-renderer deprecation warnings remain.

Scoped ESLint passed with zero warnings; Babel compiled six JS/JSX files.
`app:assembleDebug --offline --console=plain` succeeded. Gradle deprecation notices
remain. No APK was installed or launched and no emulator/AVD was queried, started,
restarted or modified. Saved regression logs were inspected after a tool-runtime
interruption; incomplete result collection was not assumed to mean success.

## Exact paths

Modified:

- `Mobile/src/app/navigation/RouteScreen.jsx` — optional dev-only four-route seam.

Created:

- `Mobile/src/app/navigation/DevelopmentChatRoutes.jsx`
- `Mobile/src/dev/IsolatedChatNavigationQA.jsx`
- `Mobile/src/dev/chatRouteComponents.jsx`
- `Mobile/src/dev/chatRouteQAPorts.js`
- `Mobile/src/features/chat/integration/__tests__/chatRoutes.test.jsx`
- `Mobile/src/dev/ISOLATED_CHAT_ROUTES.md`

Final scope comparison confirms all previously existing source files except
RouteScreen match their pre-phase hashes. App.jsx and its existing
ENABLE_NAVIGATION_QA / ENABLE_SESSION_INTEGRATION_QA flags remain unchanged/false.
The new entry point remains disabled by default. No dependency, native, artwork,
screen design, Backend, commit or push change was made.

Ready for owner review and a separately authorized **offline Random Matching and
Ready Confirmation integration** milestone using the existing session ownership,
reservation contracts and cancellation/expiry guards. This does not approve live
Firebase, sending, production root activation or Matching implementation now.
