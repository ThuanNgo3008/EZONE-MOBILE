# Phase 2C.5 — Verified session provider (unmounted)

`VerifiedSessionProvider.jsx` now owns the existing Session Adapter through React Context. **App.jsx, index.js, existing navigation, screens, Firebase services and LanguageProvider are unchanged.** Importing the provider does not create an adapter or start restoration. It starts only on an explicitly committed provider mount; no such mount exists in the real application.

## Files and public interface

- `VerifiedSessionProvider.jsx`: private Context, committed adapter ownership, subscription, actions, AppState handling and teardown.
- `providerContract.js`: explicit safe-field projections, known reason categories and recoverability metadata. No HTTP, credentials, authentication decisions or alternative session states.
- `__tests__/VerifiedSessionProvider.test.jsx`: lifecycle fixtures plus real-adapter tests with fake network/credential ports.
- `__tests__/jest.config.cjs`: includes existing `.test.js` and new `.test.jsx` suites.
- This document and the README handoff pointer.

Exports:

| API | Purpose |
|---|---|
| `VerifiedSessionProvider` | One session owner, defaulting to the existing explicit native adapter factory. No navigation container or screens. |
| `useVerifiedSession()` | Frozen safe session/error/restoration/pending metadata plus actions. |
| `useNavigationSession()` | Only `{status, accountKey}`, matching RootNavigator's existing trusted-input contract. |
| `useSessionActions()` | Stable methods forwarding to the actual adapter. |
| `useSessionNavigation()` | `{session, sessionActions: {retry, signOut}}`, compatible with RootNavigator/NavigationIntegration. |

Context fields are `session`, `reason`, `cleanupRequired`, `error`, `isBootstrapping`, `isRestoring`, `hasRestored`, `isPending`, `pendingOperations`, and `actions`. Reasons are normalized internal categories; UI must localize them instead of displaying raw provider/server text. `error` is null for ordinary informational states, otherwise `{category, recoverable}`. The recoverable flag does not start retries.

Actions are `restoreSession`, `signIn`, `register`, `refreshSession`, `refreshVerificationStatus`, `resolveEligibility`, `signOut`, and `retry` (alias of refreshSession, which restores when the adapter has no candidate). No resend method, fake backend API, setter for session status or local authenticated boolean was invented.

Action receipts project only accepted/status/reason and optional cleanupComplete/verificationEmailSent. `accepted` means the current operation completed; it does not mean eligible. Context never uses a receipt to grant navigation access: it rereads the adapter's trusted model snapshot. Extra secret/profile/room fields and unknown error messages are not spread into Context or Navigation. Passwords remain transient action arguments, not React state or Context values.

## Adapter and trust boundary

The provider reuses `createNativeFirebaseSessionAdapter` by default. The factory is invoked inside an effect, never during render. All seven operations, getSnapshot, subscribe and dispose are checked against the actual existing interface. Neither the pure session model nor the production adapter was changed in Phase 2C.5.

There is no initialSession/initialUser/token/eligible prop. Backend eligibility and generation/credential rules remain owned by the existing adapter/model. The provider can **remove** access on an unexpected local adapter failure; it cannot independently grant it. Successful Firebase token acquisition alone remains insufficient. Existing navigation gating and accountKey-based stack resetting remain unchanged.

`createAdapter`, `appState`, and `onAccountInvalidated` are trusted composition/test ports, captured for one committed ownership. They must not come from route data, screens or user input. Changing them requires an explicit remount; language/presentation rerenders do not recreate the owner. Test fake adapters verify React wiring only and are not alternative authentication implementations. Real-adapter tests supply synthetic HTTP metadata through injected fake fetch/storage.

## Lifecycle and concurrency

1. First render is fail-closed bootstrapping, with no caller-supplied authorization state.
2. The committed effect creates one adapter, subscribes to safe snapshots, registers AppState, and starts restoration exactly once for that ownership.
3. Ordinary rerenders/language changes do not restore again. React StrictMode effect replay disposes the obsolete owner and creates a fresh one; each committed ownership restores once. The existing native factory retains its serialized credential queue across replacement.
4. A transition from a non-active state to active rereads the snapshot (also observing expiry after JS suspension). Eligible, provisional, ineligible or unavailable sessions receive one coordinated refresh when idle. Duplicate active events do nothing.
5. A pending restore, sign-in, registration, refresh, verification or eligibility operation is allowed to finish; no foreground retry is queued behind it. Signed-out/logout states do not auto-restore. Outages have no polling or timer-driven retry loop. A later foreground transition or explicit retry can try again where supported.
6. Same-method non-identity requests join one provider promise. The adapter retains its own single-flight and transaction-generation protections. Explicit sign-in/register/logout supersede prior provider-operation bookkeeping; old receipts cannot overwrite current loading/error state. The provider does not replace the adapter's authentication state machine with another reducer.
7. Logout calls the adapter synchronously so local access is revoked before credential deletion completes. Native deletion failure is propagated as cleanupComplete=false and cleanupRequired=true; no successful deletion is fabricated.
8. Unmount first marks the owner inactive, detaches AppState/subscription, then disposes the adapter. Pending completions, old subscriptions and actions cannot update React state or initiate requests after teardown. Disposal does not mean logout or physical credential deletion.

An unexpired previously validated session may remain authenticated during a background refresh, following the existing adapter policy. Expiry or any resulting authorization failure removes access; a local provider error also gates access. Foreground refresh does not claim instantaneous detection of server changes before the request completes. Server REST and Hub authorization remain authoritative.

Unexpected adapter/getSnapshot errors are sanitized and fail closed. A later explicit, accepted action may recover only by rereading the authoritative snapshot. Failed factory/AppState setup disposes partial resources and leaves actions unavailable; correct configuration and remount rather than starting continuous initialization retries.

