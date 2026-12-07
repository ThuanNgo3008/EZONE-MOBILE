import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { AppState, DeviceEventEmitter, PermissionsAndroid } from 'react-native';
import { openVerifiedIncomingCall, openVerifiedPushRoom, useChatPush } from './useChatPush';
import { NAVIGATORS, ROUTES } from '../navigation/routes';
jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  DeviceEventEmitter: { addListener: jest.fn(() => ({ remove: jest.fn() })) },
  Platform: { OS: 'android', Version: 35 },
  PermissionsAndroid: {
    PERMISSIONS: { POST_NOTIFICATIONS: 'post' },
    RESULTS: { GRANTED: 'granted' },
    check: jest.fn(),
    request: jest.fn(),
  },
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: async () => null, setItem: async () => {} }));

function fixture(status = 'Active') {
  const account = { status: 'authenticated', accountKey: 'current-session' };
  const nav = { isReady: () => true, navigate: jest.fn() };
  const integration = {
    session: { getSnapshot: () => account },
    store: {
      loadRoom: jest.fn(async () => ({ accepted: true })),
      getSnapshot: () => ({ rooms: { roomA: { room: { roomId: 'roomA', status } } } }),
    },
  };
  const chatPush = { takeRoom: jest.fn(async () => 'roomA') };
  return { account, nav, integration, chatPush, scope: account.accountKey, signal: new AbortController().signal };
}

test.each([['Active', ROUTES.ANONYMOUS_CHAT], ['Closed', ROUTES.CHAT_HISTORY]])(
  'notification opens authorized %s room after fetching it',
  async (status, screen) => {
    const context = fixture(status);
    await expect(openVerifiedPushRoom(context)).resolves.toBe(true);
    expect(context.integration.store.loadRoom).toHaveBeenCalledWith('roomA');
    expect(context.nav.navigate).toHaveBeenCalledWith(NAVIGATORS.APP, { screen, params: { roomId: 'roomA' } });
  },
);

test('push does not consume a tap before authentication', async () => {
  const context = fixture();
  context.account.status = 'bootstrapping';
  await expect(openVerifiedPushRoom(context)).resolves.toBe(false);
  expect(context.chatPush.takeRoom).not.toHaveBeenCalled();
});

test('push refuses an unauthorized room and ignores a response after account change', async () => {
  const context = fixture();
  const loadRoom = context.integration.store.loadRoom;
  loadRoom.mockResolvedValueOnce({ accepted: false });
  await expect(openVerifiedPushRoom(context)).resolves.toBe(false);
  loadRoom.mockImplementationOnce(async () => {
    context.account.accountKey = 'new-session';
    return { accepted: true };
  });
  await expect(openVerifiedPushRoom(context)).resolves.toBe(false);
  expect(context.nav.navigate).not.toHaveBeenCalled();
});

test('call notification only resumes through the current authenticated session and server transport', async () => {
  const context = fixture();
  const calling = { resumeIncomingCall: jest.fn(async () => true) };
  const connection = {
    calling,
    setCallingForeground: jest.fn(),
    start: jest.fn(async () => ({ accepted: true })),
    resumeIncomingCall: calling.resumeIncomingCall,
  };
  context.integration.connection = connection;
  context.chatPush.takeCall = jest.fn(async () => ({ callId: 'a'.repeat(32) }));

  await expect(openVerifiedIncomingCall(context)).resolves.toBe(true);
  expect(connection.setCallingForeground).toHaveBeenCalledWith(true);
  expect(connection.start).toHaveBeenCalledTimes(1);
  expect(connection.resumeIncomingCall).toHaveBeenCalledWith('a'.repeat(32));

  context.account.accountKey = 'different-session';
  await expect(openVerifiedIncomingCall(context)).resolves.toBe(false);
});

test('unauthenticated and malformed call notifications are not consumed into calling state', async () => {
  const context = fixture();
  context.account.status = 'bootstrapping';
  context.chatPush.takeCall = jest.fn(async () => ({ callId: 'bad' }));
  context.integration.connection = {
    setCallingForeground: jest.fn(),
    start: jest.fn(),
    resumeIncomingCall: jest.fn(),
  };
  await expect(openVerifiedIncomingCall(context)).resolves.toBe(false);
  expect(context.chatPush.takeCall).not.toHaveBeenCalled();

  context.account.status = 'authenticated';
  await expect(openVerifiedIncomingCall(context)).resolves.toBe(false);
  expect(context.integration.connection.start).not.toHaveBeenCalled();
});

test('Android creates its channel, respects permission, refreshes changed tokens and clears on sign-out', async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  const context = fixture();
  let token = 'first';
  Object.assign(context.chatPush, {
    takeRoom: async () => null,
    prepareChannel: jest.fn(async () => {}),
    prepare: jest.fn(async () => ({ token, binding: 'local-device' })),
    register: jest.fn(async () => true),
    clear: jest.fn(),
  });
  PermissionsAndroid.check.mockResolvedValue(false);
  PermissionsAndroid.request.mockResolvedValue('denied');
  const props = { ...context, navigation: { current: context.nav }, language: 'en' };
  const Probe = ({ status }) => { useChatPush({ ...props, status }); return null; };
  let tree;
  await act(async () => { tree = Renderer.create(<Probe status="authenticated" />); });
  expect(context.chatPush.prepareChannel).toHaveBeenCalledWith('en');
  expect(PermissionsAndroid.request).toHaveBeenCalledWith('post');
  expect(context.chatPush.register).not.toHaveBeenCalled();
  PermissionsAndroid.check.mockResolvedValue(true);
  await act(async () => AppState.addEventListener.mock.calls.at(-1)[1]('active'));
  expect(context.chatPush.register).toHaveBeenCalledTimes(1);
  const refresh = DeviceEventEmitter.addListener.mock.calls.find(([event]) => event === 'EZonePushTokenChanged')[1];
  await act(async () => refresh());
  expect(context.chatPush.register).toHaveBeenCalledTimes(1);
  token = 'second';
  await act(async () => refresh());
  expect(context.chatPush.register).toHaveBeenCalledWith(
    { token: 'second', binding: 'local-device', language: 'en' },
    expect.objectContaining({ aborted: false }),
  );
  await act(async () => tree.update(<Probe status="signedOut" />));
  expect(context.chatPush.clear).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
});
