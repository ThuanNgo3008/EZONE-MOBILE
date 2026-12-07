/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import fs from 'node:fs';
import path from 'node:path';
import RootNavigator from '../RootNavigator';
jest.mock('../../../features/profile/screens/AppealsScreen', () => 'AppealsScreen');
jest.mock('../../../features/profile/screens/SafetySupportScreens', () => ({
  MyReportsScreen: 'MyReportsScreen',
  SafetySupportScreen: 'SafetySupportScreen',
}));
import SignedOutNavigator from '../SignedOutNavigator';
import VerificationRequiredNavigator from '../VerificationRequiredNavigator';
import AuthenticatedNavigator from '../AuthenticatedNavigator';
import MainTabsNavigator, { TAB_STACKS } from '../MainTabsNavigator';
import RouteScreen from '../RouteScreen';
import { NavigationIntegration } from '../NavigationIntegration';
import { ROUTES, TABS, NAVIGATORS, SUPPORT_ROUTES } from '../routes';
import { SESSION_STATES as S } from '../sessionContract';
import { ROUTE_CONTRACTS } from '../routeContracts';
import {
  sessionBranch,
  sessionTreeKey,
  routeAvailable,
  scopedBinding,
  canOpen,
  navigateChecked,
  routeIdentity,
} from '../integration';
import { navigationCopy } from '../navigationCopy';
let mockLanguage = 'en',
  mockExit;
jest.mock('react-native', () => ({
  View: 'View',
  StyleSheet: { create: v => v },
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
}));
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () => ({
    Navigator: 'StackNavigator',
    Screen: 'StackScreen',
  }),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () => ({
    Navigator: 'TabNavigator',
    Screen: 'TabScreen',
  }),
}));
jest.mock('@react-navigation/native', () => ({
  usePreventRemove: (enabled, callback) => {
    mockExit = { enabled, callback };
  },
}));
jest.mock('../../../shared/i18n', () => ({
  useTranslation: () => ({ language: mockLanguage }),
}));
jest.mock('../../../shared/ui', () => ({
  AppNotice: 'Text',
  AppText: 'Text',
  AppButton: 'Button',
  ScreenContainer: 'ScreenContainer',
}));
jest.mock('../screenRegistry', () => ({
  SCREEN_COMPONENTS: Object.fromEntries(
    Object.values(require('../routes').ROUTES).map(name => [
      name,
      'Product' + name,
    ]),
  ),
}));
const auth = { status: S.AUTHENTICATED, accountKey: 'test-account-one' };
const room = {
  roomId: 'test-room-a',
  status: 'Active',
  myRole: 'User1',
  partnerNickname: 'Anonymous Panda',
};
let tree;
const nav = () => ({
  canGoBack: jest.fn(() => true),
  goBack: jest.fn(),
  navigate: jest.fn(),
  dispatch: jest.fn(),
  reset: jest.fn(),
});
function mount(element) {
  if (tree) act(() => tree.unmount());
  act(() => {
    tree = Renderer.create(element);
  });
  return tree.root;
}
const screens = () => tree.root.findAllByType('StackScreen');
function routeElement(
  name,
  params,
  binding,
  session = auth,
  navigation = nav(),
  selector,
) {
  return (
    <NavigationIntegration
      value={{
        session,
        sessionActions: {},
        getScreenProps: selector || (() => binding),
      }}
    >
      <RouteScreen
        route={{ name, key: 'test-' + name, params }}
        navigation={navigation}
      />
    </NavigationIntegration>
  );
}
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  mockLanguage = 'en';
  mockExit = undefined;
});
afterEach(() => {
  if (tree) act(() => tree.unmount());
  tree = null;
});

