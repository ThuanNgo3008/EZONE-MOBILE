# Native shared UI review (development only)

## Visual Fidelity Fix 2A: original native SVG artwork

With the existing development preview enabled, tap **Animal artwork**, or choose
**Screen: Animal Artwork** in the selector. No entry-point or product navigation
change is needed. The gallery is development-only and has no backend integration.

Fox and Panda use direct react-native-svg primitives ported from the unchanged
120 × 120 browser SVG masters. Friendly and Waiting select the original smile
and thinking-mouth paths. The gallery shows 36, 55, 104 and 120dp samples, plus a
Lavender-background transparency comparison and an unsupported-identifier example.
At narrow widths, samples wrap instead of shrinking the requested artwork size;
scroll to inspect all samples. Existing screen/component previews remain available.

Future consumers can import AnimalArtwork from src/shared/artwork and pass an exact
identifier (Anonymous Fox or Anonymous Panda), size, expression (friendly/waiting)
and optional decorative flag. This wrapper uses existing translated accessibility
labels. Unknown identifiers produce a neutral Lavender slot and never select a
different animal or expose the unknown value. It does not assign participant roles.
Low-level FoxArtwork/PandaArtwork components also accept an accessibilityLabel.

react-native-svg is pinned to 15.16.1. Its 11 transitive dependencies are the only
other added lock entries; no existing dependency versions changed. No transformer,
Metro edit or native configuration edit was introduced. An installed app needs a
new debug APK for this native dependency; a JavaScript reload alone is insufficient.

The scoped artwork tests compare every ported primitive and master attribute,
including group paint, rotated Panda patches and both mouth paths. They also cover
all four sizes, safe fallback, decorative accessibility and gallery expression
selection. Rasterizer equivalence and native performance require device inspection;
JS host mocks cannot establish those properties. Product Matching and Chat screens
are deliberately not connected to these renderers during this phase.

Resumed verification completed: **176 selected tests passed, 0 failed, 0 skipped**
(51 developer/artwork, 25 localization, 100 existing UI/screen contracts). Scoped
ESLint and Babel compilation passed. Android :app:assembleDebug succeeded with the
existing RN 0.86.0 / New Architecture configuration, without native source edits.
The build emitted SDK XML, CMake/path-length and Gradle/native deprecation warnings;
these were not hidden or resolved through unrelated configuration changes.

Actual native SVG rendering was inspected on emulator-5554 (Pixel_9, x86_64) at
360dp and 412dp, with Friendly and Waiting at 36/55/104/120dp. Screenshots were
compared with browser renders of the unchanged masters. Face geometry, rotated
Panda patches, proportions and solid colors were preserved; transparent surrounds
were checked on white and Lavender. At 360dp, the 120dp samples wrap to the next
row and require scrolling; at 412dp all four samples fit across. No artwork clipping
or horizontal gallery overflow was observed. The neutral fallback was inspected.
An early responsive capture caught Metro loading, so it was not counted as a pass;
the 360dp Friendly check was repeated after rendered artwork readiness was verified.

No obvious delay was observed when switching expressions or scrolling this static
gallery. This is not a frame-time, memory or animated-matching benchmark, and
cross-rasterizer edge antialiasing is not claimed pixel-identical. Physical display
defaults were restored after review. The local emulator and Metro remain available
for owner inspection. No Firebase/backend services or product navigation were used.

## Phase 2B.4: Chat screen review

The existing preview gate is unchanged. With the owner's development preview
already enabled, tap **Chat previews** to open Chat Room List, or scroll the top
screen selector to Chat Room List, Anonymous Chat, Chat Room Details or Chat
History. The previous twelve screen previews and Components remain available.
This extension does not activate product navigation or change App.jsx.

Use the developer-only chat fixture strip for ready/loading/empty/error/long/
disconnected/closed presentations and rooms A/B/C. A and B are Active, C is Closed;
B uses myRole User2, A/C User1. The product list supplies its own All/Active/Closed
filters. Opening an Active row shows Chat; a Closed row shows its History. Chat's
options opens Details. Collapse **Hide chat fixtures** for more product viewport.
Details callbacks record developer notices only: Report never closes a room and
Unmatch is never executed. Back returns to Components; hardware Back dismisses a
visible keyboard first. Replay deliberately remounts the selected preview.

