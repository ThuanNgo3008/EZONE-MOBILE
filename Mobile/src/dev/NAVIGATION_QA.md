# Phase 2C.6 — isolated Android navigation QA

The Phase 2C.6.1 and Phase 2C.6.2 follow-ups below record native restoration and
keyboard checks. Earlier findings remain as historical records, including issues
that reappeared during the later pass.

## Activation and boundary

In `Mobile/App.jsx`, temporarily set `ENABLE_NAVIGATION_QA = true`, run the
existing Metro server, and launch the Android debug app. Restore it to `false`
after review. It is **false in the delivered source**. The existing
`ENABLE_SHARED_UI_PREVIEW = true` remains the default development behavior.
Neither preference is read from route params, storage, a server or a deep link.
Both developer roots are guarded by `__DEV__`; release still selects the existing
legacy AppNavigator. The existing `enableScreens(false)` workaround is unchanged.

Hierarchy: outer SafeAreaProvider → LanguageProvider → isolated QA state →
developer rail → inner SafeAreaProvider for the reduced product viewport → exactly
one NavigationContainer → the existing RootNavigator and its existing stacks/tabs.
The second native safe-area provider belongs only to this QA frame: the rail
already consumes the system top inset, so the product viewport must measure its
own native insets below it. A JS-only context override did not fix native padding.
There is no second product navigation system or VerifiedSessionProvider mount.

OFFLINE QA opens a scrollable developer modal. Select a layout, then use actual
product tabs/buttons or the explicit route controls. Layout selection is manual,
not sign-in. VI / EN switches the existing LanguageProvider without resetting
the navigation tree. The fixed app layout uses an opaque QA reset key, not a UID.
The actual six session branches can be selected; not every branch received a
separate native screenshot in this pass.

## Fixtures and callbacks

- Four existing local rooms retain their stable IDs: three Active, one Closed.
  Two independent Fox rooms have distinct caller-provided conversation labels.
- Active room → Anonymous Chat; Closed room → read-only Chat History. Details,
  Report, Settings, Edit Profile and informational routes use existing wrappers.
- Chat is disconnected and has no send callback. Drafts can be edited, but no
  message delivery is invented. Older-history pagination appends one local page.
- Login/Register inputs are ignored by a generic intent callback; values are never
  retained by the QA controller or logged. Verification controls do not verify an
  account. No Report, Unmatch, logout-credential or reveal mutation is supplied.
- Matching scene selection is manual. Ready is scoped to the sole QA reservation
  ID and shows a **static 17 seconds**, not a running server deadline. Ready does
  not advance to Waiting or Matched. Exit only leaves a fixture, not a real queue.
  Matched artwork can only be selected explicitly; animation cannot create it.
- No reveal/call/media/location capability fixture is provided. The existing
  scope/authorization gates remain in place. Route params never establish access.

## Runtime findings and corrections

Actual Android debug APK build and installation succeeded using existing caches.
The QA navigator ran on emulator-5554. No Firebase emulator, Firebase service,
backend, real account or production session adapter was started by this QA path.

Corrected issues:

1. Duplicate top safe-area padding in the QA frame: measure the reduced native
   product viewport below the developer rail.
2. Extra bottom padding above tabs: forward the existing tab-root safeAreaEdges
   through Home/ScreenShell and ChatRoomList. Non-tab defaults are unchanged.
3. Initial Ready fixture omitted its reservation-owned binding ID and was rejected
   by the real scopedBinding guard. The fixture now supplies only the known QA ID,
   rejects other reservation IDs, and is tested through scopedBinding. No production
   guard was weakened.

Observed navigation:

| Area | Actual result |
| --- | --- |
| Welcome/Login/Register | Welcome actions open the existing routes; Register also opened using QA controls; hardware Back returned to Login with its input retained. Login itself has no direct Register CTA, so a direct Login → Register product action was not verified. |
| Verification | Verification fixture rendered; actions remain intent-only. |
| Tabs | Home, Chats, Profile rendered; tab switching worked; hardware Back from Profile returned to Chats with Closed filter retained. |
| Active room | Conversation 02 opened its own chat, Fox details and Report form; successive Back presses returned through details/chat/list. Submission stayed disabled. |
| Closed history | Closed conversation 03 showed a read-only transcript with no composer; local older-page action worked. |
| Information | Profile → Settings → Community Guidelines; Settings language change updated UI. |
| Matching | Searching rendered one Fox and no partner connector. Ready/Waiting rendered two original animals, solid connector, pending partner and countdown under headline. Hardware Back exited the Waiting fixture. |

Representative layout coverage, not a claim of all 26 screens in every combination:

- Approximately 412dp (1080px / density 420), 100%: vi/en entry, tabs, chat,
  details, report, Closed history and Settings/information checks.
- 360dp (density 480), 100%: informational layout observed.
- 360dp, 150%: vi/en Chats, English Home/Welcome, Vietnamese Ready/Waiting and
  scrollable QA controls inspected. Long labels wrapped; no horizontal overflow
  was visible in those captures. Long Ready content requires vertical scrolling.
- Approximately 412dp, 150%: Vietnamese Welcome/Home rendered. Subsequent touch
  automation/captures were unreliable, so no further interaction pass is claimed.
- Login keyboard was observed at 412dp/100%; changing language preserved entered
  sample text. Chat keyboard avoidance, multiline composer growth, transcript
  scroll gestures, Matched → chat continuation and native Reduced Motion remain
  incomplete runtime checks. Existing offline presentation/navigation tests pass;
  they do not substitute for these missing device checks or measured FPS.

