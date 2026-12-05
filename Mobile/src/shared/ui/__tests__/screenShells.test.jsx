/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { LanguageProvider, useTranslation } from '../../i18n';
import { AppButton, AppTextInput } from '..';
import HeroHeading from '../HeroHeading';
import Home from '../../../features/home/screens/HomeScreen';
import Splash from '../../../features/auth/screens/SplashScreen';
import Welcome from '../../../features/auth/screens/WelcomeScreen';
import Login from '../../../features/auth/screens/LoginScreen';
import Register from '../../../features/auth/screens/RegisterScreen';
import Verification from '../../../features/auth/screens/EmailVerificationScreen';
import Guidelines from '../../../features/information/screens/CommunityGuidelinesScreen';
import About from '../../../features/information/screens/AboutEZoneScreen';
import { translate } from '../../i18n/core';
import {
  EntryKeyboardLayout,
  EntryLogo,
} from '../../../features/auth/components/EntryLayout';
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
}));
jest.mock('react-native', () => ({
  AccessibilityInfo: { setAccessibilityFocus: jest.fn() },
  findNodeHandle: () => 1,
  useWindowDimensions: () => ({ width: 360, height: 800, fontScale: 1 }),
  Text: 'Text',
  View: 'View',
  TextInput: 'TextInput',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator',
  Modal: 'Modal',
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'android' },
  StyleSheet: { create: v => v },
  I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
let tree;
let language;
function Probe() {
  language = useTranslation();
  return null;
}
async function render(Screen, props = {}, options) {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <Probe />
        <Screen {...props} />
      </LanguageProvider>,
      options,
    );
  });
  return tree.root;
}
const button = key =>
  tree.root
    .findAllByType(AppButton)
    .find(node => node.props.title === language.t(key)) ||
  tree.root
    .findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === language.t(key));
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
});
const screens = [
  ['splash.loading', Splash],
  ['welcome.title', Welcome],
  ['login.title', Login],
  ['register.title', Register],
  ['verification.title', Verification],
  ['guidelines.title', Guidelines],
  ['about.title', About],
];
test.each(screens)(
  '%s renders and changes language without any service call',
  async (key, Screen) => {
    const network = jest.spyOn(global, 'fetch');
    const root = await render(Screen);
    expect(
      Screen === Splash
        ? root.findByType('ActivityIndicator').props.accessibilityLabel ===
            translate('vi', key)
        : root
            .findAllByType('Text')
            .some(n => n.props.children === translate('vi', key)),
    ).toBe(true);
    await act(async () => {
      await language.setLanguage('en');
    });
    expect(
      Screen === Splash
        ? root.findByType('ActivityIndicator').props.accessibilityLabel ===
            translate('en', key)
        : root
            .findAllByType('Text')
            .some(n => n.props.children === translate('en', key)),
    ).toBe(true);
    for (const node of root.findAllByType('Text')) {
      if (
        node.props.accessible === false &&
        ['E', 'Z'].includes(node.props.children)
      ) {
        expect(node.props.allowFontScaling).toBe(false);
        continue;
      }
      expect(node.props.allowFontScaling).toBe(true);
      expect(node.props.numberOfLines).toBeUndefined();
    }
    expect(root.findAllByType('ScrollView')).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  },
);
test('unwired forms and verification never submit or invent a result', async () => {
  await render(Verification);
  expect(button('verification.refresh').props.disabled).toBe(true);
  expect(button('verification.resend').props.disabled).toBe(true);
});
test('login validates locally and only invokes the supplied callback with valid input', async () => {
  const submit = jest.fn();
  const root = await render(Login, { onSubmit: submit });
  act(() => button('welcome.login').props.onPress());
  expect(submit).not.toHaveBeenCalled();
  act(() => {
    root
      .findAllByType(AppTextInput)[0]
      .props.onChangeText('student@eiu.edu.vn');
    root.findAllByType(AppTextInput)[1].props.onChangeText('secret');
  });
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(root.findAllByType(AppTextInput)[1].props.value).toBe('secret');
  act(() => button('shell.show').props.onPress());
  expect(root.findAllByType(AppTextInput)[1].props.secureTextEntry).toBe(false);
  act(() => button('welcome.login').props.onPress());
  expect(submit).toHaveBeenCalledWith({
    email: 'student@eiu.edu.vn',
    password: 'secret',
  });
});
test('login loading and caller error are presentation-only', async () => {
  const root = await render(Login, {
    loading: true,
    error: 'Translated error',
  });
  expect(root.findAllByType(AppTextInput).every(n => !n.props.editable)).toBe(
    true,
  );
  expect(button('welcome.login').props.loading).toBe(true);
  expect(
    root
      .findAllByType('Text')
      .some(n => n.props.children === 'Translated error'),
  ).toBe(true);
});
test('login validation follows the email field and updates when language changes', async () => {
  const submit = jest.fn();
  const root = await render(Login, { onSubmit: submit });
  const fields = () => root.findAllByType(AppTextInput);
  act(() => button('welcome.login').props.onPress());
  expect(fields().every(field => field.props.invalid)).toBe(true);
  act(() => {
    fields()[0].props.onChangeText('invalid-email');
    fields()[1].props.onChangeText('password');
  });
  act(() => button('welcome.login').props.onPress());
  expect(fields()[0].props.error).toBe(translate('vi', 'shell.emailError'));
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(fields()[0].props.error).toBe(translate('en', 'shell.emailError'));
  expect(fields()[1].props.value).toBe('password');
  expect(submit).not.toHaveBeenCalled();
});
test('registration retains field state across language changes and validates confirmation', async () => {
  const submit = jest.fn();
  const root = await render(Register, { onSubmit: submit });
  const values = [
    'Nguyễn An',
    'student@eiu.edu.vn',
    'SE',
    '2024',
    '2004',
    'Music, Art, Sport',
    'secret',
    'different',
  ];
  act(() =>
    root
      .findAllByType(AppTextInput)
      .forEach((n, i) => n.props.onChangeText(values[i])),
  );
  act(() => button('welcome.register').props.onPress());
  expect(submit).not.toHaveBeenCalled();
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(root.findAllByType(AppTextInput)[0].props.value).toBe('Nguyễn An');
  act(() => root.findAllByType(AppTextInput)[7].props.onChangeText('secret'));
  act(() => button('welcome.register').props.onPress());
  expect(submit).toHaveBeenCalledWith({
    fullname: 'Nguyễn An',
    email: 'student@eiu.edu.vn',
    majorCode: 'SE',
    cohort: '2024',
    birthYear: 2004,
    interests: ['Music', 'Art', 'Sport'],
    password: 'secret',
  });
});
test('registration rejects duplicate interests and future birth years', async () => {
  const submit = jest.fn();
  const root = await render(Register, { onSubmit: submit });
  const values = [
    'Name',
    'student@eiu.edu.vn',
    'SE',
    '2024',
    '2099',
    'Art, art, Music',
    'secret',
    'secret',
  ];
  act(() =>
    root
      .findAllByType(AppTextInput)
      .forEach((n, i) => n.props.onChangeText(values[i])),
  );
  act(() => button('welcome.register').props.onPress());
  expect(submit).not.toHaveBeenCalled();
  expect(root.findAllByType(AppTextInput)[4].props.error).toBe(language.t('register.yearError'));
  expect(root.findAllByType(AppTextInput)[5].props.error).toBe(language.t('register.interestsError'));
});

