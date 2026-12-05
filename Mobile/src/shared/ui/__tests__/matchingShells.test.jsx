/* eslint-env jest */
import React from 'react';
import HeroHeading from '../HeroHeading';
import ChatPresentationHeader from '../../../features/chat/components/ChatPresentationHeader';
import Renderer, { act } from 'react-test-renderer';
import { LanguageProvider, useTranslation } from '../../i18n';
import { AppButton, AppTextInput } from '..';
import Home from '../../../features/home/screens/HomeScreen';
import Random from '../../../features/matching/screens/RandomMatchingScreen';
import Smart from '../../../features/matching/screens/SmartMatchingScreen';
import Ready from '../../../features/matching/screens/ReadyConfirmationScreen';
import Success from '../../../features/matching/screens/MatchSuccessScreen';
import Scene from '../../../features/matching/components/MatchingScene';
import Status from '../../../features/matching/components/AnimatedStatus';
import {
  ConnectionCurve,
  ConnectionBubble,
  MatchingMark,
} from '../../../features/matching/components/ConnectionArtwork';
const mockStops = [];
const mockDelays = [];
const mockTimings = [];
const mockInterpolations = [];
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
  G: 'G',
}));
jest.mock('../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock('react-native', () => {
  const composite = list => ({
    start: jest.fn(() => list.forEach(item => item.start())),
    stop: jest.fn(() => list.forEach(item => item.stop())),
  });
  return {
    Text: 'Text',
    View: 'View',
    TextInput: 'TextInput',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    Keyboard: { dismiss: jest.fn() },
    Platform: { OS: 'android' },
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    ActivityIndicator: 'ActivityIndicator',
    StyleSheet: { create: v => v },
    useWindowDimensions: () => ({ fontScale: 1 }),
    Easing: {
      linear: 'linear',
      cubic: 'cubic',
      sin: 'sin',
      out: v => v,
      inOut: v => v,
    },
    I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => true,
      addEventListener: () => ({ remove: jest.fn() }),
    },
    Animated: {
      View: 'AnimatedView',
      Value: class {
        setValue() {}
        interpolate(config) {
          mockInterpolations.push(config);
          return 0;
        }
      },
      timing: (_value, config) => {
        mockTimings.push(config);
        const stop = jest.fn();
        mockStops.push(stop);
        return { start: jest.fn(), stop };
      },
      loop: animation => animation,
      sequence: composite,
      parallel: composite,
      delay: duration => {
        mockDelays.push(duration);
        return { start: jest.fn(), stop: jest.fn() };
      },
    },
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
let tree;
let language;
function Probe() {
  language = useTranslation();
  return null;
}
async function render(Screen, props = {}) {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <Probe />
        <Screen reducedMotion {...props} />
      </LanguageProvider>,
    );
  });
  return tree.root;
}
const button = key =>
  tree.root
    .findAllByType(AppButton)
    .find(n => n.props.title === language.t(key));
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
  jest.useRealTimers();
});
test.each([
  [Home, 'home.title'],
  [Random, 'match.searchTitle'],
  [Smart, 'match.smart'],
  [Ready, 'match.reservedTitle'],
  [Success, 'match.unconfirmed'],
])('shell updates copy without network calls', async (Screen, key) => {
  const network = jest.spyOn(global, 'fetch');
  const root = await render(Screen);
  expect(
    root.findAllByType('Text').some(n => n.props.children === language.t(key)),
  ).toBe(true);
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(
    root.findAllByType('Text').some(n => n.props.children === language.t(key)),
  ).toBe(true);
  expect(network).not.toHaveBeenCalled();
  network.mockRestore();
});
test('Searching has a single participant and no completed symbol', async () => {
  const root = await render(Random);
  expect(root.findByType(Scene).props.searching).toBe(true);
  expect(root.findByType(Scene).props.paired).toBeUndefined();
  expect(
    root
      .findAllByType('View')
      .some(n => n.props.testID === 'mutual-connection'),
  ).toBe(false);
});
test('Smart keeps local preferences while switching languages and cannot start AI', async () => {
  const root = await render(Smart);
  act(() => root.findAllByType(AppTextInput)[0].props.onChangeText('Study'));
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(root.findAllByType(AppTextInput)[0].props.value).toBe('Study');
  expect(button('match.startSmart').props.disabled).toBe(true);
});
test('Smart submits only explicitly selected and entered preferences through the established payload', async () => {
  const onSubmit = jest.fn(async () => {});
  const root = await render(Smart, { onSubmit, profileInterests: ['Reading', 'Music'] });
  const [topic, interest] = root.findAllByType(AppTextInput);
  const named = (key, value) => root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === language.t(key, { value }));
  act(() => topic.props.onChangeText(' Talk about the arts '));
  expect(button('match.startSmart').props.disabled).toBe(true);
  act(() => named('match.addNamedInterest', 'Reading').props.onPress());
  act(() => interest.props.onChangeText('Painting, painting'));
  act(() => button('match.addInterest').props.onPress());
  act(() => named('match.removeInterest', 'Reading').props.onPress());
  await act(async () => button('match.startSmart').props.onPress());
  expect(onSubmit).toHaveBeenCalledTimes(1);
  expect(onSubmit).toHaveBeenCalledWith({ purpose: 'Talk about the arts', interests: ['Painting'] });
});

