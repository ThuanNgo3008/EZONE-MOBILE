# Phase 2C.2 — actual navigators, deliberately unmounted

This section is the current implementation status. The Phase 2A notes below are historical contract/design context, not a claim that the new navigator files are mounted.

## Hierarchy and files

The eventual caller owns `SafeAreaProvider > LanguageProvider > VerifiedSessionProvider > NavigationContainer > RootNavigator`. **This directory creates no NavigationContainer, SafeAreaProvider, LanguageProvider or Firebase SessionProvider. App.jsx, index.js, the legacy AppNavigator and the developer preview remain untouched.** Import RootNavigator directly from `./RootNavigator` when activation is separately approved. `index.js` remains a pure contract barrel.

- `RootNavigator.jsx`: exactly one session branch plus shared CommunityGuidelines/AboutEZone routes. Bootstrap uses the existing Splash. An unavailable restoration adds a navigation-owned notice/retry/sign-out panel to that same route. Ineligible accounts get the existing Login with submission disabled and caller-owned sign-out/restriction-information actions. Neither outcome grants app access or creates a product screen.
- `SignedOutNavigator.jsx`: Welcome, Login, Register; explicit caller entryRoute can select returning Login without inventing onboarding persistence. Ineligible branch registers only Login.
- `VerificationRequiredNavigator.jsx`: only EmailVerification. Provisional credentials and verification callbacks remain future session-owner work.
- `AuthenticatedNavigator.jsx` / `featureRoutes.js`: MainTabs and the 16 shared matching/chat/task destinations defined by existing APP ownership. There are no separate copies of chat stacks under each tab.
- `MainTabsNavigator.jsx`: HomeTab, ChatsTab, ProfileTab, each with one native stack root Home, ChatRoomList, MyProfile. Stable component identities, history Back behavior, Lavender styling and original simple SVG functional icons. No custom tab router.
- `screenRegistry.js`: all 26 original screen implementations, no dev or legacy imports. Same mapping as the development catalog; no product screen was recreated.
- `RouteScreen.jsx`: stable wrappers project validated route hints onto screen props and add navigation-only callbacks. Invalid parameters render an inline navigation error boundary; no fallback/fake IDs. Matching without an integration binding stays unavailable, not apparently Searching. MatchSuccess never receives Matched from params.
- `integration.js`: pure session-branch reading, scoped binding validation, checked navigation, route identity and safe navigation callbacks.
- `NavigationIntegration.jsx`: context for caller inputs only, not authentication or a session state machine.
- `navigationCopy.js`: navigation-owned VI/EN labels and boundary notices using the existing LanguageProvider language. Shared translation files are read-only in this phase. This small local catalog should move into the shared translation namespace when that scope is approved; it creates no provider, device detection or preference storage.
- `__tests__/architecture.test.js`: isolated registration/binding tests with mocked native navigator hosts. This does not mount the new navigation in Android or prove Firebase eligibility.

## Future integration interface

`RootNavigator({session, getScreenProps, sessionActions, entryRoute})` consumes a **trusted future verified-provider** snapshot. `session.status` uses the six existing SESSION_STATES. Authenticated and verificationRequired also require a nonblank opaque `accountKey` to isolate account navigation history. The key is a reset/cache identity, not authorization evidence and never a route parameter. Unknown states, token-only objects and booleans fail closed to bootstrap. An object containing status/accountKey is not cryptographic proof; callers must not fabricate these in production. No Firebase validation is claimed in this phase.

`sessionActions.retry`, `signOut` and `reviewRestriction` are optional future-owner callbacks; rendering invokes none of them. The navigation tree key uses branch/account identity, never language. Session/account changes remove protected and shared informational back history. Language switching updates labels without resetting the stack; logout does not touch language preference. Real credential cleanup and account-scoped cache invalidation are not implemented here.

`getScreenProps({route, session, navigate})` is an optional **pure synchronous selector** of already resolved, account-scoped presentation data and callbacks. It must not fetch, mutate, return a Promise, run hooks or initialize services during render. Use roomId/reservationId/kind and account identity, never one global current room. The navigation helper is supplied during screen rendering; a target-data probe may call the selector without it. Build callbacks lazily and never invoke navigation from the selector. A future feature owner still needs lifecycle/data-loading adapters before activation.