Messages have stable room-qualified IDs, senderRole ownership and fixed synthetic
UTC timestamps. There are no Firebase UIDs, unread counts or claimed online users.
Connection status is supplied only as a presentation fixture. Send records intent
outside the product UI; it does not append messages, claim delivery or clear drafts.
The long fixture contains 24 messages including a long Vietnamese paragraph.
Load older adds one fixed older message while retaining a further cursor; list
pagination records intent and retains its cursor. Neither claims server exhaustion.
Selecting an Active room while reviewing History intentionally exercises its
invalid-context guard. Use C for an authorized Closed transcript.

### Verification for this extension

33 development-preview tests, 25 localization tests and 98 existing selected
primitive/authentication/matching/chat shell tests passed: **156 passed, 0 failed,
0 skipped**. Scoped ESLint passed without warnings. ScreenReview, ChatReview and
chatFixtures compiled with the installed React Native Babel configuration.
These JS contract tests do not prove Android layout, keyboard behavior or TalkBack.
The default-false entry-gate assertion was not changed or claimed passing: the
owner's enabled preview flag remains untouched.

Actual native checks used the existing debug APK, local Metro and emulator-5554.
All/Active/Closed filtering showed three/two/one fixture rows. English room list
and Closed History were captured at temporary 360dp and 412dp widths; no horizontal
product overflow was observed. History exposed no EditText composer. Incoming and
outgoing bubble placement was inspected in Chat; Active Details and Report intent
were inspected, with the room still Active afterward. Vietnamese-to-English
switching preserved the typed draft and updated its input label. The inspected
keyboard presentation was a floating toolbar even though Android reported input
shown; full bottom-keyboard composer avoidance is **not certified**.

The attempted 200% font-scale chat capture remained on Components, so it is not
counted as a Chat font-scaling pass. Long-conversation scrolling, multiline input
growth, full keyboard open/close, native keyboard-first Back, disconnected layout,
Closed Details and every state at both widths still require hands-on approval.
Their fixture/callback wiring is tested, not their complete native presentation.
Display overrides were reset to 1080x2424/density 420 and font scale restored to 1.0.
The owner's emulator and Metro remain available; no Firebase/API calls were made.

### Product issues requiring separate approval

AnonymousChatScreen's header contains two wide text buttons around a flexible
partner name. Native English and Vietnamese captures at approximately411dp show
the name squeezed into several lines, including mid-word wrapping. A separately
approved product fix should reserve compact accessible 48dp action targets and
give the title a usable flexible width, with large-text fallback layout. Product
code was not edited here. Jest also reports the installed react-test-renderer
deprecation warning; it does not fail these selected suites.

The developer controls reduce product height, and each product ScreenContainer
still applies its own safe-area insets, leaving conspicuous extra top spacing.
Review final full-screen insets separately before visual approval. These remain
screen shells rather than a pixel-identical browser design; this extension does
not add animal artwork, call/media/reveal controls or new integrations. Do not
start Unmatch Confirmation, Report User, navigation activation or backend work.

`SharedUIReview.jsx` is a local component verification surface, not a product route.
It has no authentication, API, messaging, storage, or navigation imports. It owns
one SafeAreaProvider because it replaces (rather than nests inside) the product
navigator during review. Existing normal navigation does not gain a provider or
new route from this change.

## Activate and run

1. In `Mobile/App.jsx`, explicitly change `ENABLE_SHARED_UI_PREVIEW` from false to
   true for local development. Leave the `__DEV__` guard intact.
2. Start an Android emulator in Android Studio. From `Mobile/`, run `npm start`
   and, in another terminal, `npm run android`.
3. The development preview replaces the navigator only while both conditions are
   true. It is disabled by default and cannot render in release even if the flag
   is accidentally left true. Product modules are required only on normal startup.
4. After review, stop the app, restore the flag to false, and reload for normal
   startup. Do not commit an enabled flag. No developer entry is added to the
   student-facing application.

The preview contains scalable typography, Vietnamese text, all requested button
variants, disabled/loading states, a press counter, normal/focused/error/disabled
and multiline inputs, flat/outlined cards, and safe-area scrolling. Press and hold
buttons for the native pressed state. Use Focus the next input to verify the
forwarded ref and keyboard, then Dismiss keyboard. The app already declares Android
adjustResize; this surface does not add a second keyboard-resizing layer.

## Manual review checklist

- Check 360dp and 412dp widths, including a short-height window.
- Check long Vietnamese text and increase system font size to 200%; typography,
  button labels and input content should wrap without clipped diacritics.
- Press each enabled button; the counter should increment once. Disabled and
  loading buttons must not increment it. Loading keeps the action label.
- Focus inputs with touch and the focus button; inspect Lavender outline, typing,
  multiline growth, error/helper text, and disabled editing prevention.
