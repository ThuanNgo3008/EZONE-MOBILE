# Vietnamese / English localization foundation

## Ownership and use

`vi.js` and `en.js` contain centralized, flat semantic translation keys. They
currently cover the developer review, not all future product screens. Add both
translations and matching interpolation names when introducing a screen later.
`core.js` owns locale normalization, detection, translation fallback and the
preference key. `LanguageProvider.jsx` owns loading, live selection and storage;
`index.js` exports the screen-facing provider and hook.

```jsx
import { useTranslation } from '../shared/i18n';

const { t, language, setLanguage, isReady, isSaving, storageError } =
  useTranslation();
// Render interface copy as t('some.approved.key', {count: 3}).
// A selector calls setLanguage('vi') or setLanguage('en').
```

`setLanguage` changes the context immediately, returns a Promise<boolean> for
persistence success, and rejects unsupported choices synchronously. No reload,
application restart, navigation reset or provider key change is needed. A storage
failure leaves the selected language usable in memory and reports a read/write
error code; selecting again retries. Do not treat a failed save as persisted.

The provider is mounted ONLY around the existing development preview in this
phase. No entry-point or product provider hierarchy was changed. In the separately
approved navigation phase, put one LanguageProvider above both authentication
and application route groups so Welcome/Login and Settings share it. Do not mount
one per screen or reset it on logout. Consumers outside a provider fail explicitly.
Use isReady for a future startup gate before mounting translated product screens;
the preview deliberately leaves selection available during loading to exercise
hydration-race protection.

## First launch and persistence

1. A valid saved `vi` or `en` preference wins.
2. Otherwise use the Android configured locale exposed by the installed RN 0.86
   `I18nManager.getConstants().localeIdentifier`. This source was checked in
   `react-native/ReactAndroid/src/main/java/com/facebook/react/modules/i18nmanager/I18nManagerModule.kt`
   and `Libraries/ReactNative/I18nManager.js`. There are no deep/private imports.
3. If the native value is unavailable, try the runtime Intl locale.
4. Normalize region tags (`vi_VN`, `en-US`); unsupported/unavailable values fall
   back to Vietnamese. This reads the first configured locale, not a ranked scan
   through all preferred device languages. It does not track later OS-language
   changes in the current session or implement Android per-app language settings.

Detection runs during provider initialization. An explicit choice is saved using
the already-installed AsyncStorage 3.1.1 at `@ezone/preferences/language/v1`.
Detected defaults are not saved until the user chooses. Unsupported stored data
is ignored; storage failures do not crash startup. Explicit selection during a
slow read wins. Writes are serialized so rapid toggles cannot finish out of order.

This non-sensitive preference is independent of account keys and Keychain.
Current legacy clearSession removes only four named session keys; Firebase logout
clears its Keychain service. Neither deletes this language key. No authentication
or logout code was changed or invoked. Future logout implementations must preserve
preferences instead of calling AsyncStorage.clear(). OS app-data clearing or
uninstall can remove preferences; this is not account-synchronized storage.

## Text, fallback and accessibility

Translation lookup uses selected language, then Vietnamese, then `[missing.key]`.
An empty/non-string entry is treated as missing. Prototype-chain keys are not
accepted. Named interpolation preserves zero and inserts plain strings/numbers;
missing values stay visible as placeholders. This small module does not implement
plural rules, rich text, remote translations, date/number formatting or machine
translation. Do not use it to translate chat messages or server-provided user data.

The preview's nickname, note and edited input contents remain local user data when
the interface changes. Language button labels use their native names, selected
state is exposed through existing AppButton accessibility props, and there are
no forced font sizes or truncation added by localization. Existing AppText scaling
and ScreenContainer scrolling remain intact. Storage feedback is localized.

Known existing primitive limitation: AppTextInput prefixes validation text and its
hint with the hardcoded English `Error:`. Its supplied message is translated here,
but changing the prefix requires a separately scoped shared-UI change; it was not
silently modified outside this phase's allowed paths. Other legacy product screens
are not localized yet. Product dictionaries must be expanded during approved
screen work; future routes/services must not use translated strings as identifiers.

## Checks

From Mobile:

```text
node node_modules/jest/bin/jest.js --config src/shared/i18n/__tests__/jest.config.cjs --runInBand --watch=false
node node_modules/jest/bin/jest.js --config src/shared/ui/__tests__/jest.config.cjs --runTestsByPath src/shared/ui/__tests__/primitives.test.jsx --runInBand --watch=false
node node_modules/eslint/bin/eslint.js src/shared/i18n src/dev/SharedUIReview.jsx --no-cache
```

The new tests mock native locale/storage and render React consumers. They cover
live switching without resetting local state, provider remount persistence,
missing translations, dictionary parity, interpolation, unavailable storage,
retry, delayed hydration, rapid writes and the actual preview's translated props.
They do not substitute for native font/layout, real disk or TalkBack verification.
The unrelated entry-gate test assumes the preview flag is false. The current
owner-enabled flag is true and was preserved; that gate suite was not modified or
claimed passing. The 21 existing primitive tests were rerun independently.

## Phase 1.6 verification

- 25 localization/provider/preview tests passed, 0 failed, 0 skipped. The existing
  21 primitive tests also passed independently: 46 selected tests passed in total.
- New-scope ESLint passed without warnings. All localization runtime modules and
  the updated preview compiled through the installed React Native Babel preset.
- Real Android verification used the already-running emulator at approximately
  411dp width. The live preview initially detected English, switched immediately
  to Vietnamese, switched back to English, and selected Vietnamese again.
  Native accessibility hierarchy labels and selected-button styling followed the
  chosen language. Vietnamese restored after a completed save and process restart.
- An initial forced-stop immediately after selecting a language interrupted the
  asynchronous write and kept the prior preference. The completed-save restart
  test passed. Like other async local persistence, this cannot promise durability
  if the process is killed before the save finishes. Await setLanguage() and check
  its boolean result when a caller needs save confirmation.
- English and Vietnamese top-of-preview layouts were visually inspected with
  system font scale 2.0, including wrapped headings, language controls and
  Vietnamese diacritics. The original 1.0 font scale was restored. This does not
  establish every lower-page/keyboard/360dp layout or real TalkBack speech behavior.
- No new ReactNativeJS error entries were observed in the inspected error log.
  User-content/state preservation was established by the actual preview's React
  test, not by claiming a full native messaging workflow. Logout preservation
  was established by source inspection, not by exercising authentication.
- The existing emulator and existing Metro were left running. A second Metro
  launch reported EADDRINUSE; the existing server was used instead and was not
  stopped. No application entry, navigation, authentication, dependency, backend
  or browser-prototype files were changed.

Before Phase 2A, review this foundation, approve one root provider placement,
expand translated copy alongside approved screens, address the existing shared
input's Error: prefix, and complete native TalkBack/smaller-width checks. No
navigation or product-screen implementation is included here.