## Account cleanup boundary

The injected `onAccountInvalidated({accountKey})` is forwarded to the existing adapter. It must synchronously invalidate resources belonging to that OLD opaque scope, including caches/drafts, room subscriptions, pending account-owned operation generations and event listeners. It must be idempotent and handle null keys. It must not clear language preferences, Unmatch rooms, delete Firestore data or issue unscoped asynchronous cache deletion.

Future SignalR integration must synchronously detach/gate old listeners and abort/supersede account-owned operations, then handle any asynchronous transport stop privately under the old scope. Returning a promise or throwing from this hook fails closed. The default is intentionally a no-op because no chat/SignalR resources are connected in this phase. Do not describe those resources as integrated or runtime-tested.

Native credential cleanup remains the adapter's responsibility through its serialized queue. The provider never calls Keychain, Firebase helpers or AsyncStorage directly. A failed physical deletion can leave credentials on disk; local logout remains revoked, but storage deletion cannot be guaranteed during native failure. Existing adapter limitations for never-settling native operations remain. Unmount cannot publish a later cleanup result to an absent React tree; use explicit signOut when deletion confirmation is required.

Keep one application session owner. Nested providers are rejected; do not mount independent competing application roots/providers. Single-instance backend deployment restrictions from the previous SignalR work remain unchanged.

## Navigation compatibility — documentation only

The approved future hierarchy remains:

```text
SafeAreaProvider
  LanguageProvider
    VerifiedSessionProvider
      NavigationContainer
        RootNavigator
```

An eventual owner component inside these providers can read `useSessionNavigation()` and pass its session/sessionActions to RootNavigator. RootNavigator continues to own NavigationIntegration and its existing account-key reset. **No container or owner component was added/mounted here.** Product screen bindings still require explicit getScreenProps/callback integration; exposing provider actions does not wire Login, Register, verification forms, chat or matching automatically. Tokens must not enter getScreenProps or route params.

The actual LanguageProvider stays above session branches and retains `@ezone/preferences/language/v1`. The provider has no language dependency or global storage cleanup. Tests use the unchanged real LanguageProvider to verify language/action ownership stability and preference retention across logout.

## Backend gaps and runtime limits

- Generic `/me` 403 cannot prove verification is required or identify the exact profile denial. Returning unverified users still need an approved authoritative classification strategy.
- Generic 401 cannot precisely identify every disabled/deleted/revoked/invalid credential cause. No reason is guessed from English exception messages.
- Verification-sync 400 remains ambiguous. Sync success still needs renewal and eligible `/me`.
- Registration-bound provisional credentials remain restricted and memory-only, including renewed tokens while eligibility remains denied. Process restart does not restore a fabricated verification flag.
- The provider does not implement resend delivery, token exposure to future API clients, backend changes, new endpoints, profile loading, chat/matching/SignalR integrations or production root mounting.
- AppState event behavior, real Keychain, process kill/restart and live authentication are not device-runtime proven by React tests or the debug build. A release environment must use the approved secure backend configuration.
- The default native factory still uses the existing app configuration and Google Auth REST endpoints. Offline injection does not make the native factory emulator-safe. Before mounting it, approve and verify a genuinely isolated runtime endpoint/credential setup (including any separately required emulator-aware mobile transport work). Do not let an existing stored credential trigger an unintended production restoration.

## Verification

- Provider/lifecycle additions: **37 passed**; existing session tests: **174 passed**. Session total: **211 passed**, 11 suites.
- Existing navigation: **71 passed**; shared UI/screens: **231 passed**; developer preview: **74 passed**; localization: **25 passed**.
- Total selected offline coverage: **612 passed, 0 failed, 0 skipped** (26 suites).
- Tests cover bootstrap, valid/no-credential restoration, real-adapter sign-in/denial/provisional flows, outages, foreground/expiry, deduplication, logout/restoration/refresh/account-switch races, StrictMode replay and stale ownership, unmount, Keychain cleanup failure, injectable cleanup, secret projections, snapshot/action/factory failures, language persistence and inactive entry points.
- Test cleanup awaits aborted request promises and leaves React microtasks native while controlling request/expiry timers. It asserts zero remaining timers and AppState subscriptions after teardown; no assertion was relaxed to hide a leak.
- Scoped ESLint: no warnings/errors. Babel compiled all **25** session source/test files.
- Offline Android debug build: **BUILD SUCCESSFUL**, 234 actionable tasks (24 executed, 210 up-to-date). Existing Gradle deprecation warnings remain. This does not prove runtime execution of this unmounted provider.
- No live Auth, production Firestore, SMTP, native Keychain operation or actual SignalR connection was exercised. No packages installed; no commit/push.

## Smallest safe Phase 2C.6 procedure (requires approval)

1. Review a narrowly scoped root-composition change: exactly one SafeAreaProvider, app-wide LanguageProvider, this provider, one NavigationContainer, and the existing RootNavigator. Preserve release-safe developer preview access and the existing native screens workaround.
2. Bind only session restoration, signed-out auth/registration/verification callbacks and bootstrap retry/signOut. Define the returning-unverified failure UX from existing authoritative evidence; do not invent a status.
3. Keep unsupported feature screens/data bindings explicitly unavailable. Prepare the private authenticated-request and account-resource cleanup bindings separately before connecting chat/matching/SignalR.
4. Test the proposed root with injected offline adapters and Android Back/language transitions first; confirm the old and new session owners cannot run concurrently.
5. Only after separate activation/runtime authorization and isolated endpoint verification, enable the native composition and test persistence, restart/foreground/expiry/logout/account-switching. Until that setup exists, native root review must use explicitly injected offline ports. Do not point tests at production Firebase or replace the legacy root implicitly.

Stopped before root activation.
