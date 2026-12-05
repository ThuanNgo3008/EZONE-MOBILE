/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import {
  ROUTES,
  NAVIGATORS,
  TABS,
  TAB_SCREENS,
  ROUTE_CONTRACTS,
  assertRouteParams,
  SESSION_STATES,
} from '..';

test('exactly 26 unique product routes agree with the approved route map', () => {
  const plan = fs.readFileSync(
    path.resolve(__dirname, '../../../../../docs/FRONTEND_NAVIGATION_PLAN.md'),
    'utf8',
  );
  const approved = [...plan.matchAll(/^\|\s*\d+\s*\|\s*`([^`]+)`/gm)].map(
    match => match[1],
  );
  expect(approved).toHaveLength(26);
  expect(Object.values(ROUTES)).toEqual(approved);
  expect(new Set(Object.values(ROUTES)).size).toBe(26);
  expect(Object.keys(ROUTE_CONTRACTS)).toEqual(approved);
  expect(Object.values(ROUTE_CONTRACTS).map(item => item.screenNumber)).toEqual(
    Array.from({ length: 26 }, (_, index) => index + 1),
  );
});
test('only Home, Chats and Profile own bottom-tab destinations', () => {
  expect(TAB_SCREENS).toEqual({
    HomeTab: ROUTES.HOME,
    ChatsTab: ROUTES.CHAT_ROOM_LIST,
    ProfileTab: ROUTES.MY_PROFILE,
  });
  for (const [tab, screen] of Object.entries(TAB_SCREENS))
    expect(ROUTE_CONTRACTS[screen].owner).toBe(tab);
  expect(
    Object.values(ROUTE_CONTRACTS).filter(item =>
      Object.values(TABS).includes(item.owner),
    ),
  ).toHaveLength(3);
});
test('detail routes belong to the app stack, without creating duplicate product screens', () => {
  expect(ROUTE_CONTRACTS[ROUTES.ANONYMOUS_CHAT].owner).toBe(NAVIGATORS.APP);
  expect(ROUTE_CONTRACTS[ROUTES.CHAT_HISTORY].owner).toBe(NAVIGATORS.APP);
  expect(Object.values(ROUTES)).not.toContain(NAVIGATORS.MAIN_TABS);
  expect(Object.values(ROUTES).some(name => name.startsWith('Admin'))).toBe(
    false,
  );
});
test.each([
  ROUTES.CHAT_HISTORY,
  ROUTES.MATCH_SUCCESS,
  ROUTES.ANONYMOUS_CHAT,
  ROUTES.CHAT_ROOM_DETAILS,
  ROUTES.UNMATCH_CONFIRMATION,
  ROUTES.REPORT_USER,
  ROUTES.AFFINITY_IDENTITY_REVEAL,
  ROUTES.REVEALED_CHAT,
])('%s requires a room id', route => {
  expect(() => assertRouteParams(route)).toThrow(TypeError);
  expect(() =>
    assertRouteParams(route, { roomId: 'opaque-room' }),
  ).not.toThrow();
});
test('Ready requires reservationId, rejects roomId and leaves the supplied ID unchanged', () => {
  const params = Object.freeze({ reservationId: 'current-reservation' });
  expect(() =>
    assertRouteParams(ROUTES.READY_CONFIRMATION, params),
  ).not.toThrow();
  expect(params.reservationId).toBe('current-reservation');
  expect(() =>
    assertRouteParams(ROUTES.READY_CONFIRMATION, { roomId: 'room' }),
  ).toThrow(TypeError);
});
test('report messageId is optional but, when present, must be an ID', () => {
  expect(() =>
    assertRouteParams(ROUTES.REPORT_USER, {
      roomId: 'room',
      messageId: 'message',
    }),
  ).not.toThrow();
  expect(() =>
    assertRouteParams(ROUTES.REPORT_USER, { roomId: 'room', messageId: null }),
  ).toThrow(TypeError);
});
test.each([
  undefined,
  {},
  { roomId: '' },
  { roomId: '   ' },
  { roomId: 42 },
  { roomId: [] },
])('history rejects invalid params %p', params => {
  expect(() => assertRouteParams(ROUTES.CHAT_HISTORY, params)).toThrow(
    TypeError,
  );
});
test.each(['voice', 'video'])(
  'call kind %s is a valid hint, not permission',
  kind => {
    expect(() =>
      assertRouteParams(ROUTES.VOICE_VIDEO_CALL, { roomId: 'room', kind }),
    ).not.toThrow();
  },
);
test.each(['image', 'camera', 'location'])(
  'sharing kind %s follows the approved contract',
  kind => {
    expect(() =>
      assertRouteParams(ROUTES.MEDIA_LOCATION_SHARING, {
        roomId: 'room',
        kind,
      }),
    ).not.toThrow();
  },
);
test('unsupported kinds and privileged permission hints are rejected', () => {
  expect(() =>
    assertRouteParams(ROUTES.VOICE_VIDEO_CALL, {
      roomId: 'room',
      kind: 'audio',
    }),
  ).toThrow(TypeError);
  expect(() =>
    assertRouteParams(ROUTES.MEDIA_LOCATION_SHARING, {
      roomId: 'room',
      kind: 'video',
    }),
  ).toThrow(TypeError);
  expect(() =>
    assertRouteParams(ROUTES.REVEALED_CHAT, { roomId: 'room', revealed: true }),
  ).toThrow(TypeError);
});
test.each(['token', 'userId', 'email', 'partnerIdentity', 'status'])(
  'unexpected %s data is excluded from params',
  field => {
    expect(() =>
      assertRouteParams(ROUTES.CHAT_HISTORY, {
        roomId: 'room',
        [field]: 'private',
      }),
    ).toThrow(TypeError);
  },
);
test('unknown routes, inherited IDs, accessor properties and non-record params fail safely', () => {
  expect(() => assertRouteParams('AdminReportList')).toThrow(TypeError);
  expect(() => assertRouteParams('constructor')).toThrow(TypeError);
  expect(() => assertRouteParams(ROUTES.HOME, null)).toThrow(TypeError);
  expect(() => assertRouteParams(ROUTES.HOME, [])).toThrow(TypeError);
  expect(() =>
    assertRouteParams(ROUTES.CHAT_HISTORY, Object.create({ roomId: 'room' })),
  ).toThrow(TypeError);
  const getter = jest.fn(() => 'room');
  expect(() =>
    assertRouteParams(
      ROUTES.CHAT_HISTORY,
      Object.defineProperty({}, 'roomId', { get: getter }),
    ),
  ).toThrow(TypeError);
  expect(getter).not.toHaveBeenCalled();
});
test('routes without params accept no params or an empty record only', () => {
  for (const route of Object.keys(ROUTE_CONTRACTS).filter(
    name => Object.keys(ROUTE_CONTRACTS[name].required).length === 0,
  )) {
    expect(() => assertRouteParams(route)).not.toThrow();
    expect(() => assertRouteParams(route, {})).not.toThrow();
    expect(() => assertRouteParams(route, { token: 'private' })).toThrow(
      TypeError,
    );
  }
});
test('session vocabulary distinguishes restoration failure and account ineligibility', () => {
  expect(Object.values(SESSION_STATES)).toEqual([
    'bootstrapping',
    'signedOut',
    'verificationRequired',
    'authenticated',
    'restoreUnavailable',
    'accountIneligible',
  ]);
  expect(Object.isFrozen(SESSION_STATES)).toBe(true);
  expect(
    Object.isFrozen(ROUTE_CONTRACTS[ROUTES.READY_CONFIRMATION].required),
  ).toBe(true);
});
test('foundation remains unmounted and the existing preview path remains available', () => {
  const mobile = path.resolve(__dirname, '../../../..');
  const app = fs.readFileSync(path.join(mobile, 'App.jsx'), 'utf8');
  const navigator = fs.readFileSync(
    path.join(mobile, 'src/navigation/AppNavigator.jsx'),
    'utf8',
  );
  expect(app).not.toMatch(/app\/navigation/);
  expect(app).toContain('__DEV__ && ENABLE_SHARED_UI_PREVIEW');
  expect(app).toContain("require('./src/dev/SharedUIReview')");
  expect(navigator.match(/<NavigationContainer>/g) || []).toHaveLength(1);
});

test('Appeals support route rejects params and cannot grant signed-out access', () => {
  const { SUPPORT_ROUTES } = require('../routes');
  const { routeAvailable } = require('../integration');
  const name = SUPPORT_ROUTES.APPEALS;
  expect(routeAvailable(name, { status: 'signedOut' })).toBe(false);
  expect(
    routeAvailable(name, { status: 'authenticated', accountKey: 'test-scope' }),
  ).toBe(true);
  expect(routeAvailable(name, { status: 'accountIneligible' })).toBe(true);
  expect(() => assertRouteParams(name, { token: 'forbidden' })).toThrow();
  expect(() => assertRouteParams(name)).not.toThrow();
});