test.each([
  'reserved',
  'ready',
  'submitting',
  'waiting',
  'uncertain',
  'expired',
])('Ready supports %s without automatic consent', async state => {
  const callback = jest.fn();
  const root = await render(Ready, {
    state,
    reservationId: 'reservation-a',
    onReady: callback,
  });
  expect(root.findAllByType(Scene)).toHaveLength(1);
  expect(callback).not.toHaveBeenCalled();
  if (state === 'submitting')
    expect(button('match.submit').props.disabled).toBe(true);
  if (state === 'waiting') expect(root.findAllByType(Status)).toHaveLength(1);
});
test('Ready forwards the original reservation only after an explicit press', async () => {
  const ready = jest.fn();
  await render(Ready, { reservationId: 'original', onReady: ready });
  act(() => button('match.submit').props.onPress());
  expect(ready).toHaveBeenCalledWith('original');
});
test('missing reservation disables Ready', async () => {
  await render(Ready, { onReady: jest.fn() });
  expect(button('match.submit').props.disabled).toBe(true);
});
test('a supplied zero countdown neither expires nor matches the reservation', async () => {
  const root = await render(Ready, {
    state: 'waiting',
    reservationId: 'a',
    remainingSeconds: 0,
  });
  expect(root.findAllByType(Status)).toHaveLength(1);
  expect(
    root
      .findAllByType('Text')
      .some(
        n =>
          typeof n.props.children === 'string' &&
          n.props.children.includes('00:00'),
      ),
  ).toBe(true);
  expect(
    root
      .findAllByType('View')
      .some(n => n.props.testID === 'mutual-connection'),
  ).toBe(false);
});
test.each([{}, { status: 'Matched' }, { status: 'Waiting', roomId: 'room' }])(
  'unconfirmed success remains unavailable %p',
  async props => {
    const root = await render(Success, props);
    expect(root.findAllByType(Scene)).toHaveLength(0);
    expect(button('match.continue').props.disabled).toBe(true);
  },
);
test('confirmed success exposes only a user-triggered continuation', async () => {
  const callback = jest.fn();
  const root = await render(Success, {
    status: 'Matched',
    roomId: 'room-a',
    onContinue: callback,
  });
  expect(root.findByType(Scene).props.connected).toBe(true);
  expect(callback).not.toHaveBeenCalled();
  act(() => button('match.continue').props.onPress());
  expect(callback).toHaveBeenCalledWith('room-a');
});
test('ellipsis steps and cleans up its interval; reduced motion is static', async () => {
  jest.useFakeTimers();
  await render(Status, { text: 'Waiting', reducedMotion: false });
  const dots = () =>
    tree.root
      .findAllByType('View')
      .find(n => n.props.testID === 'ellipsis-copy')
      .findByType('Text').props.children;
  const measure = () =>
    tree.root
      .findAllByType('View')
      .find(n => n.props.testID === 'ellipsis-measure')
      .findByType('Text').props.children;
  expect(dots()).toBe('Waiting.');
  expect(measure()).toBe('Waiting...');
  act(() => jest.advanceTimersByTime(500));
  expect(dots()).toBe('Waiting..');
  expect(measure()).toBe('Waiting...');
  act(() => jest.advanceTimersByTime(500));
  expect(dots()).toBe('Waiting...');
  act(() => jest.advanceTimersByTime(500));
  expect(dots()).toBe('Waiting.');
  act(() => tree.unmount());
  tree = null;
  expect(jest.getTimerCount()).toBe(0);
  const interval = jest.spyOn(global, 'setInterval');
  await render(Status, { text: 'Waiting', reducedMotion: true });
  expect(dots()).toBe('Waiting...');
  expect(interval).not.toHaveBeenCalled();
  interval.mockRestore();
});

