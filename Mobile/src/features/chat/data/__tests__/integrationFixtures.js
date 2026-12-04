import { createSessionChatIntegration } from '../sessionChatIntegration';
import { detailDto, messageDto, roomDto } from './fixtures';

export const http = (status, body) => ({
  status,
  text: async () => (body === undefined ? '' : JSON.stringify(body)),
});
export async function ticks() {
  for (let i = 0; i < 100; i += 1) await Promise.resolve();
}
export function fakeConnection(options) {
  const handlers = new Map(),
    lifecycle = {};
  const connection = {
    state: 'Disconnected',
    options,
    handlers,
    lifecycle,
    on: jest.fn((name, callback) => {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(callback);
    }),
    off: jest.fn((name, callback) => handlers.get(name)?.delete(callback)),
    onclose: jest.fn(callback => {
      lifecycle.close = callback;
    }),
    onreconnecting: jest.fn(callback => {
      lifecycle.reconnecting = callback;
    }),
    onreconnected: jest.fn(callback => {
      lifecycle.reconnected = callback;
    }),
    emit(name, body) {
      [...(handlers.get(name) || [])].forEach(fn => fn(body));
    },
    start: jest.fn(async () => {
      await options.accessTokenFactory();
      connection.state = 'Connected';
    }),
    stop: jest.fn(async () => {
      connection.state = 'Disconnected';
    }),
    invoke: jest.fn(async () => undefined), // Hub Join/Leave/Send return Task, no DTO.
  };
  return connection;
}
export function integrationHarness(options = {}) {
  const server = {
    uid: 'a',
    token: 0,
    stored: null,
    override: null,
    rooms: new Map([
      ['room-a', detailDto('room-a')],
      ['room-b', detailDto('room-b')],
    ]),
    messages: new Map([
      ['room-a', [messageDto('message-a')]],
      ['room-b', [messageDto('message-b', 'User2')]],
    ]),
  };
  const fetchImpl = jest.fn(async (url, request) => {
    const override = await server.override?.(url, request);
    if (override) return override;
    if(url.includes('/firebase-moderation/rooms/')&&url.endsWith('/availability'))return http(200,{partnerTemporarilyUnableToSend:false});
    if (url.includes('accounts:signInWithPassword')) {
      server.uid = JSON.parse(request.body).email.split('@')[0];
      return http(200, {
        localId: server.uid,
        idToken: `fixture-token-${server.uid}-${++server.token}`,
        refreshToken: `fixture-refresh-${server.uid}`,
        expiresIn: options.authLifetime || '60',
      });
    }
    if (url.includes('securetoken.googleapis.com'))
      return http(200, {
        user_id: server.uid,
        id_token: `fixture-renewed-${server.uid}-${++server.token}`,
        refresh_token: `fixture-rotated-${server.uid}`,
        expires_in: '3600',
      });
    if (url.endsWith('/firebase-session/me'))
      return http(200, {
        success: true,
        userId: server.uid,
        email: 'fixture@example.invalid',
      });
    if (request.method === 'POST' && /\/firebase-chat-messages\/[^/]+\/read$/.test(url)) {
      const id = decodeURIComponent(url.split('/firebase-chat-messages/')[1].split('/')[0]);
      if (!server.rooms.has(id)) return http(404);
      const latest = server.messages.get(id)?.[0]?.messageId;
      return http(200, { markedRead: JSON.parse(request.body).observedLastMessageId === latest });
    }
    if (url.includes('/firebase-chat-messages/')) {
      const id = decodeURIComponent(
        url.split('/firebase-chat-messages/')[1].split('?')[0],
      );
      if (!server.rooms.has(id)) return http(404);
      return http(200, {
        messages: server.messages.get(id) || [],
        nextCursor: null,
        hasMore: false,
      });
    }
    if (url.includes('/firebase-chat-rooms/')) {
      const id = decodeURIComponent(url.split('/firebase-chat-rooms/')[1]);
      return server.rooms.has(id) ? http(200, server.rooms.get(id)) : http(404);
    }
    if (url.includes('/firebase-chat-rooms?'))
      return http(200, {
        rooms: [...server.rooms].map(([id, value]) =>
          roomDto(id, value.status, value.myRole),
        ),
        nextCursor: null,
      });
    throw new Error('Unexpected fake request');
  });
  const storage = {
    readToken: jest.fn(async () => server.stored),
    saveToken: jest.fn(async value => {
      server.stored = value;
    }),
    clearToken: jest.fn(async () => {
      server.stored = null;
    }),
  };
  const connections = [];
  const integration = createSessionChatIntegration({
    sharingIO: options.sharingIO,
    callingMedia: options.callingMedia,
    enableSending: options.enableSending === true,
    enableMessageMutations: options.enableMessageMutations === true,
    enableReveal: options.enableReveal === true,
    enableRoomMutations: options.enableRoomMutations === true,
    enableModeration: options.enableModeration === true,
    sessionOptions: {
      baseUrl: 'http://127.0.0.1:5999/api',
      apiKey: 'fixture-key',
      storage,
      fetchImpl,
      ...options.sessionOptions,
    },
    createConnection: config => {
      const c = fakeConnection(config);
      options.configureConnection?.(c);
      connections.push(c);
      return c;
    },
    connectionOptions: {
      operationTimeoutMs: 1000,
      ...options.connectionOptions,
    },
  });
  return {
    ...integration,
    server,
    fetchImpl,
    storage,
    connections,
    signIn: (uid = 'a') =>
      integration.session.signIn({
        email: uid + '@example.invalid',
        password: 'fixture-password',
      }),
  };
}
