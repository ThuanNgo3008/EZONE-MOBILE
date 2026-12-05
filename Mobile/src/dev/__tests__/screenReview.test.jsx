/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import ScreenReview from '../ScreenReview';
jest.mock('../ChatReview', () => 'ChatReview');
jest.mock('../AdditionalScreenReview', () => ({
  __esModule: true,
  default: 'AdditionalScreenReview',
}));
jest.mock('../ArtworkReview', () => ({
  __esModule: true,
  default: 'ArtworkReview',
}));
const mockBack = {};
jest.mock('react-native', () => ({
  Keyboard: { isVisible: jest.fn(() => false), dismiss: jest.fn() },
  View: 'View',
  StatusBar: 'StatusBar',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  StyleSheet: { create: v => v },
  BackHandler: {
    addEventListener: (event, fn) => {
      mockBack.handler = fn;
      return { remove: jest.fn() };
    },
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('../../shared/ui', () => ({ AppText: 'Text' }));
jest.mock('../../shared/i18n', () => ({
  useTranslation: () => ({ language: 'en', setLanguage: jest.fn() }),
}));
jest.mock('../../features/home/screens/HomeScreen', () => 'Home');
jest.mock(
  '../../features/matching/screens/RandomMatchingScreen',
  () => 'Random',
);
jest.mock('../../features/matching/screens/SmartMatchingScreen', () => 'Smart');
jest.mock(
  '../../features/matching/screens/ReadyConfirmationScreen',
  () => 'Ready',
);
jest.mock(
  '../../features/matching/screens/MatchSuccessScreen',
  () => 'Success',
);
jest.mock('../../features/auth/screens/SplashScreen', () => 'Splash');
jest.mock('../../features/auth/screens/WelcomeScreen', () => 'Welcome');
jest.mock('../../features/auth/screens/LoginScreen', () => 'Login');
jest.mock('../../features/auth/screens/RegisterScreen', () => 'Register');
jest.mock(
  '../../features/auth/screens/EmailVerificationScreen',
  () => 'Verification',
);
jest.mock(
  '../../features/information/screens/CommunityGuidelinesScreen',
  () => 'Guidelines',
);
jest.mock('../../features/information/screens/AboutEZoneScreen', () => 'About');

let tree;
const tap = label =>
  act(() =>
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityLabel === label)
      .props.onPress(),
  );
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  act(() => {
    tree = Renderer.create(
      <ScreenReview>
        <TextFixture />
      </ScreenReview>,
    );
  });
});
function TextFixture() {
  return null;
}
afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});
test.each([
  'Chat Room List',
  'Anonymous Chat',
  'Chat Room Details',
  'Chat History',
  'Home',
  'Random Matching',
  'Smart Matching',
  'Ready Confirmation',
  'Match Success',
  'Splash',
  'Welcome',
  'Animal Artwork',
  'Login',
  'Register',
  'Email Verification',
  'Guidelines',
  'About',
])('selector exposes %s without navigation', label => {
  tap('Screen: ' + label);
  expect(tree.root.findAllByType('SafeAreaProvider')).toHaveLength(1);
});
test('Ready fixture keeps reservation and zero never creates success', () => {
  jest.useFakeTimers();
  tap('Screen: Ready Confirmation');
  tap('State: Waiting for Partner');
  expect(tree.root.findByType('Ready').props.reservationId).toBe(
    'fixture-reservation-only',
  );
  act(() => jest.advanceTimersByTime(30000));
  expect(tree.root.findByType('Ready').props.state).toBe('expired');
  expect(tree.root.findAllByType('Success')).toHaveLength(0);
});
test('only explicit Matched fixture supplies successful state', () => {
  tap('Screen: Match Success');
  expect(tree.root.findByType('Success').props.status).toBe('Matched');
});
test('Back returns to Components; at Components it falls through to Android', () => {
  tap('Screen: Random Matching');
  act(() => {
    expect(mockBack.handler()).toBe(true);
  });
  expect(tree.root.findAllByType('Random')).toHaveLength(0);
  expect(mockBack.handler()).toBe(false);
});
test('Reduced Motion is forwarded and Replay remounts the selected scene', () => {
  tap('Screen: Random Matching');
  tap('Reduced motion');
  expect(tree.root.findByType('Random').props.reducedMotion).toBe(true);
  tap('Replay');
  expect(tree.root.findByType('Random').props.reducedMotion).toBe(true);
});