Room bindings must include matching `roomId` plus a room with exact ID, valid role and Active/Closed status. Ready bindings must match reservationId and provide an explicit screen state. Params are projected only after existing assertRouteParams validation; tokens, identities and privileges remain excluded. Closed History additionally requires the actual room status to be Closed. No Active room is relabeled Closed. Data and callbacks from a mismatched room are withheld.

`navigateChecked` validates destination hints/branch, requires a binding for active matching, and requires external Matched data for MatchSuccess. RevealedChat/Call/Sharing additionally require the caller-authorized room-scoped mutual-reveal snapshot; calls/sharing require their specific capability. Device permission is still a separate screen gate, not inferred by navigation. Existing presentation-only reveal checks remain intact. Manually supplying navigation state is not authorization; wrappers withhold unauthorized data and successful presentations even when a route is entered directly.

## Back, identity and exit ownership

Every product route appears once across its documented owners. `getId` uses roomId (and kind where relevant) or reservationId so independent rooms cannot reuse each other's stack state. The route key never becomes a user-visible label; private display labels remain data props.

All native headers are hidden because existing screens own their compact headers/Back controls. Tab roots receive no Back callback. Details pop to the actual origin without Unmatch, LeaveRoom, reporting or logout side effects. UnmatchConfirmation and LogoutConfirmation use modal presentation and cancellation merely pops them; confirmation is caller-owned. No report callback, credential clearing or room mutation is implemented.

A bound RandomMatching/Ready route uses React Navigation usePreventRemove. Its future binding must supply `requestExit({reservationId, action})`, resolve **true only after cancellation/expiry/Matched reconciliation allows dismissal**, and reject/resolve false to remain. Hardware Back, header Back and Cancel share that removal guard; gestures are disabled for matching and MatchSuccess. When Matched wins a cancellation race, the future owner must publish the confirmed binding, open MatchSuccess with checked navigation, and return false to veto stale Back. A reset from confirmed success must be recognized as completed-operation cleanup, not a new cancellation. Duplicate exit requests are coalesced; stale completions after reservation/account change or unmount cannot dispatch. Missing exit integration blocks removal, with a generic notice. Unmount itself invokes no cancellation or Unmatch. Session-provider invalidation is a separate security reset, not a fake cancellation result.

A confirmed MatchSuccess Continue or Back resets completed matching routes to MainTabs/Chats plus the selected AnonymousChat. It does not close rooms, clear room caches, create messages or create a new reservation. Ready/Waiting uses the same reservationId; no mount/effect starts or rejoins a queue.

## Remaining activation blockers

- Real verified Firebase session restoration/provisional verification classification, structured errors and refresh/logout races are still unimplemented. Preserve credentials for inconclusive outages; a 403 alone is not verification evidence.
- App-wide providers and the single container must be mounted only after approval; the existing preview and legacy root were not replaced. Legacy admin routes are not registered in this architecture.
- Root recovery/ineligible notices are preparatory UI; real policy messages and appeal access require an approved caller contract. No ban or appeal classification is inferred here.
- Navigation-copy consolidation requires later permission to edit shared i18n; existing 284-key catalogs were preserved.
- Bottom tabs own bottom insets. Wrappers pass safeAreaEdges excluding bottom to tab roots, but existing HomeScreen and ChatRoomListScreen do not forward that prop. A separately approved minimal presentation change or validated inset-ownership strategy is needed to avoid duplicate bottom padding. Other custom header/inset behavior and native-stack gestures need real Android testing, including the preserved RN 0.86 native-screens workaround.
- Matching deadline/status recovery APIs and real matching adapters remain required. Never derive the 30-second deadline from navigation entry time.
- Current Firebase reporting closes the selected room on successful User or Message reporting. The UI shell performs no local closure; an explicit product/backend decision and confirmed-result reconciliation are required before wiring Report. Nothing here changes or conceals that contract.
- Future affinity/reveal/calls/media/location, full profile editing, avatar selection, AI Smart Match, AI Moderation and appeals remain gated pending backend contracts. No new product route or administration screen was added.

