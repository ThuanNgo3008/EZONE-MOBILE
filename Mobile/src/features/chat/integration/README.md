# Phase 2D.3 — Unmounted Chat UI composition

The four existing product screens now have functional containers backed by the
existing Phase 2D.1 store and Phase 2D.2 session-owned HTTP/SignalR integration.
No new Chat store, authentication system, connection factory or product screen was
created. These modules are **not registered in production navigation or App.jsx**.
No Firebase/backend account, emulator or live WebSocket was used for verification.

## Ownership and future mounting boundary

`ChatUIProvider` accepts the already-created trusted
`createSessionChatIntegration` result. It subscribes to that one session, store and
connection manager and supplies fresh snapshots to containers. It exposes no raw
tokens or credential-storage interface. Use one provider around the Chat feature;
nested providers are rejected and replacing its integration requires a remount.

The provider itself starts no network request. Container effects start only when
the existing verified session says authenticated, supplies an account scope and
has no pending credential-cleanup failure. A raw route/account ID never establishes
eligibility. The existing private request port still enforces its own generation,
credential and authorization gates. Pending authenticated refresh work does not
create a competing session decision.

The future root owns integration creation and final `integration.dispose()`;
provider unmount removes UI listeners and calls the existing manager's stop,
detaching its connection handlers. It does not log the user out or delete tokens.
Leaving an individual Chat view releases only its room watcher. Authorized HTTP
work owned by the shared store can finish caching after a view leaves; local
operation tickets prevent it updating a departed view. Session invalidation still
aborts and clears account-owned work under the existing integration.

This is an integration boundary example, **not an activated root**:

```jsx
<ChatUIProvider integration={existingSessionOwnedIntegration}>
  <ChatRoomListContainer onOpenRoom={ownerRoomNavigationCallback} />
</ChatUIProvider>
```

Keep the existing single NavigationContainer. Future approved route wrappers can
pass route.params.roomId and navigation-only callbacks to these containers. The
current navigation selector contracts do not perform fetches during render and
were not changed. Do not create another Firebase adapter next to the existing
VerifiedSessionProvider to mount this example.

## Containers and callbacks

| Container | Contract and behavior |
| --- | --- |
| `ChatRoomListContainer` | `onOpenRoom(roomId)`, optional safeAreaEdges; loads the existing store once per account when not already loaded, preserves cached pages/private labels, routes only an eligible currently loaded row |
| `AnonymousChatContainer` | Required roomId; optional onBack, onOpenDetails(roomId), formatMessageTime; shares the manager's watch/start/join/recovery, renders the selected room and role-owned messages |
| `ChatRoomDetailsContainer` | Required roomId; optional onBack, onConversation(roomId), onHistory(roomId), onConversations, safeAreaEdges; freshly loads selected authorized details; no Report or Unmatch mutation callback |
| `ChatHistoryContainer` | Required roomId; optional onBack, formatMessageTime, safeAreaEdges; uses loadClosedHistory, never relabels Active as Closed, no composer or write controls |

All four wrap the existing presentation components without replacing their
branding, animal artwork, headers, transcript, composer, keyboard layout or
message-bubble styles. Optional timestamps are formatted only when actually
supplied and a formatter is provided. Chat text is never translated. No unread
count, online state, identity, preview or receipt is fabricated.

## List loading and filtering

The existing list gained optional controlled `filter`, `onFilterChange` and
`paginationHint` props; its standalone development-preview defaults still work.
All/Active/Closed uses the store's existing loaded-room filter. The API still has
**no server-side status filter**. A small bilingual notice is shown while a
nextCursor remains, explicitly saying that filters apply only to loaded rooms.
An empty filtered page is not presented as proof that all matching rooms are gone.

Existing near-end/scroll behavior calls loadNextRooms through the current opaque
cursor. Stable roomId dedup, concurrent page coordination and no automatic fetch
loop remain in the store. Loaded rows survive next-page errors; the screen's
existing inline retry retries that cursor. Initial error uses the ordinary retry
surface. No large Load More button was added. A fully loaded account list is only
implied when the backend returns nextCursor null, not by a local filter result.

Private labels are retained by actual roomId, not position, animal or language.
No labels or numbering are created here. Caller-provided labels must come from
the approved account-scoped store boundary; persistence is still unimplemented.

## Room messages, connection and cleanup

Anonymous Chat starts the existing manager only in its eligible mounted effect.
Multiple mounted room containers share one connection and independently reference
count their watchers. Room change/unmount releases the previous watcher using
LeaveRoom only. It never closes an Active room or calls Unmatch.

Manager join/recovery supplies freshly authorized REST messages. If transport
startup fails, an authorized REST-only fallback still loads the transcript and
presents the connection as disconnected. Closed rooms can be shown read-only
without joining them. Details/History/List alone do not start a Hub connection.
Active rooms have editable local drafts but **no onSend callback is supplied**;
the existing Send control remains disabled. Drafts survive language changes and
room switches within the mounted Chat component. They are reset on account scope
loss/change and are not persisted across component unmount/process restart.

Message ownership remains exactly `message.senderRole === room.myRole`, validated
against User1/User2. The original chronological store merge and messageId dedup
are reused. Older-page errors retain the transcript/cursor and retry the same
older-page operation; they do not silently reload or discard existing history.