test('Back dismisses a visible keyboard before changing the selected screen', () => {
  const { Keyboard } = require('react-native');
  tap('Screen: Random Matching');
  Keyboard.isVisible.mockReturnValueOnce(true);
  act(() => {
    expect(mockBack.handler()).toBe(true);
  });
  expect(Keyboard.dismiss).toHaveBeenCalled();
  expect(tree.root.findAllByType('Random')).toHaveLength(1);
});

test('focused review cycles only explicit fixtures and retains the Waiting reservation', () => {
  tap('Screen: Random Matching');
  tap('Focus matching preview');
  for (const expected of [
    'reserved',
    'ready',
    'waiting',
    'expired',
    'uncertain',
  ]) {
    tap('Demo: next state');
    expect(tree.root.findByType('Ready').props.state).toBe(expected);
    expect(tree.root.findByType('Ready').props.reservationId).toBe(
      'fixture-reservation-only',
    );
    expect(tree.root.findAllByType('Success')).toHaveLength(0);
  }
  tap('Demo: next state');
  expect(tree.root.findByType('Success').props.status).toBe('Matched');
});

test('artwork identifiers are explicit fixtures and review controls can be restored', () => {
  tap('Screen: Random Matching');
  expect(tree.root.findByType('Random').props.youIdentifier).toBe(
    'Anonymous Fox',
  );
  tap('Focus matching preview');
  tap('Demo: next state');
  expect(tree.root.findByType('Ready').props.partnerIdentifier).toBe(
    'Anonymous Panda',
  );
  tap('Review');
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Screen: Components' })
      .length,
  ).toBeGreaterThan(0);
});

test('focused Waiting holds its snapshot while the normal review still runs the simulated countdown', () => {
  jest.useFakeTimers();
  tap('Screen: Ready Confirmation');
  tap('State: Waiting for Partner');
  tap('Focus matching preview');
  act(() => jest.advanceTimersByTime(31000));
  expect(tree.root.findByType('Ready').props.state).toBe('waiting');
  expect(tree.root.findByType('Ready').props.remainingSeconds).toBe(30);
  tap('Review');
  act(() => jest.advanceTimersByTime(30000));
  expect(tree.root.findByType('Ready').props.state).toBe('expired');
});

test('verification cooldown fixture counts down without confirming verification and cleans up on exit', () => {
  jest.useFakeTimers();
  tap('Screen: Email Verification');
  expect(
    tree.root.findByType('Verification').props.resendCooldownSeconds,
  ).toBeNull();
  tap('Cooldown: 3 seconds');
  act(() => jest.advanceTimersByTime(3000));
  expect(tree.root.findByType('Verification').props.resendCooldownSeconds).toBe(
    0,
  );
  expect(tree.root.findByType('Verification').props.verified).toBeUndefined();
  act(() => tree.root.findByType('Verification').props.onResend());
  expect(tree.root.findByType('Verification').props.resendCooldownSeconds).toBe(
    60,
  );
  tap('Cooldown: unknown');
  expect(jest.getTimerCount()).toBe(0);
  tap('Cooldown: 60 seconds');
  tap('Screen: Home');
  expect(jest.getTimerCount()).toBe(0);
  tap('Screen: Email Verification');
  expect(
    tree.root.findByType('Verification').props.resendCooldownSeconds,
  ).toBeNull();
});

test('focused entry review hides global language buttons and cycles only developer entry fixtures', () => {
  tap('Screen: Welcome');
  tap('Focus entry preview');
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'English' }),
  ).toHaveLength(0);
  expect(tree.root.findAllByType('Welcome')).toHaveLength(1);
  tap('Preview: next entry');
  expect(tree.root.findAllByType('Login')).toHaveLength(1);
  tap('Preview: next entry');
  expect(tree.root.findAllByType('Splash')).toHaveLength(1);
  tap('Review');
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'English' }).length,
  ).toBeGreaterThan(0);
});

test.each([
  'Unmatch Confirmation',
  'Report User',
  'Affinity & Identity Reveal',
  'Revealed Chat',
  'Voice / Video Call',
  'Media & Location Sharing',
  'My Profile',
  'Edit Profile',
  'Settings',
  'Logout Confirmation',
])('final shell selector exposes %s without navigation', label => {
  tap('Screen: ' + label);
  expect(tree.root.findAllByType('AdditionalScreenReview')).toHaveLength(1);
  expect(tree.root.findAllByType('SafeAreaProvider')).toHaveLength(1);
  act(() => {
    expect(mockBack.handler()).toBe(true);
  });
  expect(tree.root.findAllByType('AdditionalScreenReview')).toHaveLength(0);
});
