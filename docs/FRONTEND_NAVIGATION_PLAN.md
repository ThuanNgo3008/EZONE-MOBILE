# EZone 2.0 frontend navigation plan

## Scope and evidence

This document proposes navigation for exactly the 26 product screens in [PRODUCT.md](../PRODUCT.md). Application code and dependency files remain as inspected. The current branch is `frontend-rebuild`, and the backend source baseline is `2bf77ddfedad7fa629f9580e1f03197f4e9d77f0`.

The incumbent [AppNavigator](../Mobile/src/navigation/AppNavigator.jsx) has one native stack with 22 registered routes. It uses legacy account and chat screens. The separate Firebase chat screen is unregistered. Existing Firebase session, Keychain, message-history and SignalR utilities remain valuable integration foundations. Their migration requires its own guided implementation approval.

All topology, module paths and behavior in this plan are proposals unless identified as existing. Navigator containers and route groups are infrastructure and add no product screens.

## Library and platform choice

Use the React Navigation 7 dynamic API already used by the project, with one `NavigationContainer`, native stacks and a bottom-tab navigator. Keep React Native CLI and JavaScript/JSX. Document route parameters with JSDoc rather than requiring a TypeScript migration.

The manifest declares `@react-navigation/native` 7, `@react-navigation/native-stack` 7, safe-area-context and react-native-screens. It does not declare `@react-navigation/bottom-tabs`. A compatible 7.x bottom-tabs package and its peer requirements must be verified and installed in an approved implementation step. Do not substitute an improvised tab router. No dependency changes are part of this document. Preserve the existing native-screens workaround until Android testing establishes whether it can be removed. [Package manifest](../Mobile/package.json) · [Current app entry](../Mobile/App.jsx) · [Bottom tabs documentation](https://reactnavigation.org/docs/bottom-tab-navigator/)

## Root topology

```text
App
  SessionProvider
    NavigationContainer
      RootNavigator
        bootstrapping or restoreUnavailable
          Splash
        signedOut
          SignedOutNavigator
            Welcome -> Login / Register
        verificationRequired
          VerificationNavigator
            EmailVerification
        authenticated
          AppNavigator (native stack)
            MainTabs (bottom tabs)
              HomeTab    -> Home
              ChatsTab   -> ChatRoomList
              ProfileTab -> MyProfile
            RandomMatching / SmartMatching
            ReadyConfirmation / MatchSuccess
            AnonymousChat / ChatRoomDetails / ChatHistory
            UnmatchConfirmation / ReportUser
            AffinityIdentityReveal / RevealedChat
            VoiceVideoCall / MediaLocationSharing
            EditProfile / Settings / LogoutConfirmation
        shared informational routes
          CommunityGuidelines / AboutEZone
```

Mount one root session branch at a time. Root informational routes are accessible from Welcome, Login, EmailVerification, Home or Settings and reuse the same screen definitions. Key the root navigation tree by session branch and authenticated UID so logging out or switching accounts clears protected routes and any informational back stack belonging to the previous branch.

`MainTabs` is the first AppNavigator route. Home, Chats and Profile are the only three main tabs. Detail and task routes live above MainTabs in the AppNavigator stack, giving them a single registration and consistent full-screen presentation regardless of the entry tab. The tab bar is visible on the three main destinations and hidden on matching, chat and other pushed routes. Avoid duplicating the chat route under Home and Chats.

Android Back pops a detail route to its actual origin. On the tab shell, use tab history before leaving the application. Sensitive task exits use the feature's explicit cleanup flow. A tab switch never unmatches a partner or destroys a room. Tab presentation is proposed behavior for owner review.

## Session-driven routing

| Provider state | Root branch | Entry and behavior |
| --- | --- | --- |
| `bootstrapping` | Splash | Read the stored Firebase credential, restore and check eligibility. Protected screens stay unmounted. |
| `signedOut` | SignedOutNavigator | Welcome for first use, Login for a returning signed-out user. An onboarding-completed preference controls this choice, once its persistence is approved. |
| `verificationRequired` | VerificationNavigator | EmailVerification for a Firebase-authenticated account awaiting email verification or activation sync. Keep credentials inside the session layer. |
| `authenticated` | AppNavigator | Requires Firebase identity and backend account/profile eligibility. Initial destination is Home; Chats remains directly accessible. |
| `restoreUnavailable` | Splash with recovery state | An inconclusive network or service failure exposes retry and explicit sign-out. Retain credentials until eligibility is established or the user signs out. |

Account disabled/deleted/revoked, missing profile, profile ban, or inactive profile must not enter the application branch. Distinguish verified-but-ineligible accounts from accounts awaiting verification. Show the controlled reason in the existing Login or EmailVerification surface as appropriate. An HTTP 403 alone cannot identify email-verification status. Preserve the response category and verified Auth facts before selecting the verification branch.

A future chat-only moderation restriction is separate from account eligibility. An otherwise eligible restricted user remains in the authenticated branch with access to applicable restriction information and appeal controls. The restriction disables sending according to the future server policy. A full account ban follows the account-ineligible route above, with applicable ban information and appeal access presented within the existing Login surface. A shared 403 status must not conflate these cases.

The current `firebaseLogin()` calls `/api/firebase-session/me` before returning credentials. `signInWithFirebase()` stores a refresh token only after that succeeds. `restoreFirebaseSession()` clears credentials for 401/403/404. Consequently these helpers cannot currently represent all proposed states. A later auth integration must introduce a minimal adapter for provisional Firebase authentication and status-aware restoration while preserving secure storage and backend eligibility enforcement. This plan does not claim that adapter exists. [Firebase session](../Mobile/src/services/firebaseSession.js) · [Existing API helpers](../Mobile/src/services/api.js) · [Session controller](../Backend/WebChatEIU/Controllers/FirebaseSessionController.cs)

Screens dispatch session actions. The root switches branches in response to provider state instead of Login or Splash manually navigating into protected screens. Logout stops owned connections, clears account-scoped caches and credentials, then selects signedOut. Local logout does not claim server-wide token revocation. Retry a transient error without resetting a user's valid account state. [React Navigation authentication flow](https://reactnavigation.org/docs/auth-flow/)

## Route map — exactly 26 product screens

Parameters are serializable navigation hints. Validate them at entry and fetch current data using the session UID. A room ID never grants membership. `roomId`, `reservationId` and `messageId` are opaque strings.

| # | Route / screen | Owner navigator | Parameters | Responsibility and readiness |
| --- | --- | --- | --- | --- |
| 1 | `Splash` / Splash Screen | Root | none | Bootstrap and recover unavailable restoration. Refactor existing Splash. |
| 2 | `Welcome` / Welcome / Onboarding Screen | SignedOut | none | Explain EZone and route to Login/Register. New screen. |
| 3 | `Login` / Login Screen | SignedOut | none | Firebase credentials and session actions. Existing UI needs Firebase integration. |
| 4 | `Register` / Register Screen | SignedOut | none | Collect current EIU registration fields and handle verification delivery state. Existing form lacks required fields. |
| 5 | `EmailVerification` / Email Verification Screen | Verification | none | Read pending account/email from auth state, resend, synchronize and recheck eligibility. Replace code-activation assumptions. |
| 6 | `Home` / Home Screen | HomeTab | none | Start Random or Smart Match; resume a pending reservation and access existing chats. |
| 7 | `RandomMatching` / Random Matching Screen | App | none | Queue entry, heartbeat, status, cancel and reservation transition. Backend available; mobile orchestration pending. |
| 8 | `SmartMatching` / Smart Matching Screen | App | none | Purpose/preferences and Smart search states. Backend AI matching pending. Draft inputs stay in feature state. |
| 9 | `ReadyConfirmation` / Ready Confirmation Screen | App | `{reservationId}` | Mutual Ready for the existing reservation. Load mode from matching state. Backend available, deadline/status recovery API absent. |
| 10 | `MatchSuccess` / Match Success Screen | App | `{roomId}` | Short success transition after server Matched. Verify room and replace with authorized chat destination. |
| 11 | `ChatRoomList` / Chat Room List Screen | ChatsTab | none | Paginated member rooms with All, Active and Closed filters, refresh and authorized room entry. Room-list backend available; status filtering is client-side under the current contract. |
| 12 | `AnonymousChat` / Anonymous Chat Screen | App | `{roomId}` | Anonymous text/history, role-based ownership, rejoin and reconciliation. Closed state is read-only. |
| 13 | `ChatRoomDetails` / Chat Room Details Screen | App | `{roomId}` | Current room status, safe anonymous information, history and permitted actions. |
| 14 | `ChatHistory` / Chat History Screen | App | `{roomId}` | Read-only transcript of one specific Closed room. Require and validate the room ID, membership and current Closed status. Reuse message-history components. |
| 15 | `UnmatchConfirmation` / Unmatch Confirmation Screen | App modal | `{roomId}` | Confirm selected room closure and expose pending/error states. Backend available. |
| 16 | `ReportUser` / Report User Screen | App | `{roomId, messageId?}` | Report participant or selected message. Reporter and partner IDs come from backend authorization. Backend available. |
| 17 | `AffinityIdentityReveal` / Affinity & Identity Reveal Screen | App | `{roomId}` | Planned score and mutual consent state. Backend pending; never present model defaults as a real score. |
| 18 | `RevealedChat` / Revealed Chat Screen | App | `{roomId}` | Planned permanent revealed conversation after server authorization. Backend pending. |
| 19 | `VoiceVideoCall` / Voice / Video Call Screen | App | `{roomId, kind: 'voice' | 'video'}` | Planned call UI. Server-approved reveal, membership and call capability required. Session identifiers await the future call contract. |
| 20 | `MediaLocationSharing` / Media & Location Sharing Screen | App | `{roomId, kind: 'image' | 'camera' | 'location'}` | Planned gated share UI. Backend authorization and device permission are distinct checks. |
| 21 | `MyProfile` / My Profile Screen | ProfileTab | none | Own profile. Session summary available; full-profile API pending. |
| 22 | `EditProfile` / Edit Profile Screen | App | none | Own profile edit and validation. Backend pending. |
| 23 | `Settings` / Settings Screen | App | none | Account and local preference controls, logout and information links. Existing local preference storage is reusable. |
| 24 | `LogoutConfirmation` / Logout Confirmation Screen | App modal | none | Confirm local sign-out, delegate cleanup to session owner. Local credential utility exists. |
| 25 | `CommunityGuidelines` / Community Guidelines Screen | Root shared | none | Safety rules accessible before and after login. Content review needed for planned AI policy. |
| 26 | `AboutEZone` / About EZone Screen | Root shared | none | EZone purpose and accurate current/planned capability descriptions. |

ChatRoomList is the single room index and displays both Active and Closed rooms through All, Active and Closed filters. Filter selection belongs to list state. ChatHistory requires a room ID and displays only that Closed room's transcript. Room selection always checks current detail before choosing the destination.

The current list API has no status-filter parameter. Apply filters while traversing its paginated member-room dataset, preserving the backend cursor. A page containing no matching rooms does not establish a final empty state. Continue through bounded, user-triggered loading or a bounded refill, with an explicit load-more state until traversal ends. This may require reading many pages. A server status filter would require separate backend approval. Never load every room in one unbounded request. Historical Temporary/AwaitingDecision records retain their compatibility handling and must not be relabeled Active or Closed to satisfy a filter.

The map contains exactly 26 product screens. Moderation warning, restriction details, appeal form/status, permissions and errors use in-screen states, dialogs or sheets within those screens. Existing legacy screen files remain in place during planning.

## Navigation flows

### Authentication and verification

Splash restores Firebase state. A new signed-out user reaches Welcome, then Login or Register. Registration success supplies a pending account context. Firebase authentication is needed before protected verification sync; registration itself returns a UID and delivery status rather than an ID token. Acquire provisional credentials using the approved auth flow and clear password input promptly. EmailVerification offers resend and recheck. Successful verification sync plus eligible session lookup switches Root into the app branch, removing verification and auth back history.

A registration failure stays on Register. Email delivery failure with successful account creation stays recoverable through EmailVerification. Expired/invalid credentials return to Login with an appropriate message. Guidelines and About remain reachable in all three user-facing session branches.

### Random Match and Ready

Home -> RandomMatching -> ReadyConfirmation(reservationId) -> MatchSuccess(roomId) -> AnonymousChat(roomId).

The matching module owns one active search/reservation operation per account. Re-entering a matching route resumes its current operation. It cannot silently start another queue join. On Reserved, replace RandomMatching with ReadyConfirmation. The Ready button submits that reservation ID. Waiting keeps the same route and reservation. After consent, bounded polling uses the same Ready endpoint to learn Matched or expiration. Disable duplicate concurrent submissions. Ignore late responses from an operation that has been canceled or replaced, and reconcile a Matched response by retrieving the room.

The server enforces 30 seconds. Current find/Ready responses do not supply an authoritative deadline, so do not invent an exact remaining-time countdown from route entry. Use a pending/deadline-limited state until an approved backend contract provides the deadline. Preserve the reservation ID in matching state through Waiting responses. An optional non-secret pending-reservation recovery record must be account-bound and revalidated; its persistence is a later implementation choice. Room listing recovers completed rooms after a restart. There is no general reservation lookup today.

Android Back or explicit Cancel during search/Ready calls the existing cancel operation and waits for the result before leaving, with retry feedback on failure. An observed Matched race opens the room instead of claiming the match was canceled. Successful cancellation/expiry clears the owned operation and returns to Home. A temporary transport failure keeps recoverable state. MatchSuccess removes the completed matching routes before opening chat so Back cannot return to a finished reservation. Return from that chat to MainTabs/Chats, preserving other rooms.

### Smart Match

Home -> SmartMatching. This route contains purpose/preferences and future matching progress. Today it displays a clearly pending integration state. It never calls the Random find endpoint as fallback. Once a real Smart reservation contract exists, use the same ReadyConfirmation and MatchSuccess route pattern, preserving mode and purpose in matching state. The current service's Smart enum-like value does not establish a Smart search workflow.

### Existing rooms, history and explicit closure

Chats -> room authorization check -> AnonymousChat for current Active anonymous rooms. Room selection validates via room detail before subscribing. A Closed room opens ChatHistory(roomId). If an open chat becomes Closed, disable its composer and stop its live subscription while preserving its history. Details and permitted reporting remain accessible subject to existing backend rules. An active room selection on restart never starts matching.

ChatHistory validates its required roomId and loads a read-only transcript only after confirming membership and Closed status. Missing or invalid parameters expose an in-screen error with a return to Chats. If current detail shows an Active room, route through the normal authorized chat resolver instead. ChatHistory has no index mode, composer or live send subscription.

AnonymousChat -> ChatRoomDetails -> UnmatchConfirmation or ReportUser. On confirmed Unmatch/Report success, refresh the room cache and return to its read-only transcript or the originating list. Only the selected room loses send capability. Dismissing a confirmation preserves it. Leaving a chat screen invokes subscription cleanup and does not Unmatch. Starting another match from Home leaves existing Active rooms intact.

No five-minute chat timer or two-minute continuation route exists. Historical Temporary/AwaitingDecision entries display compatibility states using current backend detail and message errors, without local migration or invented continuation controls.

### Identity Reveal and revealed-only actions

AnonymousChat/Details -> AffinityIdentityReveal(roomId). In the future, one participant's consent shows pending and stays anonymous. Successful mutual consent from an approved server workflow replaces AnonymousChat with RevealedChat for that room. The transition is permanent according to product requirements. Revisiting that room resolves its server-authorized mode before rendering content.

Current IsRevealed/RevealedAt fields and AffinityScore are foundations only. Until the reveal workflow and permissions exist, the route shows a pending backend state and cannot reveal identity. Never unlock from a route parameter, local preference, demo toggle or score. Planned revealed-only actions need current session, eligible profile, room membership, Active status and server-authorized mutual reveal, followed by feature-specific permission. Recheck on focus/resume and before mutation. A forged route entry cannot bypass the gate. If closed, return to read-only history. If reveal authorization is unavailable, withhold privileged content and offer retry. If membership is denied, exit to Chats with feedback.

RevealedChat -> VoiceVideoCall or MediaLocationSharing only after these checks. Request microphone/camera/location OS permission only following the relevant user action. Denial remains an in-screen recovery state. Backend mutations must independently enforce the same gates when implemented. Ongoing-call background lifetime and incoming-call navigation require a later call contract, without adding an extra screen.

### Future AI moderation states

These are approved UI requirements for future backend integration. Current keyword/regex moderation does not implement contextual AI enforcement, confirmed-violation progression, temporary restrictions or appeals.

| Future server-confirmed state | Existing screen presentation | Navigation and capability behavior |
| --- | --- | --- |
| First confirmed violation | Warning dialog or inline notice in AnonymousChat or RevealedChat | Explain the applicable warning and acknowledgment. A warning alone does not imply an account ban or room closure. |
| Repeated confirmed violation with temporary restriction | Persistent restriction notice in chat; details and appeal sheet accessible from chat, ChatRoomDetails or Settings | Disable the composer and send actions for the server-defined scope. Keep applicable restriction information, history access subject to membership, and appeal submission/status reachable. |
| Appeal pending or reviewed | Update the same details/appeal surface | Display server-provided status. Submission, acknowledgment or a local clock does not lift a restriction. Revalidate capability before sending resumes. |
| Full account ban | Controlled account-ineligible state within Login, including applicable information and appeal controls | Unmount authenticated routes and stop account-owned connections. Reach the future appeal service through its approved authorization contract. |

The future policy must identify restriction scope, reason, duration and review status. Client clocks and route parameters cannot grant send access. Preserve the distinction between connection failure, room closure, chat-only restriction and account ban. Backend send enforcement must independently reject restricted sends. Effects on matching, calls or sharing require an explicit policy; this plan does not infer those restrictions. A future appeal contract must support the authorization appropriate to restricted and banned accounts. No appeal endpoint currently exists. Permanent bans must not be based solely on an unreviewed AI prediction.

## Parameters and responsibility boundaries

- Keep navigation parameters minimal and JSON-serializable. Pass identifiers and small enum hints. Never pass passwords, tokens, email/full-name identity payloads, callbacks, HubConnection objects or complete server records. Store them with their authorized owner instead. [React Navigation parameters](https://reactnavigation.org/docs/params/)
- Route constants prevent spelling drift. Constructors and entry validation check required string IDs and allowed enum values. `readOnly`, `revealed`, `userId`, `isVerified` and `isAdmin` route flags cannot grant authority.
- Room summary data is a cache hint. Current detail and backend actions remain authoritative. The room-list response omits reveal mode, so future revealed routing needs an approved server authorization contract.
- Root owns session routing. Tabs own the three primary destinations. Matching owns search/reservation state and cleanup. Chat owns room/message state and subscriptions. Profile owns account presentation. Shared informational screens own no account state.
- Navigation focus/unmount events are not sufficient authorization. The chat module handles app background/resume, connection closure and refreshed credentials. Session sign-out tears down all account-owned work and clears cached private content.
- Disable navigation state persistence initially. Later deep links must validate a target only after restoration and membership checks. Keep at most a sanitized room target through sign-in. Verification links are handled through an approved Firebase action flow and never treated as proof that email is verified.

## Proposed directory and file responsibilities

All paths in this section describe future files. Existing application files remain intact during this planning step.

```text
Mobile/src/
  app/
    providers/SessionProvider.jsx
    navigation/
      RootNavigator.jsx
      SignedOutNavigator.jsx
      VerificationNavigator.jsx
      AppNavigator.jsx
      MainTabNavigator.jsx
      routes.js
      routeParams.js
  features/
    auth/         screens/ and useSession.js
    matching/     screens/ and useMatchingSession.js
    chat/         screens/, useRoomAccess.js and useChatConnection.js
    profile/      screens/
    settings/     screens/
    information/  screens/
  shared/
    ui/
    theme/
  services/       existing Firebase utilities during guided migration
```

| Module | Why it owns this work |
| --- | --- |
| SessionProvider / useSession | One owner for credentials, bootstrap, verification and account switching prevents conflicting screen-level sessions. The provider wraps the existing Firebase utilities through the later adapter. |
| RootNavigator | Selects session branch and clears stale route history when branch/account changes. Shared informational registrations live here. |
| SignedOutNavigator / VerificationNavigator | Keeps credentials/forms and verification-specific state outside authenticated navigation. |
| AppNavigator | Registers shared task/detail screens once above the tabs, including matching and modal confirmations. |
| MainTabNavigator | Defines Home, Chats and Profile destinations and tab history behavior. |
| routes.js / routeParams.js | Declares route names, JSDoc parameter shapes and small runtime validators. Avoid a custom navigation framework. |
| useMatchingSession | Owns queue polling, reservation ID, consent, cancellation and stale-response handling. Screens present those states. |
| useRoomAccess | Resolves current membership/status and future capability gates from authorized data. It supplies loading/error/read-only states to room screens. |
| useChatConnection | Uses the existing Firebase connection factory and session token provider. Owns start, join, rejoin, history reconciliation and cleanup for the selected room. |
| shared UI/theme | Reuses presentation primitives and the later design system without embedding Firebase or navigation authorization in buttons/cards. |

Preserve `services/firebaseSession.js`, `firebaseStorage.js`, `firebaseChatApi.js` and `firebaseSignalR.js` while introducing adapters in separately approved work. Retain the URL polyfill in `Mobile/index.js`. Avoid running legacy and Firebase session ownership concurrently. No new state-management dependency is required for the proposal.

For the first integration, one focused chat connection can own the visible room. Multiple stored Active rooms do not require one socket per room. App-wide live unread indicators and subscriptions are a separate future requirement. Returning to a room refreshes history and membership. Closed rooms load history without JoinRoom. Stopping a socket never changes persistent room status.

## Backend readiness and remaining constraints

| Area | Available now | Pending dependency |
| --- | --- | --- |
| Auth | Firebase sign-in/refresh on client; registration, resend, sync and eligible session lookup | Provisional verification session adapter; real device verification-link flow and restoration tests |
| Random/Ready | find, heartbeat, cancel, Ready and room listing | Authoritative reservation deadline/status recovery contract if required for precise countdown |
| Room/history | Member room list/detail, text history, SignalR, Unmatch and report evidence | Mobile integration and message pagination/reconnect tests; deployed Firestore indexes |
| Smart Match | Profile inputs and reservation mode foundations | AI matching, preferences, failure behavior and actual search contract |
| Affinity/reveal | Stored room fields | Score logic, mutual consent, authorized identity payload and permanent transition |
| Calls/media/location | Mandatory product screen scope | Backend workflows and reveal-based authorization |
| Profile/settings | Session summary and local settings utilities | Full profile read/edit API; actual notification/sound integrations as scoped |
| AI moderation | Existing keyword/regex moderation and reporting | Contextual Vietnamese-aware moderation, policy, restrictions, appeal and review |

The single-active-backend-instance restriction and production JWT/index/SMTP/device verification gaps remain documented in the backend reports. This plan neither changes those constraints nor treats old `/Reveal`, `/Auth`, `/Users`, `/ChatRooms` or `/chatHub` integrations as current contracts. [Comprehensive audit](../Backend/EZONE_BACKEND_COMPREHENSIVE_AUDIT.md) · [Phase 2F contract](../Backend/PHASE_2F_CHAT_ROOM_LISTING.md) · [SignalR review](../Backend/PHASE_2D_3B_SIGNALR_SECURITY_REVIEW.md)

## Implementation phases and owner checkpoints

1. **Navigation architecture approval.** Approve the topology, 26-route map, filtered ChatRoomList, required Closed-room ChatHistory parameter, tab behavior and authorization boundaries. Confirm remaining product decisions separately.
2. **UI/UX Design System.** Establish the original EZone visual language, tokens, typography, spacing, accessibility, motion and shared feedback states using the confirmed product direction and Impeccable reviews.
3. **Shared UI components.** Build and review accessible buttons, inputs, cards, dialogs, sheets and loading/empty/error patterns against the approved design system.
4. **Navigation and screen shells.** In an approved implementation step, add compatible bottom tabs, route constants, navigator containers and all 26 screen shells. Exercise session branches and route gates with isolated development fixtures. Fixture authorization must never become a production access gate.
5. **Screen implementation.** Complete all 26 screen interfaces, interactions and pending/error/restriction states using reviewed fixture data. Include filtered room-list and Closed-transcript behavior. Clearly identify capabilities awaiting backend implementation.
6. **Step-by-step, owner-guided backend integration.** Obtain explicit approval for each module. Begin with the session/verification adapter, then room list/detail/history and anonymous chat, Random Match/Ready, and Unmatch/reporting. Explain purpose, files, data flow, errors and tests at each checkpoint. Test restore/logout/account switching, Closed history, multi-room continuity, rejoin, pagination, preserved reservation IDs and cancel/match races. Integrate Smart Match, reveal, profile editing, contextual AI moderation and revealed-only tools only after their backend contracts exist and their integration is approved.

For each phase, provide the owner with the module purpose, rationale, file locations, implementation explanation, data flow, tests and error handling before moving to the next guided integration.

## Navigation acceptance checks

- Exactly 26 product screens, one NavigationContainer and three main tabs.
- Signed-out, verification and authenticated branches cannot navigate into one another through stale history or forged parameters.
- Splash can recover an unavailable restore without a blank screen or an extra error screen.
- A Waiting Ready response retains its reservation ID; a completed match cannot return to a finished Ready route through Back.
- Closing a screen preserves persistent rooms. Unmatch affects only the selected room. Closed-room entry never enables a composer or live send.
- ChatRoomList owns All, Active and Closed filters. ChatHistory requires roomId and renders one authorized Closed transcript.
- Future warnings, temporary restriction details and appeals remain inside the existing screens. Chat-only restrictions block sends while preserving applicable information and appeal access; full account bans follow a distinct account-ineligible flow.
- Refresh/reconnect and navigation entry recheck room access. Unknown reveal status withholds identity and privileged actions.
- Smart Match never invokes Random fallback. All planned features show accurate pending states until implemented.
- Tokens and revealed identity payloads stay out of route state, logs and links. Logout clears account-owned state.
- Real Android testing covers hardware/predictive Back, keyboard/insets, app resume, process restart and expired credentials.

This document is the only deliverable of the planning step. No source, backend, package, Git history or existing data changes were performed.
