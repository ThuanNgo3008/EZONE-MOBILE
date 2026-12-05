/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppNotice, AppText, AppButton, AppTextInput, AppCard, ScreenContainer } from '..';
import { colors, theme } from '../../theme';

// Host stand-ins isolate component JS; these do not test native layout or insets.
jest.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
  TextInput: 'TextInput',
  ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: value => value },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
}));
let tree;
const flatten = styles =>
  Object.assign({}, ...styles.flat(Infinity).filter(Boolean));
const testStyles = {
  centered: { textAlign: 'center' },
  padded: { padding: 24 },
};
const render = (element, options) => {
  act(() => {
    tree = Renderer.create(element, options);
  });
  return tree.root;
};
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
});

test('text defaults to scalable body text with no truncation', () => {
  const text = render(
    <AppText accessibilityLabel="Connection">Hello</AppText>,
  ).findByType('Text');
  expect(text.props.allowFontScaling).toBe(true);
  expect(text.props.accessibilityLabel).toBe('Connection');
  expect(flatten(text.props.style)).toMatchObject({
    fontSize: 16,
    lineHeight: 24,
    color: colors.text,
  });
  expect(text.props.numberOfLines).toBeUndefined();
});
test('text accepts semantic type and layout overrides', () => {
  const text = render(
    <AppText variant="headline" style={testStyles.centered}>
      Hello
    </AppText>,
  ).findByType('Text');
  expect(flatten(text.props.style)).toMatchObject({
    fontSize: 28,
    textAlign: 'center',
  });
});
test('button forwards presses, accessible label and pressed colors', () => {
  const onPress = jest.fn();
  const button = render(
    <AppButton title="Continue" onPress={onPress} />,
  ).findByType('Pressable');
  act(() => button.props.onPress());
  expect(onPress).toHaveBeenCalledTimes(1);
  expect(button.props.accessibilityRole).toBe('button');
  expect(button.props.accessibilityLabel).toBe('Continue');
  expect(
    flatten(button.props.style({ pressed: false })).minHeight,
  ).toBeGreaterThanOrEqual(48);
  expect(flatten(button.props.style({ pressed: true })).backgroundColor).toBe(
    colors.primaryPressed,
  );
});
test('loading disables the action while preserving its title', () => {
  const root = render(<AppButton title="Save changes" loading />);
  expect(root.findByType('Pressable').props.disabled).toBe(true);
  expect(root.findByType('Pressable').props.accessibilityState).toEqual({
    disabled: true,
    busy: true,
  });
  expect(root.findAllByType('ActivityIndicator')).toHaveLength(1);
  expect(root.findByType('Text').props.children).toBe('Save changes');
});
test('disabled button retains contrast and ignores the pressed style', () => {
  const button = render(<AppButton title="Send" disabled />).findByType(
    'Pressable',
  );
  expect(button.props.disabled).toBe(true);
  expect(flatten(button.props.style({ pressed: true }))).toEqual(
    flatten(button.props.style({ pressed: false })),
  );
  expect(flatten(button.props.style({ pressed: false })).backgroundColor).toBe(
    colors.disabledContainer,
  );
});
test.each(['secondary', 'outlined', 'text', 'danger'])(
  '%s variant preserves scalable wrapping text and touch target',
  variant => {
    const root = render(
      <AppButton title="Long translated action" variant={variant} />,
    );
    expect(root.findByType('Text').props.allowFontScaling).toBe(true);
    expect(root.findByType('Text').props.numberOfLines).toBeUndefined();
    expect(
      flatten(root.findByType('Pressable').props.style({ pressed: false }))
        .minWidth,
    ).toBeGreaterThanOrEqual(48);
  },
);
test('input forwards value changes and native options', () => {
  const onChangeText = jest.fn();
  const input = render(
    <AppTextInput
      label="Email"
      value=""
      onChangeText={onChangeText}
      keyboardType="email-address"
    />,
  ).findByType('TextInput');
  act(() => input.props.onChangeText('student@example.test'));
  expect(onChangeText).toHaveBeenCalledWith('student@example.test');
  expect(input.props.keyboardType).toBe('email-address');
  expect(input.props.accessibilityLabel).toBe('Email');
});
test('focus and blur preserve caller callbacks and constant border width', () => {
  const onFocus = jest.fn();
  const onBlur = jest.fn();
  const root = render(
    <AppTextInput label="Name" onFocus={onFocus} onBlur={onBlur} />,
  );
  act(() => root.findByType('TextInput').props.onFocus({ nativeEvent: {} }));
  expect(onFocus).toHaveBeenCalledTimes(1);
  expect(flatten(root.findByType('TextInput').props.style)).toMatchObject({
    borderColor: colors.focusRing,
    borderWidth: 2,
  });
  act(() => root.findByType('TextInput').props.onBlur({ nativeEvent: {} }));
  expect(onBlur).toHaveBeenCalledTimes(1);
  expect(flatten(root.findByType('TextInput').props.style).borderColor).toBe(
    colors.outline,
  );
});
test('error replaces helper and is included in accessible feedback', () => {
  const root = render(
    <AppTextInput
      label="Email"
      error="Use your student email"
      helperText="Helper"
    />,
  );
  expect(root.findByType('TextInput').props.accessibilityHint).toBe(
    'Use your student email',
  );
  expect(root.findAllByType('Text').map(node => node.props.children)).toEqual([
    'Email',
    'Use your student email',
  ]);
});
test.each([{ disabled: true }, { editable: false }, { readOnly: true }])(
  'input blocks editing for %p',
  flags => {
    const input = render(<AppTextInput label="Field" {...flags} />).findByType(
      'TextInput',
    );
    expect(input.props.editable).toBe(false);
    // RN gives readOnly precedence over editable; both must agree.
    expect(input.props.readOnly).toBe(true);
    expect(input.props.accessibilityState.disabled).toBe(true);
  },
);
test('multiline has no fixed height or line cap', () => {
  const input = render(<AppTextInput label="Message" multiline />).findByType(
    'TextInput',
  );
  expect(input.props.allowFontScaling).toBe(true);
  expect(flatten(input.props.style).textAlignVertical).toBe('top');
  expect(flatten(input.props.style).height).toBeUndefined();
  expect(input.props.numberOfLines).toBeUndefined();
});
test('card is flat and noninteractive', () => {
  const root = render(
    <AppCard outlined>
      <AppText>Content</AppText>
    </AppCard>,
  );
  expect(flatten(root.findByType('View').props.style)).toMatchObject({
    elevation: 0,
    borderWidth: 1,
  });
  expect(root.findAllByType('Pressable')).toHaveLength(0);
});
test('screen preserves navigator-owned safe-area edge configuration', () => {
  const root = render(
    <ScreenContainer edges={['bottom']}>
      <AppText>Content</AppText>
    </ScreenContainer>,
  );
  expect(root.findByType('SafeAreaView').props.edges).toEqual(['bottom']);
  expect(root.findAllByType('ScrollView')).toHaveLength(0);
});
test('scroll container preserves form taps and custom content spacing', () => {
  const scroll = render(
    <ScreenContainer scroll contentContainerStyle={testStyles.padded}>
      <AppText>Form</AppText>
    </ScreenContainer>,
  ).findByType('ScrollView');
  expect(scroll.props.keyboardShouldPersistTaps).toBe('handled');
  expect(flatten(scroll.props.contentContainerStyle)).toMatchObject({
    flexGrow: 1,
    padding: 24,
  });
});
test('light theme retains approved immutable palette', () => {
  expect(theme.mode).toBe('light');
  expect(Object.isFrozen(theme.colors)).toBe(true);
  expect([
    colors.primary,
    colors.accent,
    colors.lavender,
    colors.background,
    colors.secondary,
  ]).toEqual(['#6546C4', '#9274F4', '#EDE7FA', '#F8F7FC', '#37665F']);
});

