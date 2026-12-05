# Lavender shared presentation — Phase 1

These primitives are not mounted in the existing application yet. No screen,
legacy theme, navigator, session, API or SignalR module imports were changed.
The old components remain in place until a separately approved screen migration.
This is intentional coexistence, not two theme systems for newly built screens.

## Tokens

Import from `src/shared/theme`. `theme` aliases the immutable `lightTheme`.
Semantic colors include primary/pressed/onPrimary, Lavender/pressed, accent,
background, surface/pressed, text/secondary, outline/divider, muted teal secondary,
success, warning, error and info container pairs, disabled foreground/container,
focus ring and scrim. Accent is decorative; small action text uses primary.
Type roles cover display, headline, three titles, two body sizes and two labels.
Use native system fonts with scaling enabled, without new font assets. Spacing
uses a 4-unit base; radii cover controls/cards/sheets; elevation has flat/card/
floating/dialog values. Controls use 48 minimum targets, 52 button height and
56 input height. No fixed text heights or automatic single-line truncation.
Dark Mode has no implementation or switching: a future theme can implement the
same semantic roles after native contrast and state review.

## Components and ownership

Import components from `src/shared/ui`. Each component forwards appropriate native
props. Keep business rules in the owning screen or service, never these primitives.

| Component/file        | Purpose and why                                                                 | Main props                                                                                                                                                                                  | Reuse and verification                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `AppText.jsx`         | One readable type scale across the planned screens                              | `children`, `variant`, `color`, `style`, native Text props                                                                                                                                  | Headings, descriptions, labels, messages; test role styles and scaling props; verify Vietnamese diacritics and large fonts on Android                  |
| `AppButton.jsx`       | Consistent action hierarchy and duplicate-press prevention while loading        | required `title`, `onPress`, `variant` (primary/secondary/outlined/text/danger), `loading`, `disabled`, `style` (object/array or pressed callback), `textStyle`, native Pressable props     | Ready, Save, Cancel and other actions when screens are migrated; test loading/disabled semantics, callbacks, pressed styles and long labels            |
| `AppTextInput.jsx`    | Persistent labels, validation and native text entry without backend assumptions | `label` or `accessibilityLabel`, `helperText`, `error` (string), `disabled`, `editable`, `readOnly`, `multiline`, `style` (wrapper), `inputStyle`, native TextInput props and forwarded ref | Forms or future composer; test changes, focus/blur chaining, errors and editing gates. `readOnly` and `editable` agree because RN prioritizes readOnly |
| `AppCard.jsx`         | Quiet grouping when a surface is actually useful                                | `children`, `outlined`, `style`, native View props                                                                                                                                          | Optional Home/info sections; flat by default, no interaction or implicit accessibility grouping; test outline and child rendering                      |
| `ScreenContainer.jsx` | Reusable screen spacing, safe-area boundary and optional scrolling              | `children`, `scroll` (false default), `edges`, `style` (safe-area root), `contentContainerStyle`, `scrollViewProps`, native safe-area View props                                            | Future screen shells/forms; test scroll props and forwarded edges; verify real insets/keyboard on Android                                              |

AppButton keeps its label during loading and marks the control busy/disabled.
A screen owns asynchronous state, retries and any one-time progress announcements.
No new loading animation is authored; the existing native ActivityIndicator is used.
AppTextInput preserves native security/keyboard/autofill choices supplied by the
caller; it does not infer account rules or implement password visibility controls.
Use clear action labels; caller styling should not remove targets, contrast or
scaling. Validation is communicated with text as well as border color.

## Safe-area integration requirement

`ScreenContainer` uses the already-installed `react-native-safe-area-context` and
requires a `SafeAreaProvider` ancestor. Do not add a provider per screen. The current
entry point was intentionally not changed; provider ownership must be checked in
the approved navigation/screen-shell phase before adopting this component. Set
`edges` to exclude insets already handled by navigator headers or bottom tabs.
Keyboard avoidance, focused-field scrolling and keyboard offsets belong to each
screen layout; this primitive does not promise automatic keyboard avoidance.
`scrollViewProps` is used only when `scroll` is true. A FlatList/chat screen should
use the non-scroll container rather than nesting a list inside its ScrollView.

## Example for a future approved screen migration

```jsx
import {
  AppText,
  AppButton,
  AppTextInput,
  ScreenContainer,
} from '../shared/ui';

// Inside a SafeAreaProvider supplied by application infrastructure:
<ScreenContainer scroll>
  <AppText variant="titleLarge">Your profile</AppText>
  <AppTextInput label="Nickname" value={nickname} onChangeText={setNickname} />
  <AppButton title="Save changes" loading={saving} onPress={save} />
</ScreenContainer>;
```

The example illustrates props only; it does not define an API contract or new screen.
Add explicit layout spacing in the owning screen. Do not adopt it without approval.

## Checks

From `Mobile/`:

```text
node node_modules/eslint/bin/eslint.js src/shared --no-cache
node node_modules/jest/bin/jest.js --config src/shared/ui/__tests__/jest.config.cjs --runInBand --watch=false
```

The scoped Jest configuration uses installed Babel/Jest/React renderer packages.
Its host stand-ins deliberately test JavaScript prop/state contracts only. They
cannot validate actual native Pressable behavior, inset measurement, font metrics,
keyboard behavior or TalkBack. The project-wide Jest command currently fails
because its existing preset `@react-native/jest-preset` is not installed. This batch
does not install it or alter the project's Jest configuration. Restoring the native
preset needs separate dependency approval. React 19's renderer deprecation warning
is an upstream testing-tool limitation, not a runtime dependency change.

Before broad adoption, mount a separately approved component review surface and
verify 360/390/412 widths, 200% fonts, focus traversal, TalkBack, safe insets, long
Vietnamese labels, multiline inputs, pressed/disabled/loading states and keyboard
access on an Android device/emulator. This phase does not create that screen or
change application navigation.

Phase 1 verification completed: 21 isolated JS contract tests passed, 0 failed,
0 skipped; shared-scope ESLint passed without warnings; all seven runtime modules
compiled with the project's React Native Babel configuration. Seven checked text/
background pairs met 4.5:1 or higher, including disabled labels (4.90:1).
The offline Android `:app:assembleDebug --offline --no-daemon` build succeeded
(213 actionable tasks, 24 executed). It reported SDK XML-version mismatch and
Gradle deprecation warnings. No dependency/toolchain changes were made. Debug
assembly validates the existing native project; because these modules are not
mounted, it does not establish their rendered native appearance or behavior.