Screenshots and temporary logs/bundle are outside the repository under
`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/phase2c6/`.
Useful captures: 19-chats-no-bottom-gap, 21-details-02, 27-closed-history,
31-tab-history-back, 34-settings, 40-welcome-360-en-150,
44-chats-360-vi-150, 57-waiting. PNG names describe individual captures;
intermediate captures are not all successful checks. Later captures became stale
or black despite the activity being resumed; the final default preview was not
visually reconfirmed. Default selection is verified by executable entry tests.
Density was restored to 420, font scale to 1.0 and the temporary handwriting
setting to its prior absent value. No app data was cleared. The existing language
preference is retained (Vietnamese at the end of QA).
The owned Metro process and debug activity were stopped after verification; restart
Metro and the debug app for the next review. No emulator/app data was reset.

## Outstanding native blockers

**Activity restoration crash:** changing density/font scale while a native stack
was open produced `Screen fragments should never be restored` from
`ScreenStackFragment`. The existing MainActivity has no restoration factory.
A fresh debug launch permitted continued fixed-configuration QA. This is a
discovery in the existing native setup, not evidence that legacy startup was
tested against the same recreation case. Do not approve production activation
until separately addressing and retesting recreation/process restoration.

The installed react-native-screens README documents setting
`supportFragmentManager.fragmentFactory = RNScreensFragmentFactory()` before
`super.onCreate(savedInstanceState)` in MainActivity. Review that exact installed
version guidance in a separately authorized native configuration fix; no Android
source was changed here. `enableScreens(false)` did not prevent the observed case.

A development warning toast appeared over the tabs at large text. Its full cause
was not captured; it was not suppressed or declared resolved. Anonymous Chat's
existing empty Lavender avatar slot also remains; this phase did not redesign it.
The attempted read-only DevTools connection was rejected by Metro's origin check;
that check was not disabled or bypassed. It did not provide a warning diagnosis.

## Verification and release isolation

| Selected offline suite | Passed | Failed | Skipped |
| --- | ---: | ---: | ---: |
| Session, including provider/manual tests | 211 | 0 | 0 |
| Navigation contracts | 71 | 0 | 0 |
| Shared UI/product shells | 233 | 0 | 0 |
| Developer preview/QA | 90 | 0 | 0 |
| Localization | 25 | 0 | 0 |
| Total | **630** | **0** | **0** |

Scoped ESLint passed without warnings; Babel compiled 24 changed/navigation files.
Android `app:assembleDebug --offline --console=plain`: BUILD SUCCESSFUL, 234 tasks
(24 executed, 210 up-to-date), with existing Gradle deprecation warnings.
React test-renderer deprecation notices remain in existing test suites.

Executable entry tests force the QA preference both on and off in release and
verify neither developer root is imported. They also verify default dev preview,
QA-only dev imports, fixture release fail-closed behavior, scope ownership and no
credential-bearing local module in the QA import graph. A minified Android bundle
generated with `--dev false` while QA was temporarily enabled contained none of
the QA title/account-key/reservation markers. This is not a release APK runtime
test. No release authentication bypass was introduced.

## Smallest next milestone

First fix and retest the separately scoped native restoration issue, investigate
the warning, then finish the missing device checks with a healthy emulator.
After approval, mount the existing real provider behind a distinct development
activation boundary and test restoration/logout/lifecycle against an explicitly
authorized isolated environment. Never reuse navigationQASession as a production
provider. Bind forms and feature callbacks incrementally, preserving backend
eligibility, room membership and account-generation ownership checks. No generic
403 → verification inference, real Firebase activation or release-root replacement
is authorized by this phase. Report/Unmatch, matching, SignalR and all future
identity/media/call features still require their approved live adapters/tests.

## Phase 2C.6.1 — native restoration fix and QA completion

### Source changes and root cause

Only two files have a final content change relative to the start of this follow-up:

- `Mobile/android/app/src/main/java/com/mobile_frontend/MainActivity.kt`
- `Mobile/src/dev/NAVIGATION_QA.md` (this report)

App.jsx's existing QA flag was temporarily enabled for device testing and restored
to **false**. No screen, navigator, provider, service, manifest, artwork, dependency
or existing test was changed. All prior modified/untracked work was preserved.

The saved exception showed Android FragmentManager instantiating ScreenStackFragment
from saved state through its default constructor. The installed ScreenFragment
constructor deliberately rejects that operation. MainActivity had no custom
fragment factory. The installed 4.26.0 RNScreensFragmentFactory replaces restored
library fragments with AutoRemovingFragment, allowing React to rebuild its screens
without duplicated native fragments.