The smallest next step is a separately approved verified-session adapter contract and offline failure/race tests, keeping App.jsx unmodified. Actual service wiring and navigation activation require their own approval.

---

# Phase 2A — unmounted navigation foundation

## Scope and files

This directory is preparatory infrastructure. It registers no screens, mounts no
NavigationContainer, calls no services and exports no authorization provider.
The existing App.jsx, legacy AppNavigator, preview activation setting, Login,
Firebase/session code and LanguageProvider are unchanged. The development preview
remains available through its existing switch. Do not activate this directory yet.

- `routes.js`: 26 stable product route names, navigator-node names and three tab
  destinations. Navigator nodes are infrastructure, not additional product screens.
- `routeContracts.js`: numbered route ownership and JSDoc parameter contracts;
  `assertRouteParams` checks plain serializable hint shapes without mutating them.
- `sessionContract.js`: six future session-state names and evidence boundaries,
  not a state classifier, reducer, mock login or SessionProvider.
- `index.js`: exports the above contracts only.
- `__tests__/navigation.test.js`, `__tests__/jest.config.cjs`: isolated checks with
  the installed Babel/Jest packages, independent of native navigation mounting.

## Dependency audit

| Package                        | Manifest | Installed |
| ------------------------------ | -------- | --------- |
| React Native                   | 0.86.0   | 0.86.0    |
| React                          | 19.2.3   | 19.2.3    |
| @react-navigation/native       | ^7.3.8   | 7.3.8     |
| @react-navigation/native-stack | ^7.17.10 | 7.17.10   |
| @react-navigation/bottom-tabs  | absent   | absent    |
| react-native-screens           | ^4.26.0  | 4.26.0    |
| react-native-safe-area-context | ^5.5.2   | 5.8.0     |

