import { openVerifiedPushRoom } from './useChatPush';
import { NAVIGATORS, ROUTES } from '../navigation/routes';
jest.mock('react-native', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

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