test('registration shows all required errors and corrects a field without clearing the others', async () => {
  const focus = jest.fn();
  const root = await render(Register, { onSubmit: jest.fn() }, {
    createNodeMock: node => node.type === 'TextInput' ? { focus } : null,
  });
  act(() => button('welcome.register').props.onPress());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
  expect(focus).toHaveBeenCalledTimes(1);
  const inputs = () => root.findAllByType(AppTextInput);
  expect(inputs().filter(input => input.props.error)).toHaveLength(8);
  act(() => inputs()[0].props.onChangeText('Nguyễn An'));
  expect(inputs()[0].props.error).toBeUndefined();
  expect(inputs()[1].props.error).toBe(translate('vi', 'shell.emailError'));
  await act(async () => language.setLanguage('en'));
  expect(inputs()[1].props.error).toBe(translate('en', 'shell.emailError'));
  expect(inputs()[0].props.value).toBe('Nguyễn An');
});

test('registration prevents duplicate submissions and maps only known backend fields', async () => {
  let finish;
  const submit = jest.fn(() => new Promise(resolve => { finish = resolve; }));
  const root = await render(Register, { onSubmit: submit });
  const inputs = () => root.findAllByType(AppTextInput);
  const values = ['Nguyễn An', 'student@eiu.edu.vn', 'CIT', 'K22', '2004', 'Music, Reading, Running', 'secret', 'secret'];
  act(() => inputs().forEach((field, i) => field.props.onChangeText(values[i])));
  const press = button('welcome.register').props.onPress;
  act(() => { press(); press(); });
  expect(submit).toHaveBeenCalledTimes(1);
  await act(async () => finish({
    reason: 'email_already_registered', registrationFields: ['majorCode', 'notAField'],
  }));
  expect(inputs()[1].props.error).toBe(language.t('register.duplicateEmail'));
  expect(inputs()[2].props.error).toBe(language.t('register.majorError'));
  expect(inputs().map(input => input.props.value)).toEqual(values);
});
test.each([null, undefined, NaN, Infinity, -1, '60'])(
  'verification hides authoritative cooldown for unknown input %p',
  async value => {
    const resend = jest.fn();
    const root = await render(Verification, {
      resendCooldownSeconds: value,
      onResend: resend,
    });
    expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
      language.t('verification.unknown'),
    );
    expect(root.findAllByType('Text').map(n => n.props.children)).not.toContain(
      60,
    );
    act(() => button('verification.resend').props.onPress());
    expect(resend).toHaveBeenCalledTimes(1);
    expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
      language.t('verification.unknown'),
    );
  },
);

