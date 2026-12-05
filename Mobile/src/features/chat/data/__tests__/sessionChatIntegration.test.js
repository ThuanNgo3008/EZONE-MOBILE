import { createFirebaseSessionAdapter } from '../../../../app/session/sessionAdapter';
import { createChatApi } from '../chatApi';
import { deferred } from './fixtures';
import { http, integrationHarness } from './integrationFixtures';

const owners = [];
const setup = options => {
  const h = integrationHarness(options);
  owners.push(h);
  return h;
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
});
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('composition is inert and private ports are absent from public session/Context snapshots', () => {
  const h = setup();
  expect(h.fetchImpl).not.toHaveBeenCalled();
  expect(h.connections).toHaveLength(0);
  expect(h.session.authorizedRequest).toBeUndefined();
  expect(h.session.getIdToken).toBeUndefined();
  expect(h.session.getSnapshot()).not.toHaveProperty('idToken');
});
test('verified sign-in authorizes real Chat adapter requests with private current token', async () => {
  const h = setup();
  await h.signIn();
  await h.store.loadRooms();
  const calls = h.fetchImpl.mock.calls.filter(([url]) =>
    url.includes('/firebase-chat-rooms?'),
  );
  expect(calls[0][1]).toMatchObject({
    method: 'GET',
    headers: { Authorization: 'Bearer fixture-token-a-1' },
  });
  expect(h.store.getSnapshot().list.rooms).toHaveLength(2);
  expect(
    JSON.stringify([
      h.session.getSnapshot(),
      h.store.getSnapshot(),
      h.connection.getSnapshot(),
    ]),
  ).not.toMatch(/fixture-token|fixture-refresh|Authorization|password/);
});
test('one quota reply pauses other private HTTP reads until the advised cooldown', async () => {
  const h = setup();
  await h.signIn();
  h.server.override = url => url.includes('/firebase-chat-rooms?')
    ? http(503, { code: 'firestore_quota', retryAfterSeconds: 10 }) : undefined;
  await expect(h.store.loadRooms()).rejects.toMatchObject({ code: 'firestore_quota' });
  const calls = h.fetchImpl.mock.calls.length;
  await expect(h.store.loadRoom('room-a')).rejects.toMatchObject({ code: 'firestore_quota' });
  expect(h.fetchImpl).toHaveBeenCalledTimes(calls);
  jest.setSystemTime(1010000);
  await expect(h.store.loadRoom('room-a')).resolves.toMatchObject({ accepted: true });
  expect(h.fetchImpl.mock.calls.some(([url]) => url.endsWith('/firebase-chat-rooms/room-a'))).toBe(true);
});
test('near-expiry concurrent HTTP requests share actual session refresh and eligibility validation', async () => {
  const h = setup();
  await h.signIn();
  jest.setSystemTime(1035000);
  await Promise.all([
    h.store.loadRooms(),
    h.store.loadRoom('room-a'),
    h.store.loadRoom('room-b'),
  ]);
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.includes('securetoken.googleapis.com'),
    ),
  ).toHaveLength(1);
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.endsWith('/firebase-session/me'),
    ),
  ).toHaveLength(2);
  const chats = h.fetchImpl.mock.calls.filter(([url]) =>
    url.includes('/firebase-chat-'),
  );
  expect(
    chats.every(
      ([, r]) => r.headers.Authorization === 'Bearer fixture-renewed-a-2',
    ),
  ).toBe(true);
});
test('HTTP 401 renews once and rechecks backend eligibility before retrying with the new token', async () => {
  const h = setup();
  await h.signIn();
  h.server.override = (url, request) =>
    url.includes('/firebase-chat-') &&
    request.headers.Authorization === 'Bearer fixture-token-a-1'
      ? http(401)
      : null;
  await h.store.loadRooms();
  expect(h.store.getSnapshot().list.rooms).toHaveLength(2);
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.includes('securetoken.googleapis.com'),
    ),
  ).toHaveLength(1);
});
test('a final HTTP 401 is preserved, clears chat data, and does not fabricate a session decision', async () => {
  const h = setup();
  await h.signIn();
  h.server.override = url =>
    url.includes('/firebase-chat-') ? http(401) : null;
  await expect(h.store.loadRooms()).rejects.toMatchObject({
    code: 'unauthorized',
  });
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.includes('/firebase-chat-rooms?'),
    ),
  ).toHaveLength(2);
  expect(h.store.getSnapshot().list.rooms).toEqual([]);
});
test.each([
  [403, 'forbidden'],
  [404, 'not_found'],
  [503, 'service_unavailable'],
])(
  'HTTP %s retains its classification without leaking the body',
  async (status, code) => {
    const h = setup();
    await h.signIn();
    h.server.override = url =>
      url.includes('/firebase-chat-rooms/room-a')
        ? http(status, { message: 'private server details' })
        : null;
    await expect(h.store.loadRoom('room-a')).rejects.toMatchObject({
      code,
      message: 'Chat request unavailable',
    });
  },
);
test('transient chat outage does not delete recoverable credentials or log out', async () => {
  const h = setup();
  await h.signIn();
  const clears = h.storage.clearToken.mock.calls.length;
  h.server.override = url =>
    url.includes('/firebase-chat-') ? http(503) : null;
  await expect(h.store.loadRooms()).rejects.toMatchObject({
    code: 'service_unavailable',
  });
  expect(h.session.getSnapshot().status).toBe('authenticated');
  expect(h.storage.clearToken).toHaveBeenCalledTimes(clears);
});
test('network failure remains distinct from authentication denial', async () => {
  const h = setup();
  await h.signIn();
  h.server.override = url => {
    if (url.includes('/firebase-chat-'))
      throw new Error('secret network details');
  };
  await expect(h.store.loadRooms()).rejects.toMatchObject({
    code: 'network_unavailable',
  });
  expect(h.session.getSnapshot().status).toBe('authenticated');
});
test('refresh outage suspends access while retaining credentials', async () => {
  const h = setup();
  await h.signIn();
  const stored = h.server.stored;
  h.server.override = url =>
    url.includes('securetoken.googleapis.com') ? http(503) : null;
  jest.setSystemTime(1035000);
  await h.store.loadRooms();
  expect(h.session.getSnapshot().status).toBe('restoreUnavailable');
  expect(h.server.stored).toBe(stored);
  expect(h.store.getSnapshot().list.rooms).toEqual([]);
});
test.each(['logout', 'switch'])(
  'pending HTTP cannot cross account boundary during %s',
  async operation => {
    const h = setup();
    await h.signIn();
    const pending = deferred(),
      entered = deferred();
    h.server.override = url => {
      if (url.includes('/firebase-chat-rooms?')) {
        entered.resolve();
        return pending.promise;
      }
    };
    const loading = h.store.loadRooms();
    await entered.promise;
    if (operation === 'logout') await h.session.signOut();
    else await h.signIn('b');
    pending.resolve(
      http(200, {
        rooms: [{ roomId: 'old-room', status: 'Active', myRole: 'User1' }],
        nextCursor: null,
      }),
    );
    expect(await loading).toEqual({ accepted: false });
    expect(h.store.getSnapshot().list.rooms).toEqual([]);
  },
);
test('cancelled Chat request does not publish while its underlying fake fetch ignores AbortSignal', async () => {
  const h = setup();
  await h.signIn();
  const pending = deferred(),
    entered = deferred();
  h.server.override = url => {
    if (url.includes('/firebase-chat-rooms?')) {
      entered.resolve();
      return pending.promise;
    }
  };
  const first = h.store.loadRooms();
  await entered.promise;
  h.store.setFilter('Closed');
  expect(await first).toEqual({ accepted: false });
  pending.resolve(http(200, { rooms: [], nextCursor: null }));
  expect(h.store.getSnapshot().list.loading).toBe(false);
});
test('private port rejects arbitrary URLs/methods before forwarding a bearer token', async () => {
  let ports;
  const adapter = createFirebaseSessionAdapter({
    baseUrl: 'http://127.0.0.1:5999/api',
    apiKey: 'fixture',
    fetchImpl: jest.fn(),
    storage: {
      readToken: async () => null,
      saveToken: async () => {},
      clearToken: async () => {},
    },
    installPrivateChatPorts: value => {
      ports = value;
    },
  });
  try {
    await expect(
      ports.authorizedRequest({
        method: 'GET',
        path: 'https://example.invalid/steal',
      }),
    ).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(
      ports.authorizedRequest({
        method: 'POST',
        path: '/firebase-chat-messages/room',
      }),
    ).rejects.toMatchObject({ code: 'invalid_request' });
    await expect(
      ports.authorizedRequest({ method: 'GET', path: '/firebase-chat-rooms' }),
    ).rejects.toMatchObject({ code: 'session_unavailable' });
  } finally {
    adapter.dispose();
  }
});
test('connection token factory remains bound to original account after switching', async () => {
  const h = setup();
  await h.signIn();
  await h.connection.start();
  const factory = h.connections[0].options.accessTokenFactory;
  await h.signIn('b');
  await expect(factory()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
  expect(h.connections[0].stop).toHaveBeenCalled();
});
test('logout cleanup failure remains surfaced by existing session and chat generation is invalidated', async () => {
  const h = setup();
  await h.signIn();
  await h.store.loadRooms();
  h.storage.clearToken.mockRejectedValueOnce(new Error('native private path'));
  const result = await h.session.signOut();
  expect(result.cleanupComplete).toBe(false);
  expect(h.session.getSnapshot().cleanupRequired).toBe(true);
  expect(h.store.getSnapshot().list.rooms).toEqual([]);
});
test('malformed successful HTTP response remains invalid_response', async () => {
  const h = setup();
  await h.signIn();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?')
      ? { status: 200, text: async () => '<invalid-json>' }
      : null;
  await expect(h.store.loadRooms()).rejects.toMatchObject({
    code: 'invalid_response',
  });
});
test('Chat API preserves private capability unavailability as session error', async () => {
  const api = createChatApi({
    authorizedRequest: async () => {
      throw Object.assign(new Error('private'), {
        code: 'session_unavailable',
      });
    },
  });
  await expect(api.listRooms()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
});

test('concurrent 401 responses share renewal even if one rejection arrives after refresh completes', async () => {
  const h = setup();
  await h.signIn();
  const late = deferred(),
    entered = deferred();
  h.server.override = (url, request) => {
    if (
      !url.includes('/firebase-chat-') ||
      request.headers.Authorization !== 'Bearer fixture-token-a-1'
    )
      return null;
    if (url.endsWith('/room-b')) {
      entered.resolve();
      return late.promise;
    }
    return http(401);
  };
  const b = h.store.loadRoom('room-b');
  await entered.promise;
  await h.store.loadRoom('room-a');
  late.resolve(http(401));
  await b;
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.includes('securetoken.googleapis.com'),
    ),
  ).toHaveLength(1);
});
test('final HTTP 401 also stops an existing chat connection immediately', async () => {
  const h = setup();
  await h.signIn();
  await h.connection.start();
  h.server.override = url =>
    url.includes('/firebase-chat-') ? http(401) : null;
  await expect(h.store.loadRooms()).rejects.toMatchObject({
    code: 'unauthorized',
  });
  await h.connection.flush();
  expect(h.connection.getSnapshot().state).toBe('disconnected');
  expect(h.connections[0].stop).toHaveBeenCalled();
});
test('renewal during a pending account switch cannot publish old credentials or chat data', async () => {
  const h = setup();
  await h.signIn();
  const pending = deferred(),
    entered = deferred();
  h.server.override = url => {
    if (url.includes('securetoken.googleapis.com')) {
      entered.resolve();
      return pending.promise;
    }
  };
  jest.setSystemTime(1035000);
  const loading = h.store.loadRooms();
  await entered.promise;
  await h.signIn('b');
  pending.resolve(
    http(200, {
      user_id: 'a',
      id_token: 'fixture-old-renewed',
      refresh_token: 'fixture-old-refresh',
      expires_in: '3600',
    }),
  );
  expect(await loading).toEqual({ accepted: false });
  expect(h.store.getSnapshot().list.rooms).toEqual([]);
  expect(h.server.stored).toBe('fixture-refresh-b');
});