test('input exposes the native field ref for screen-owned focus management', () => {
  const ref = React.createRef();
  const nativeField = { focus: jest.fn() };
  render(<AppTextInput ref={ref} label="Email" />, {
    createNodeMock: element =>
      element.type === 'TextInput' ? nativeField : null,
  });
  expect(ref.current).toBe(nativeField);
  ref.current.focus();
  expect(nativeField.focus).toHaveBeenCalledTimes(1);
});

test('optional trailing control reserves input text space and preserves native props and ref', () => {
  const ref = React.createRef();
  const nativeField = { focus: jest.fn() };
  const changed = jest.fn();
  const root = render(
    <AppTextInput
      ref={ref}
      label="Password"
      value="draft"
      onChangeText={changed}
      trailingAction={<AppButton title="Toggle" onPress={() => {}} />}
    />,
    {
      createNodeMock: element =>
        element.type === 'TextInput' ? nativeField : null,
    },
  );
  const input = root.findByType('TextInput');
  expect(flatten(input.props.style).paddingRight).toBeGreaterThanOrEqual(60);
  expect(input.props.value).toBe('draft');
  expect(ref.current).toBe(nativeField);
  act(() => input.props.onChangeText('updated'));
  expect(changed).toHaveBeenCalledWith('updated');
  expect(input.parent.findAllByType(AppButton)).toHaveLength(1);
});

test.each(['Use your student email', 'Vui lòng kiểm tra thông tin'])(
  'validation preserves localized message %s without adding English',
  error => {
    const root = render(
      <AppTextInput label="Field" error={error} accessibilityHint="Hint" />,
    );
    expect(root.findByType('TextInput').props.accessibilityHint).toBe(
      `Hint. ${error}`,
    );
    const visible = root
      .findAllByType('Text')
      .find(node => node.props.children === error);
    expect(visible.props.accessibilityLiveRegion).toBe('polite');
    expect(flatten(visible.props.style).color).toBe(colors.feedbackText);
  },
);

test('recoverable and danger notices use different tones with scalable, announced text', () => {
  const root = render(
    <>
      <AppNotice>Không thể tải cuộc trò chuyện.</AppNotice>
      <AppNotice tone="danger">Account banned.</AppNotice>
    </>,
  );
  const [error, danger] = root.findAllByType('Text');
  expect(flatten(error.props.style).color).toBe(colors.feedbackText);
  expect(flatten(danger.props.style).color).toBe(colors.error);
  for (const notice of [error, danger]) {
    expect(notice.props.accessibilityLiveRegion).toBe('polite');
    expect(notice.props.allowFontScaling).toBe(true);
    expect(notice.props.numberOfLines).toBeUndefined();
  }
});
