# Phase 2B.3 — unmounted chat presentation

## Data and callbacks

ChatRoomListScreen accepts caller-accumulated `rooms`, `nextCursor`, `loading`,
localized `error` (or boolean generic error), onLoadMore(cursor), onRetry,
onOpenRoom(roomId), and optional summariesByRoomId. All/Active/Closed are local
filters over loaded pages; a filtered empty page with a next cursor is never
presented as the end of the dataset. No automatic refill or unbounded reads occur.
Duplicate IDs update their row while preserving first appearance order; callers
must retain the backend's deterministic ordering across accumulated pages.
Multiple Active rooms are ordinary independent rows. Historical unknown statuses
are labeled unavailable and cannot be opened by this shell.

Current backend list fields are roomId, status, createdAt, lastActivityAt, myRole
and partnerNickname, alongside nextCursor. It does NOT return a last-message
preview or timestamp. Optional authorized summaries may contain lastMessageText
and lastMessageTimeLabel for presentation, but are NOT claimed backend fields.
Absent summaries are omitted. Do not label lastActivityAt as a last-message time,
fetch a message per room by default, or invent unread/presence metadata. Summary
content visibility and freshness (including future recall/hiding policy) must be
verified by the eventual adapter. Unknown nicknames use the generic anonymous
label; only exact Fox/Panda names use their translated labels. No species is
assigned, no personal names or Firebase UIDs are shown by headers/rows.

AnonymousChatScreen accepts an authorized `room`, chronological `messages`,
connectionStatus (connected/connecting/reconnecting/disconnected/unknown), loading,
localized error/sendError, sending, onSend(text), onRetry, onRoomActions(roomId),
onBack, formatMessageTime(createdAt), nextCursor and onLoadOlder(cursor).
The backend returns newest-first message pages; the future adapter must accumulate
and reconcile them into chronological presentation without losing stable messageId.
No synthetic IDs are generated. Duplicate message IDs update in place.

Ownership compares message.senderRole to room.myRole, each User1/User2, never
senderId or a route UID. Unknown roles never become outgoing. Caller formatters
own locale-aware timestamp text; no parser or fabricated current time is added.
The row/message components do not establish server membership or authorize data:
future callers must fetch protected room/detail/history before supplying it.

Closed rooms have a read-only notice and no composer. A disconnected Active room
stays Active: its draft remains editable but Send is unavailable. Missing room IDs,
unknown statuses/roles, absent callbacks, disconnected transport, loading or sending
also block sending. Drafts remain scoped by roomId and survive language changes
and local room switching while the component stays mounted. The session owner
must clear account-owned component state on logout/account changes later.

onSend receives intent only. No message is appended, delivery claimed or draft
cleared, even when the callback returns. The caller owns in-flight sending, errors,
acknowledgments and any later explicit draft-clear contract. It must handle its
own callback errors and prevent duplicate submissions during real integration.
No API, SignalR, authentication, typing event or optimistic-delivery implementation
exists here. SignalR LeaveRoom is not Unmatch. Room actions only delegate to the
caller; they do not close a connection. No editing/unsend actions are exposed;
future backend capability and evidence policy require separate approval.

## Layout and verification

Both screens use non-scrolling ScreenContainer around FlatList, avoiding a nested
virtualized transcript/list inside ScrollView. The composer is separate; multiline
input is bounded to 144 logical pixels and scrolls internally. Android relies on
the existing adjustResize configuration; iOS has optional native keyboard padding.
Real keyboard visibility, large-font composition, safe insets and row/header
wrapping need native verification after mounting is separately approved.

Created components: ChatRoomRow, ChatMessage and pure presentation helpers. Reuse
AppText, AppButton, AppTextInput, ScreenContainer and the existing light theme.
31 centralized chat keys were added to each language. User message/preview content
is never translated. Raw backend/internal errors should never be passed as copy;
callers supply reviewed localized errors or request the generic error message.

Checks: 20 new chat tests plus 60 existing UI/shell tests and 25 localization tests:
105 selected tests passed, 0 failed, 0 skipped. Tests cover filters, multiple Active
rooms, pagination cursors, unknown-nickname privacy, optional message slots,
role-based ownership, read-only history, disconnected send gating, draft retention
across language/room changes, stable-ID deduplication, long messages, loading/errors
and absence of network requests. Scoped ESLint passes without warnings. All five
chat runtime modules compile using the installed React Native Babel preset.
No new NavigationContainer or service imports were introduced. The earlier
owner-enabled developer flag and all existing startup paths were unchanged;
the unrelated default-false gate test was not modified or claimed passing.

These tests use native host stand-ins. No new screen was mounted and no Android
visual, keyboard or TalkBack verification was performed. No Gradle/native dependency
change, backend request, live Firebase access or SignalR connection was made.
This is presentation readiness only, not end-to-end chat integration approval.

Next suggested small batch: Room Details and Closed Chat History presentation;
Unmatch and Report can follow as a separate reviewed safety batch. Do not activate
navigation or implement another screen/integration without owner approval.

## Phase 2B.4 — Details and Closed history

