/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import fs from 'node:fs';
import path from 'node:path';
import QA from '../../../../dev/IsolatedChatNavigationQA';
import { createChatRouteQAPorts } from '../../../../dev/chatRouteQAPorts';
import { DevelopmentChatRoutes } from '../../../../app/navigation/DevelopmentChatRoutes';
import RouteScreen from '../../../../app/navigation/RouteScreen';
import { NavigationIntegration } from '../../../../app/navigation/NavigationIntegration';
import { ROUTES, TABS } from '../../../../app/navigation/routes';
import { AppButton, AppTextInput } from '../../../../shared/ui';
import { LanguageProvider } from '../../../../shared/i18n';
import List from '../../screens/ChatRoomListScreen';
import Chat from '../../screens/AnonymousChatScreen';
import Details from '../../screens/ChatRoomDetailsScreen';
import History from '../../screens/ChatHistoryScreen';
import Report from '../../screens/ReportUserScreen';
import Unmatch from '../../screens/UnmatchConfirmationScreen';
import Reveal from '../../screens/AffinityIdentityRevealScreen';
import Transcript from '../../components/EditableChatTranscript';
import vi from '../../../../shared/i18n/vi';
import {
  integrationHarness,
  http,
  ticks,
} from '../../data/__tests__/integrationFixtures';
import { deferred, roomDto } from '../../data/__tests__/fixtures';
import {
  IDENTITY_REVEAL_FALLBACK_INTERVAL_MS,
  shouldPollIdentityReveal,
} from '../ChatContainers';