test.each([60, 1, 0.2])(
  'verification blocks resend during caller cooldown %p without polling or verification side effects',
  async value => {
    jest.useFakeTimers();
    const resend = jest.fn(),
      refresh = jest.fn();
    const root = await render(Verification, {
      resendCooldownSeconds: value,
      onResend: resend,
      onRefresh: refresh,
    });
    expect(button('verification.resend').props.disabled).toBe(true);
    act(() => {
      button('verification.resend').props.onPress();
      jest.advanceTimersByTime(61000);
    });
    expect(resend).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
    expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
      Math.ceil(value),
    );
    expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
      language.t('verification.pending'),
    );
    jest.useRealTimers();
  },
);

test('zero cooldown permits a resend intent but never implies verified status or starts a new timer', async () => {
  const resend = jest.fn(),
    refresh = jest.fn();
  const root = await render(Verification, {
    resendCooldownSeconds: 0,
    onResend: resend,
    onRefresh: refresh,
  });
  expect(button('verification.refresh').props.variant).toBe('text');
  expect(button('verification.resend').props.disabled).toBe(false);
  act(() => button('verification.resend').props.onPress());
  expect(resend).toHaveBeenCalledTimes(1);
  expect(refresh).not.toHaveBeenCalled();
  expect(root.findAllByType('Text').map(n => n.props.children)).toContain(0);
  expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
    language.t('verification.pending'),
  );
  await act(async () => language.setLanguage('en'));
  expect(root.findAllByType('Text').map(n => n.props.children)).toContain(
    language.t('verification.ready'),
  );
});

test('About offers one localized compact Back control and no duplicate text button', async () => {
  const back = jest.fn();
  const root = await render(About, { onBack: back });
  const controls = root
    .findAllByType('Pressable')
    .filter(n => n.props.accessibilityLabel === language.t('shell.back'));
  expect(controls).toHaveLength(1);
  expect(root.findAllByType(AppButton)).toHaveLength(0);
  expect(controls[0].props.style({ pressed: false })[0]).toMatchObject({
    width: 48,
    minHeight: 48,
  });
  act(() => controls[0].props.onPress());
  expect(back).toHaveBeenCalledTimes(1);
});

test('Welcome exposes callbacks and one shared language owner', async () => {
  const onLogin = jest.fn();
  await render(Welcome, { onLogin });
  act(() => button('welcome.login').props.onPress());
  expect(onLogin).toHaveBeenCalledTimes(1);
  expect(tree.root.findAllByType(LanguageProvider)).toHaveLength(1);
});

