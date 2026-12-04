/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import Experience from '../MatchingExperience';
import Random from '../../screens/RandomMatchingScreen';
import Ready from '../../screens/ReadyConfirmationScreen';
import Success from '../../screens/MatchSuccessScreen';
import Scene from '../../components/MatchingScene';
import { createSessionMatchingIntegration } from '../../data/sessionMatchingIntegration';
import { LanguageProvider, useTranslation } from '../../../../shared/i18n';
import { AppButton } from '../../../../shared/ui';
jest.mock('../../components/MatchingScene', () => 'MatchingScene');
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  G: 'G',
  Circle: 'Circle',
}));
jest.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator',
  StyleSheet: { create: x => x },
  I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
  AccessibilityInfo: {
    isReduceMotionEnabled: async () => true,
    addEventListener: () => ({ remove() {} }),
  },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
let tree, language;
const owners = [];
const ticks = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};
const reply = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});
function harness() {
  let stored = null;
  const behavior = {
    find: { status: 'Waiting', reservationId: null },
    heartbeat: { status: 'Reserved', reservationId: 'reservation-a' },
    ready: { status: 'Waiting', roomId: null },
    cancel: { status: 'Cancelled' },
    renewals: 0,
  };
  const fetchImpl = jest.fn(async (url, request) => {
    if (url.includes('signInWithPassword'))
      return reply(200, {
        localId: JSON.parse(request.body).email.split('@')[0],
        idToken: 'fixture-private',
        refreshToken: 'fixture-refresh',
        expiresIn: '60',
      });
    if (url.includes('securetoken.googleapis.com')) {
      behavior.renewals++;
      return reply(200, {
        user_id: 'a',
        id_token: 'fixture-renewed',
        refresh_token: 'fixture-rotated',
        expires_in: '3600',
      });
    }
    if (url.endsWith('/firebase-session/me'))
      return reply(200, { success: true, userId: 'a' });
    if (
      url.includes('/firebase-random-match/') ||
      url.includes('/firebase-smart-match/')
    )
      return reply(200, behavior[url.split('/').pop()]);
    if (url.includes('/firebase-match-reservations/'))
      return reply(200, behavior.ready);
    if (url.includes('/firebase-chat-rooms/'))
      return reply(200, {
        roomId: url.split('/').pop(),
        status: 'Active',
        myRole: 'User2',
        partnerNickname: 'Anonymous Fox',
      });
    throw new Error('Unexpected fake request; no live fallback');
  });
  const connectionFactory = jest.fn(() => {
    throw new Error('Matching never starts a Chat connection');
  });
  const integration = createSessionMatchingIntegration({
    chatOptions: {
      sessionOptions: {
        baseUrl: 'http://127.0.0.1:5999/api',
        apiKey: 'fixture-key',
        fetchImpl,
        storage: {
          readToken: async () => stored,
          saveToken: async t => {
            stored = t;
          },
          clearToken: async () => {
            stored = null;
          },
        },
      },
      createConnection: connectionFactory,
    },
    coordinatorOptions: { intervalMs: 1000 },
  });
  owners.push(integration);
  return { ...integration, behavior, fetchImpl, connectionFactory };
}
function Probe() {
  language = useTranslation();
  return null;
}
async function mount(h, callback = jest.fn(), selectedAnimal) {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <Probe />
        <Experience integration={h} selectedAnimal={selectedAnimal} reducedMotion onConfirmedRoom={callback} />
      </LanguageProvider>,
    );
    await ticks();
  });
  return callback;
}
async function signIn(h) {
  await h.session.signIn({ email: 'a@example.invalid', password: 'fake' });
}
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
});
afterEach(async () => {
  if (tree)
    await act(async () => {
      tree.unmount();
      tree = null;
    });
  for (const owner of owners.splice(0)) await owner.dispose();
  jest.runAllTicks();
  await ticks();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('unavailable session cannot start, and mounting does not perform auth/matching', async () => {
  const h = harness();
  await mount(h);
  expect(h.fetchImpl).not.toHaveBeenCalled();
  expect(tree.root.findAllByType(AppButton)[0].props.disabled).toBe(true);
});
test('explicit start renders Searching with approved scene and no assigned fictional identity', async () => {
  const h = harness();
  await signIn(h);
  await mount(h);
  await act(async () => {
    tree.root.findAllByType(AppButton)[0].props.onPress();
    await ticks();
  });
  expect(tree.root.findByType(Random)).toBeDefined();
  expect(tree.root.findByType(Scene).props.searching).toBe(true);
  expect(tree.root.findByType(Scene).props.youIdentifier).toBe('unknown');
  expect(h.connectionFactory).not.toHaveBeenCalled();
});
test('a pending find shows preparation, then an unconfirmed result offers recovery without issuing a second find', async () => {
  const h = harness();
  await signIn(h);
  await mount(h, undefined, 'Anonymous Owl');
  const fallback = h.fetchImpl.getMockImplementation();
  let finishFind;
  const pendingFind = new Promise(resolve => {
    finishFind = resolve;
  });
  h.fetchImpl.mockImplementation((url, request) =>
    url.endsWith('/firebase-random-match/find')
      ? pendingFind
      : fallback(url, request),
  );
  await act(async () => {
    tree.root.findAllByType(AppButton)[0].props.onPress();
    await ticks();
  });
  expect(tree.root.findByType(Random).props.state).toBe('preparing');
  expect(tree.root.findByType(Scene).props.searching).toBe(false);
  expect(tree.root.findByType(Scene).props.youIdentifier).toBe('Anonymous Owl');
  await act(async () => {
    finishFind(reply(503, {}));
    await ticks();
  });
  expect(tree.root.findByType(Random).props.state).toBe('uncertain');
  expect(tree.root.findByType(Scene).props).toMatchObject({ solo: true, searching: false });
  const retry = tree.root
    .findAllByType(AppButton)
    .find(node => node.props.title === language.t('match.retry'));
  expect(retry.props.disabled).toBe(false);
  expect(
    h.fetchImpl.mock.calls.filter(([url]) => url.endsWith('/find')),
  ).toHaveLength(1);
});
test('cancelled Smart presentation restarts its preferences without switching to Random', async () => {
  const h = harness();
  await signIn(h);
  await h.matching.startSmart({
    purpose: 'Discuss music',
    interests: ['guitar'],
  });
  await h.matching.cancel();
  await mount(h);
  await act(async () => {
    tree.root.findAllByType(AppButton)[0].props.onPress();
    await ticks();
  });
  expect(tree.root.findByType(Random).props.matchMode).toBe('Smart');
  expect(
    h.fetchImpl.mock.calls.some(([url]) =>
      url.includes('/firebase-random-match/'),
    ),
  ).toBe(false);
  const finds = h.fetchImpl.mock.calls.filter(([url]) =>
    url.endsWith('/firebase-smart-match/find'),
  );
  expect(finds).toHaveLength(2);
  expect(JSON.parse(finds[1][1].body)).toEqual({
    purpose: 'Discuss music',
    interests: ['guitar'],
  });
});
test('heartbeat reservation moves to Ready without exposing an invented deadline', async () => {
  const h = harness();
  await signIn(h);
  await h.matching.start();
  await mount(h);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  const ready = tree.root.findByType(Ready);
  expect(ready.props.reservationId).toBe('reservation-a');
  expect(ready.props.remainingSeconds).toBeUndefined();
  expect(ready.props.state).toBe('reserved');
  expect(ready.props.reducedMotion).toBe(true);
});
test('one Ready renders Waiting, not success; a repeated backend Ready Matched authorizes exact handoff', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  await signIn(h);
  await h.matching.start();
  const callback = await mount(h);
  await act(async () => {
    tree.root.findByType(Ready).props.onReady();
    await ticks();
  });
  expect(tree.root.findByType(Ready).props.state).toBe('waiting');
  expect(tree.root.findAllByType(Success)).toHaveLength(0);
  expect(callback).not.toHaveBeenCalled();
  h.behavior.ready = { status: 'Matched', roomId: 'room-confirmed' };
  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
  });
  const success = tree.root.findByType(Success);
  expect(success.props.roomId).toBe('room-confirmed');
  expect(success.props.youIdentifier).toBe('Anonymous Panda');
  expect(success.props.partnerIdentifier).toBe('Anonymous Fox');
  expect(callback).not.toHaveBeenCalled();
  await act(async () => success.props.onContinue());
  expect(callback).toHaveBeenCalledTimes(1);
  expect(callback).toHaveBeenCalledWith('room-confirmed');
  expect(h.store.getSnapshot().rooms['room-confirmed'].room.myRole).toBe(
    'User2',
  );
  expect(h.connectionFactory).not.toHaveBeenCalled();
});
test('language switching preserves reservation and does not submit Ready or heartbeat again', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  await signIn(h);
  await h.matching.start();
  await mount(h);
  const calls = h.fetchImpl.mock.calls.length;
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(tree.root.findByType(Ready).props.reservationId).toBe('reservation-a');
  expect(h.fetchImpl).toHaveBeenCalledTimes(calls);
  expect(
    tree.root
      .findAllByType('Text')
      .some(node => node.props.children === language.t('match.readyBody')),
  ).toBe(true);
});
test('leaving UI does not cancel a valid reservation; owner disposal cleans timers', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  await signIn(h);
  await h.matching.start();
  await mount(h);
  await act(async () => {
    tree.unmount();
    tree = null;
  });
  expect(h.matching.getSnapshot().state).toBe('reserved');
  expect(h.fetchImpl.mock.calls.some(([url]) => url.endsWith('/cancel'))).toBe(
    false,
  );
});
test('logout removes success and stale Continue cannot navigate', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  h.behavior.ready = { status: 'Matched', roomId: 'room-confirmed' };
  await signIn(h);
  await h.matching.start();
  await h.matching.ready('reservation-a');
  const callback = await mount(h);
  const stale = tree.root.findByType(Success).props.onContinue;
  await act(async () => {
    await h.session.signOut();
  });
  await act(async () => stale());
  expect(callback).not.toHaveBeenCalled();
  expect(tree.root.findAllByType(Success)).toHaveLength(0);
  expect(h.matching.getSnapshot().reservationId).toBe(null);
});
test('matching and Chat share near-expiry session renewal without activating SignalR', async () => {
  const h = harness();
  await signIn(h);
  jest.setSystemTime(1035000);
  await Promise.all([
    h.matching.start(),
    h.store.loadRoom('existing-active-room'),
  ]);
  expect(h.behavior.renewals).toBe(1);
  expect(h.store.getSnapshot().rooms['existing-active-room'].room.status).toBe(
    'Active',
  );
  expect(h.matching.getSnapshot().state).toBe('searching');
  expect(h.connectionFactory).not.toHaveBeenCalled();
});