The missing dependency is exactly `@react-navigation/bottom-tabs`. Recommend the
stable **7.x family** (explicit range `^7.0.0`) to match the installed Navigation 7
libraries, not an unversioned latest install or Navigation 8 migration. The exact
patch and its peer/dependency ranges must be verified and pinned in a separately
approved dependency step before installation. Registry metadata could not be
retrieved in this environment; no particular patch or native compatibility is
claimed verified. Review the [official 7.x bottom-tab documentation](https://reactnavigation.org/docs/7.x/bottom-tab-navigator/).
Do not install anything as part of Phase 2A. These modules import no navigation
package and cannot accidentally require the missing bottom-tabs package.

The current native-screens disable workaround in App.jsx remains intact. Native
stack/tab behavior with that workaround needs dedicated Android verification.

## Intended hierarchy (future activation, not existing code)

```text
App
  SafeAreaProvider (one app-wide owner, avoid redundant inset padding)
    LanguageProvider (one persistent language state owner)
      SessionProvider (real verified adapter, not implemented here)
        NavigationContainer (exactly one)
          RootNavigator
            bootstrapping / restoreUnavailable -> Splash states
            signedOut -> SignedOut stack: Welcome, Login, Register
            verificationRequired -> EmailVerification
            accountIneligible -> controlled Login state / applicable appeal info
            authenticated -> App stack
              MainTabs: HomeTab -> Home
                        ChatsTab -> ChatRoomList
                        ProfileTab -> MyProfile
              matching, chat, room management, editing and settings routes
            CommunityGuidelines / AboutEZone (shared existing product routes)
```

Signed-out entry Welcome versus returning Login needs an approved onboarding
preference, not an invented default flag. Information screens are shared
registrations, not duplicates counted as new screens. Detail/task routes belong
above tabs and have one registration each. UnmatchConfirmation and
LogoutConfirmation use modal stack presentation later. Use native Back behavior
and task-owned cancellation/recovery; navigating away must not close Active rooms.
No concrete navigator was created because its real session owner, screen shells
and bottom-tabs dependency are not ready. This is the safe implementation boundary,
not a placeholder navigator claiming those blockers are solved.

## Route contracts

The ordered source of the 26 contracts is `ROUTE_CONTRACTS`; tests compare route
names and numbering with docs/FRONTEND_NAVIGATION_PLAN.md. The route names remain
stable in both languages. Labels/titles must use centralized translations added
in the approved screen phase; do not translate route keys.

- ReadyConfirmation requires `{reservationId}`. A Waiting result keeps that same
  operation/route ID; navigation must never join again merely to refresh Waiting.
- MatchSuccess, AnonymousChat, ChatRoomDetails, ChatHistory,
  UnmatchConfirmation, AffinityIdentityReveal and RevealedChat require `{roomId}`.
- ReportUser requires `{roomId}` and permits an optional string `messageId`.
- VoiceVideoCall requires `{roomId, kind: 'voice' | 'video'}`.
- MediaLocationSharing requires `{roomId, kind: 'image' | 'camera' | 'location'}`.
- All other product routes take no params. Optional messageId should be omitted
  rather than passed as undefined/null.

Params contain opaque IDs only, not tokens, UIDs, email, display names, room
snapshots or privilege/status flags. The validator rejects unknown keys, routes,
blank/non-string IDs, invalid kinds, inherited records and accessor properties.
Its thrown TypeErrors are internal contract errors, not user-facing copy. Future
screen error handling must provide translated recovery rather than displaying
raw exception messages. Parameter shape validation is NOT an authorization gate.

ChatRoomList owns All/Active/Closed filters in feature state. Current backend
pagination has no server-side status filter: bounded paging must preserve its
cursor and cannot declare no results merely because one filtered page is empty.
ChatHistory is exclusively a read-only transcript of a specific authorized Closed
room. Current membership and Closed status must be fetched/verified by the feature
owner, not accepted from route hints. Historical room states need their existing
compatibility handling; never relabel them for navigation convenience.

The authenticated stack supports persistent Active rooms and immediate rematching;
room state is keyed by roomId in feature data, not a single global current chat.
Repeat-match prevention and reservation ownership remain backend responsibilities.
Future reveal/calls/media/location routes are contracts only: future server-confirmed
mutual consent and feature authorization are prerequisites, not local route flags,
model defaults or animations. No future feature has been made functional here.

## Session and screen migration blockers

The actual legacy navigator currently registers 21 screens, including Admin report
screens; the planning document's older count of 22 is historical. Existing routes
are untouched. The new 26-route contracts exclude Admin, MyReports and DeleteAccount
as separate mobile destinations. Administrative evidence review, bans and appeal
review belong to the separate future Web Admin Dashboard, never these contracts.

Current Splash checks a legacy locally stored JWT and imperatively resets to Home
or Login; its failure path clears legacy session keys. It does not establish the
proposed verified Firebase root states. Existing FirebaseChatRoomScreen is a useful
integration foundation but is not registered by the legacy navigator. The Firebase
login helper checks the backend session before returning credentials and the
sign-in helper stores its refresh token only after success. This does not preserve
provisional verification context. Restoration clears Keychain credentials for
401/403/404 and emits a generic Error, losing distinctions required by the new root.
No fake provider is supplied to conceal these limitations.

A separately approved real session adapter must distinguish:

| State                | Required boundary                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------ |
| bootstrapping        | No protected UI until restoration is conclusive                                            |
| signedOut            | Confirmed absence/invalidity or explicit user sign-out, not a generic transient failure    |
| verificationRequired | Verified facts that identify pending verification/activation; never infer it from any 403  |
| authenticated        | Firebase identity plus current backend Auth/profile eligibility, not merely a local token  |
| restoreUnavailable   | Retain credentials on temporary network/service failure and offer recovery                 |
| accountIneligible    | Controlled disabled/deleted/revoked/profile-ban/inactivity reason, without granting access |

Chat-only restrictions must remain distinct from full account bans. Applicable
warnings, restriction details and appeal submission/status stay inside the approved
26 screens. AI restriction and appeal policies are future backend work, not
implemented by this vocabulary. No HTTP or Firebase account checks occur here.

## LanguageProvider integration plan

Before activation, review moving the single provider ownership from the isolated
preview into app infrastructure above both signed-out and authenticated branches.
Avoid nesting a second LanguageProvider around the preview when that happens.
Keep provider and navigator identity stable on language changes; do not key either
by language or reset navigation in response to translation updates. Recompute
localized screen options via the hook without rebuilding route names, session
state, chat drafts or room stores. Only a real account/session boundary should
clear account-owned state. Keep the independent language preference across logout.
No provider was moved or added to the application root in this phase.

## Authorized shared UI correction

AppTextInput now presents the supplied error string directly in both its visible
polite accessibility region and the native accessibility hint. The hardcoded
English Error: prefix is gone. The existing API, error border, helper replacement,
font scaling and focus behavior remain unchanged. Callers own translated error
messages; no new dependency on LanguageProvider was introduced into the primitive.

## Verification and activation checkpoints

Completed checks: 34 new navigation-contract tests, 23 shared-UI tests (21 existing
cases retained plus 2 localized-error cases) and 25 localization/preview tests:
**82 passed, 0 failed, 0 skipped** across these selected suites. New/changed code
passed ESLint without warnings. Four navigation runtime modules and AppTextInput
compiled using the existing React Native Babel configuration. Static isolation
checks confirm no entry-point import of this foundation, the existing preview
path, and one existing product NavigationContainer. These checks do not establish
native root/tab transitions or backend authorization. The owner-enabled preview
flag remains true; the old default-false gate assertion was not modified or claimed
passing. The project-wide missing native Jest preset remains a separate setup issue.

No new navigator is mounted, so device tests of its tabs/root flows cannot be
performed honestly. No app was launched or backend/Firebase API accessed for this
phase. Normal entry-point behavior and the preview remain unchanged by construction;
real account startup and restoration were not executed. No Gradle build was needed
for these unmounted JS modules and the small string-only input correction.

Before activation, obtain explicit owner approval for each step:

1. Verify and approve the exact Navigation 7 bottom-tabs package/peer versions;
   install and validate without upgrading existing dependencies unnecessarily.
2. Review typed session outcomes, provisional verification, transient error
   handling and credential retention before changing the session helpers.
3. Approve single-root SafeAreaProvider/LanguageProvider/session ownership and the
   entry-point migration, preserving the screens workaround and developer preview.
4. Prepare reviewed localized screen shells for the existing 26-route scope; do
   not reuse legacy Admin or SQL-era API contracts as new product screens.
5. Construct root, signed-out, verification, authenticated stack and three tabs
   with one NavigationContainer. Keep future feature gates unavailable until real
   contracts exist; do not invent authorization or use fixtures in production.
6. Verify Android Back, session branches/recovery, account switching, language
   changes without resets, preserved reservations/drafts, Closed history and
   multi-room continuity before enabling the new root.

Stop at Phase 2A. None of these activation steps is implemented or authorized by
this directory's presence.

## Phase 2C.2 verification results

- Navigation contracts and new architecture/binding tests: 71 passed (37 new).
- Shared UI/screens/preview safety: 231 passed.
- Developer preview and artwork/catalog: 74 passed.
- Shared localization: 25 passed.
- Total: 401 passed, 0 failed, 0 skipped.
- Scoped navigation ESLint: 0 warnings/errors; Babel: all 15 navigation source modules compiled.
- Real dependency graph compiled with existing Android Metro configuration to a temporary file outside the repository. Only environment color-variable warnings appeared.
- No navigator was mounted in Android; no hardware Back, gesture, tab layout or real session behavior is claimed runtime-verified. Jest navigator hosts were mocked for registration and binding tests.
- Scope: 12 new files and this README modified, all under src/app/navigation. App.jsx, index.js, existing route/session contracts and contract barrel, dependency manifests, product screens, services, shared i18n/theme/artwork, developer preview, backend and approved specifications remain unchanged from the phase-start snapshot. No commit/push or production Firebase access occurred.

## Phase 2C.3 handoff update

An unmounted, framework-independent session model and offline tests now live in [../session/README.md](../session/README.md). They reuse the same six session states and project only status/accountKey for this RootNavigator. They implement no Firebase provider, network/storage adapter or production integration. The provider/data-loading/native activation blockers above remain; no navigation source or App.jsx wiring changed in Phase 2C.3.