Local operation tickets guard callbacks and errors against unmount, room changes,
logout and account switching. A stale room action cannot navigate a replacement
view. Session loss hides previous room/message data immediately and changes the
Chat presentation key so another account never inherits the previous draft.
Forbidden/not-found responses show localized unavailable/access feedback without
server exception details. Initial/older-page errors are recoverable through the
existing localized retry controls.

The provider does not translate disconnection into closure or create a replacement
connection on every render/language change. The existing manager's bounded retry,
cleanup-failure reporting, private token renewal and stale-event fences remain.

## Verified backend behavior and deliberate boundaries

Inspected current FirebaseChatRoomsController, FirebaseChatMessagesController,
FirebaseChatHub, FirebaseReportService, existing session/navigation/dev/UI contracts
and Phase 2D.2 data modules. Endpoints, role DTOs and Hub events are unchanged.

ReceiveMessage still lacks roomId. The manager therefore treats it as a hint and
reconciles authorized room-scoped REST history; the UI never assigns event content
to a current screen, animal or guessed room. Reconciliation is bounded/coalesced
by the existing manager, not a new UI polling loop. There is still no guaranteed
complete missed-message replay. See the Phase 2D.2 integration report for
historyGapPossible/reconciliationPending and read-amplification limitations.

Backend send currently supports Hub `SendMessage(roomId, content)` with Task
completion and no persisted-ID acknowledgement. The REST POST accepts
`{roomId,content}` and returns `{messageId,senderRole,content,createdAt}`, but does
not broadcast through that controller. Persistence precedes Hub broadcast, so
invocation completion/failure cannot be turned into an invented delivery receipt.
The private HTTP port remains read-only. No send request, optimistic insertion,
fake successful delivery or automatic write retry was introduced.

Successful eligible reporting currently closes the selected room in the backend
report transaction (`Status=Closed` with ClosedAt/UpdatedAt). That behavior is not
hidden or reinterpreted as frontend Unmatch. Report and Unmatch callbacks are
unconnected in this milestone. They require separately approved integration and
room-state refresh. The admin dashboard remains outside the mobile feature.

## Separate future backend proposal — not implemented

1. Add the known authoritative roomId to the existing ReceiveMessage envelope,
   retaining messageId, senderRole, content and server-created timestamp. Version
   compatibility and membership enforcement must be reviewed before activation.
2. Define authorized room-closure/access-loss notifications without disclosing
   another participant's identity; clients must still recheck the server.
3. Define a durable room-scoped recovery position and bounded paging/backfill
   contract with deterministic ordering, deletion semantics and an explicit
   completeness boundary. A recent-window refresh is not a guaranteed replay.
4. Approve send acknowledgement/idempotency behavior for ambiguous outcomes before
   enabling UI sending. Do not simply repeat an invocation that may have persisted.

No proposal endpoint/event/field is treated as currently available. No Backend
source or schema was changed. Preserve the existing **single-instance SignalR
deployment restriction** until separately approved coordination exists.

## Fresh verification

| Selected suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| New mounted Chat UI integration | 27 | 0 | 0 |
| Existing Chat API/store/SignalR lifecycle | 115 | 0 | 0 |
| Existing session | 211 | 0 | 0 |
| Existing navigation contracts | 71 | 0 | 0 |
| Existing shared UI/chat presentation | 235 | 0 | 0 |
| Existing developer previews | 103 | 0 | 0 |
| Existing localization | 25 | 0 | 0 |
| **Total** | **787** | **0** | **0** |

The new tests mount the actual containers and existing screens with deterministic
fake session-owned fetch/storage/Hub implementations and native rendering mocks.
They cover loading/filtering/pagination, permission errors, opening the correct
room, ownership, no sending, Closed history, older-page retry, multi-room REST/event
dedup, missing metadata, language/drafts, logout/account-switch/stale responses,
departed-view callbacks and cleanup. Existing tests were not modified or weakened.
React's queued act microtasks are drained separately; application timers must
still be empty after disposal (no clearAllTimers used to hide a leak).

Scoped ESLint passed with zero warnings. Babel compiled six JS/JSX files. Offline
Android `app:assembleDebug --offline --console=plain` succeeded. Existing Gradle
and react-test-renderer deprecation notices remain. No native layout, keyboard,
real Firebase authentication, actual WebSocket delivery or Android realtime
behavior is claimed verified by these offline tests. No emulator was launched,
restarted, installed to or modified; the runtime instability remains unresolved.

Exact paths changed:

Created:

- `Mobile/src/features/chat/integration/ChatUIProvider.jsx`
- `Mobile/src/features/chat/integration/ChatContainers.jsx`
- `Mobile/src/features/chat/integration/__tests__/chatUI.test.jsx`
- `Mobile/src/features/chat/integration/__tests__/jest.config.cjs`
- `Mobile/src/features/chat/integration/README.md`

Modified:

- `Mobile/src/features/chat/screens/ChatRoomListScreen.jsx`
- `Mobile/src/shared/i18n/en.js`
- `Mobile/src/shared/i18n/vi.js`

The three new localization keys have English/Vietnamese parity. No other screen,
artwork, session/security module, data layer, navigation, native configuration,
dependency or Backend source was modified in this phase. Existing modified and
untracked work was retained. No commit, push or Git history operation occurred.

Recommended next milestone: owner review of this unmounted composition plus the
room-scoped event/backfill/send-outcome proposal. Then separately approve isolated
Chat route wiring and controlled runtime verification once Android stability and
live authentication are cleared. Keep real sending, Report/Unmatch mutations,
production root activation and live Firebase off until their specific approvals.