test('queue cancellation preserves existing independent Active Chat rooms', async () => {
  const h = harness();
  await signIn(h);
  await h.store.loadRoom('existing-room-a');
  await h.store.loadRoom('existing-room-b');
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  await h.matching.start();
  await h.matching.cancel();
  expect(h.store.getSnapshot().rooms['existing-room-a'].room.status).toBe(
    'Active',
  );
  expect(h.store.getSnapshot().rooms['existing-room-b'].room.status).toBe(
    'Active',
  );
  expect(
    h.fetchImpl.mock.calls.some(([url]) =>
      /unmatch|end-chat|reports/.test(url),
    ),
  ).toBe(false);
});
test('a rejected navigation callback retains confirmed match rather than manufacturing a successful handoff', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  h.behavior.ready = { status: 'Matched', roomId: 'room-confirmed' };
  await signIn(h);
  await h.matching.start();
  await h.matching.ready('reservation-a');
  const callback = jest.fn(() => false);
  await mount(h, callback);
  await act(async () => {
    tree.root.findByType(Success).props.onContinue();
    await ticks();
  });
  expect(callback).toHaveBeenCalledWith('room-confirmed');
  expect(h.matching.getSnapshot().state).toBe('matched');
});

test('a departed view cannot cancel a newer attempt through its stale callback', async () => {
  const h = harness();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-a' };
  await signIn(h);
  await h.matching.start();
  await mount(h);
  const stale = tree.root.findByType(Ready).props.onCancel;
  await act(async () => {
    tree.unmount();
    tree = null;
  });
  await h.matching.cancel();
  h.behavior.find = { status: 'Reserved', reservationId: 'reservation-b' };
  await h.matching.start();
  const count = h.fetchImpl.mock.calls.length;
  stale();
  await ticks();
  expect(h.fetchImpl).toHaveBeenCalledTimes(count);
  expect(h.matching.getSnapshot().reservationId).toBe('reservation-b');
});
