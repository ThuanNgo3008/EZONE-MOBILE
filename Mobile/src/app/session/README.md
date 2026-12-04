# Phase 2C.4 — Firebase session adapter (implemented, unmounted)

This adapter milestone implements real REST/Keychain composition. Phase 2C.5 now adds an **unmounted** React provider; see [PROVIDER_INTEGRATION.md](PROVIDER_INTEGRATION.md) for its current lifecycle contract, activation blockers and verification results. Neither milestone mounts navigation or changes App.jsx. Automated verification uses injected fake network/storage only. No successful live Firebase authentication is claimed.

## Modules and ownership

| File | Responsibility |
|---|---|
| `adapterContract.js` | Existing operation vocabulary, safe facade receipts and lifecycle interface. |
| `responses.js` | Existing pure interpretation of actual backend response fields; unchanged in this phase. |
| `sessionModel.js` | Existing six states, private subject context, generation/ticket guards. Adds normalized local failures and narrowly recognized renewal rejections. |
| `credentialManager.js` | One serialized queue for reads, saves and clears. Immediate generation invalidation; checks before each queued operation and after native completion. Detects explicit false results and malformed stored values; queue survives rejection. |
| `firebaseAuthTransport.js`, `meTransport.js`, `meEligibility.js` | Existing status-preserving password sign-in, `/me` transport and standalone eligibility helper; unchanged. |
| `sessionTransport.js` | Secure Token REST renewal and actual backend register/sync endpoints. Preserves status/body without logging secrets. |
| `sessionAdapter.js` | Complete asynchronous owner using the existing pure model, transports and credential queue. Injected I/O/clock/timers; no React dependency. |
| `nativeSessionAdapter.js` | Explicit factory binding existing app configuration and dedicated Keychain helpers, with read-back verification. No config/Keychain loading until factory invocation. |
| `signInCoordinator.js` | Compatibility wrapper for the previous offline exercises, delegating to the SAME adapter with in-memory storage. No competing sign-in implementation. Never production composition. |
| `index.js` | Pure-model barrel remains unchanged. Import the real factories through their explicit files. |

All paths in this document are Mobile-relative unless identified as repository-root paths.

The pure model's Symbol is only an in-memory type fence, not cryptographic authentication. Never rehydrate a stored authenticated snapshot or accept observations from screen/route data. Backend authorization remains authoritative on every protected request.

## Public adapter interface

`createFirebaseSessionAdapter({baseUrl, apiKey, fetchImpl, storage, onAccountInvalidated?, now?, requestTimeoutMs?, setTimer?, clearTimer?})` creates an inert owner. Storage supplies readToken/saveToken/clearToken. The native composition uses an internally shared credential manager to preserve ordering across owner replacement.

- `signIn({email,password}, {registrationVerification?}?)`
- `register(RegisterDto)` — sends fullname/email/password/majorCode/cohort/birthYear/interests only; no confirmation password or invented backend fields.
- `restoreSession()`
- `refreshSession()`
- `resolveEligibility()`
- `refreshVerificationStatus()`
- `signOut()`
- `getNavigationSession()` — frozen `{status, accountKey}` only.
- `getSnapshot()` — adds normalized `reason`, `pending` and `cleanupRequired`; never credentials, UID, email, profile or rooms.
- `subscribe(listener)` — returns unsubscribe; observers receive safe snapshots. Observer exceptions do not change credential acceptance.
- `dispose()` — invalidates obsolete work, aborts requests, removes timers/subscriptions and invalidates account resources. Preserves persisted credentials. Explicit signOut is required to delete them.

Async methods return a safe receipt `{accepted,status,reason}` and, where applicable, `verificationEmailSent` or `cleanupComplete`. `accepted` means this operation completion belongs to the current owner, NOT that authentication succeeded. Callers must inspect status. Obsolete completions return accepted=false, even if their wire request succeeded.

`onAccountInvalidated({accountKey})` is a **synchronous, account-scoped** invalidation boundary. The eventual owner must detach/stop connections and invalidate caches/drafts for that OLD key, and generation-guard its own outstanding data requests. Do not perform unscoped asynchronous cache deletion against whatever account is current later. Throwing or returning a promise fails closed. No actual chat/SignalR cache is integrated here.

## Authentication and restoration

### Sign-in / account switching

1. Start a new model generation immediately, remove prior account scope and abort older requests/timers.
2. Serialize dedicated credential deletion and invoke scoped invalidation. Failed cleanup blocks even the Firebase sign-in request and is reported without native error details.
3. Send Firebase signInWithPassword using the existing transport. Validate nonempty localId/idToken/refreshToken and a positive integral lifetime.
4. Keep tokens private. Auth success alone selects bootstrapping; it cannot open authenticated navigation.
5. Request `/api/firebase-session/me` with that ID token and require success=true plus the exact expected userId.
6. Save the refresh credential before publishing authenticated status. Native composition verifies it by reading back through the same queue. Access is rechecked for expiry after slow persistence.
7. A first `/me` 401 permits one renewal and recheck. A subsequent 401 after renewal requires sign-in and coordinated cleanup; no retry loop.