- Scroll with the keyboard visible and after dismissal. Inspect top and bottom
  system-bar insets and reach the final paragraph.
- Enable TalkBack and inspect labels, order, busy/disabled semantics and validation.
- Restore the default flag and confirm normal startup separately. Release builds
  must never render this surface.

Run the existing scoped contract tests from Mobile with:

```text
node node_modules/jest/bin/jest.js --config src/shared/ui/__tests__/jest.config.cjs --runInBand --watch=false
node node_modules/eslint/bin/eslint.js App.jsx src/dev src/shared --no-cache
```

The entry-gate tests evaluate the actual entry code for development-off,
development-on and release-on cases without loading product modules. They verify
routing isolation, not a real authenticated app startup. Existing native Jest
preset installation remains a separate unresolved setup issue; no dependencies
were added in this phase.

## Phase 1.5 verification result

- 24 isolated JS tests passed, 0 failed, 0 skipped: 21 existing primitive contracts
  and 3 new entry-point gate tests. Development opt-in does not import the product
  navigator; development-off and release-on select the existing navigator.
- Scoped ESLint passed without warnings. Entry and preview compiled with the
  installed React Native Babel setup; Metro successfully served the native bundle.
- An existing debug APK was installed on a headless Pixel_9_2 emulator using a
  no-snapshot run. The preview rendered at 360dp / font scale 1.00. Its native
  hierarchy exposed the expected typography, Vietnamese text and button labels;
  an actual screenshot confirmed text rendering, wrapping and top content spacing.
- The initial capture showed light status-bar icons against a light background.
  The preview now requests dark-content icons. This is confined to the preview;
  its corrected appearance still needs a stable device rerun.
- The emulator subsequently reported storage/input I/O errors, system-wide
  DeadSystemException and an invalid UI automation root. One recovery attempt did
  not produce a trustworthy 412dp app capture. Do not treat stale hierarchy files
  or screenshots from that attempt as successful preview results.
- Native 412dp layout, completed button interactions/pressed states, input focus/
  keyboard, disabled editing, bottom inset reachability, 200% font scaling and
  TalkBack remain unverified. The initial scroll did expose native button labels,
  but does not establish the full scrolling/keyboard checklist.
- Normal product startup was checked through the gate tests only, not by launching
  its live screens or exercising authentication. No API workflow was tested.
- No fresh Gradle assembly was required for this JS-only review; the existing
  Phase 1 debug APK loaded the new JS through Metro. No release APK was built.
- The app was force-stopped, temporary display overrides reset, reverse forwarding
  removed, and the test emulator and Metro stopped. No listeners remained on the
  review ports. The entry flag is restored to false.

The developer preview is ready to use, but native shared-component approval is
still partial. Repeat the outstanding device checklist on a stable emulator or
physical Android device before moving to navigation/product screen adoption.

## Phase 2B.2 developer screen selector

SharedUIReview still owns exactly one LanguageProvider and still follows App.jsx's
existing opt-in. ScreenReview now owns the preview's single SafeAreaProvider and
safe-area developer chrome. No product navigator or second NavigationContainer
was added. App.jsx was not changed.

Enable the existing developer flag only if needed, run Metro and the Android debug
app as described above. The flag was already true and remains untouched. The
horizontal Screen strip includes Components, Home, Random Matching, Smart
Matching, Ready Confirmation, Match Success and all seven authentication/
information shells. Scroll the strip horizontally to reach later choices. Product
UI appears below the developer chrome in its own scrolling region. Components is
the default, retaining the previous shared-component review.

The language and motion strips remain visible above each selected screen. Choose
Tiếng Việt or English without changing the selection or remounting the current
screen. Choose system motion, explicit Reduced motion or Motion: on. Replay
remounts only the selected product view and resets the fixture countdown. It does
not reload the application or change language. Android Back returns from a screen
to Components; at Components it falls through to normal Android Back behavior.

Ready exposes Candidate Reserved, Ready Confirmation, Submitting Ready, Waiting
for Partner, Reservation Expired and Network Error. A supplied synthetic reservation
ID remains constant across those states. Waiting receives a preview-owned sample
30-second countdown; zero selects the expiration fixture, never success. Only
explicit Screen: Match Success or Fixture: Matched supplies a synthetic Matched
state/room ID. Animations do not complete a match. Countdown intervals are removed
when leaving Waiting or changing/replaying screens. The developer notice explains
these boundaries outside the product view. No production timer contract changed.