test('ellipsis reserves its full label width and a stable non-live accessibility description', async () => {
  await render(Status, {
    text: 'Waiting',
    accessibilityLabel: 'Waiting for partner',
    reducedMotion: true,
  });
  const label = tree.root
    .findAllByType('View')
    .find(n => n.props.accessibilityLabel === 'Waiting for partner');
  expect(label.props.accessibilityLiveRegion).toBe('none');
  const measure = tree.root
    .findAllByType('View')
    .find(n => n.props.testID === 'ellipsis-measure');
  expect(measure.findByType('Text').props.children).toBe('Waiting...');
  expect(measure.props.style.opacity).toBe(0);
  const copy = tree.root
    .findAllByType('View')
    .find(n => n.props.testID === 'ellipsis-copy');
  expect(copy.props.style).toMatchObject({
    position: 'absolute',
    left: 0,
    right: 0,
  });
});

test('matching app bar no longer renders the decorative wavy mark', async () => {
  await render(Random);
  expect(tree.root.findAllByType(MatchingMark)).toHaveLength(0);
});
test('wave animation is stopped on unmount', async () => {
  mockStops.length = 0;
  await render(Scene, { searching: true, reducedMotion: false });
  act(() => tree.unmount());
  tree = null;
  expect(mockStops.some(stop => stop.mock.calls.length > 0)).toBe(true);
});

test('Waiting gently floats the partner and breathes the solid connector without blinking; Reduced Motion stops the loop', async () => {
  mockTimings.length = 0;
  mockInterpolations.length = 0;
  mockStops.length = 0;
  await render(Scene, { paired: true, state: 'waiting', reducedMotion: false });
  expect(mockTimings.map(config => config.duration)).toEqual([2400, 2400]);
  expect(mockTimings.every(config => config.useNativeDriver)).toBe(true);
  expect(mockInterpolations).toContainEqual({
    inputRange: [0, 1],
    outputRange: [0.45, 0.62],
  });
  const stops = [...mockStops];
  mockTimings.length = 0;
  act(() =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Scene paired state="waiting" reducedMotion />
      </LanguageProvider>,
    ),
  );
  expect(stops.every(stop => stop.mock.calls.length > 0)).toBe(true);
  expect(mockTimings).toHaveLength(0);
  const connector = tree.root
    .findAllByType('AnimatedView')
    .find(node => node.props.testID === 'pending-connector');
  expect(Object.assign({}, ...connector.props.style).opacity).toBe(0.45);
});

test('Searching suppresses even contradictory partner and connection presentation flags', async () => {
  const root = await render(Scene, {
    searching: true,
    paired: true,
    connected: true,
  });
  expect(root.findAllByProps({ testID: 'partner-card' })).toHaveLength(0);
  expect(root.findAllByProps({ testID: 'pending-connector' })).toHaveLength(0);
  expect(root.findAllByProps({ testID: 'mutual-connection' })).toHaveLength(0);
});

test('all three wave phases are staggered and stop when Searching ends', async () => {
  mockStops.length = 0;
  mockDelays.length = 0;
  await render(Scene, { searching: true, reducedMotion: false });
  expect(mockDelays).toEqual([0, 930, 1860]);
  const previous = [...mockStops];
  act(() =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Scene paired reducedMotion={false} />
      </LanguageProvider>,
    ),
  );
  expect(previous.length).toBeGreaterThanOrEqual(3);
  expect(previous.every(stop => stop.mock.calls.length > 0)).toBe(true);
  expect(
    tree.root.findAllByProps({ testID: 'pending-connector' }),
  ).toHaveLength(1);
});

test('pending connection is the continuous original curve without dash drawing properties', async () => {
  const root = await render(Ready, { reservationId: 'a' });
  const curve = root.findByType(ConnectionCurve).findByType('Path').props;
  expect(curve.d).toBe('M0 40c35-65 65 65 100 0s55 0 80-20');
  expect(curve.strokeLinecap).toBe('round');
  expect(curve.strokeDasharray).toBeUndefined();
  expect(curve.strokeDashoffset).toBeUndefined();
});

test.each([
  ['reserved', 0],
  ['ready', 0],
  ['waiting', 1],
  ['expired', 0],
  ['uncertain', 0],
])('state %s never invents mutual readiness', async (state, seals) => {
  const root = await render(Ready, { state, reservationId: 'original' });
  expect(root.findAllByProps({ testID: 'own-ready-seal' })).toHaveLength(seals);
  expect(root.findAllByProps({ testID: 'partner-ready-seal' })).toHaveLength(0);
  expect(root.findAllByProps({ testID: 'mutual-connection' })).toHaveLength(0);
});