An explicit new identity intent deliberately forgets the previous account. A fresh sign-in denied by `/me` is not persisted; its recoverable candidate remains private in memory for retry. Generic 403 does NOT mean verificationRequired. 404 requires the endpoint's expected message-shaped profile response; empty/HTML route responses do not prove a missing profile.

### Startup restoration and refresh

Read only Keychain service `ezone.firebase.session`, renew through the Secure Token endpoint, bind its user_id to the expected current principal when one exists, then call `/me`. A token in Keychain, a Firebase user object or an access-token renewal never grants access by itself.

Repeated simultaneous restores or refreshes join the same promise. A different non-identity operation while busy returns accepted=false / operation_pending instead of starting conflicting work. Explicit sign-in/register/logout can supersede old work. Refresh responses for another principal are rejected before `/me` or persistence.

No credential means signedOut without network. Network errors, timeouts, 429, 5xx, malformed responses and unknown provider/configuration errors remove eligibility without deleting existing recovery credentials. After a valid renewal, rotated credentials are persisted even if `/me` is unavailable/denied, preserving recovery without granting access. A new unapproved sign-in and provisional verification remain distinct from this restoration policy.

Only confirmed renewal HTTP 400/401 carrying TOKEN_EXPIRED, INVALID_REFRESH_TOKEN, USER_DISABLED or USER_NOT_FOUND requests terminal cleanup. Unknown errors do not prove revocation. A generic backend 401 is not labeled with a guessed account cause. Body-independent backend statuses (401/403/429/5xx) survive unreadable or non-JSON error bodies.