test.each([Welcome, Login])(
  'entry language icon offers both languages without clearing fields or body language buttons',
  async Screen => {
    const root = await render(Screen, { onSubmit: jest.fn() });
    const toggle = () =>
      root
        .findAllByType('Pressable')
        .find(n => n.props.testID === 'entry-language-toggle');
    expect(toggle().props.accessibilityLabel).toBe(
      language.t('language.title'),
    );
    expect(button('language.vi')).toBeUndefined();
    expect(button('language.en')).toBeUndefined();
    if (Screen === Login)
      act(() => {
        root
          .findAllByType(AppTextInput)[0]
          .props.onChangeText('student@eiu.edu.vn');
        root
          .findAllByType(AppTextInput)[1]
          .props.onChangeText('local-only-draft');
      });
    await act(async () => {
      await toggle().props.onPress();
    });
    expect(language.language).toBe('vi');
    expect(toggle().props.accessibilityState.expanded).toBe(true);
    const choice = code =>
      root
        .findAllByType('Pressable')
        .find(n => n.props.testID === 'entry-language-' + code);
    expect(root.findByType('Modal').findAllByType('Pressable')
      .filter(n => n.props.accessibilityRole)).toHaveLength(2);
    act(() => root.findByType('Modal').findByProps({ testID: 'entry-language-backdrop' }).props.onPress());
    expect(root.findAllByType('Modal')).toHaveLength(0);
    act(() => toggle().props.onPress());
    expect(choice('vi').props.accessibilityState.checked).toBe(true);
    expect(choice('en').props.accessibilityState.checked).toBe(false);
    expect(choice('en').props.accessibilityLabel).toBe('EN — English');
    expect(choice('vi').props.accessibilityLabel).toBe('VI — Tiếng Việt');
    expect(toggle().props.children.props.accessible).toBe(false);
    await act(async () => {
      await choice('en').props.onPress();
    });
    expect(language.language).toBe('en');
    expect(root.findAllByType('Modal')).toHaveLength(0);
    if (Screen === Login) {
      expect(root.findAllByType(AppTextInput)[0].props.value).toBe(
        'student@eiu.edu.vn',
      );
      expect(root.findAllByType(AppTextInput)[1].props.value).toBe(
        'local-only-draft',
      );
    }
    await act(async () => {
      await toggle().props.onPress();
    });
    act(() => root.findByType('Modal').props.onRequestClose());
    expect(language.language).toBe('en');
    await act(async () => {
      await toggle().props.onPress();
    });
    await act(async () => {
      await choice('vi').props.onPress();
    });
    expect(language.language).toBe('vi');
  },
);

test('Splash has only the approved EZ logo and an accessible loading indicator, with no wordmark or description', async () => {
  const root = await render(Splash);
  expect(root.findAllByType('Text').map(n => n.props.children)).toEqual([
    'E',
    'Z',
  ]);
  expect(root.findByType('ActivityIndicator').props.accessibilityLabel).toBe(
    language.t('splash.loading'),
  );
  expect(root.findByType('ActivityIndicator').props.accessible).toBe(true);
  expect(root.findAllByType(AppButton)).toHaveLength(0);
});

test.each([EntryLogo, Register])(
  'logo retains original geometry and E then Z overlap order',
  async Screen => {
    const root = await render(Screen);
    const e = root.findAllByType('Text').find(n => n.props.children === 'E');
    const z = root.findAllByType('Text').find(n => n.props.children === 'Z');
    const flatten = value =>
      Object.assign({}, ...(Array.isArray(value) ? value : [value]));
    const back = e.parent;
    const front = z.parent;
    expect(back.parent).toBe(front.parent);
    expect(back.parent.children).toEqual([back, front]);
    expect(flatten(back.props.style)).toEqual({
      position: 'absolute',
      width: 44,
      height: 32,
      borderRadius: 12,
      borderBottomLeftRadius: 3,
      backgroundColor: '#6546C4',
    });
    expect(flatten(front.props.style)).toEqual({
      position: 'absolute',
      width: 44,
      height: 32,
      borderRadius: 12,
      borderBottomLeftRadius: 12,
      borderBottomRightRadius: 3,
      backgroundColor: '#9274F4',
      left: 24,
      top: 14,
    });
    expect(flatten(back.parent.props.style)).toMatchObject({
      width: 72,
      height: 48,
    });
    for (const letter of [e, z])
      expect(letter.props.style).toMatchObject({
        width: 44,
        height: 32,
        color: '#FFFFFF',
        textAlign: 'center',
        fontWeight: '700',
        lineHeight: 32,
      });
  },
);