Home buttons can select Random Matching; Cancel returns Home. Continue to Chat
only reports its callback in developer chrome because Chat is not implemented.
Login/Register demonstrate local validation and report a callback only; no session
or account is created. Verification actions never send emails or confirm an account.
No API/network/client/storage imports were added to the selector. Language
persistence continues using the existing provider.

### Artwork audit

Exact masters currently in docs/ui-preview/assets/animals:

- anonymous-fox.svg
- anonymous-panda.svg
- concept-rabbit.svg
- concept-cat.svg
- concept-bear.svg
- concept-owl.svg
- concept-koala.svg
- concept-deer.svg

The generated animal-artwork.js embeds that same historical family; the builder
lists two production entries and six concepts. No named files elsewhere in the
repository or named generated prototype entries were found for Hamster, Penguin,
Shiba, Raccoon, Red Panda or Capybara. Bunny has no exact asset/identifier; Rabbit
is NOT silently aliased. Deer is a historical concept outside the latest 13-target
list. This inventory cannot establish that any unnamed external design deliverable
exists. Backend assignment remains Fox/Panda. No artwork was generated or changed.

Native SVG option: approve a compatible react-native-svg dependency and convert
reviewed SVG primitives into reusable native components; preserves vector scaling
and expression changes but requires native dependency/build review. PNG option:
export the exact original artwork with transparency in density-aware sizes and
Friendly/Waiting variants; uses native Image without a new dependency but adds
raster files, density/memory considerations and separate expression assets.
Safest immediate review remains explicit artwork-free role cards. After catalog
confirmation, approve one renderer in a separate task; never substitute emoji or
map an unknown identity to another species. This preview intentionally supplies no
unapproved artwork nodes.

### Known visual differences and remaining review

Native screens currently show role cards, not animal drawings. The native curves,
wave rings and overlapping-bubble symbol are geometric React Native approximations,
not the original browser SVG paths. The native pairing approach is a restrained
650ms translation; it does not reproduce every browser flourish. These differences
need owner review after native rendering is available. Product screen code was
left read-only: no screen defect was silently corrected in this phase.

The developer chrome reduces the available product viewport and each existing
ScreenContainer still owns its insets. Treat its extra inset/available-height
behavior separately from final full-screen product navigation. At large font sizes,
scroll the product region and developer strips independently. Native approval
requires reviewing 360dp/412dp, Vietnamese, large fonts, button alignment, every
Ready state and reduced-motion transitions on a stable device. Existing shell tests
are not proof of actual frame pacing, TalkBack speech or curved-stroke quality.

### Verification completed for this extension

16 new developer-selector tests, 25 localization/preview tests and 60 existing
primitive/authentication-shell/matching-shell tests passed: **101 selected tests
passed, 0 failed, 0 skipped**. Scoped ESLint passed without warnings and both
preview modules compiled using the existing React Native Babel configuration.
The old default-false entry-gate assertion was not altered or claimed passing;
the owner's active preview flag remains true. Host/Animated stand-ins test state
and cleanup contracts, not real animation frame quality.

Actual native checks used emulator-5554 after two attempted isolated review
emulators proved unsuitable. The first exited with graphics/ADB errors; the second
was stopped while booting. The existing debug APK loaded the new JS via local
Metro. No fresh native build or dependency installation was needed.

Visually inspected: Vietnamese Searching at 360dp with one role card, concentric
rings and no connector; Candidate Reserved/Waiting/expiration at 412dp; Waiting's
sample 00:30 immediately below the headline; English Match Success with paired
cards and overlapping bubbles; developer language/reduced-motion controls. Home
was confirmed through native accessibility hierarchy, and Android Back returned
Home to Components. The settled Components page reported 2.00 system font scale
and was visually checked; this is not proof that every matching/form state has
passed 200% text review. Physical display defaults (1080x2424, density 420) and
font scale 1.0 were restored after temporary 360/412dp overrides.

Animated screens sometimes prevented UIAutomator reaching idle; failed/stale
hierarchy dumps were not counted as verification. Some immediately captured images
preceded their requested transition (for example a nominal success capture still
showed expiration); conclusions use inspected image contents, not filenames.
A later settled capture confirmed actual success. No ReactNativeJS errors were
seen in the inspected error log. There was no exhaustive frame-by-frame timing,
full TalkBack speech audit, every-screen keyboard review, or native 30-second expiry
run. Those remain review gaps. No horizontal product overflow was observed in
inspected captures; developer strips intentionally scroll horizontally.

