/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import QA from '../../../../dev/IsolatedChatNavigationQA';
import { createChatRouteQAPorts } from '../../../../dev/chatRouteQAPorts';
import { ROUTES, TABS } from '../../../../app/navigation/routes';
import Random from '../../screens/RandomMatchingScreen';
import Ready from '../../screens/ReadyConfirmationScreen';
import Success from '../../screens/MatchSuccessScreen';
import Chat from '../../../chat/screens/AnonymousChatScreen';
import List from '../../../chat/screens/ChatRoomListScreen';
import { AppButton } from '../../../../shared/ui';

jest.mock('../../components/MatchingScene', () => 'MatchingScene');
jest.mock('../../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
  G: 'G',
}));
jest.mock('react-native', () => {
  const R = require('react');
  return {
    AppState: {
      currentState: 'active',
      addEventListener: () => ({ remove: jest.fn() }),
    },
    Text: 'Text',
    View: 'View',
    Pressable: 'Pressable',
    TextInput: 'TextInput',
    ScrollView: 'ScrollView',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    ActivityIndicator: 'ActivityIndicator',
    Platform: { OS: 'android' },
    StyleSheet: { create: x => x },
    I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
    Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } } },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => true,
      addEventListener: () => ({ remove() {} }),
    },
    FlatList: p =>
      R.createElement(
        'FlatList',
        p,
        p.data.map(item =>
          R.createElement(
            R.Fragment,
            { key: p.keyExtractor(item) },
            p.renderItem({ item }),
          ),
        ),
        p.data.length ? null : p.ListEmptyComponent,
      ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
jest.mock('../../../../app/navigation/screenRegistry', () => ({
  SCREEN_COMPONENTS: Object.fromEntries(
    Object.values(require('../../../../app/navigation/routes').ROUTES).map(
      name => [name, 'Product' + name],
    ),
  ),
}));
jest.mock('@react-navigation/native', () =>
  require('../../../../dev/__tests__/matchingNavigationMock').createMatchingNavigationMock(),
);
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () =>
    require('@react-navigation/native').__createTestNavigator(false),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () =>
    require('@react-navigation/native').__createTestNavigator(true),
}));
let tree, ports, requests;
const ticks = async () => {
  for (let i = 0; i < 70; i++) await Promise.resolve();
};
const deferred = () => {
  let resolve;
  const promise = new Promise(r => {
    resolve = r;
  });
  return { promise, resolve };
};
const response = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});
function focused(node) {
  for (let p = node; p; p = p.parent)
    if (p.type === 'MockPage' && !p.props.focused) return false;
  return true;
}
const active = Type => tree.root.findAllByType(Type).find(focused);
const page = () =>
  tree.root.findAllByType('MockPage').filter(focused).slice(-1)[0];
async function mount({ matchingEnabled = true, smartEnabled = false, override } = {}) {
  requests = [];
  await act(async () => {
    tree = Renderer.create(
      <QA
        enabled
        matchingEnabled={matchingEnabled}
        createPorts={options => {
          ports = createChatRouteQAPorts({
            ...options,
            requestOverride: (url, request) => {
              requests.push({ url, ...request });
              return override?.(url, request);
            },
          });
          ports.canSmartMatch = () => smartEnabled;
          return ports;
        }}
      />,
    );
    await ticks();
  });
}
async function control(title) {
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(node => node.props.title === title)
      .props.onPress();
    await ticks();
  });
}
async function enter() {
  await control('Fixture A');
  await act(async () => {
    active('ProductHome').props.onRandomMatch();
    await ticks();
  });
}
async function reserve() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(5000);
    await ticks();
  });
}
async function ready() {
  await act(async () => {
    active(Ready).props.onReady();
    await ticks();
  });
}
async function matched() {
  await ready();
  await control('Confirm synthetic partner');
  await reserve();
}
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  global.__DEV__ = true;
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
  ports = null;
});
afterEach(async () => {
  if (tree)
    await act(async () => {
      tree.unmount();
      tree = null;
      await ticks();
    });
  if (ports) await ports.integration.dispose();
  jest.runAllTicks();
  await ticks();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
  global.__DEV__ = true;
});