jest.mock('../../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));

test('identity reveal polling is a disconnected fallback, not a duplicate of SignalR events', () => {
  expect(IDENTITY_REVEAL_FALLBACK_INTERVAL_MS).toBe(30000);
  expect(shouldPollIdentityReveal('Pending', 'connected')).toBe(false);
  expect(shouldPollIdentityReveal('Pending', 'disconnected')).toBe(true);
  expect(shouldPollIdentityReveal(undefined, 'disconnected')).toBe(true);
  expect(shouldPollIdentityReveal('Revealed', 'disconnected')).toBe(false);
  // Per room, disconnected fallback volume falls from six to two reads/minute;
  // while connected, periodic fallback reads are zero.
  expect(60_000 / IDENTITY_REVEAL_FALLBACK_INTERVAL_MS).toBe(2);
});
jest.mock('react-native-svg', () => ({
  Defs: 'Defs', LinearGradient: 'LinearGradient', Rect: 'Rect', Stop: 'Stop',
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
}));
jest.mock('react-native', () => {
  const R = require('react');
  return {
    AppState: {
      currentState: 'active',
      addEventListener: () => ({ remove: jest.fn() }),
    },
    Modal: 'Modal',
    AccessibilityInfo:{isReduceMotionEnabled:async()=>true,addEventListener:()=>({remove(){}})},
    Animated:{View:'AnimatedView',Value:class {setValue(){} interpolate(){return 0;}},timing:()=>({start(){},stop(){}})},
    Keyboard:{dismiss:jest.fn()},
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
    FlatList: props =>
      R.createElement(
        'FlatList',
        props,
        props.ListHeaderComponent,
        props.data.map(item =>
          R.createElement(
            R.Fragment,
            { key: props.keyExtractor(item) },
            props.renderItem({ item }),
          ),
        ),
        props.data.length ? null : props.ListEmptyComponent,
      ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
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

// Native navigators are a deterministic stack/tab harness, NOT an Android or
// WebSocket test. The actual Root/Authenticated/Tabs/RouteScreen components run.
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  const Parent = R.createContext(null);
  let serial = 0;
  function create(tab) {
    function Screen() {
      return null;
    }
    function Navigator({ children, initialRouteName, screenOptions }) {
      const parent = R.useContext(Parent);
      const screens = R.Children.toArray(children)
        .filter(R.isValidElement)
        .map(child => child.props);
      const [entries, setEntries] = R.useState(() => [
        { name: initialRouteName || screens[0].name, key: 'page-' + ++serial },
      ]);
      const current = R.useRef(entries);
      current.current = entries;
      const nav = {
        isFocused: () => !parent || parent.isFocused(),
        canGoBack: () => current.current.length > 1 || !!parent?.canGoBack(),
        getState: () => ({ index: current.current.length - 1, routes: current.current }),
        pop: count => setEntries(values => values.slice(0, -count)),
        goBack: () => {
          if (current.current.length > 1)
            setEntries(values => values.slice(0, -1));
          else parent?.goBack();
        },
        navigate(name, params) {
          const target = screens.find(value => value.name === name);
          if (!target) return parent?.navigate(name, params);
          setEntries(values => {
            const existing = values.find(
              value =>
                value.name === name &&
                (tab ||
                  target.getId?.({ params: value.params }) ===
                    target.getId?.({ params })),
            );
            const next = existing || { name, key: 'page-' + ++serial };
            return [
              ...values.filter(value => value !== existing),
              { ...next, params },
            ];
          });
        },
        dispatch() {},
        replace(name, params) {
          if (!screens.some(value => value.name === name))
            return parent?.replace(name, params);
          setEntries(values => [
            ...values.slice(0, -1),
            { name, params, key: 'page-' + ++serial },
          ]);
        },
        reset() {},
      };
      const selected = entries[entries.length - 1];
      return R.createElement(
        'MockNavigator',
        { tab },
        tab
          ? screens.map(value =>
              R.createElement('MockTab', {
                key: value.name,
                name: value.name,
                label: screenOptions({ route: value }).tabBarLabel,
                onPress: () => nav.navigate(value.name),
              }),
            )
          : null,
        entries.map(entry => {
          const descriptor = screens.find(value => value.name === entry.name);
          if (!descriptor) return null;
          const childNav = {
            ...nav,
            isFocused: () =>
              nav.isFocused() &&
              current.current[current.current.length - 1].key === entry.key,
          };
          return R.createElement(
            Parent.Provider,
            { key: entry.key, value: childNav },
            R.createElement(
              'MockPage',
              {
                name: entry.name,
                focused: selected.key === entry.key,
                navigation: childNav,
              },
              R.createElement(descriptor.component, {
                route: entry,
                navigation: childNav,
              }),
            ),
          );
        }),
      );
    }
    return { Navigator, Screen };
  }
  return {
    NavigationContainer: ({ children }) =>
      R.createElement('NavigationContainer', null, children),
    usePreventRemove() {},
    __createTestNavigator: create,
  };
});
jest.mock('@react-navigation/native-stack', () => ({
  createNativeStackNavigator: () =>
    require('@react-navigation/native').__createTestNavigator(false),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () =>
    require('@react-navigation/native').__createTestNavigator(true),
}));

let tree, ports;
function focused(node) {
  for (let p = node; p; p = p.parent)
    if (p.type === 'MockPage' && !p.props.focused) return false;
  return true;
}
function active(Type) {
  return tree.root.findAllByType(Type).find(focused);
}
async function press(title) {
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(node => node.props.title === title)
      .props.onPress();
    await ticks();
  });
}
async function mount(
  factory = createChatRouteQAPorts,
  enabled = true,
  qaOptions = {},
) {
  await act(async () => {
    tree = Renderer.create(
      <QA
        enabled={enabled}
        {...qaOptions}
        createPorts={options => {
          ports = factory(options);
          return ports;
        }}
      />,
    );
    await ticks();
  });
}
async function chats() {
  await act(async () => {
    tree.root
      .findAllByType('MockTab')
      .find(node => node.props.name === TABS.CHATS)
      .props.onPress();
    await ticks();
  });
}
async function open(id) {
  await act(async () => {
    active(List).props.onOpenRoom(id);
    await ticks();
  });
  await act(async () => {
    await ports.integration.connection.flush();
  });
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

test('disabled-by-default opt-in creates no provider, factory or navigator', async () => {
  const factory = jest.fn();
  await act(async () => {
    tree = Renderer.create(<QA createPorts={factory} />);
  });
  expect(factory).not.toHaveBeenCalled();
  expect(tree.toJSON()).toBe(null);
});
test('release rejects even explicit opt-in before evaluating fake ports', async () => {
  global.__DEV__ = false;
  const factory = jest.fn();
  await act(async () => {
    tree = Renderer.create(<QA enabled createPorts={factory} />);
  });
  expect(factory).not.toHaveBeenCalled();
  expect(tree.toJSON()).toBe(null);
  expect(() => createChatRouteQAPorts()).toThrow();
});
test('one existing navigator/container and signed-out branch; Login uses the verified fake session adapter', async () => {
  await mount();
  expect(tree.root.findAllByType('NavigationContainer')).toHaveLength(1);
  expect(active('ProductWelcome')).toBeDefined();
  await act(async () => active('ProductWelcome').props.onLogin());
  expect(active('ProductLogin')).toBeDefined();
  await act(async () => {
    await active('ProductLogin').props.onSubmit({
      email: 'chat-a@example.invalid',
      password: 'offline-chat-fixture',
    });
    await ticks();
  });
  expect(active('ProductHome')).toBeDefined();
  expect(active(List)).toBeUndefined();
});
test('Chats tab mounts existing list container; same-animal rooms stay independent', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  expect(active(List).props.rooms.map(room => room.roomId)).toEqual([
    'offline-a-room-1',
    'offline-a-room-2',
    'offline-a-room-3',
  ]);
  expect(ports.activeConnectionCount()).toBe(0);
});
test('Active selection passes authoritative roomId and Details remains scoped; Back preserves draft', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-2');
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-2');
  await act(async () => active(AppTextInput).props.onChangeText('draft two'));
  await act(async () => {
    active(Chat).props.onRoomActions('offline-a-room-2');
    await ticks();
  });
  expect(active(Details).props.room.roomId).toBe('offline-a-room-2');
  expect(active(Details).props.onReport).toBeUndefined();
  await act(async () => active(Details).props.onBack());
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-2');
  expect(active(AppTextInput).props.value).toBe('draft two');
});
async function detailsWithMutations() {
  await mount(createChatRouteQAPorts, true, { mutationsEnabled: true });
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => {
    active(Chat).props.onRoomActions('offline-a-room-1');
    await ticks();
  });
}
test('opt-in Details routes to Unmatch, cancel returns safely, success replaces with selected Closed History', async () => {
  await detailsWithMutations();
  await act(async () => {
    active(Details).props.onUnmatchConfirmation('offline-a-room-1');
    await ticks();
  });
  expect(active(Unmatch).props.roomId).toBe('offline-a-room-1');
  await act(async () => {
    active(Unmatch).props.onCancel();
    await ticks();
  });
  expect(active(Details).props.room.status).toBe('Active');
  await act(async () => {
    active(Details).props.onUnmatchConfirmation('offline-a-room-1');
    await ticks();
  });
  await press(vi['unmatch.confirm']);
  expect(active(History).props.roomId).toBe('offline-a-room-1');
  expect(active(History).props.room.status).toBe('Closed');
  expect(active(AppTextInput)).toBeUndefined();
  expect(
    ports.integration.store
      .getSnapshot()
      .list.rooms.find(value => value.roomId === 'offline-a-room-2').status,
  ).toBe('Active');
  await ports.integration.connection.flush();
  expect(
    ports.integration.connection.getSnapshot().rooms['offline-a-room-1']
      ?.status,
  ).not.toBe('joined');
});
test('Report route requires closure confirmation and opens history only after authoritative fake response', async () => {
  await detailsWithMutations();
  await act(async () => {
    active(Details).props.onReport('offline-a-room-1');
    await ticks();
  });
  expect(active(Report).props.roomId).toBe('offline-a-room-1');
  expect(active(Report).props.closureConfirmationRequired).toBe(true);
  await act(async () => {
    active(Report)
      .findAllByType('Pressable')
      .find(node => node.props.accessibilityLabel === vi['report.harassment'])
      .props.onPress();
  });
  await press(vi['report.submit']);
  expect(
    ports.integration.store.getSnapshot().rooms['offline-a-room-1'].room.status,
  ).toBe('Active');
  await press(vi['report.confirmClosure']);
  expect(active(History).props.roomId).toBe('offline-a-room-1');
  expect(active(History).props.room.status).toBe('Closed');
});
test('logout from a pending mutation route removes protected access and ignores late closure navigation', async () => {
  const gate = deferred();
  await mount(
    options =>
      createChatRouteQAPorts({
        ...options,
        requestOverride: url =>
          url.endsWith('/unmatch') ? gate.promise : undefined,
      }),
    true,
    { mutationsEnabled: true },
  );
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => {
    active(Chat).props.onRoomActions('offline-a-room-1');
    await ticks();
  });
  await act(async () => {
    active(Details).props.onUnmatchConfirmation('offline-a-room-1');
    await ticks();
  });
  await press(vi['unmatch.confirm']);
  await press('Logout fixture');
  gate.resolve(http(200, { status: 'Closed', unmatched: true }));
  await act(async () => {
    await ticks();
  });
  expect(active('ProductWelcome')).toBeDefined();
  expect(active(History)).toBeUndefined();
  expect(ports.integration.store.getSnapshot().mutations).toEqual({});
});
test('Closed selection opens read-only history and never joins or sends', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-3');
  expect(active(History).props.room.status).toBe('Closed');
  expect(active(AppTextInput)).toBeUndefined();
  expect(ports.activeConnectionCount()).toBe(0);
  await act(async () => active(History).props.onBack());
  expect(active(List)).toBeDefined();
});
test('callbacks from a blurred list cannot navigate the current Chat', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  const stale = active(List).props.onOpenRoom;
  await open('offline-a-room-1');
  await act(async () => stale('offline-a-room-2'));
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-1');
});
test('multiple room routes keep distinct drafts and share one SignalR connection', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => active(AppTextInput).props.onChangeText('draft one'));
  const page = tree.root
    .findAllByType('MockPage')
    .find(node => focused(node) && node.props.name === ROUTES.ANONYMOUS_CHAT);
  await act(async () => {
    page.props.navigation.navigate(ROUTES.ANONYMOUS_CHAT, {
      roomId: 'offline-a-room-2',
    });
    await ticks();
  });
  await act(async () => ports.integration.connection.flush());
  expect(active(AppTextInput).props.value).toBe('');
  expect(ports.activeConnectionCount()).toBe(1);
  await act(async () => active(Chat).props.onBack());
  expect(active(AppTextInput).props.value).toBe('draft one');
});
test('logout removes protected routes and clears cached messages; old callbacks cannot restore access', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  const stale = active(Chat).props.onRoomActions;
  await press('Logout fixture');
  await act(async () => ports.integration.connection.flush());
  expect(active('ProductWelcome')).toBeDefined();
  expect(tree.root.findAllByType(Chat)).toHaveLength(0);
  expect(ports.activeConnectionCount()).toBe(0);
  await act(async () => stale('offline-a-room-1'));
  expect(active('ProductWelcome')).toBeDefined();
  expect(ports.integration.store.getSnapshot().transcripts).toEqual({});
});
test('account switch resets routes and does not inherit old account drafts', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => active(AppTextInput).props.onChangeText('private A'));
  await press('Fixture B');
  expect(active('ProductHome')).toBeDefined();
  await chats();
  await open('offline-b-room-1');
  expect(active(AppTextInput).props.value).toBe('');
  expect(active(Chat).props.room.roomId).toBe('offline-b-room-1');
  expect(ports.activeConnectionCount()).toBe(1);
});
test('account switch ignores pending old-account room list', async () => {
  const pending = deferred();
  let h;
  await mount(({ onAccountInvalidated }) => {
    h = integrationHarness({ sessionOptions: { onAccountInvalidated } });
    return { integration: h };
  });
  await press('Fixture A');
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?') ? pending.promise : null;
  await chats();
  h.server.override = null;
  await press('Fixture B');
  await chats();
  await act(async () =>
    pending.resolve(
      http(200, {
        rooms: [roomDto('old-account-private-room')],
        nextCursor: null,
      }),
    ),
  );
  expect(active(List).props.rooms.map(room => room.roomId)).toEqual([
    'room-a',
    'room-b',
  ]);
});
test('language switch preserves route identity and draft while localizing tab labels', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => active(AppTextInput).props.onChangeText('Bản nháp'));
  const before = tree.root
    .findAllByType('MockTab')
    .find(node => node.props.name === TABS.CHATS).props.label;
  await press('VI / EN');
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-1');
  expect(active(AppTextInput).props.value).toBe('Bản nháp');
  expect(
    tree.root
      .findAllByType('MockTab')
      .find(node => node.props.name === TABS.CHATS).props.label,
  ).not.toBe(before);
});
test('QA never uses global fetch or native credential storage and unmount stops its connection', async () => {
  const original = global.fetch;
  const forbidden = jest.fn(() => {
    throw new Error('Live network prohibited');
  });
  global.fetch = forbidden;
  try {
    await mount();
    await press('Fixture A');
    await chats();
    await open('offline-a-room-1');
    await act(async () => {
      tree.unmount();
      tree = null;
      await ports.integration.connection.flush();
    });
    expect(forbidden).not.toHaveBeenCalled();
    expect(ports.activeConnectionCount()).toBe(0);
  } finally {
    global.fetch = original;
  }
});
test('App startup remains unchanged, flags false, no import of this opt-in QA root', () => {
  const app = fs.readFileSync(
    path.resolve(__dirname, '../../../../../App.jsx'),
    'utf8',
  );
  expect(app).not.toContain('IsolatedChatNavigationQA');
  expect(app).toContain('ENABLE_NAVIGATION_QA = false');
  expect(app).toContain('ENABLE_SESSION_INTEGRATION_QA = false');
  expect(
    Object.keys(
      require('../../../../dev/chatRouteComponents').CHAT_ROUTE_COMPONENTS,
    ),
  ).toEqual([
    ROUTES.CHAT_ROOM_LIST,
    ROUTES.ANONYMOUS_CHAT,
    ROUTES.CHAT_ROOM_DETAILS,
    ROUTES.CHAT_HISTORY,
    ROUTES.AFFINITY_IDENTITY_REVEAL,
    ROUTES.REVEALED_CHAT,
    ROUTES.REPORT_USER,
    ROUTES.UNMATCH_CONFIRMATION,
  ]);
  expect(DevelopmentChatRoutes).toBeDefined();
});