Added ChatRoomDetailsScreen and ChatHistoryScreen, both still unmounted. Details
accepts caller-owned room/loading/error plus onBack/onRetry. Active-room callbacks
are onConversation(roomId), onReport(roomId) and onUnmatchConfirmation(roomId).
Closed-room callbacks are onHistory(roomId) and onConversations(). No callback is
invoked automatically. Report does not mutate local status; Unmatch only opens a
future confirmation boundary. Closed rooms never gain Active actions locally.
Missing/unknown room contexts produce loading, recovery or unavailable copy.

Details uses a valid caller-supplied room ID, participant role and Active/Closed
status for presentation. It displays a safe anonymous label, status, and a known
Random/Smart matchMode when supplied. Smart metadata does not mean AI matching is
implemented. It intentionally omits AffinityScore, IsRevealed, private identities,
UIDs, emails, Purpose and historical timer fields. The current detail response does
not supply creation/activity dates, so no duration or time metadata is fabricated.

History requires a nonblank roomId that exactly matches the supplied room.roomId,
Closed status and a User1/User2 myRole. Otherwise it withholds both the nickname
and transcript, including any supplied messages, and offers controlled recovery.
This check is NOT proof of server authorization: a future data/session adapter
must retrieve member-authorized data and clear stale room/message data on account
or permission changes. Possessing a route ID never grants room access. These
screens do not fetch, authenticate or validate Firebase credentials.

ChatTranscript was extracted from the existing AnonymousChatScreen so Active chat
and History use identical ChatMessage bubbles, role ownership, stable-ID merging,
keyboard-tap behavior, time slots and older-page callbacks. History has no input,
Send, edit, unsend, typing, call or location interface. It never reactivates a room.
Message chronology remains caller-owned: reverse/merge backend newest-first pages
before passing them, preserving IDs. No local timestamp sort guesses chronology.
The formatter is invoked only for nonempty timestamp strings, so missing values
cannot be turned into a fabricated current time by a default formatter. The caller
must still validate and format actual provided timestamp strings safely.

History exposes nextCursor/onLoadOlder(cursor) with a remaining-pages notice and
never claims all messages loaded while a cursor is present. Localized errors,
loading/empty presentation, optional timestamps and Back remain caller-owned.
11 matching keys were added to each catalog under details._ and history._. User
message contents remain untranslated and untruncated. No extra language owner,
NavigationContainer, native dependency, API or SignalR code was introduced.

Verification: 18 new details/history cases plus the prior 105 selected cases give
123 passed, 0 failed, 0 skipped (98 UI/shell tests and 25 localization tests).
Scoped ESLint passes without warnings. All eight chat runtime modules compile
through the installed React Native Babel configuration. Existing list and
Anonymous Chat tests pass after transcript extraction, including draft retention,
role-safe rendering and pagination. These are host-stand-in tests, not native or
backend authorization tests. No Android visual, font-scale, keyboard or TalkBack
review occurred because the screens remain unmounted. Native row/long-history
layout and formatted timestamp appearance still need separately approved review.

Files added: screens/ChatRoomDetailsScreen.jsx, screens/ChatHistoryScreen.jsx,
components/ChatTranscript.jsx. Existing AnonymousChatScreen, this README, the two
translation catalogs and the directly related chat test file were updated. No
entry, navigation, matching, authentication, service, backend or prototype files
were changed. The development preview was not extended to mount these screens.

Recommended next small phase: Unmatch Confirmation and Report User presentation
only, after explicit owner approval. Do not implement either feature or perform
navigation activation/backend integration as part of Phase 2B.4.

## Private conversation label boundary

`ChatRoomListScreen` accepts optional `privateLabelsByRoomId`, a current-user-only
map of roomId to already resolved display strings. It passes each own-property
value to `ChatRoomRow.privateDisplayLabel`. The row shows a nonblank string below
the anonymous animal name, before status. Missing/invalid labels are omitted;
there is no room-ID, UID, array-index, order or random-label fallback. Custom
nickname text is never automatically translated. The caller localizes generated
labels with `chat.conversationLabel` and an already assigned stable number.
Labels never replace the animal identity, affect deduplication/ownership, enter
navigation callbacks, or change Closed-history access. This is presentation only:
no rename interface, storage, network request or broadcast has been added.

The current GET /api/firebase-chat-rooms response supplies rooms and nextCursor,
with roomId, status, createdAt, lastActivityAt, myRole and partnerNickname per room.
It does not supply conversation numbers or private nicknames. The demo's fixed
per-room fixture numbers are not production metadata or a numbering algorithm.
Until an integration strategy is approved, production callers must omit absent
labels rather than inventing persistent identity from the list's current order.

Before integration, approve an authenticated, per-user-per-room persistence
contract for stable default labels and optional private aliases. Define durable
number allocation, concurrent updates, device synchronization, reset behavior,
length/content validation, and alias removal. Authorize reads/writes by membership
and current account; never expose one participant's alias to the counterpart,
SignalR broadcasts or shared room identity. Preserve labels for permitted Closed
history; scope any cache to the authenticated account and clear it on sign-out or
account changes. No backend schema or persistence choice is implemented here.