test('matching opt-in wires Home to the actual RandomMatching route and searching container', async () => {
  await mount();
  await enter();
  expect(page().props.name).toBe(ROUTES.RANDOM_MATCHING);
  expect(active(Random)).toBeDefined();
  expect(ports.integration.matching.getSnapshot().state).toBe('searching');
  expect(requests.filter(r => r.url.endsWith('/find'))).toHaveLength(1);
  expect(ports.activeConnectionCount()).toBe(0);
});
test('explicit Smart capability routes preferences through Smart endpoints and shared Ready into authorized Chat', async () => {
  // Offline transport fixtures verify wiring only; they do not demonstrate AI inference.
  await mount({ smartEnabled: true, override: (url, request) => {
    if (url.includes('/firebase-chat-rooms?') && request.method === 'GET')
      return response(200, { rooms: [{
        roomId: 'offline-a-room-2', status: 'Active', myRole: 'User1',
        partnerNickname: 'Anonymous Panda',
      }], nextCursor: 'room-cursor' });
    if (url.endsWith('/firebase-smart-match/find'))
      return response(200, { status: 'Waiting', reservationId: null });
    if (url.endsWith('/firebase-smart-match/heartbeat'))
      return response(200, { status: 'Reserved', reservationId: 'smart-fixture-reservation' });
    if (url.endsWith('/firebase-match-reservations/smart-fixture-reservation/ready'))
      return response(200, { status: 'Matched', roomId: 'offline-a-room-1' });
    return undefined;
  } });
  await control('Fixture A');
  await act(async () => {
    tree.root.findAllByType('MockTab').find(n => n.props.name === TABS.CHATS).props.onPress();
    await ticks();
  });
  expect(active(List).props.rooms.map(room => room.roomId)).toEqual(['offline-a-room-2']);
  await act(async () => {
    tree.root.findAllByType('MockTab').find(n => n.props.name === TABS.HOME).props.onPress();
    await ticks();
  });
  await act(async () => { active('ProductHome').props.onSmartMatch(); await ticks(); });
  expect(page().props.name).toBe(ROUTES.SMART_MATCHING);
  await act(async () => {
    active('ProductSmartMatching').props.onSubmit({ purpose: 'Discuss music', interests: ['guitar'] });
    await ticks();
  });
  expect(active(Random).props.matchMode).toBe('Smart');
  expect(JSON.parse(requests.find(r => r.url.endsWith('/firebase-smart-match/find')).body))
    .toEqual({ purpose: 'Discuss music', interests: ['guitar'] });
  await reserve();
  expect(active(Ready).props.reservationId).toBe('smart-fixture-reservation');
  await ready();
  expect(active(Success).props.matchMode).toBe('Smart');
  await act(async () => { active(Success).props.onContinue(); await ticks(); });
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-1');
  expect(page().props.params).toEqual({ roomId: 'offline-a-room-1' });
  await act(async () => { page().props.navigation.goBack(); await ticks(); });
  expect(active(List).props.rooms.map(room => room.roomId)).toEqual([
    'offline-a-room-1', 'offline-a-room-2',
  ]);
  expect(active(List).props.nextCursor).toBe('room-cursor');
  expect(requests.some(r => r.url.includes('/firebase-random-match/'))).toBe(false);
});
test('expired restart replaces the old reservation route and completes a new authorized handoff', async () => {
  await mount();
  await enter();
  await reserve();
  const oldId = active(Ready).props.reservationId;
  ports.expireReservation();
  await ready();
  expect(active(Ready).props.state).toBe('expired');
  const stale = active(Ready).props.onRestart;
  await act(async () => {
    stale();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.RANDOM_MATCHING);
  expect(ports.integration.matching.getSnapshot().state).toBe('searching');
  await reserve();
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(page().props.params.reservationId).not.toBe(oldId);
  expect(active(Ready).props.reservationId).toBe(
    ports.integration.matching.getSnapshot().reservationId,
  );
  await act(async () => {
    stale();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(
    requests.filter(request => request.url.endsWith('/find')),
  ).toHaveLength(2);
  await matched();
  expect(active(Success)).toBeDefined();
  await act(async () => {
    active(Success).props.onContinue();
    await ticks();
  });
  expect(active(Chat).props.room.status).toBe('Active');
});
test('Searching replaces into Ready with the same authoritative reservationId and no countdown', async () => {
  await mount();
  await enter();
  await reserve();
  const id = ports.integration.matching.getSnapshot().reservationId;
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(page().props.params).toEqual({ reservationId: id });
  expect(active(Ready).props.reservationId).toBe(id);
  expect(active(Ready).props.remainingSeconds).toBeUndefined();
  expect(requests.some(r => r.url.endsWith('/cancel'))).toBe(false);
});
test('one Ready remains on the same reservation and cannot navigate to success', async () => {
  await mount();
  await enter();
  await reserve();
  const id = page().props.params.reservationId;
  await ready();
  await reserve();
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(page().props.params.reservationId).toBe(id);
  expect(active(Ready).props.state).toBe('waiting');
  expect(active(Success)).toBeUndefined();
  expect(active(Chat)).toBeUndefined();
});
test('backend Matched and authorized room lookup replace Ready with MatchSuccess', async () => {
  await mount();
  await enter();
  await reserve();
  await matched();
  const snapshot = ports.integration.matching.getSnapshot();
  expect(page().props.name).toBe(ROUTES.MATCH_SUCCESS);
  expect(page().props.params).toEqual({ roomId: snapshot.room.roomId });
  expect(active(Success).props.status).toBe('Matched');
  expect(snapshot.room.myRole).toBe('User2');
  expect(active(Success).props.youIdentifier).toBe('Anonymous Panda');
  expect(
    requests.some(r =>
      r.url.endsWith('/firebase-chat-rooms/' + snapshot.room.roomId),
    ),
  ).toBe(true);
  expect(active(Chat)).toBeUndefined();
});
test('Continue freshly verifies Active room, resets to Chat using roomId and consumes result once', async () => {
  await mount();
  await enter();
  await reserve();
  await matched();
  const before = ports.integration.matching.getSnapshot(),
    callback = active(Success).props.onContinue;
  const count = requests.filter(r =>
    r.url.endsWith('/firebase-chat-rooms/' + before.room.roomId),
  ).length;
  await act(async () => {
    callback();
    callback();
    await ticks();
  });
  await act(async () => {
    await ports.integration.connection.flush();
  });
  expect(page().props.name).toBe(ROUTES.ANONYMOUS_CHAT);
  expect(page().props.params).toEqual({ roomId: before.room.roomId });
  expect(page().props.params.roomId).not.toBe(before.reservationId);
  expect(active(Chat).props.room.roomId).toBe(before.room.roomId);
  expect(tree.root.findAllByType(Chat)).toHaveLength(1);
  expect(ports.activeConnectionCount()).toBe(1);
  expect(ports.integration.matching.getSnapshot().state).toBe('idle');
  expect(
    tree.root
      .findAllByType('MockPage')
      .some(node =>
        [
          ROUTES.RANDOM_MATCHING,
          ROUTES.READY_CONFIRMATION,
          ROUTES.MATCH_SUCCESS,
        ].includes(node.props.name),
      ),
  ).toBe(false);
  expect(
    requests.filter(r =>
      r.url.endsWith('/firebase-chat-rooms/' + before.room.roomId),
    ).length,
  ).toBeGreaterThan(count);
});
test('room authorization denial after Matched blocks Success and Chat', async () => {
  await mount();
  await enter();
  await reserve();
  await ready();
  ports.setRoomAccess('denied');
  await control('Confirm synthetic partner');
  await reserve();
  expect(ports.integration.matching.getSnapshot().state).toBe('uncertain');
  expect(active(Success)).toBeUndefined();
  expect(active(Chat)).toBeUndefined();
});
test('room closure after Success prevents an unauthorized Active Chat handoff', async () => {
  await mount();
  await enter();
  await reserve();
  await matched();
  ports.setRoomAccess('closed');
  await act(async () => {
    active(Success).props.onContinue();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.MATCH_SUCCESS);
  expect(active(Chat)).toBeUndefined();
  expect(ports.activeConnectionCount()).toBe(0);
});
test('explicit search cancellation leaves matching without Unmatch or deleting existing rooms', async () => {
  await mount();
  await enter();
  await act(async () => {
    active(Random).props.onCancel();
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(requests.filter(r => r.url.endsWith('/cancel'))).toHaveLength(1);
  expect(requests.some(r => /unmatch|end-chat/.test(r.url))).toBe(false);
  await act(async () =>
    tree.root
      .findAllByType('MockTab')
      .find(n => n.props.name === TABS.CHATS)
      .props.onPress(),
  );
  await act(async () => ticks());
  expect(active(List).props.rooms).toHaveLength(3);
});
test('hardware Back during Ready confirms queue cancellation before removing the route', async () => {
  await mount();
  await enter();
  await reserve();
  await act(async () => {
    page().props.navigation.goBack();
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(ports.integration.matching.getSnapshot().state).toBe('cancelled');
  expect(requests.filter(r => r.url.endsWith('/cancel'))).toHaveLength(1);
});
test('ambiguous cancellation keeps the matching route instead of silently exiting', async () => {
  let fail = false;
  await mount({
    override: url =>
      url.endsWith('/cancel') && fail ? response(503, {}) : undefined,
  });
  await enter();
  await reserve();
  fail = true;
  await act(async () => {
    page().props.navigation.goBack();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(ports.integration.matching.getSnapshot().state).toBe('uncertain');
});
test('logout during Waiting removes protected routes, observations and handoff callbacks', async () => {
  await mount();
  await enter();
  await reserve();
  await ready();
  const stale = active(Ready).props.onReady;
  await control('Logout fixture');
  await act(async () => {
    stale?.();
    await ticks();
  });
  expect(active('ProductWelcome')).toBeDefined();
  expect(ports.integration.matching.getSnapshot().reservationId).toBe(null);
  expect(ports.activeConnectionCount()).toBe(0);
});
test('account switch during a pending Ready cannot surface the old room', async () => {
  const pending = deferred();
  let hold = false;
  await mount({
    override: url =>
      hold && url.endsWith('/ready') ? pending.promise : undefined,
  });
  await enter();
  await reserve();
  hold = true;
  await ready();
  await control('Fixture B');
  await act(async () => {
    pending.resolve(
      response(200, { status: 'Matched', roomId: 'old-account-room' }),
    );
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(active(Success)).toBeUndefined();
  expect(active(Chat)).toBeUndefined();
  expect(ports.integration.matching.getSnapshot().room).toBe(null);
});
test('stale Success Continue after account switching cannot open the previous room', async () => {
  await mount();
  await enter();
  await reserve();
  await matched();
  const callback = active(Success).props.onContinue;
  await control('Fixture B');
  const count = requests.length;
  await act(async () => {
    callback();
    await ticks();
  });
  expect(requests).toHaveLength(count);
  expect(active('ProductHome')).toBeDefined();
});
test('language changes preserve the Ready reservation and do not create another attempt', async () => {
  await mount();
  await enter();
  await reserve();
  const id = page().props.params.reservationId,
    count = requests.length;
  await control('VI / EN');
  expect(page().props.params.reservationId).toBe(id);
  expect(requests).toHaveLength(count);
});
test('partner rejection remains uncertain; no fake Matched route or deadline expiry', async () => {
  await mount();
  await enter();
  await reserve();
  await ready();
  ports.rejectPartner();
  await reserve();
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(active(Success)).toBeUndefined();
  expect(ports.integration.matching.getSnapshot().error).toBe('conflict');
});
test('matching remains separately disabled in Chat-only QA', async () => {
  await mount({ matchingEnabled: false });
  await control('Fixture A');
  expect(active('ProductHome').props.onRandomMatch).toBeUndefined();
  expect(ports.integration.matching).toBeUndefined();
});
test('release disables matching QA before port creation and never calls global fetch', async () => {
  const original = global.fetch,
    forbidden = jest.fn(() => {
      throw new Error('Live network forbidden');
    });
  global.fetch = forbidden;
  try {
    global.__DEV__ = false;
    const factory = jest.fn();
    await act(async () => {
      tree = Renderer.create(
        <QA enabled matchingEnabled createPorts={factory} />,
      );
    });
    expect(factory).not.toHaveBeenCalled();
    expect(tree.toJSON()).toBe(null);
    expect(forbidden).not.toHaveBeenCalled();
  } finally {
    global.fetch = original;
  }
});
test('the complete opted-in matching flow uses fake ports, not global network', async () => {
  const original = global.fetch,
    forbidden = jest.fn(() => {
      throw new Error('Live network forbidden');
    });
  global.fetch = forbidden;
  try {
    await mount();
    await enter();
    await reserve();
    await matched();
    await act(async () => {
      active(Success).props.onContinue();
      await ticks();
    });
    await act(async () => ports.integration.connection.flush());
    expect(active(Chat)).toBeDefined();
    expect(forbidden).not.toHaveBeenCalled();
  } finally {
    global.fetch = original;
  }
});

test('Back during pending Find waits for its outcome then cancels before removing the route', async () => {
  const pending = deferred();
  await mount({
    override: url =>
      url.endsWith('/find') ? pending.promise.then(() => undefined) : undefined,
  });
  await enter();
  expect(page().props.name).toBe(ROUTES.RANDOM_MATCHING);
  await act(async () => {
    page().props.navigation.goBack();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.RANDOM_MATCHING);
  expect(requests.some(r => r.url.endsWith('/cancel'))).toBe(false);
  await act(async () => {
    pending.resolve();
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(ports.integration.matching.getSnapshot().state).toBe('cancelled');
});
test('Ready winning a pending Back/Cancel race reaches Success and never cancels the persistent room', async () => {
  const pending = deferred();
  let hold = false;
  await mount({
    override: url =>
      hold && url.endsWith('/ready')
        ? pending.promise.then(() => undefined)
        : undefined,
  });
  await enter();
  await reserve();
  hold = true;
  await ready();
  await act(async () => {
    page().props.navigation.goBack();
    await ticks();
  });
  await control('Confirm synthetic partner');
  await act(async () => {
    pending.resolve();
    await ticks();
  });
  expect(page().props.name).toBe(ROUTES.MATCH_SUCCESS);
  expect(active(Success)).toBeDefined();
  expect(requests.some(r => r.url.endsWith('/cancel'))).toBe(false);
});
test('Back on an inaccessible completed result dismisses it without opening or Unmatching the room', async () => {
  await mount();
  await enter();
  await reserve();
  await matched();
  ports.setRoomAccess('closed');
  await act(async () => {
    page().props.navigation.goBack();
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(active(Chat)).toBeUndefined();
  expect(requests.some(r => /unmatch|end-chat|\/cancel$/.test(r.url))).toBe(
    false,
  );
});
test('backend expiration stays on Ready as Expired rather than showing Success', async () => {
  await mount();
  await enter();
  await reserve();
  ports.expireReservation();
  await ready();
  expect(page().props.name).toBe(ROUTES.READY_CONFIRMATION);
  expect(active(Ready).props.state).toBe('expired');
  expect(active(Success)).toBeUndefined();
  expect(ports.activeConnectionCount()).toBe(0);
});