test.each([
  [true, false],
  [false, true],
])(
  'route override fails closed for dev=%s opt-in=%s',
  async (development, enabled) => {
    global.__DEV__ = development;
    await act(async () => {
      tree = Renderer.create(
        <LanguageProvider>
          <NavigationIntegration
            value={{
              session: {
                status: 'authenticated',
                accountKey: 'synthetic-scope',
              },
              sessionActions: {},
            }}
          >
            <DevelopmentChatRoutes
              enabled={enabled}
              components={{ [ROUTES.ANONYMOUS_CHAT]: 'UnexpectedOverride' }}
            >
              <RouteScreen
                route={{
                  name: ROUTES.ANONYMOUS_CHAT,
                  params: { roomId: 'synthetic-room' },
                }}
                navigation={{ canGoBack: () => false }}
              />
            </DevelopmentChatRoutes>
          </NavigationIntegration>
        </LanguageProvider>,
      );
    });
    expect(tree.root.findAllByType('UnexpectedOverride')).toHaveLength(0);
    expect(tree.root.findAllByType('ProductAnonymousChat')).toHaveLength(1);
  },
);
test('development override cannot replace unrelated product routes', async () => {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <NavigationIntegration
          value={{
            session: { status: 'authenticated', accountKey: 'synthetic-scope' },
            sessionActions: {},
          }}
        >
          <DevelopmentChatRoutes
            enabled
            components={{ [ROUTES.SETTINGS]: 'UnexpectedOverride' }}
          >
            <RouteScreen
              route={{ name: ROUTES.SETTINGS }}
              navigation={{ canGoBack: () => false }}
            />
          </DevelopmentChatRoutes>
        </NavigationIntegration>
      </LanguageProvider>,
    );
  });
  expect(tree.root.findAllByType('UnexpectedOverride')).toHaveLength(0);
  expect(tree.root.findAllByType('ProductSettings')).toHaveLength(1);
});
test.each([
  [true, false],
  [false, true],
])(
  'mutation override is isolated for dev=%s mutation-opt-in=%s',
  async (development, mutationsEnabled) => {
    global.__DEV__ = development;
    await act(async () => {
      tree = Renderer.create(
        <LanguageProvider>
          <NavigationIntegration
            value={{
              session: {
                status: 'authenticated',
                accountKey: 'synthetic-scope',
              },
              sessionActions: {},
            }}
          >
            <DevelopmentChatRoutes
              enabled
              mutationsEnabled={mutationsEnabled}
              components={{ [ROUTES.REPORT_USER]: 'ForbiddenMutationOverride' }}
            >
              <RouteScreen
                route={{
                  name: ROUTES.REPORT_USER,
                  params: { roomId: 'room-a' },
                }}
                navigation={{ canGoBack: () => false }}
              />
            </DevelopmentChatRoutes>
          </NavigationIntegration>
        </LanguageProvider>,
      );
    });
    expect(tree.root.findAllByType('ForbiddenMutationOverride')).toHaveLength(
      0,
    );
    expect(tree.root.findAllByType('ProductReportUser')).toHaveLength(1);
  },
);
test('blurred Details callbacks cannot redirect the restored Chat after Back', async () => {
  await mount();
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  await act(async () => {
    active(Chat).props.onRoomActions('offline-a-room-1');
    await ticks();
  });
  const stale = active(Details).props.onConversation;
  await act(async () => active(Details).props.onBack());
  await act(async () => stale('offline-a-room-1'));
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-1');
  expect(
    tree.root
      .findAllByType('MockPage')
      .filter(node => node.props.name === ROUTES.ANONYMOUS_CHAT),
  ).toHaveLength(1);
});