test.each([
  undefined,
  {},
  { token: 'local-token', isAuthenticated: true },
  { status: S.AUTHENTICATED },
  { status: 'unknown', accountKey: 'local' },
])('unverified input %p cannot select the authenticated branch', input => {
  mount(<RootNavigator session={input} />);
  expect(screens().map(n => n.props.name)).toEqual([
    ROUTES.SPLASH,
    ROUTES.COMMUNITY_GUIDELINES,
    ROUTES.ABOUT_EZONE,
  ]);
});
test.each([
  [S.SIGNED_OUT, NAVIGATORS.SIGNED_OUT],
  [S.VERIFICATION_REQUIRED, NAVIGATORS.VERIFICATION],
  [S.AUTHENTICATED, NAVIGATORS.APP],
  [S.RESTORE_UNAVAILABLE, ROUTES.SPLASH],
  [S.ACCOUNT_INELIGIBLE, NAVIGATORS.SIGNED_OUT],
])('trusted provider status %s selects only its branch', (status, expected) => {
  mount(<RootNavigator session={{ status, accountKey: 'test-account' }} />);
  expect(screens().map(n => n.props.name)).toEqual([
    expected,
    ROUTES.COMMUNITY_GUIDELINES,
    ROUTES.ABOUT_EZONE,
    ...([S.AUTHENTICATED, S.ACCOUNT_INELIGIBLE].includes(status) ? [SUPPORT_ROUTES.SAFETY] : []),
    ...(status === S.AUTHENTICATED ? [SUPPORT_ROUTES.REPORTS] : []),
    ...([S.AUTHENTICATED, S.ACCOUNT_INELIGIBLE].includes(status) ? [SUPPORT_ROUTES.APPEALS] : []),
  ]);
});
test('account-ineligible banned users can reach Safety & Support and My Appeals, not My Reports', () => {
  const session = { status: S.ACCOUNT_INELIGIBLE, accountKey: 'banned-account' };
  expect(routeAvailable(SUPPORT_ROUTES.SAFETY, session)).toBe(true);
  expect(routeAvailable(SUPPORT_ROUTES.APPEALS, session)).toBe(true);
  expect(routeAvailable(SUPPORT_ROUTES.REPORTS, session)).toBe(false);
});
test('language changes preserve the account/tree identity; account or branch changes reset it', () => {
  mount(<RootNavigator session={auth} />);
  const key = tree.root.findByType(NavigationIntegration).props.children.key;
  mockLanguage = 'vi';
  act(() => tree.update(<RootNavigator session={auth} />));
  expect(tree.root.findByType(NavigationIntegration).props.children.key).toBe(
    key,
  );
  expect(sessionTreeKey({ ...auth, accountKey: 'different' })).not.toBe(key);
  expect(sessionTreeKey({ status: S.SIGNED_OUT })).not.toBe(key);
  expect(sessionBranch({ status: S.VERIFICATION_REQUIRED })).toBe(
    S.BOOTSTRAPPING,
  );
});
test('the real navigator registrations cover all 26 product routes exactly once across owners', () => {
  const names = [];
  mount(<RootNavigator />);
  names.push(...screens().map(n => n.props.name));
  mount(<SignedOutNavigator />);
  names.push(...screens().map(n => n.props.name));
  mount(<VerificationRequiredNavigator />);
  names.push(...screens().map(n => n.props.name));
  mount(<AuthenticatedNavigator />);
  names.push(...screens().map(n => n.props.name));
  for (const Stack of Object.values(TAB_STACKS)) {
    mount(<Stack />);
    names.push(...screens().map(n => n.props.name));
  }
  const products = names.filter(n => Object.values(ROUTES).includes(n));
  expect(products).toHaveLength(26);
  expect(new Set(products).size).toBe(26);
  expect(products.sort()).toEqual(Object.values(ROUTES).sort());
});
test('the production registry points to the existing 26 implementations and never imports dev or legacy screens', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../screenRegistry.js'),
    'utf8',
  );
  const imports = [
    ...source.matchAll(
      /import (\w+) from '(\.\.\/\.\.\/features\/[^']+\/screens\/[^']+)';/g,
    ),
  ];
  expect(imports).toHaveLength(26);
  for (const [, symbol, file] of imports) {
    expect(fs.existsSync(path.resolve(__dirname, '..', file + '.jsx'))).toBe(
      true,
    );
    expect(source).toContain(': ' + symbol + ',');
  }
  expect(source).not.toMatch(
    /from ['"][^'"]*(?:dev|services|navigation\/AppNavigator)/,
  );
});
test('ineligible routing exposes only controlled Login, not registration or authenticated screens', () => {
  mount(<SignedOutNavigator ineligible />);
  expect(screens().map(n => n.props.name)).toEqual([ROUTES.LOGIN]);
  expect(tree.root.findByType('StackNavigator').props.initialRouteName).toBe(
    ROUTES.LOGIN,
  );
  const submit = jest.fn();
  mount(
    routeElement(
      ROUTES.LOGIN,
      undefined,
      { onSubmit: submit },
      { status: S.ACCOUNT_INELIGIBLE },
    ),
  );
  expect(tree.root.findByType('ProductLogin').props.onSubmit).toBeUndefined();
  expect(tree.root.findByType('ProductLogin').props.error).toBe(
    navigationCopy('en', 'ineligible'),
  );
  expect(submit).not.toHaveBeenCalled();
});
test('restoration outages expose caller-owned recovery callbacks and no authenticated routes', () => {
  const retry = jest.fn();
  mount(
    <RootNavigator
      session={{ status: S.RESTORE_UNAVAILABLE }}
      sessionActions={{ retry }}
    />,
  );
  const C = screens()[0].props.component,
    value = tree.root.findByType(NavigationIntegration).props.value;
  mount(
    <NavigationIntegration value={value}>
      <C />
    </NavigationIntegration>,
  );
  expect(tree.root.findAllByType('ProductSplash')).toHaveLength(1);
  expect(
    tree.root.findAllByType('Button').find(n => n.props.title === 'Retry').props
      .onPress,
  ).toBe(retry);
  expect(retry).not.toHaveBeenCalled();
});
test('tabs have history Back behavior, stable components and live bilingual labels without extra providers', () => {
  mount(<MainTabsNavigator />);
  const tabs = tree.root.findAllByType('TabScreen');
  expect(tabs.map(n => n.props.name)).toEqual(Object.values(TABS));
  const instances = tabs.map(n => n.props.component);
  const options = tree.root.findByType('TabNavigator').props.screenOptions;
  expect(tree.root.findByType('TabNavigator').props.backBehavior).toBe(
    'history',
  );
  expect(options({ route: { name: TABS.HOME } }).tabBarLabel).toBe('Home');
  mockLanguage = 'vi';
  act(() => tree.update(<MainTabsNavigator />));
  expect(
    tree.root
      .findByType('TabNavigator')
      .props.screenOptions({ route: { name: TABS.HOME } }).tabBarLabel,
  ).toBe('Trang chủ');
  expect(
    tree.root.findAllByType('TabScreen').map(n => n.props.component),
  ).toEqual(instances);
});
test('shared feature routes have one owner, custom headers and matching gesture protection', () => {
  mount(<AuthenticatedNavigator />);
  const list = screens();
  for (const n of list.filter(
    item => item.props.name !== NAVIGATORS.MAIN_TABS,
  )) {
    expect(ROUTE_CONTRACTS[n.props.name].owner).toBe(NAVIGATORS.APP);
    expect(n.props.options.headerShown).toBe(false);
  }
  expect(
    list.find(n => n.props.name === ROUTES.READY_CONFIRMATION).props.options
      .gestureEnabled,
  ).toBe(false);
  expect(
    list.find(n => n.props.name === ROUTES.UNMATCH_CONFIRMATION).props.options
      .presentation,
  ).toBe('modal');
});
test('room and reservation getId values are stable across states and distinct across rooms and kinds', () => {
  expect(routeIdentity(ROUTES.ANONYMOUS_CHAT, { roomId: 'a' })).not.toBe(
    routeIdentity(ROUTES.ANONYMOUS_CHAT, { roomId: 'b' }),
  );
  expect(routeIdentity(ROUTES.READY_CONFIRMATION, { reservationId: 'r' })).toBe(
    'r',
  );
  expect(routeIdentity(ROUTES.READY_CONFIRMATION, {})).toBeUndefined();
  expect(
    routeIdentity(ROUTES.VOICE_VIDEO_CALL, { roomId: 'a', kind: 'voice' }),
  ).not.toBe(
    routeIdentity(ROUTES.VOICE_VIDEO_CALL, { roomId: 'a', kind: 'video' }),
  );
});
test.each([
  {},
  { roomId: '' },
  { roomId: 'a', access: { revealStatus: 'confirmed' } },
])(
  'invalid room params %p are rejected before resolving or rendering data',
  params => {
    const select = jest.fn();
    mount(
      routeElement(ROUTES.ANONYMOUS_CHAT, params, null, auth, nav(), select),
    );
    expect(select).not.toHaveBeenCalled();
    expect(tree.root.findAllByType('ProductAnonymousChat')).toHaveLength(0);
  },
);
test('cross-room or missing integration data cannot leak through route bindings', () => {
  mount(
    routeElement(
      ROUTES.ANONYMOUS_CHAT,
      { roomId: room.roomId },
      {
        roomId: 'other',
        room: { ...room, roomId: 'other' },
        messages: ['private'],
      },
    ),
  );
  const props = tree.root.findByType('ProductAnonymousChat').props;
  expect(props.room).toBeUndefined();
  expect(props.messages).toBeUndefined();
  expect(props.roomId).toBe(room.roomId);
  expect(
    scopedBinding(
      { name: ROUTES.CHAT_HISTORY, params: { roomId: room.roomId } },
      { roomId: room.roomId, room },
    ),
  ).toBeNull();
});
test('valid Closed history retains role-based ownership, messages and room ID without adding write callbacks', () => {
  const closed = { ...room, status: 'Closed' },
    messages = [{ messageId: 'm', senderRole: 'User2', content: 'test' }];
  mount(
    routeElement(
      ROUTES.CHAT_HISTORY,
      { roomId: room.roomId },
      { roomId: room.roomId, room: closed, messages },
    ),
  );
  const props = tree.root.findByType('ProductChatHistory').props;
  expect(props.room).toBe(closed);
  expect(props.messages).toBe(messages);
  expect(props.onSend).toBeUndefined();
});
test('Ready/Waiting reuses the reservation and mounting performs no Ready or cancellation action', () => {
  const ready = jest.fn(),
    exit = jest.fn();
  let binding = {
    reservationId: 'r',
    state: 'waiting',
    onReady: ready,
    requestExit: exit,
  };
  mount(
    routeElement(ROUTES.READY_CONFIRMATION, { reservationId: 'r' }, binding),
  );
  expect(
    tree.root.findByType('ProductReadyConfirmation').props.reservationId,
  ).toBe('r');
  expect(mockExit.enabled).toBe(true);
  expect(ready).not.toHaveBeenCalled();
  expect(exit).not.toHaveBeenCalled();
  mockLanguage = 'vi';
  act(() =>
    tree.update(
      routeElement(
        ROUTES.READY_CONFIRMATION,
        { reservationId: 'r' },
        { ...binding, state: 'ready' },
      ),
    ),
  );
  expect(
    tree.root.findByType('ProductReadyConfirmation').props.reservationId,
  ).toBe('r');
  expect(ready).not.toHaveBeenCalled();
});
test('matching cannot render Searching or Ready from missing adapters alone', () => {
  mount(routeElement(ROUTES.RANDOM_MATCHING, undefined, null));
  expect(tree.root.findAllByType('ProductRandomMatching')).toHaveLength(0);
  mount(routeElement(ROUTES.READY_CONFIRMATION, { reservationId: 'r' }, null));
  expect(tree.root.findAllByType('ProductReadyConfirmation')).toHaveLength(0);
});
test('matching removal waits for an explicit successful caller result and rejects exceptions', async () => {
  const n = nav(),
    requestExit = jest.fn(async () => false),
    binding = { reservationId: 'r', state: 'waiting', requestExit };
  mount(
    routeElement(
      ROUTES.READY_CONFIRMATION,
      { reservationId: 'r' },
      binding,
      auth,
      n,
    ),
  );
  const action = { type: 'GO_BACK' };
  await act(async () => mockExit.callback({ data: { action } }));
  expect(n.dispatch).not.toHaveBeenCalled();
  requestExit.mockResolvedValueOnce(true);
  await act(async () => mockExit.callback({ data: { action } }));
  expect(n.dispatch).toHaveBeenCalledWith(action);
  n.dispatch.mockClear();
  requestExit.mockRejectedValueOnce(new Error('private failure'));
  await act(async () => mockExit.callback({ data: { action } }));
  expect(n.dispatch).not.toHaveBeenCalled();
  expect(JSON.stringify(tree.toJSON())).not.toContain('private failure');
});
test('duplicate and stale matching exit completions cannot dismiss a newer reservation', async () => {
  let finish;
  const exit = jest.fn(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    ),
    n = nav();
  mount(
    routeElement(
      ROUTES.READY_CONFIRMATION,
      { reservationId: 'r' },
      { reservationId: 'r', requestExit: exit },
      auth,
      n,
    ),
  );
  const cb = mockExit.callback,
    action = { type: 'GO_BACK' };
  let first;
  act(() => {
    first = cb({ data: { action } });
  });
  await act(async () => cb({ data: { action } }));
  expect(exit).toHaveBeenCalledTimes(1);
  act(() =>
    tree.update(
      routeElement(
        ROUTES.READY_CONFIRMATION,
        { reservationId: 'new-r' },
        { reservationId: 'new-r', requestExit: exit },
        auth,
        n,
      ),
    ),
  );
  await act(async () => {
    finish(true);
    await first;
  });
  expect(n.dispatch).not.toHaveBeenCalled();
});
test('unmounting a matching route does not dispatch or initiate cleanup as a side effect', async () => {
  let finish;
  const exit = jest.fn(
      () =>
        new Promise(r => {
          finish = r;
        }),
    ),
    n = nav();
  mount(
    routeElement(
      ROUTES.READY_CONFIRMATION,
      { reservationId: 'r' },
      { reservationId: 'r', requestExit: exit },
      auth,
      n,
    ),
  );
  let pending;
  act(() => {
    pending = mockExit.callback({ data: { action: { type: 'GO_BACK' } } });
  });
  act(() => tree.unmount());
  tree = null;
  await act(async () => {
    finish(true);
    await pending;
  });
  expect(n.dispatch).not.toHaveBeenCalled();
  expect(exit).toHaveBeenCalledTimes(1);
});
test('match success requires external Matched data and continuation removes completed matching history', () => {
  const n = nav();
  mount(
    routeElement(ROUTES.MATCH_SUCCESS, { roomId: room.roomId }, null, auth, n),
  );
  expect(
    tree.root.findByType('ProductMatchSuccess').props.status,
  ).toBeUndefined();
  mount(
    routeElement(
      ROUTES.MATCH_SUCCESS,
      { roomId: room.roomId },
      { roomId: room.roomId, status: 'Matched' },
      auth,
      n,
    ),
  );
  act(() => tree.root.findByType('ProductMatchSuccess').props.onContinue());
  expect(n.reset).toHaveBeenCalledWith({
    index: 1,
    routes: [
      { name: NAVIGATORS.MAIN_TABS, params: { screen: TABS.CHATS } },
      { name: ROUTES.ANONYMOUS_CHAT, params: { roomId: room.roomId } },
    ],
  });
});
test('checked navigation rejects local success claims and permits an externally confirmed match only', () => {
  const n = nav(),
    params = { roomId: room.roomId };
  expect(
    navigateChecked(n, ROUTES.MATCH_SUCCESS, params, auth, () => null),
  ).toBe(false);
  expect(n.navigate).not.toHaveBeenCalled();
  expect(
    navigateChecked(n, ROUTES.MATCH_SUCCESS, params, auth, () => ({
      roomId: room.roomId,
      status: 'Matched',
    })),
  ).toBe(true);
  expect(n.navigate).toHaveBeenCalledWith(ROUTES.MATCH_SUCCESS, params);
});
test('local reveal fields and permissions cannot unlock disclosed identities or tools', () => {
  const binding = {
    roomId: room.roomId,
    room: { ...room, isRevealed: true },
    identity: { displayName: 'private' },
    permissions: { camera: 'granted' },
  };
  expect(
    canOpen(ROUTES.REVEALED_CHAT, { roomId: room.roomId }, auth, binding),
  ).toBe(false);
  mount(routeElement(ROUTES.REVEALED_CHAT, { roomId: room.roomId }, binding));
  expect(
    tree.root.findByType('ProductRevealedChat').props.identity,
  ).toBeUndefined();
  expect(
    tree.root.findByType('ProductRevealedChat').props.room,
  ).toBeUndefined();
});
test('caller-authorized reveal still needs capability and exact room scope for call navigation', () => {
  const access = {
    roomId: room.roomId,
    membership: 'authorized',
    revealStatus: 'confirmed',
    disclosedFields: ['displayName'],
    identity: { displayName: 'test' },
    capabilities: { voiceCall: true },
  };
  const binding = { roomId: room.roomId, room, access };
  expect(
    canOpen(
      ROUTES.VOICE_VIDEO_CALL,
      { roomId: room.roomId, kind: 'voice' },
      auth,
      binding,
    ),
  ).toBe(true);
  expect(
    canOpen(
      ROUTES.VOICE_VIDEO_CALL,
      { roomId: room.roomId, kind: 'video' },
      auth,
      binding,
    ),
  ).toBe(false);
  expect(
    canOpen(
      ROUTES.VOICE_VIDEO_CALL,
      { roomId: 'other', kind: 'voice' },
      auth,
      binding,
    ),
  ).toBe(false);
});
test('report and Unmatch navigation keep other room data intact and invoke no mutation callbacks', () => {
  const submit = jest.fn(),
    confirm = jest.fn(),
    n = nav();
  mount(
    routeElement(
      ROUTES.CHAT_ROOM_DETAILS,
      { roomId: room.roomId },
      { roomId: room.roomId, room, onSubmit: submit, onConfirm: confirm },
      auth,
      n,
    ),
  );
  act(() => tree.root.findByType('ProductChatRoomDetails').props.onReport());
  expect(n.navigate).toHaveBeenCalledWith(ROUTES.REPORT_USER, {
    roomId: room.roomId,
  });
  expect(submit).not.toHaveBeenCalled();
  expect(confirm).not.toHaveBeenCalled();
  expect(room.status).toBe('Active');
});
test('new navigation imports no providers, service APIs, dev fixtures or legacy navigator and adds no container', () => {
  const dir = path.resolve(__dirname, '..');
  for (const name of fs.readdirSync(dir).filter(n => /\.[jt]sx?$/.test(n))) {
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    expect(src).not.toMatch(
      /(?:import|require)[^\n]*(?:services\/|dev\/|legacy|navigation\/AppNavigator)/,
    );
    expect(src).not.toMatch(/<NavigationContainer[\s>]/);
  }
});