test.each([Login, Register])(
  'an unconnected form keeps submission disabled',
  async Screen => {
    await render(Screen);
    const key = Screen === Login ? 'welcome.login' : 'welcome.register';
    expect(button(key).props.disabled).toBe(true);
  },
);

test('auth keyboard avoidance uses the measured parent offset instead of assuming a full-screen root', async () => {
  const root = await render(
    EntryKeyboardLayout,
    {},
    {
      createNodeMock: node =>
        node.type === 'View'
          ? { measureInWindow: fn => fn(0, 104, 360, 650) }
          : null,
    },
  );
  act(() => root.findByType('View').props.onLayout());
  expect(root.findByType('KeyboardAvoidingView').props).toMatchObject({
    behavior: 'height',
    keyboardVerticalOffset: 104,
  });
});

test.each([Login, Register])(
  'only the account forms opt into auth keyboard avoidance',
  async Screen => {
    const root = await render(Screen);
    expect(root.findAllByType(EntryKeyboardLayout)).toHaveLength(1);
    act(() => tree.unmount());
    tree = null;
    await render(Welcome);
    expect(tree.root.findAllByType(EntryKeyboardLayout)).toHaveLength(0);
  },
);

test('Login and Welcome use the approved lettered logo without duplicate wordmarks', async () => {
  await render(Login);
  expect(
    tree.root.findAllByType('Text').map(n => n.props.children),
  ).not.toContain('EZone');
  expect(tree.root.findAllByType('Text').map(n => n.props.children)).toEqual(
    expect.arrayContaining(['E', 'Z']),
  );
  act(() => tree.unmount());
  tree = null;
  await render(Welcome);
  expect(
    tree.root.findAllByType('Text').map(n => n.props.children),
  ).not.toContain('EZone');
});

test.each([Register, Verification, Guidelines, About])(
  'shared shell centers its brand and hero without centering functional content',
  async Screen => {
    const root = await render(Screen);
    const letter = root
      .findAllByType('Text')
      .find(n => n.props.children === 'E');
    expect(
      Object.assign({}, ...[letter.parent.parent.props.style].flat()),
    ).toMatchObject({
      alignSelf: 'center',
      width: 72,
      height: 48,
    });
    // The containing form stays full-width rather than centering all functional controls.
    expect(
      root
        .findByType('ScrollView')
        .props.contentContainerStyle.flat()
        .some(style => style?.alignItems === 'center'),
    ).toBe(false);
  },
);

test('Login visibility is an in-field icon and preserves the mounted input, value and language state', async () => {
  const root = await render(Login);
  act(() =>
    root.findAllByType(AppTextInput)[1].props.onChangeText('local draft'),
  );
  const input = root.findAllByType('TextInput')[1];
  const toggle = button('shell.show');
  expect(toggle.parent.parent.findByType('TextInput')).toBe(input);
  expect(toggle.props.style({ pressed: false })[0]).toMatchObject({
    width: 48,
    height: 48,
  });
  expect(
    root
      .findAllByType(AppButton)
      .some(n => n.props.title === language.t('shell.show')),
  ).toBe(false);
  expect(input.props.secureTextEntry).toBe(true);
  expect(toggle.findAllByType('Path')).toHaveLength(1);
  act(() => toggle.props.onPress());
  expect(root.findAllByType('TextInput')[1]).toBe(input);
  expect(input.props.value).toBe('local draft');
  expect(input.props.secureTextEntry).toBe(false);
  expect(button('shell.hide').findAllByType('Path')).toHaveLength(2);
  await act(async () => language.setLanguage('en'));
  expect(input.props.value).toBe('local draft');
  expect(button('shell.hide').props.accessibilityHint).toBe(
    language.t('shell.password'),
  );
  act(() => button('shell.hide').props.onPress());
  expect(input.props.secureTextEntry).toBe(true);
});