Wire fields and renewal errors follow the [Firebase Auth REST reference](https://firebase.google.com/docs/reference/rest/auth#section-refresh-token). No SDK auth-time claim is reconstructed or rewritten by this adapter.

### Restricted registration verification

A successful backend registration receipt with userId, emailVerificationRequired=true and a boolean verificationEmailSent is authoritative only for that current onboarding attempt. Delivery=false still confirms account creation. Registration itself does not sign in.

Only an explicit registrationVerification sign-in for that same receipt/principal may select verificationRequired. These provisional tokens stay **memory-only**, including renewed tokens while backend eligibility remains denied. No registration receipt or verification flag is restored from local storage. A different Auth principal is rejected.

Verification synchronization success does not grant app access: renew claims and call `/me` again. Sync 400 remains verification_unresolved because it conflates unverified and unavailable accounts; sync 401 permits renewal/recheck without pretending to know the cause. Unexpected failures do not fabricate activation. Only eligible `/me` allows persistent credentials and authenticated navigation.

## Races, expiry and storage failures

- Every async operation captures a model generation/ticket and a separate storage generation. Every completion is checked before state publication or scheduling credential mutations; the canonical pending ticket controls principal binding.
- A native mutation already executing cannot be cancelled. New writes queue behind old in-flight writes/clears. Queued stale clears/writes are skipped before starting; late results cannot publish authentication.
- Native factory replacement disposes the previous owner but retains the SAME credential queue. An older native clear cannot run after a newer owner's write.
- Logout removes local access immediately and increments generations before awaiting cleanup. Failure leaves signedOut with cleanupRequired=true and cleanupComplete=false. Automatic restoration stays blocked; explicit logout/sign-in can retry cleanup.
- A failed/partially successful save never publishes authenticated access and attempts serialized removal. Failure of that removal is explicitly reported; no raw storage error is returned.
- A native operation that never settles can block the storage queue; it is not safe to bypass an in-flight mutation with another independent queue. Local logout still removes access immediately, but physical deletion cannot be guaranteed while Keychain is unavailable. Process restart after a failed deletion may still find the old credential; backend validation remains mandatory.
- HTTP operations have a 15-second default deadline (configurable positive duration up to 120000ms), cover response-body reading, and abort/settle even if injected fetch ignores AbortSignal. Logout/disposal aborts request deadlines promptly.
- Local token lifetime is conservatively counted from request start, not delayed response receipt. The expiry timer and snapshot read can only REMOVE access. No automatic background Firebase loop is started. JS suspension/clock changes mean the future AppState owner must revalidate on foreground and route request rejection appropriately. Server middleware remains authoritative.
- Losing previously eligible access invalidates its account-scoped resources without Unmatching rooms, deleting Firestore data or clearing global storage. A cleanup-hook failure blocks recovery until explicit cleanup succeeds.
- No language operation, AsyncStorage access, global logout claim, password persistence or token logging exists here. Language preference remains owned by the unchanged LanguageProvider.

## Existing integration reuse and boundaries

- `src/services/firebaseStorage.js`: unchanged dedicated getFirebaseRefreshToken/saveFirebaseSession/clearFirebaseSession helpers. Native binding verifies actual postconditions because these wrappers discard Keychain boolean results. Their pre-existing user changes are preserved.
- `src/services/firebaseSession.js`: unchanged legacy sequencing helper. Its generic errors, indiscriminate 401/403/404 clearing, eager persistence and omitted expiry metadata prevent reuse as this adapter's black box.
- `src/services/api.js`: inspected for the existing Firebase sign-in/renewal wire contract; NOT imported. Legacy SQL/custom-JWT APIs and storage are not used.
- Existing `firebaseAuthTransport.js`, `meTransport.js` and pure response/model modules are reused rather than reimplementing sign-in or eligibility rules.
- `src/app/navigation/RootNavigator.jsx`: unchanged and unmounted. Its eventual owner receives only getNavigationSession(), never tokens, private subjects or raw adapter state.
- `src/shared/i18n/LanguageProvider.jsx`: unchanged; language key `@ezone/preferences/language/v1` survives logout. Keep one app-wide provider above session branches.
- Repository-root backend controllers/services were inspected read-only. No backend changes, schema changes or migration are included.

## Backend gaps and navigation activation blockers

1. `/me` 403 lacks stable reason codes separating email verification from inactive/banned/deleted profiles. Returning unverified users cannot reliably select the verification branch; generic denial remains accountIneligible. Fresh registration evidence is the only supported provisional route.
2. Middleware 401 intentionally conflates disabled/deleted/revoked/invalid credentials; the adapter cannot name the precise condition. Sync 400 also conflates causes. No English-message guessing is used.
3. Provisional verification does not survive process termination. A separately approved authoritative returning-user classification/restoration design is required for that UX. No backend fields/endpoints were invented.
4. There is no mounted SessionProvider, one-owner AppState lifecycle, navigation root or screen callback binding yet. Native factory replacement is safe, but the intended application architecture still owns one adapter per running app session.
5. Real account-scoped caches, SignalR shutdown/reconnect and their async request-generation guards require explicit binding and tests. The hook is present; real connections were not exercised.
6. A private authenticated-request credential boundary for future chat/matching integrations remains separate from public navigation snapshots. Do not expose tokens through routes/getScreenProps to solve it.
7. Existing backend host/configuration must be verified for the target environment and use HTTPS for real deployment. This phase does not change configuration or perform live sign-in. Do not run the legacy session owner alongside the new owner after activation.
8. Native Keychain, app restart/background behavior and live Auth acceptance are not runtime-proven by offline mocks or the debug build.

## Original Phase 2C.5 handoff (now implemented; activation still pending)

1. Build an **unmounted** React session owner around this adapter and test subscription, disposal, foreground refresh and account-scoped invalidation with injected ports.
2. Bind signed-out login/register/verification callbacks incrementally through the existing navigation contracts. Add returning-unverified failure UX only from an approved authoritative contract.
3. Prepare exactly one SafeAreaProvider / LanguageProvider / session owner / NavigationContainer hierarchy, with release-safe developer preview behavior and a reversible, separately reviewed activation diff.
4. After explicit activation approval, make EZone 2.0 the only visible root and retire the legacy session owner. Verify Android Back, both languages, expiry, logout/account switching and persistence using an authorized isolated runtime environment.
5. Integrate chat/matching data and SignalR separately through private, account-scoped request adapters. Do not infer those integrations are complete from session tests.

Stop before changing App.jsx or activating navigation.

## Phase 2C.4 verification results

- Session suites, including all pre-existing manual tests: **174 passed** (10 suites).
- Navigation: **71 passed**; UI/screens/preview gate: **231 passed**; developer preview: **74 passed**; localization: **25 passed**.
- Total selected offline regression coverage: **575 passed, 0 failed, 0 skipped** (25 suites). 71 tests were added to the prior 103 session cases.
- The old pure-directory assertion now checks the four actual pure modules; production I/O lives in explicitly tested composition files. Existing coordinator fixtures now include required token lifetime and a start gate for the account-switch race. Assertions were retained, not relaxed; fixtures dispose their owners/timers.
- Scoped ESLint: no warnings/errors. Babel: 22 session source/test files compile with existing configuration.
- Offline Android `app:assembleDebug`: **BUILD SUCCESSFUL**, 234 actionable tasks (24 executed, 210 up-to-date). Existing SDK XML version mismatch and Gradle deprecation warnings remain. The sandbox initially denied the external Gradle cache lock; the authorized build then used the existing caches without installing dependencies.
- This debug build checks native compatibility, not runtime execution of an unmounted adapter. No live Firebase account, production database, emulator, SMTP or real Keychain operation was used by automated tests.
- No dependency installation, backend changes, navigation activation, commit or push.