test.each(['en', 'vi'])(
  'matching cancellation terminology stays distinct in %s and retains the pending reservation ID',
  async locale => {
    const cancel = jest.fn();
    await render(Ready, {
      reservationId: 'existing-reservation',
      state: 'waiting',
      onCancel: cancel,
    });
    await act(async () => language.setLanguage(locale));
    expect(language.t('match.cancel')).toBe(
      locale === 'vi' ? 'Hủy tìm kiếm' : 'Cancel search',
    );
    expect(language.t('match.cancelReservation')).toBe(
      locale === 'vi' ? 'Hủy ghép đôi' : 'Cancel match',
    );
    expect(language.t('details.unmatch')).toBe(
      locale === 'vi' ? 'Hủy kết nối' : 'Unmatch',
    );
    const control = tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === language.t('match.cancelReservation'));
    act(() => control.props.onPress());
    expect(cancel).toHaveBeenCalledWith('existing-reservation');
    expect(
      tree.root.findAllByProps({ testID: 'mutual-connection' }),
    ).toHaveLength(0);
    expect(language.t('match.readyBody')).toContain('30');
    expect(language.t('match.readyBody')).not.toMatch(/server|máy chủ/);
    expect(language.t('match.noDeadline')).not.toMatch(/server|máy chủ/);
  },
);

// Inspect SVG segment endpoints, rather than matching a frozen path string.
function outlineSegments(path) {
  const tokens = path.match(/[MLHVQZmlhvqz]|-?\d*\.?\d+/g);
  let index = 0,
    command,
    x = 0,
    y = 0,
    start;
  const segments = [];
  while (index < tokens.length) {
    if (/^[a-z]$/i.test(tokens[index])) command = tokens[index++];
    const kind = command.toUpperCase(),
      relative = command !== kind;
    const from = { x, y };
    if (kind === 'Z') {
      x = start.x;
      y = start.y;
    } else {
      const count = { M: 2, L: 2, H: 1, V: 1, Q: 4 }[kind];
      const values = tokens.slice(index, index + count).map(Number);
      index += count;
      if (kind !== 'V') x = (relative ? x : 0) + values[kind === 'Q' ? 2 : 0];
      if (kind !== 'H')
        y =
          (relative ? y : 0) + values[kind === 'V' ? 0 : kind === 'Q' ? 3 : 1];
      if (kind === 'M') start = { x, y };
    }
    segments.push({ kind, from, to: { x, y } });
  }
  return segments;
}

test('success artwork speaks outward from both participants and separates the front layer', async () => {
  const root = await render(Success, { status: 'Matched', roomId: 'a' });
  const bubbles = root.findAllByType(ConnectionBubble);
  expect(bubbles.map(n => n.props.partner)).toEqual([false, true]);
  for (const [index, bubble] of bubbles.entries()) {
    const paths = bubble.findAllByType('Path');
    const body = paths.find(
      n => n.props.fill === (index ? '#EDE7FA' : '#6546C4'),
    );
    const segments = outlineSegments(body.props.d);
    const tail = segments.filter(
      s => s.kind === 'L' && s.to.y > (index ? 44 : 29),
    );
    expect(tail).toHaveLength(1);
    expect(Math.sign(tail[0].to.x - tail[0].from.x)).toBe(index ? 1 : -1);
    expect(tail[0].to.x).toBeGreaterThan(3);
    expect(tail[0].to.x).toBeLessThan(61);
    expect(tail[0].to.y).toBeLessThanOrEqual(53);
    expect(segments.at(-1).to).toEqual(segments[0].to);
    if (index) {
      const separator = paths.find(n => n.props.stroke === '#FFFFFF');
      expect(separator.props.d).toBe(body.props.d);
      expect(separator.props.strokeWidth).toBeGreaterThan(
        body.parent.props.strokeWidth,
      );
      expect(paths.indexOf(separator)).toBeLessThan(paths.indexOf(body));
    }
  }
});