MainActivity now installs that factory **before** calling
`super.onCreate(savedInstanceState)`. This follows both the
[version-specific library instructions](https://github.com/software-mansion/react-native-screens/blob/4.26.0/README.md#android)
and [React Navigation Android setup](https://reactnavigation.org/docs/7.x/getting-started/).
The original activity delegate, component name and Fabric setup are unchanged.
There is no `super.onCreate(null)`, manifest change, package upgrade, or removal of
the existing `enableScreens(false)` compatibility workaround.

### Actual Android results

The fixed APK was built and installed over the existing app, without clearing data.

| Check | Observed result |
| --- | --- |
| Cold launch | QA Welcome rendered after Metro loaded; later the default Shared UI Preview was selected again with QA disabled. |
| Live font-scale recreation | Changing 100% → 150% with nested Anonymous Chat open caused `wm_relaunch_resume_activity` and `wm_on_create_called`; no restoration exception. Returning to 100% also passed. |
| Live density recreation | Changing approximately 412dp → 360dp with nested Fox room Details open passed; restoring density 420 also passed. |
| Background/foreground and Recents | Android Home and Recents were exercised; tapping the app card returned to the same Waiting route. Hardware Back then left that isolated reservation fixture. |
| Process/task restoration | With Closed History in the task, Home was allowed to settle, then `am kill com.mobile_frontend` removed the background process (PID 1487 became absent). Starting the existing task created PID 4476 and rendered QA Welcome without the fragment exception. An earlier immediate kill attempt did not evict the process and is not counted as a process-death test. |
| Tabs and nested routes | Home/Chats/Profile, room 02 → Anonymous Chat → Fox Details, Closed History, Report form and Profile → Settings rendered. Back returned Settings → Profile → prior Home tab. |
| Match Success continuation | Manually selected QA Matched artwork rendered two animals, mutual checkmarks and the original interlocking bubbles. Continue opened `preview-room-a` as Anonymous Chat. No matching API or animation-created outcome occurred. |
| Closed history / scrolling | Read-only Closed transcript had no composer; actual swipe gestures moved long chat/history content. |

The QA layout/session and navigator are deliberately in memory: activity/process
recreation restarts at signed-out QA Welcome rather than persisting the app layout,
reservation, draft or room route. Language preference persists independently.
This is safe reconstruction, not proof of real Firebase session restoration or
production navigation-state persistence. The real provider remains unmounted.

Layout coverage included approximately 412dp at 100% and 150%, and 360dp at 100%
and 150%. Both Vietnamese and English were exercised on representative screens:
412dp normal-size Matching/chat and large-text Home/Chats/Details, 360dp large-text
Welcome/Waiting and normal-size Home/History/Profile/Settings/Report. This was not
an exhaustive 26-screen × language × font-scale matrix. Long Vietnamese text
wrapped with vertical scrolling where needed; no horizontal overflow was seen in
the inspected states. The compact QA rail truncates long route names intentionally.

### Keyboard finding — unresolved

Synthetic local draft input accepted two lines; the composer grew to show both
after keyboard dismissal. Android Back dismissed the keyboard without leaving
chat, and switching vi → en preserved the draft. Send remained disabled and no
message was persisted or marked delivered.

**The Android keyboard covered the composer while open** at approximately
412dp/100%. Thus keyboard avoidance/content resizing does **not** pass. The
manifest already declares adjustResize, but the Android KeyboardAvoidingView in
`AnonymousChatScreen.jsx` has no avoidance behavior and the edge-to-edge native
viewport remained full height. A separately scoped IME/inset-layout correction
and device regression are required; this native restoration task did not change
the product chat layout or silently claim the keyboard problem was fixed.
The exact effective IME-inset handling should be diagnosed in that correction,
rather than assuming changing the manifest alone will solve it.

### Native Reduced Motion and animation evidence

The installed Android AccessibilityInfo implementation reads
`Settings.Global.TRANSITION_ANIMATION_SCALE`. QA temporarily changed the existing
setting from 1.0 to 0; the **real native** isReduceMotionEnabled result was true.
No reducedMotion prop or fake accessibility response was injected.

Spaced screenshots showed static Waiting and Searching content with the setting
enabled. RGB pixel comparisons of the product scene (excluding the system clock)
had no changed bounds. With the setting restored to 1.0, Waiting card motion and
Searching waves/ellipsis produced changed scene pixels. The artwork, single Fox
Searching state, absent pre-candidate connector and pending Ready presentation
remained intact. These are native frame observations, not measured FPS or a full
animation-performance benchmark. The setting was restored to its original value.

### Development warning — diagnosed, not suppressed

Exact warning:

> Passing an object as the argument to 'navigate' is deprecated. Use 'navigate(name, params, options)' instead.

The in-app LogBox placeholder only says "Open debugger to view warnings" and has
an empty component stack. Reading the inspector's actual console event supplied
the call stack: BottomTabBar's tab-press handler calls CommonActions.navigate
with the route object. Installed source confirms:

- `@react-navigation/bottom-tabs` **7.8.8**,
  `src/views/BottomTabBar.tsx:408`: `CommonActions.navigate(route)`.
- `@react-navigation/routers` **7.6.0**,
  `src/CommonActions.tsx:133`: emits the deprecation warning.
- `@react-navigation/native` remains **7.3.8**.

The visual owner is the existing MainTabsNavigator/BottomTabBar, but the deprecated
call is in the installed dependency, not a project onPress implementation. No
render-time exception/component error stack was supplied, and none is invented
here. The warning is reproducible when switching tabs and is **unresolved**.
Fix through a separately approved compatible dependency alignment; packages were
not upgraded, node_modules was not patched, and no warning filter/custom tab-bar
workaround was introduced. It did not prevent the verified tab navigation.
Local inspector requests used Metro's required Origin header; origin checks stayed
enabled. Only offline fixture/component diagnostics were inspected.

### Black/stale frames — independent diagnosis and recovery

Initially, ADB screenshots and the Windows emulator window both showed a black
app. Android Home rendered, the app process was alive/resumed, Metro served the
correct QA flag, and the actual React tree contained NavigationQA/RootNavigator/
Welcome. There was no new AndroidRuntime exception. This was a genuine app-surface
rendering symptom in that emulator session, not merely a failed screenshot tool
or evidence of successful app rendering. Graphics logs included emulator vsync
timebase warnings, but they do not prove a specific GPU root cause.

A normal emulator reboot without wiping data restored visible QA rendering.
After a later interruption the emulator process was absent; the same existing AVD
was relaunched with `-no-snapshot-load`, retaining its disk/app data. Fresh actions
then produced coherent captures, including native recreation and process-death
tests. There is no evidence that Metro failure or the original fragment exception
caused these recovered black frames. The exact graphics cause remains unproven;
do not describe it as a code defect fixed by the fragment factory.

Evidence is outside Git in the sibling `phase2c6_1/` directory under the same
visualizations root as the Phase 2C.6 evidence above. Useful PNGs:
`14-matched-settled`, `20-chat-english-draft`, `22-live-font-recreation`,
`28-details-02`, `29-live-density-360-150`, `37-waiting-reduced`,
`42-recents-settled`, `43-recents-return`, `50-history-360-vi-100`,
`55-restored-settled`, `63-settings-en`, `68-report-en`, and
`80-default-preview-settled`. Keyboard captures include the IME's clipboard
suggestion strip and are not suitable as public product screenshots.
Lifecycle event files record actual Android create/relaunch events. The final
post-recovery AndroidRuntime error capture was empty.

### Final checks and remaining activation boundary

- Android debug build: **BUILD SUCCESSFUL**, 234 tasks (28 executed, 206 up to
  date). Existing Gradle deprecation warnings remain.
- Session 211 + navigation 71 + shared UI 233 + developer preview/QA 90 + i18n 25
  = **630 passed, 0 failed, 0 skipped** across 27 selected offline suites.
- An intermediate shared-UI run while the local QA opt-in was still true failed
  three default-preview gate assertions. After restoring the delivered flag to
  false, all 233 shared-UI tests and all 90 dev tests passed without changing or
  weakening tests. Session/navigation tests also passed unchanged.
- Scoped ESLint passed without warnings; Babel compiled 19 entry/QA/navigation
  files. Existing react-test-renderer deprecation notices remain.
- Executable release-gating tests again force QA true/false under `__DEV__=false`
  and verify legacy startup without importing either developer root. A generated
  release-mode bundle also contained none of `Offline Navigation QA`,
  `offline-qa-layout-` or `qa-reservation-1`. No release APK or live authentication
  was executed.
- QA flag is false; legacy release startup and existing default developer preview
  remain selected. Density 420, font scale 1.0, transition scale 1.0, absent
  handwriting override and original Vietnamese language were restored.
- The default Shared UI Preview was visibly reconfirmed after a fresh launch.
  Local Metro is left available on 127.0.0.1:8081 for review; the running debug
  app is the existing offline component preview, not the QA or production root.

The native restoration correction is ready for review. Keyboard-safe chat layout
remains a UI activation blocker; the dependency warning needs a separately approved
resolution. Real provider activation still requires explicitly isolated mobile
Auth/backend endpoints, credential/lifecycle runtime verification and approved
feature adapters. None of the QA fixture sessions constitutes real authorization.
No production Firebase, Backend, real credentials, package installations, data
migration, commit or push was used in this phase.

## Phase 2C.6.2 — chat keyboard correction and activation-readiness checks

### Root cause and minimal correction

AnonymousChatScreen previously set KeyboardAvoidingView behavior only on iOS;
its Android behavior was undefined. With the current edge-to-edge viewport the
existing manifest adjustResize setting did not keep that composer above the IME.
The composer is in normal flex layout, not absolutely positioned. It is a root
feature-stack screen outside the main tabs, so tabBarHideOnKeyboard is not the
relevant correction. No global tab offset or additional safe-area padding was
introduced.

Anonymous Chat now reuses the existing EntryKeyboardLayout from EntryLayout:
Android height avoidance, iOS padding avoidance, and a measured enclosing frame
Y coordinate for keyboardVerticalOffset. This handles the QA rail/nested stack
without a fixed guessed offset. Revealed Chat already used that helper; its
keyboard behavior did not need replacing. EntryLayout itself is unchanged.
AndroidManifest.xml, MainActivity.kt, ScreenShell and all navigation configuration
remain unchanged in this phase. The existing RNScreensFragmentFactory restoration
fix and enableScreens(false) workaround are preserved.

At 360dp/150% the Revealed attachment menu also clipped the Vietnamese Location
label to "Vị". Its two text actions now have minWidth 120 and maxWidth 100%,
allowing the existing flex-wrap menu to keep both labels readable. No new controls,
permissions or feature implementations were introduced.

Draft maps, roomId/senderRole ownership, closed-room restrictions, the 2000-character
limit and 48–144dp multiline input bounds are unchanged. Keyboard dismissal does
not constitute room closure. No message is appended or draft cleared as fictional
successful delivery.

### Scoped developer fixture additions

NavigationQA has manual controls for a second anonymous room and an explicitly
fictional Revealed layout for preview-room-a. The latter defaults off, accepts only
that fixture room, and supplies only the synthetic display name "QA Partner".
It uses the existing route/access gates without modifying them. Its attachment
callbacks record a generic local intent; Send and calls have no execution callback.
There is no Firebase, account, consent, real disclosure, upload or location access.
Changing layout resets the optional Revealed fixture. Both fixture factories and
the QA root reject release execution. This is not production feature authorization.

### Actual native verification

Used mounted RootNavigator with the offline Navigation QA root, not just standalone
screen mounts. Existing API 35 AVDs were used without installing packages or SDKs.
Density 420 gives approximately 411dp; density 480 gives 360dp on these displays.
This was a targeted matrix, not every language/navigation/font combination:

| Configuration | Actual observations |
| --- | --- |
| ~411dp, 100%, gesture | Anonymous short and long multiline drafts above IME; bounded growth and internal input scrolling; Vietnamese/English switching retained the draft; hardware Back dismissed IME. Revealed multiline draft, menu open and both local attachment intents worked. |
| ~411dp, 150%, gesture | Anonymous and Revealed inputs/controls remained above IME; live font recreation completed. |
| 360dp, 150%, gesture | Both composers above IME; stacked room B did not overwrite the room A draft; return restored A; repeated focus/dismiss worked. Attachment label clipping was discovered here. |
| 360dp, 100%, three-button | Anonymous input and Send target visibly above IME. Revealed input was also inspected; an attempted attachment click used the wrong English accessibility label, so that attempted click is not a pass. |
| 360dp, 150%, three-button | After the label-spacing fix, Vietnamese Media and Location labels rendered in full; menu, plus, input and Send target remained above IME. |

The disabled Send state is intentional: all fixtures are disconnected and provide
no send transport. No live sending, backend authorization, real reveal or delivery
was tested. Input controls retained native accessibility labels; TalkBack was not
executed. No measured FPS or physical-device compatibility claim is made.

Actual navigation checks covered Home/Chats/Profile tabs, room-list to Anonymous
Chat, Chat Details and Back, scrollable Closed History without composer, Searching
and hardware Back, and manually selected Match Success followed by Continue to
preview-room-a. Match Success was selected explicitly, not triggered by animation.
A screen capture taken 1.2 seconds after navigation sometimes still showed the
previous screen although the QA rail had changed; later settled captures were
inspected rather than counting route labels alone as visual proof. Searching and
Success were observed, not profiled as a motion-performance test.

Live density/font changes recreated the activity and returned the in-memory QA
root to its signed-out fixture without the old fragment-restoration exception.
This does not establish persistence of drafts or navigation across process death.
The second AVD's density 420, font 1.0, gesture navigation and absent handwriting
override were restored, along with its original English preference. The first AVD
was stopped; its handwriting override was restored before stopping, but its final
language was English rather than its original Vietnamese. No app data was cleared.

### Evidence and runtime limitations

Local captures and logs are outside the repository:
`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/phase2c6_2/`

Representative captures:

- `12-anonymous-keyboard-draft.png`: ~411dp short draft above IME.
- `19-anonymous-long-keyboard.png`, `22-input-internal-scroll.png`: bounded
  multiline growth and internal scrolling.
- `64-revealed-attachments-keyboard.png`: Revealed menu above composer/keyboard.
- `78-revealed-412-150.png`, `84-anonymous-412-150.png`: larger text checks.
- `104-anonymous-360-150.png`, `106-return-revealed-a.png`: separate stacked
  rooms and retained draft after Back.
- `119-three-keyboard-draft.png`: 360dp/100% three-button composer proof.
- `134-attachments-360-150-threebutton.png`: fixed Vietnamese labels at 150%.
- `148-history-scroll.png`, `158-success-settled.png`, `160-room-settled.png`:
  actual history/matching/room regression views.
- `162-default-preview.png`: delivered default component preview reconfirmed.

Some IME suggestion strips contain unrelated existing clipboard suggestions.
Keep those full captures private; they are not public product screenshots. The
clipboard was not cleared or altered to conceal them.

The first AVD developed stale/delayed rendering and, after reboot, an EZone native
SIGSEGV in libart.so (fault 0x10, pool-2-thread-1; Systrace.beginSection / ReactHostImpl
instance task). Evidence is in native-crashes.txt. Several system/Google processes
also crashed during emulator boot. A second existing AVD completed the keyboard
and navigation checks; its final crash buffer contains system/Google crashes but
no com.mobile_frontend crash. This does NOT prove the first crash was only an
emulator problem. Its precise cause remains unresolved and separate from the
former fragment-restoration exception. Do not claim all native runtime instability
has been fixed. Existing black/stale-render concerns remain open.

### Final checks and changed paths

- Session: 211 passed; navigation: 71; shared UI: 235; developer preview/QA: 91;
  localization: 25. **633 passed, 0 failed, 0 skipped**, 27 selected offline suites.
- Added three regressions: measured Android offsets/draft retention for Anonymous
  and Revealed Chat, and explicit room-scoped/intents-only/release-rejected Revealed
  fixture behavior. Existing assertions were preserved.
- Scoped ESLint: zero warnings/errors. Babel: eight relevant files compiled.
- Final offline Android debug build: **BUILD SUCCESSFUL**, 34s, 234 tasks
  (24 executed / 210 up-to-date). Existing Gradle deprecation warnings remain.
- Release-mode minified JS bundle generated outside the repository. None of
  Offline Navigation QA, offline-qa-layout-, qa-reservation-1, QA Partner or the
  explicit Revealed fixture label occurs in it. Executable release gate tests
  also passed with local preview preferences forced on and off. No release APK
  runtime or live authentication was exercised.
- ENABLE_NAVIGATION_QA is restored to false, matching its phase-start contents.
  Existing default SharedUIReview is visible; production navigation is unactivated.
  Local Metro remains available for review on 127.0.0.1:8081; the second AVD is
  running the default offline preview. No hosted Firebase process was started.
- Bottom Tabs 7.8.8 / Routers 7.6.0 deprecation warning, Gradle notices and
  react-test-renderer deprecation notices remain. No dependencies were patched,
  upgraded, installed or suppressed.

Eight phase-specific changed paths (pre-existing repository changes preserved):

1. Mobile/src/features/chat/screens/AnonymousChatScreen.jsx
2. Mobile/src/features/chat/screens/RevealedChatScreen.jsx
3. Mobile/src/dev/NavigationQA.jsx
4. Mobile/src/dev/navigationQAFixtures.js
5. Mobile/src/dev/__tests__/navigationQA.test.jsx
6. Mobile/src/shared/ui/__tests__/chatShells.test.jsx
7. Mobile/src/shared/ui/__tests__/remainingShells.test.jsx
8. Mobile/src/dev/NAVIGATION_QA.md

### Readiness decision

The targeted keyboard correction is ready for owner review. Phase 2C.7 planning
and further isolated QA can proceed after approval, but real app/provider activation
is not unconditionally cleared: investigate the native crash/render instability,
resolve the existing dependency warning under separate approval, and establish
explicitly isolated Auth/backend mobile endpoints and runtime credential/session
checks before mounting real providers. Current production provider URLs were not
used. No Backend, Firebase services, session security, artwork or browser prototype
changes, real credentials, production access, commit or push occurred.

## Phase 2C.7 — already-running emulator and conditional integration (2026-11-20)

### Device discovery and non-destructive Android gate

The owner requested use of the running emulator, superseding new-AVD creation.
`adb devices -l` returned only emulator-5554; `emu avd name` identified Pixel_9.
Android API 35, x86_64, fingerprint
`google/sdk_gphone16k_x86_64/emu64xa16k:15/AE3A.240806.043/12960925:userdebug/dev-keys`.
Actual `getconf PAGE_SIZE`: 16384 bytes. It is NOT the proposed standard 4 KB AVD.
Boot completion was 1 and initial uptime approximately 798 seconds. No AVD was
created, reconfigured, cold-booted, restarted, wiped or shut down in this pass.

Android Home and settled Settings screenshots were inspected. Settings and Display
Settings launched, Back/Home transitions worked, ADB remained responsive and
Activity Manager stayed available. system_server retained PID 661. The crash buffer
was identical before/after these initial checks. Older Google Messaging and Play
services crashes in ART were recorded rather than concealed. The limited current
non-restart Android gate passed, allowing preparation of isolated development
integration; this was not an assertion of long-term emulator stability.

### Unmounted development integration prepared

App.jsx now has a separate `ENABLE_SESSION_INTEGRATION_QA = false` preference behind
`__DEV__`, using a deferred import. It was NEVER enabled in this pass. Existing
component preview preference, NavigationQA preference and legacy release selection
are preserved. Neither developer preference can enable a release fixture.

SessionIntegrationQA composes SafeAreaProvider, LanguageProvider, the REAL existing
VerifiedSessionProvider with an explicitly injected adapter factory, one
NavigationContainer and the existing RootNavigator. A nested safe-area provider
bounds the product viewport beneath the developer rail, as in the existing QA.
There is no competing navigator or replacement session model.

sessionIntegrationPorts injects in-memory credential storage and a fake transport
into createFirebaseSessionAdapter. It NEVER invokes global fetch, native config,
Firebase, Backend or Keychain. URLs are recognized locally, not requested. Only
fixed synthetic example.invalid credentials are accepted; arbitrary real-looking
Login inputs cannot obtain a fixture identity. Secrets stay inside the adapter
and credential ports, not React Context/navigation. A new owner/process starts
with empty credentials. Existing adapter generation, serialized credential,
provider cleanup and account-key navigation reset behavior are reused unchanged.

Manual, externally labeled developer controls exercise fixture A/B sign-in,
registration-bound restricted verification, renewal/revalidation, backend denial,
503 unavailability, logout and failed credential deletion through actual adapter
operations. These are synthetic responses, not real Firebase emulator tokens or
successful production authentication.

Prepared presentation bindings: Login/Register submit to the existing session
actions; verification refresh uses refreshVerificationStatus; logout confirmation
uses signOut. Existing pure navigation callbacks still own Welcome/forms,
Guidelines/About, Settings and tab navigation. The existing room fixtures supply
room-list/detail/read-only-history/anonymous chat bindings with authoritative
fixture roomIds. There is no send transport, matching result, report submission,
profile update, reveal, call or sharing implementation. The Register form binding
alone does not complete a live registration/verification workflow; the explicit
restricted fixture control demonstrates the registration-receipt-bound path.
Resend remains unavailable because no safe session action exists for it here.

### Runtime blocker: EZone default startup crashed

EZone was not installed on this running device. The existing debug APK was
installed with `adb install -r`, without clearing data. Default startup was then
attempted while the new offline build was running. The new integration opt-in
remained false throughout. No injected integrated root was mounted.

The pre-existing debug APK exited after approximately 12 seconds. Fresh native
trace at 16:15:53 (+07) identifies com.mobile_frontend, PID 6775 / TID 6839,
thread name `.0.2.2:8081/...`, SIGSEGV / SEGV_MAPERR, fault address 0x40.
Top frames: libart.so ArtMethod::PrettyMethod, GetOatQuickMethodHeader,
StackVisitor::WalkStack and GC Thread::VisitRoots/MarkCompact. This is separate
from the earlier Systrace/ReactHostImpl trace. Its cause is NOT established.
Android Activity Manager remained available and system_server remained PID 661.
A new Google search-process native crash was also recorded during this session;
that does not prove the EZone crash is solely an emulator defect.

Activation/runtime work was stopped at this new app-specific failure. The fresh
build subsequently succeeded, but its output was not reinstalled/retried as an
unapproved loop of emulator experiments. Therefore it is not claimed to have
passed runtime startup. The earlier RNScreensFragmentFactory correction remains
untouched; no new fragment-restoration failure was established here.

Not executed against the new integrated root: authenticated/signed-out runtime
flows, verification, tabs, chat keyboard, language changes, logout reset,
foreground revalidation, activity recreation or process restoration. Their prior
phase results are not reused as current runtime verification.

### Fresh offline verification

- Session: 211 passed (11 suites).
- Navigation: 71 passed (2 suites).
- Shared UI and entry gating: 235 passed (6 suites).
- Developer QA including 12 new integration checks: 103 passed (7 suites).
- Localization: 25 passed (2 suites).
- TOTAL: **645 passed, 0 failed, 0 skipped**, 28 suites, newly executed here.

New tests use the real provider and actual session adapter with the injected ports:
initial restoration, eligible sign-in without native/global I/O, credential privacy,
403 denial without inferred verification, 503 recovery, account switching/logout
navigation keys, registration-bound restriction, failed deletion visibility, and
empty credentials for a new process-equivalent owner. Release tests force the new
opt-in on/off under __DEV__=false and verify only the legacy root is imported.
Static composition checks verify one container and explicit provider injection.
Existing session tests continue covering stale responses, single-flight refresh,
foreground lifecycle and cleanup races; these were not new Android checks.

An initial new assertion incorrectly expected verificationRequired after sync 400.
Inspection of the existing adapter regression established the actual contract:
restoreUnavailable / verification_unresolved. The new test now asserts that exact
fail-closed result; production behavior and existing tests were not changed.

Scoped ESLint passed with zero warnings; Babel compiled four files. Offline Android
debug build PASSED in 2m18s, 234 tasks (24 executed, 210 up-to-date). Existing Gradle
and react-test-renderer deprecations remain. No release APK or release JS bundle
was generated in this pass; release isolation was tested by executable entry gates.

### Changed paths and evidence

Phase-specific changes only:

1. Mobile/App.jsx
2. Mobile/src/dev/SessionIntegrationQA.jsx (new)
3. Mobile/src/dev/sessionIntegrationPorts.js (new)
4. Mobile/src/dev/__tests__/sessionIntegration.test.jsx (new)
5. Mobile/src/dev/NAVIGATION_QA.md

All pre-existing modified/untracked work is preserved. Backend, native source,
services, session security, navigation contracts, artwork, dependencies and browser
prototype are unchanged. Both navigation/integration QA flags remain false.

Evidence directory outside Git:
`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/phase2c7-existing-emulator/`

Key files: settings.png; crash-before.txt; crash-after.txt;
crash-after-default-startup.txt (full app-specific stack); app-default-startup.png;
android-build.txt; session-final.txt; navigation-final.txt; ui-final.txt;
dev-final.txt; i18n-final.txt. No real account or production access occurred.

The owner-running emulator is left running. No AVD restart/shutdown is authorized
or performed. The task-started local Metro process is stopped after evidence
collection. The debug app installation remains; it was not uninstalled or cleared.

### Readiness and next boundary

Phase 2C.7 is PARTIALLY IMPLEMENTED and BLOCKED for native activation, not complete.
The unmounted development composition and offline checks are reviewable, but no
live integration or release readiness is claimed. Reproduce/diagnose the native
startup failure on a separately approved reliable environment, preferably an
available authorized physical Android development device, before further activation.
Do not keep restarting or replacing the owner-running AVD without approval.

Real Firebase integration additionally needs approved isolated Auth/backend endpoint
configuration, real token/credential lifecycle QA and owner-approved feature
adapters. Generic 403 does not establish verification; some 401 and sync 400 remain
ambiguous; returning-unverified classification remains unresolved; provisional
verification credentials remain memory-only. Successful backend reporting closes
the selected room. None of these backend business rules was changed. The existing
Bottom Tabs/Routers warning and other deployment limitations remain open. No
production Firebase, real credentials, commit or push was used.

## Phase 2C.7.1 — native APK startup investigation (2026-11-20)

### Confirmed evidence, not an inferred project fix

Used the existing owner-running emulator-5554 (Pixel_9), API 35 / x86_64,
16384-byte pages. No AVD was created, modified, restarted, wiped or stopped.
The original crash is in **com.mobile_frontend**, PID 6775 / TID 6839, not
system_server. Timestamp 16:15:52 (+07); thread `.0.2.2:8081/...`; SIGSEGV /
SEGV_MAPERR, fault 0x40; process uptime 12 seconds. The actual text tombstone was
read and preserved from /data/tombstones/tombstone_02 without root or device changes.
Full available pre-existing logcat and new reproduction logs were captured; logs
that had already rotated out cannot be reconstructed.

Original chain:
ArtMethod::PrettyMethod -> GetOatQuickMethodHeader -> StackVisitor::WalkStack ->
Thread::VisitRoots -> MarkCompact::ThreadFlipVisitor. Lower frames include Java
ReentrantLock, Okio AsyncTimeout/RealBufferedSource and the Metro-loading thread.
The earlier ReactNoCrashSoftException says onWindowFocusChange occurred before
React context was ready. SoLoader/JNI initialization and native loads succeeded;
no captured fatal Java/Kotlin exception or JNI-detected error establishes the cause.
The soft exception is recorded, not suppressed or assumed causal.

**PrettyMethod is a downstream diagnostic crash site.** A read-only copy of the
EXACT emulator libart.so was inspected using the already-installed llvm-objdump.
The GetOatQuickMethodHeader return address in the tombstone corresponds to the
call at 0x564c78 invoking PrettyMethod while formatting a LogMessage. Its literal
is `Check failed: existing_entry_point != nullptr` (rodata VA 0x49a4a). This is
stronger evidence than guessing from the top stack frame: ART was reporting a
failed compiled-method-entry invariant during GC stack walking and crashed while
formatting that report. This is a native CHECK diagnostic path, not proof of an
uncaught Java exception. Why the method entry/stack state was invalid remains
UNRESOLVED: runtime/JIT/GC defect, earlier corruption or another cause has not been
isolated. Do not describe the method-name formatter, Hermes, React Navigation,
page size or the host hypervisor as the established initiating cause.

### Installed APK versus current artifact

Installed ID and current Gradle ID: com.mobile_frontend. Version code 1 / name 1.0;
minSdk 24, target/compile SDK 36; installed primary ABI x86_64, no secondary ABI.
Both APKs package arm64-v8a, armeabi-v7a, x86 and x86_64. Installed update time was
2026-11-20 16:15:39 (+07).

Installed base.apk, the phase-start current debug APK, AND the freshly rebuilt
artifact have the identical SHA-256:
`E8AB4E7A5F725A06E6089913A50E0983EEFF2FA05643DB29E9DFE60E8FD603E2`.
Signing certificate SHA-256 also matches:
`fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c`.
The previous report's "pre-existing" wording did not establish a stale artifact.
It is now ruled out as a differing-APK explanation for this capture. No reinstall
was performed because it would install identical bytes. No unrelated app was
replaced and no app data was cleared. Debug JS comes from current local Metro,
not an embedded immutable JS snapshot; APK equality alone does not establish JS
bundle equality. Current flags/source were inspected independently.

### Native compatibility inspection

Installed node packages: React Native 0.86.0, screens 4.26.0, SVG 15.16.1.
Generated BuildConfig confirms Hermes=true and New Architecture=true. App.jsx's
existing enableScreens(false) workaround remains. MainActivity still installs
RNScreensFragmentFactory before super.onCreate(savedInstanceState); the installed
DEX contains its type reference. No native/Gradle/dependency change was made.

Build Tools 36 zipalign `-c -P 16 4` PASSED. All 36 packaged 64-bit ELF libraries
(18 x86_64 and 18 arm64-v8a) have PT_LOAD p_align >=16384 and offset/vaddr congruence
at 16 KB. This includes the packaged RN/Hermes/generated native dependencies.
These checks follow the Android alignment methodology:
https://developer.android.com/guide/practices/page-sizes
They rule out a demonstrated ZIP/ELF alignment failure, not every possible runtime
assumption about page size. 32-bit compatibility is not inferred from this check.

### Controlled Android observations

Both integration flags were false for three app-only cold launches, using the
unchanged APK and current offline preview JS. Local Metro was started and its JS
bundle was preloaded before the first launch. All three reached visible default
SharedUIReview (PIDs 7010, 7100, 7224). Preloading/caching is a changed diagnostic
condition, not a confirmed repair or sufficient causal comparison with the old
crash. No cache was cleared, runtime patched or exception suppressed.

The existing SessionIntegrationQA preference was then temporarily enabled. Actual
real-provider/real-adapter composition with injected fake network and in-memory
credential ports survived startup (PID 7314). Observed checks:

- Welcome -> Login -> Back; Welcome -> Register -> Back.
- Fixture A sign-in publishes authenticated only through adapter/provider handling.
- Home / Chats / Profile tabs; room-list -> the intended Anonymous room -> Back.
- Profile -> Settings; Vietnamese and English switching.
- Settings -> logout confirmation -> signed-out tree; Back did not restore the
  protected tree. Subsequent fixture sign-in worked.
- App-task/activity replacement using Intent flags 0x10008000 completed in the
  same process and displayed a newly signed-out root, without a fragment exception.
  This tests replacement/reinitialization, not saved-instance-state restoration.

An initial `--activity-new-task` command was unsupported and is NOT counted as a
pass; it was corrected to supported numeric Intent flags. The multiline-input
attempt was obscured by Android/Gboard's existing stylus onboarding sheet. Its
screenshot is NOT evidence of a correct multiline composer; no system setting was
changed to bypass it. App process restart was attempted (new PID 8151) but its
four-second capture was blank/loading. The QA flag was restored afterward;
therefore no successful process-restoration/no-fixture-leak VISUAL result is claimed
for that attempt. Existing offline security tests cover the new-owner empty-store
rule, but do not replace that outstanding native check.

The crash buffer was byte-for-text identical before and after ALL these bounded
observations: no new EZone, system_server or other crash entries. The previous
intermittent crash is retained as unresolved; passing retries do not mark it fixed.
Final default SharedUIReview was inspected after restoring flags. No live Firebase,
Backend, Keychain credentials, SignalR, messaging, matching or report operation was
executed. This is not a complete Phase 2C.7 runtime sign-off or live-auth test.

### Fresh final verification and scope

Newly executed in this phase, not copied from the prior report:

- Session 211; navigation 71; shared UI 235; developer QA 103; localization 25.
- **645 passed, 0 failed, 0 skipped**, 28 suites, including executable release gates.
- Scoped ESLint: zero warnings; Babel: four relevant existing files compiled.
- Offline Android debug build: PASSED, 14 seconds, 234 tasks (24 executed / 210
  up-to-date). Output SHA-256 remains identical to the installed APK.
- Release-mode minified JS bundle produced outside the repository. Markers
  Isolated session integration, offline-integration-key, Offline Navigation QA,
  offline-qa-layout- and qa-reservation-1 are all absent. No release APK was run.
- Existing Gradle, react-test-renderer and Bottom Tabs/Routers limitations remain.

Only **Mobile/src/dev/NAVIGATION_QA.md** has a lasting phase-specific edit.
App.jsx was toggled temporarily for authorized QA and restored to exactly its
starting flags: navigation QA=false, session integration QA=false, existing shared
preview=true. No source-code correction, test change, dependency, native/Gradle,
Backend, service, UI/artwork or security-policy modification was justified or made.
All earlier modified/untracked work is preserved; no commit, push or deletion.

Evidence outside the repository:
`C:/Users/ASUS/.codex/visualizations/2026/11/03/01a1a050-d680-7563-ad6d-24673ec37966/phase2c7_1/`

Key files: ezone-tombstone-original.txt; logcat-before.txt;
reproduction-full-logcat.txt; original-startup-filtered.txt;
art-method-disassembly.txt; libart-readonly.so (unmodified evidence copy);
elf-alignment.json; installed-base.apk (unmodified evidence copy);
default-attempt-1/2/3.png; default-repeats.json; session-initial.png;
session-authenticated.png; session-settings-vi/en.png; session-signed-out.png;
session-activity-replacement-actual.png; session-process-restart.png (inconclusive);
final-default-preview.png; final-crash-buffer.txt; five suite logs and android-build.txt.
Task-started log capture and Metro are stopped after evidence collection; the
owner-running emulator and its installed application/data remain intact.

### Decision / remaining blocker

Confirmed initiating project defect: **none established**. Exact crash mechanism
is narrowed to ART GC stack walking / failed method-entry invariant and downstream
CHECK formatting. Ultimate cause is still unresolved, so no speculative project
fix was applied. Native startup is demonstrated working in this bounded session,
but intermittent-crash remediation and production readiness are NOT established.

Before live Firebase/root activation: complete the remaining native lifecycle and
keyboard checks, and validate on an authorized reliable physical Android device
or another separately approved comparison environment. Any proposed ART/JIT,
architecture, dependency or system-image change needs separate approval and a
controlled comparison; do not disable Hermes, flip architectures or patch ART as
a guessed fix. Keep real mobile Auth/backend endpoints explicitly isolated before
credentials/runtime tests. The existing ambiguous 403/401/sync-400 classification,
returning-unverified gap, memory-only provisional verification and report-closes-room
semantics remain unchanged.