test('Register has independent in-field password controls without changing either draft', async () => {
  const root = await render(Register);
  const fields = root.findAllByType(AppTextInput);
  act(() => {
    fields[6].props.onChangeText('password draft');
    fields[7].props.onChangeText('confirmation draft');
  });
  const toggles = root
    .findAllByType('Pressable')
    .filter(n => n.props.accessibilityLabel === language.t('shell.show'));
  expect(toggles).toHaveLength(2);
  expect(toggles[0].props.accessibilityHint).toBe(language.t('shell.password'));
  expect(toggles[1].props.accessibilityHint).toBe(
    language.t('register.confirm'),
  );
  act(() => toggles[1].props.onPress());
  expect(fields[6].props.secureTextEntry).toBe(true);
  expect(fields[7].props.secureTextEntry).toBe(false);
  await act(async () => language.setLanguage('en'));
  expect(fields[6].props.value).toBe('password draft');
  expect(fields[7].props.value).toBe('confirmation draft');
  expect(
    root
      .findAllByType(AppButton)
      .some(n =>
        [language.t('shell.show'), language.t('shell.hide')].includes(
          n.props.title,
        ),
      ),
  ).toBe(false);
});

test.each([Login, Register])(
  'loading blocks in-field visibility controls',
  async Screen => {
    const root = await render(Screen, { loading: true });
    const controls = root
      .findAllByType('Pressable')
      .filter(n => n.props.accessibilityLabel === language.t('shell.show'));
    expect(controls).toHaveLength(Screen === Login ? 1 : 2);
    for (const control of controls) {
      expect(control.props.disabled).toBe(true);
      act(() => control.props.onPress());
    }
    expect(
      root
        .findAllByType(AppTextInput)
        .filter(n => n.props.autoComplete?.includes('password'))
        .every(n => n.props.secureTextEntry),
    ).toBe(true);
  },
);

test('Guidelines uses one compact localized back control and only student-facing guidance', async () => {
  const back = jest.fn();
  const root = await render(Guidelines, { onBack: back });
  const controls = root
    .findAllByType('Pressable')
    .filter(n => n.props.accessibilityLabel === language.t('shell.back'));
  expect(controls).toHaveLength(1);
  expect(root.findAllByType(AppButton)).toHaveLength(0);
  act(() => controls[0].props.onPress());
  expect(back).toHaveBeenCalledTimes(1);
  for (const locale of ['vi', 'en']) {
    await act(async () => language.setLanguage(locale));
    const copy = root.findAllByType('Text').map(n => n.props.children);
    for (const key of ['respect', 'privacy', 'consent', 'safety'])
      expect(copy).toContain(language.t('guidelines.' + key));
    expect(copy).not.toContain(language.t('guidelines.ai'));
  }
});

test('verification keeps one instruction, one resend label and pending status without repeated explanations', async () => {
  const refresh = jest.fn();
  const root = await render(Verification, {
    resendCooldownSeconds: 30,
    onRefresh: refresh,
    onResend: jest.fn(),
  });
  const copy = root.findAllByType('Text').map(n => n.props.children);
  expect(copy.filter(s => s === language.t('verification.body'))).toHaveLength(
    1,
  );
  for (const key of [
    'verification.recovery',
    'verification.cooldownHint',
    'shell.pending',
  ])
    expect(copy).not.toContain(language.t(key));
  expect(
    copy.filter(s => s === language.t('verification.pending')),
  ).toHaveLength(1);
  act(() => button('verification.refresh').props.onPress());
  expect(refresh).toHaveBeenCalledTimes(1);
});

test('registration shows exact italic examples without defaults or birth-year guidance and submits K22 unchanged', async () => {
  const submit = jest.fn();
  const root = await render(Register, { onSubmit: submit });
  expect(
    root.findAllByType(AppTextInput).every(n => n.props.value === ''),
  ).toBe(true);
  for (const locale of ['vi', 'en']) {
    await act(async () => language.setLanguage(locale));
    const fields = root.findAllByType(AppTextInput);
    for (const [i, key] of [
      [2, 'register.majorExample'],
      [3, 'register.cohortExample'],
      [5, 'register.interestsExample'],
    ]) {
      const example = fields[i].parent
        .findAllByType('Text')
        .find(n => n.props.children === language.t(key));
      expect(
        example.props.style.flat().some(s => s?.fontStyle === 'italic'),
      ).toBe(true);
    }
    expect(fields[4].props.helperText).toBeUndefined();
    expect(fields[4].props.placeholder).toBeUndefined();
  }
  const values = [
    'Nguyễn An',
    'student@eiu.edu.vn',
    'CIT',
    'K22',
    '2004',
    'Âm nhạc, đọc sách, cầu lông',
    'secret',
    'secret',
  ];
  act(() =>
    root
      .findAllByType(AppTextInput)
      .forEach((n, i) => n.props.onChangeText(values[i])),
  );
  await act(async () => language.setLanguage('vi'));
  expect(root.findAllByType(AppTextInput).map(n => n.props.value)).toEqual(
    values,
  );
  act(() => button('welcome.register').props.onPress());
  expect(submit).toHaveBeenCalledWith(
    expect.objectContaining({
      cohort: 'K22',
      majorCode: 'CIT',
      interests: ['Âm nhạc', 'đọc sách', 'cầu lông'],
    }),
  );
});