test('confirmed success marks both participants and Reduced Motion starts no animation', async () => {
  mockStops.length = 0;
  const root = await render(Success, { status: 'Matched', roomId: 'room' });
  expect(root.findAllByProps({ testID: 'own-ready-seal' })).toHaveLength(1);
  expect(root.findAllByProps({ testID: 'partner-ready-seal' })).toHaveLength(1);
  expect(root.findAllByProps({ testID: 'mutual-connection' })).toHaveLength(1);
  expect(mockStops).toHaveLength(0);
  const layers = root
    .findAllByType(ConnectionBubble)
    .map(node => node.parent.props.style[0]);
  expect(layers).toHaveLength(2);
  layers.forEach(layer =>
    expect(layer).toEqual({
      position: 'absolute',
      left: 0,
      top: 0,
      width: 52,
      height: 46,
    }),
  );
});

test('success motion uses bounded presentation timings and stops when Reduced Motion is enabled', async () => {
  mockStops.length = 0;
  mockTimings.length = 0;
  const continued = jest.fn();
  await render(Success, {
    status: 'Matched',
    roomId: 'a',
    reducedMotion: false,
    onContinue: continued,
  });
  expect(mockTimings.map(config => config.duration)).toEqual([700, 450, 870]);
  expect(mockTimings.every(config => config.useNativeDriver)).toBe(true);
  const stops = [...mockStops];
  act(() =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Success
          status="Matched"
          roomId="a"
          reducedMotion
          onContinue={continued}
        />
      </LanguageProvider>,
    ),
  );
  expect(stops.every(stop => stop.mock.calls.length > 0)).toBe(true);
  expect(
    tree.root.findAllByProps({ testID: 'mutual-connection' }),
  ).toHaveLength(1);
  expect(continued).not.toHaveBeenCalled();
});

test('identifiers are forwarded to the artwork registry without species substitution', async () => {
  const root = await render(Scene, {
    youIdentifier: 'Unknown fixture',
    paired: true,
    partnerIdentifier: 'Anonymous Panda',
  });
  expect(
    root.findAllByType('AnimalArtwork').map(n => n.props.identifier),
  ).toEqual(['Unknown fixture', 'Anonymous Panda']);
  expect(
    root
      .findAllByType('Text')
      .some(n => n.props.children === 'Unknown fixture'),
  ).toBe(false);
});

test('Random starts with search context, then the scene and actions; Smart uses the compact feature header', async () => {
  const root = await render(Random);
  const nodes = root.findAll(
    n =>
      (n.type === 'View' && n.props.testID === 'matching-scene') ||
      (n.type === 'Text' &&
        n.props.children === language.t('match.searchTitle')) ||
      (n.type === 'View' && n.props.testID === 'matching-actions'),
  );
  expect(nodes.map(n => n.props.testID || 'headline')).toEqual([
    'headline',
    'matching-scene',
    'matching-actions',
  ]);
  act(() => tree.unmount());
  tree = null;
  const smart = await render(Smart);
  expect(smart.findByType(ChatPresentationHeader).props.title).toBe(language.t('match.smart'));
  expect(smart.findAllByProps({ testID: 'matching-actions' })).toHaveLength(0);
});

test.each([Ready, Success])(
  'matching actions contain no raw strings outside native Text',
  async Screen => {
    const root = await render(Screen, {
      status: 'Matched',
      roomId: 'a',
      reservationId: 'r',
    });
    root.findAllByType('View').forEach(node => {
      expect(node.children.filter(child => typeof child === 'string')).toEqual(
        [],
      );
    });
  },
);

test('Ready preserves its deliberate headline break and complete accessible title', async () => {
  const root = await render(Ready, { state: 'ready', reservationId: 'a' });
  await act(async () => {
    await language.setLanguage('en');
  });
  const heading = root
    .findAllByType('Text')
    .find(node => node.props.accessibilityRole === 'header');
  expect(heading.props.children).toBe('Two sides.\nOne hello');
  expect(heading.props.accessibilityLabel).toBe(language.t('match.readyTitle'));
});

test.each([Random, Ready, Success])(
  'matching hero copy centers independently of navigation and participant metadata',
  async Screen => {
    const root = await render(Screen, {
      reservationId: 'r',
      state: 'waiting',
      status: 'Matched',
      roomId: 'room',
      remainingSeconds: 30,
    });
    const hero = root.findByType(HeroHeading);
    const headline = hero
      .findAllByType('Text')
      .find(n => n.props.accessibilityRole === 'header');
    expect(Object.assign({}, ...headline.props.style.flat())).toMatchObject({
      textAlign: 'center',
      alignSelf: 'center',
    });
    const body = hero.findAllByType('Text').at(-1);
    expect(Object.assign({}, ...body.props.style.flat()).textAlign).toBe(
      'center',
    );
    expect(headline.props.numberOfLines).toBeUndefined();
  },
);