test('StrictMode effect replay replaces the disposed owner without duplicate live fixture connections', async () => {
  const created = [];
  await act(async () => {
    tree = Renderer.create(
      <React.StrictMode>
        <QA
          enabled
          createPorts={options => {
            ports = createChatRouteQAPorts(options);
            created.push(ports);
            return ports;
          }}
        />
      </React.StrictMode>,
    );
    await ticks();
  });
  await press('Fixture A');
  await chats();
  await open('offline-a-room-1');
  expect(active(Chat).props.room.roomId).toBe('offline-a-room-1');
  expect(
    created.reduce((count, owner) => count + owner.activeConnectionCount(), 0),
  ).toBe(1);
});


test('real reveal containers use private REST state, wait for independent consent and hand off once with the same roomId and draft',async()=>{
 let h,current={roomId:'room-a',status:'Anonymous',epoch:0,revision:0,ownConsented:false,partnerConsented:false,policyVersion:'registered-profile-name-v2',ownDisplayName:'Registered Fixture',nameVersion:'A'.repeat(64),partnerProfile:null};
 await mount(({onAccountInvalidated})=>{
  h=integrationHarness({enableReveal:true,sessionOptions:{onAccountInvalidated}});
  h.server.override=(url,request)=>{
   if(url.endsWith('/reveal/consent')){expect(JSON.parse(request.body)).toEqual({epoch:0,policyVersion:current.policyVersion,nameVersion:current.nameVersion});current={...current,status:'Pending',ownConsented:true,revision:1};return http(200,current);}
   if(url.endsWith('/reveal'))return http(200,current);
   return undefined;
  };
  return {integration:h};
 });
 await press('Fixture A');await chats();await open('room-a');
 const mountedChat = active(Chat);
 const mountedTranscript = active(Transcript);
 await act(async()=>{active(AppTextInput).props.onChangeText('Keep this draft');active(Chat).props.onRoomActions('room-a');await ticks();});
 await act(async()=>{active(Details).props.onReveal('room-a');await ticks();});
 expect(active(Reveal).props.access.revealStatus).toBe('eligible');
 await act(async()=>{active(Reveal).props.onConsent('room-a',{nameVersion:current.nameVersion,epoch:0});await ticks();});
 expect(active(Reveal).props.access.revealStatus).toBe('ownConsentRecorded');expect(active(Reveal).props.access.identity).toBeUndefined();expect(active(Chat)).toBeUndefined();
 current={...current,status:'Revealed',partnerConsented:true,revision:2,partnerProfile:{displayName:'Partner Alias',email:'DO NOT DISPLAY'}};
 await act(async()=>{h.connections[0].emit('IdentityRevealChanged',{roomId:'room-a',epoch:0,revision:2});await ticks();});
 expect(active(Reveal).props.access.identity).toEqual({displayName:'Partner Alias'});
 const proceed=active(Reveal).props.onContinue;
 await act(async()=>{await Promise.all([proceed('room-a'),proceed('room-a')]);await ticks();});
 expect(active(Chat)).toBe(mountedChat);
 expect(active(Transcript)).toBe(mountedTranscript);
 expect(active(Chat).props.room.roomId).toBe('room-a');
 expect(active(Chat).props.access.identity).toEqual({displayName:'Partner Alias'});
 expect(active(Chat).props.draftValue).toBe('Keep this draft');
 expect(tree.root.findAllByType(Chat)).toHaveLength(1);
 expect(h.connections).toHaveLength(1);
 await press('Logout fixture');expect(active(Chat)).toBeUndefined();expect(h.store.getSnapshot().reveals).toEqual({});
 await act(async()=>{await proceed('room-a');await ticks();});expect(active(Chat)).toBeUndefined();
});


test('reopening a mutually revealed room verifies fresh REST state before selecting Revealed Chat',async()=>{
 let h;await mount(({onAccountInvalidated})=>{
  h=integrationHarness({enableReveal:true,sessionOptions:{onAccountInvalidated}});
  h.server.override=url=>url.endsWith('/reveal')?http(200,{roomId:'room-a',status:'Revealed',epoch:0,revision:2,ownConsented:true,partnerConsented:true,policyVersion:'room-display-name-v1',partnerProfile:{displayName:'Allowed Alias'}}):undefined;
  return {integration:h};
 });await press('Fixture A');await chats();await open('room-a');
 expect(active(Chat).props.room.roomId).toBe('room-a');
 expect(active(Chat).props.access.identity).toEqual({displayName:'Allowed Alias'});
 expect(tree.root.findAllByType('MockPage').find(node =>
   node.props.name === ROUTES.REVEALED_CHAT && node.props.focused)).toBeDefined();
});