test.each(['vi', 'en'])(
  'Register has one compact Back control in %s and tighter spacing without altering the logo',
  async locale => {
    const back = jest.fn();
    const root = await render(Register, { onBack: back });
    await act(async () => language.setLanguage(locale));
    const controls = root
      .findAllByType('Pressable')
      .filter(n => n.props.accessibilityLabel === language.t('shell.back'));
    expect(controls).toHaveLength(1);
    expect(controls[0].props.style({ pressed: false })[0]).toMatchObject({
      width: 48,
      minHeight: 48,
      alignSelf: 'flex-start',
    });
    expect(
      root
        .findAllByType(AppButton)
        .some(n => n.props.title === language.t('shell.back')),
    ).toBe(false);
    act(() => controls[0].props.onPress());
    expect(back).toHaveBeenCalledTimes(1);
    const e = root.findAllByType('Text').find(n => n.props.children === 'E');
    const z = root.findAllByType('Text').find(n => n.props.children === 'Z');
    const brand = Object.assign({}, ...[e.parent.parent.props.style].flat());
    expect(brand).toMatchObject({
      alignSelf: 'center',
      width: 72,
      height: 48,
      marginVertical: 0,
    });
    expect(e.parent.props.style).toMatchObject({
      width: 44,
      height: 32,
      borderRadius: 12,
      backgroundColor: '#6546C4',
    });
    expect(z.parent.props.style[1]).toMatchObject({
      left: 24,
      top: 14,
      backgroundColor: '#9274F4',
    });
  },
);

test.each([Welcome, Login, Register, Verification, Guidelines, About, Home])(
  'introductory headings share centered, wrapping text without centering fields',
  async Screen => {
    const root = await render(Screen);
    const hero = root.findByType(HeroHeading);
    const texts = hero.findAllByType('Text');
    expect(texts.length).toBe(2);
    texts.forEach(node => {
      expect(Object.assign({}, ...node.props.style.flat())).toMatchObject({
        textAlign: 'center',
        width: '100%',
      });
      expect(node.props.numberOfLines).toBeUndefined();
      expect(node.props.allowFontScaling).toBe(true);
    });
    root.findAllByType(AppTextInput).forEach(field => {
      const input = field.findByType('TextInput');
      expect(Object.assign({}, ...input.props.style.flat()).textAlign).not.toBe(
        'center',
      );
    });
  },
);

test.each(['en', 'vi'])(
  'main-heading punctuation in %s excludes terminal periods and preserves sentences, questions and ellipses',
  locale => {
    const keys = [
      'welcome.title',
      'login.title',
      'register.title',
      'verification.title',
      'guidelines.title',
      'about.title',
      'match.searchTitle',
      'match.reservedTitle',
      'match.readyTitle',
      'match.submittingTitle',
      'match.waitingTitle',
      'match.uncertainTitle',
      'match.expiredTitle',
      'match.successTitle',
      'match.unconfirmed',
    ];
    keys.forEach(key => expect(translate(locale, key)).not.toMatch(/\.$/));
    expect(translate(locale, 'home.title')).toMatch(/\?$/);
    expect(translate(locale, 'match.readyTitle')).toContain('. ');
    expect(translate(locale, 'login.body')).toMatch(/\.$/);
    expect(translate(locale, 'shell.passwordError')).toMatch(/\.$/);
    expect(translate(locale, 'match.noDeadline')).toMatch(/\.\.\.$/);
    expect(translate(locale, 'register.cohortExample')).toMatch(/\.\.\.$/);
  },
);

test('tab-root safe-area edges are forwarded so the tab bar owns the bottom inset', async () => {
  const edges = ['top', 'left', 'right'];
  await render(Home, { safeAreaEdges: edges });
  expect(tree.root.findByType('SafeAreaView').props.edges).toEqual(edges);
});