Product gaps for a separately approved change: artwork rendering/catalog
confirmation; native connector and bubble fidelity; final full-screen inset/
spacing review without developer chrome; pending Ready presentation still uses
an unconfirmed own-status label outside Waiting, including expired/recovery.
No product screen was changed to hide these gaps. There is no completed 13-animal
native implementation or backend integration in this preview.

Metro on 8081 and the booted owner's emulator were left available for inspection;
the isolated retry was stopped. App.jsx, navigation, theme, service modules,
production screens, backend and browser prototype were not modified. Only dev
files and directly related preview tests changed. Stop before Chat implementation.

A native development warning banner was visible in the enlarged Components capture.
Its full message/source was not investigated in this pass; it was not suppressed
or classified as a product defect. Review that warning before final native approval.

## Visual Fidelity Fix 2B — native Matching compositions

This section supersedes the earlier matching-artwork/connector limitations above.
The three matching screens now use the existing native AnimalArtwork renderer,
caller-supplied identifiers, original solid SVG connector and interlocking bubble
geometry, tilted white cards, Lavender scene field, and scene-before-headline
composition. Unknown identifiers retain the neutral artwork fallback. Smart
Matching keeps its previous layout; no backend or navigation integration was added.

With the existing development preview enabled, select **Matching previews**.
Choose **Focus matching preview** for a compact external review bar. **Demo: next
state** explicitly cycles Searching, Candidate Reserved, Ready Confirmation,
Waiting, Expired, Network Error and Success. The Success fixture supplies Matched
and a synthetic room ID; animations never confirm matches. **Review** restores the
full selector, motion overrides and Replay controls. English/Vietnamese switching
remains available. Android Back still uses the existing preview handling.

Focused Waiting intentionally freezes the simulated countdown at 00:30 for
comparison screenshots. The expanded preview retains the existing running
30-second demonstration and expiry fixture. Neither derives production expiry
from navigation time. Product Ready only displays a supplied valid remainingSeconds
value; absent authoritative timing remains explicitly unconfirmed. Waiting keeps
the supplied reservation ID. No timer, animation or fixture calls an API.

Searching renders one participant, phased waves and the accessible animated
ellipsis, with no connector or partner. Waiting shows only the current user's
Ready seal. Confirmed Success shows both seals and approaching interlocking
bubbles. Reduced Motion renders settled static scenes. Native-driver animation
handles stop on state changes/unmount; the existing ellipsis timer also cleans up.

### Verification and remaining differences

Selected checks: **194 passed, 0 failed, 0 skipped** (54 developer preview,
25 localization/preview, 115 shared UI/screen contracts, including 37 matching
tests). Scoped ESLint passed with zero warnings; Babel compiled all eight changed
presentation modules. Android `:app:assembleDebug --offline --no-daemon` succeeded;
existing SDK XML/CMake/Gradle toolchain warnings remain. No dependency changed.
This is scoped verification, not a claim that every repository test was run.

Actual Android captures compared all seven states at 360dp and 412dp in both
languages with Reduced Motion, against unchanged browser captures at both widths.
Corrected Ready/Waiting/Success captures were repeated after final layout fixes.
Display size/density overrides were restored to 1080x2424/density 420 and font
scale 1.0. Captures are outside the repository in the local temporary directory.
No horizontal product overflow was observed in these captures. Device chrome and
the compact developer bar are outside the product view and reduce its height.

Two defects found during native inspection were corrected: raw JSX whitespace
inside action containers produced a native Text warning, and RN 0.86's removed
absoluteFillObject helper caused vertically stacked bubbles. Explicit absolute
bubble bounds and no-raw-View-text regression assertions now cover those cases.
An earlier Fast Refresh hook-order error cleared after a full reload; hooks remain
unconditional. Stale/failed UIAutomator captures were excluded from verification.

Remaining differences: native Roboto metrics differ from browser Segoe UI;
metadata is at least 12dp rather than the browser's 10px; localized shell copy is
preserved and does not reproduce every browser caption. SVG animals are unchanged
masters. Native approach/highlight animation approximates browser keyframes, not
pixel-perfect motion. Exact frame rate, exhaustive large-font/TalkBack checks and
final product viewport review without developer chrome remain owner review work.
No matching result, consent, account, room or production countdown is generated.
The three compositions are ready for visual review, not backend integration.

Motion-on verification was attempted separately. UIAutomator could not reach idle
and successive captured frames did not reliably demonstrate progression; these
attempts are not counted as proof of native wave staggering, approach smoothness
or frame pacing. Automated tests verify the configured phase delays, native-driver
timings, state gates and stop/cleanup calls. Manual motion-on owner inspection
remains required; Reduced Motion static-state comparisons are verified separately.