test('hardware Back on confirmed success opens the chat instead of popping into finished Ready', async () => {
  const n = nav();
  mount(
    routeElement(
      ROUTES.MATCH_SUCCESS,
      { roomId: room.roomId },
      { roomId: room.roomId, status: 'Matched' },
      auth,
      n,
    ),
  );
  expect(mockExit.enabled).toBe(true);
  await act(async () =>
    mockExit.callback({ data: { action: { type: 'GO_BACK' } } }),
  );
  expect(n.reset).toHaveBeenCalledTimes(1);
  expect(n.dispatch).not.toHaveBeenCalled();
  expect(n.goBack).not.toHaveBeenCalled();
});
test('tab-root bindings suppress Back and pass bottom-inset ownership without changing screens', () => {
  mount(
    <NavigationIntegration value={{ session: auth, sessionActions: {} }}>
      <RouteScreen
        tabRoot
        route={{ name: ROUTES.MY_PROFILE, key: 'profile' }}
        navigation={nav()}
      />
    </NavigationIntegration>,
  );
  const props = tree.root.findByType('ProductMyProfile').props;
  expect(props.onBack).toBeUndefined();
  expect(props.safeAreaEdges).toEqual(['top', 'left', 'right']);
});
test('the registry preserves each approved route-to-file mapping from the existing review catalog', () => {
  function mapping(file) {
    const src = fs.readFileSync(file, 'utf8'),
      imports = Object.fromEntries(
        [...src.matchAll(/import (\w+) from '([^']+\/screens\/[^']+)';/g)].map(
          m => [m[1], path.resolve(path.dirname(file), m[2])],
        ),
      );
    return Object.fromEntries(
      [...src.matchAll(/\[ROUTES\.(\w+)\]: (\w+)/g)].map(m => [
        m[1],
        imports[m[2]],
      ]),
    );
  }
  expect(mapping(path.resolve(__dirname, '../screenRegistry.js'))).toEqual(
    mapping(path.resolve(__dirname, '../../../dev/productScreenCatalog.js')),
  );
});
