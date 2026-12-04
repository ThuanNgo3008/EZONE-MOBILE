/* eslint-env jest */
import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred, detailDto, messageDto } from './fixtures';
import {
  createChatRouteQAPorts,
  chatQAInput,
} from '../../../../dev/chatRouteQAPorts';
import { createPrivateChatPorts } from '../../../../app/session/privateChatPorts';
const owners = [];
async function setup(options = {}) {
  const h = integrationHarness({
    enableRoomMutations: true,
    enableSending: true,
    ...options,
  });
  owners.push(h);
  await h.signIn();
  return h;
}
const requestBody = {
  reportType: 'User',
  reason: 'harassment',
  description: 'Synthetic details',
};
const posts = h =>
  h.fetchImpl.mock.calls.filter(
    ([url, request]) =>
      request.method === 'POST' && /\/(reports|unmatch)$/.test(url),
  );
function server(h, response) {
  h.server.override = (url, request) =>
    /\/(reports|unmatch)$/.test(url) && request.method === 'POST'
      ? response(url, request)
      : undefined;
}
const result = action =>
  action === 'report'
    ? {
        reportId: 'report-authoritative',
        message: 'Report submitted successfully.',
        roomStatus: 'Closed',
      }
    : {
        status: 'Closed',
        unmatched: true,
        message: 'Connection ended successfully.',
      };
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test.each(['report', 'unmatch'])(
  '%s uses the actual DTO and closes only the selected room',
  async action => {
    const h = await setup();
    await h.store.loadRooms();
    await h.store.loadMessages('room-a');
    server(h, () => http(200, result(action)));
    expect(await h.store.mutateRoom('room-a', action, requestBody)).toEqual({
      accepted: true,
      outcome: 'confirmed',
    });
    const [url, request] = posts(h)[0];
    expect(url).toBe(
      `http://127.0.0.1:5999/api/firebase-chat-rooms/room-a/${
        action === 'report' ? 'reports' : 'unmatch'
      }`,
    );
    expect(request.headers.Authorization).toMatch(/^Bearer fixture-token-a-/);
    expect(
      request.body === undefined ? undefined : JSON.parse(request.body),
    ).toEqual(action === 'report' ? requestBody : undefined);
    expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
    expect(
      h.store.getSnapshot().list.rooms.find(value => value.roomId === 'room-b')
        .status,
    ).toBe('Active');
    expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(
      1,
    );
    expect(posts(h)).toHaveLength(1); // Reporting never sends an extra Unmatch.
    expect(JSON.stringify(h.store.getSnapshot())).not.toContain(
      'Synthetic details',
    );
    await h.store.sendMessage('room-a', 'must not send');
    expect(
      h.fetchImpl.mock.calls.filter(([value]) =>
        value.endsWith('/firebase-chat-messages'),
      ),
    ).toHaveLength(0);
  },
);
test('already-Closed Unmatch false is an authoritative success; Report is not submitted to Closed', async () => {
  const h = await setup();
  h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
  server(h, () =>
    http(200, {
      status: 'Closed',
      unmatched: false,
      message: 'Connection was already closed.',
    }),
  );
  expect(
    (await h.store.mutateRoom('room-a', 'report', requestBody)).outcome,
  ).toBe('not_submitted');
  expect(posts(h)).toHaveLength(0);
  expect((await h.store.mutateRoom('room-a', 'unmatch')).outcome).toBe(
    'confirmed',
  );
});
test.each([
  { ...requestBody, reason: '' },
  { ...requestBody, reason: 'x'.repeat(101) },
  { ...requestBody, description: 'x'.repeat(1001) },
  { ...requestBody, reportType: 'Ban' },
  { ...requestBody, reportedMessageId: 'injected-message' },
])('invalid Report DTO is never submitted: %p', async body => {
  const h = await setup();
  expect((await h.store.mutateRoom('room-a', 'report', body)).outcome).toBe(
    'not_submitted',
  );
  expect(posts(h)).toHaveLength(0);
});
test('Message report uses only authorized loaded counterpart evidence', async () => {
  const h = await setup();
  h.server.messages.set('room-a', [
    messageDto('counterpart', 'User2'),
    messageDto('own', 'User1'),
  ]);
  await h.store.loadMessages('room-a');
  server(h, () => http(200, result('report')));
  for (const id of ['own', 'foreign', ''])
    expect(
      (
        await h.store.mutateRoom('room-a', 'report', {
          ...requestBody,
          reportType: 'Message',
          reportedMessageId: id,
        })
      ).accepted,
    ).toBe(false);
  expect(posts(h)).toHaveLength(0);
  await h.store.mutateRoom('room-a', 'report', {
    ...requestBody,
    reportType: 'Message',
    reportedMessageId: 'counterpart',
  });
  expect(JSON.parse(posts(h)[0][1].body).reportedMessageId).toBe('counterpart');
});
test.each([400, 401, 403, 409])(
  'HTTP %i rejects without success, closure or retry',
  async status => {
    const h = await setup();
    await h.store.loadRoom('room-a');
    server(h, () => http(status));
    expect(
      (await h.store.mutateRoom('room-a', 'report', requestBody)).accepted,
    ).toBe(false);
    expect(h.store.getSnapshot().rooms['room-a']?.room?.status).not.toBe(
      'Closed',
    );
    expect(posts(h)).toHaveLength(1);
    if (status === 400 || status === 409)
      expect(h.store.getSnapshot().mutations['room-a'].outcome).toBe(
        'rejected',
      );
  },
);
test.each(['report', 'unmatch'])(
  '%s duplicate taps and conflicting actions cannot issue another POST',
  async action => {
    const h = await setup(),
      gate = deferred();
    server(h, () => gate.promise);
    const pending = h.store.mutateRoom('room-a', action, requestBody);
    await ticks();
    expect(
      (await h.store.mutateRoom('room-a', action, requestBody)).outcome,
    ).toBe('busy');
    expect(
      (
        await h.store.mutateRoom(
          'room-a',
          action === 'report' ? 'unmatch' : 'report',
          requestBody,
        )
      ).outcome,
    ).toBe('busy');
    expect(posts(h)).toHaveLength(1);
    gate.resolve(http(200, result(action)));
    await pending;
  },
);
test.each([500, 503, 404, 200])(
  'ambiguous HTTP %i preserves Active state and prevents blind replay',
  async status => {
    const h = await setup();
    await h.store.loadRoom('room-a');
    server(h, () => http(status, {}));
    expect(
      (await h.store.mutateRoom('room-a', 'report', requestBody)).outcome,
    ).toBe('uncertain');
    expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Active');
    await h.store.mutateRoom('room-a', 'report', requestBody);
    await h.store.mutateRoom('room-a', 'unmatch');
    expect(posts(h)).toHaveLength(1);
    expect(h.session.getSnapshot().status).toBe('authenticated');
  },
);
test('network interruption is uncertain, sanitized and does not clear credentials', async () => {
  const h = await setup(),
    deletes = h.storage.clearToken.mock.calls.length;
  server(h, () => {
    throw new Error('private report or internal message');
  });
  expect((await h.store.mutateRoom('room-a', 'unmatch')).outcome).toBe(
    'uncertain',
  );
  expect(h.store.getSnapshot().mutations['room-a'].error).toBe(
    'mutation_uncertain',
  );
  expect(h.storage.clearToken).toHaveBeenCalledTimes(deletes);
});
test('timeout leaves outcome uncertain; a Closed read cannot prove report creation', async () => {
  jest.useFakeTimers();
  try {
    const h = await setup({ sessionOptions: { requestTimeoutMs: 100 } });
    await h.store.loadRoom('room-a');
    server(h, () => new Promise(() => {}));
    const pending = h.store.mutateRoom('room-a', 'report', requestBody);
    await ticks();
    await jest.advanceTimersByTimeAsync(101);
    expect((await pending).outcome).toBe('uncertain');
    h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
    await h.store.loadRoom('room-a');
    expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
    expect(h.store.getSnapshot().mutations['room-a'].outcome).toBe('uncertain');
    expect(posts(h)).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});
test.each(['logout', 'switch'])(
  '%s invalidates pending closure results',
  async action => {
    const h = await setup(),
      gate = deferred();
    server(h, () => gate.promise);
    const pending = h.store.mutateRoom('room-a', 'unmatch');
    await ticks();
    if (action === 'logout') await h.session.signOut();
    else await h.signIn('b');
    gate.resolve(http(200, result('unmatch')));
    expect((await pending).accepted).toBe(false);
    expect(h.store.getSnapshot().mutations).toEqual({});
    expect(h.store.getSnapshot().rooms).toEqual({});
  },
);
test('closure evicts only its subscription and prevents late join/reconnect restoration', async () => {
  const h = await setup();
  h.connection.watchRoom('room-a');
  h.connection.watchRoom('room-b');
  await h.connection.start();
  server(h, () => http(200, result('unmatch')));
  await h.store.mutateRoom('room-a', 'unmatch');
  await h.connection.flush();
  expect(h.connections).toHaveLength(1);
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('closed');
  expect(h.connection.getSnapshot().rooms['room-b'].status).toBe('joined');
  expect(h.connections[0].invoke).toHaveBeenCalledWith('LeaveRoom', 'room-a');
  const joins = h.connections[0].invoke.mock.calls.filter(
    ([method, id]) => method === 'JoinRoom' && id === 'room-a',
  ).length;
  await h.connection.retryRoom('room-a');
  h.connections[0].lifecycle.reconnecting();
  await h.connections[0].lifecycle.reconnected();
  await h.connection.flush();
  expect(
    h.connections[0].invoke.mock.calls.filter(
      ([method, id]) => method === 'JoinRoom' && id === 'room-a',
    ),
  ).toHaveLength(joins);
});
test('a stale list/detail response cannot resurrect an acknowledged Closed room', async () => {
  const h = await setup(),
    gate = deferred();
  await h.store.loadRoom('room-a');
  server(h, () => http(200, result('unmatch')));
  const old = h.server.override;
  h.server.override = (url, request) =>
    url.includes('/firebase-chat-rooms?') ? gate.promise : old(url, request);
  const list = h.store.loadRooms();
  await ticks();
  await h.store.mutateRoom('room-a', 'unmatch');
  gate.resolve(http(200, { rooms: [detailDto('room-a')], nextCursor: null }));
  await list;
  await h.store.loadRoom('room-a');
  expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
});
test('production/default store cannot mutate rooms', async () => {
  const h = await setup({ enableRoomMutations: false });
  expect(h.store.mutateRoom).toBeUndefined();
  expect(posts(h)).toHaveLength(0);
});
test('QA factory simulates actual report response, retained history and unrelated rooms with no live network', async () => {
  const dev = global.__DEV__,
    fetch = global.fetch;
  global.__DEV__ = true;
  global.fetch = jest.fn(() => {
    throw new Error('Network forbidden');
  });
  const qa = createChatRouteQAPorts({ withMutations: true, withSending: true });
  try {
    await qa.integration.session.signIn(chatQAInput('a'));
    await qa.integration.store.loadRooms();
    expect(
      (
        await qa.integration.store.mutateRoom(
          'offline-a-room-1',
          'report',
          requestBody,
        )
      ).outcome,
    ).toBe('confirmed');
    await qa.integration.store.loadClosedHistory('offline-a-room-1');
    expect(
      qa.integration.store.getSnapshot().transcripts['offline-a-room-1']
        .messages,
    ).toHaveLength(1);
    expect(
      qa.integration.store
        .getSnapshot()
        .list.rooms.find(value => value.roomId === 'offline-a-room-2').status,
    ).toBe('Active');
    expect(global.fetch).not.toHaveBeenCalled();
  } finally {
    await qa.integration.dispose();
    global.__DEV__ = dev;
    global.fetch = fetch;
  }
});
test('closure during JoinRoom orders LeaveRoom after the late join without marking it joined', async () => {
  const gate = deferred();
  const h = await setup({
    configureConnection(connection) {
      connection.invoke.mockImplementation(async (method, id) => {
        if (method === 'JoinRoom' && id === 'room-a') await gate.promise;
      });
    },
  });
  h.connection.watchRoom('room-a');
  const start = h.connection.start();
  await ticks();
  server(h, () => http(200, result('unmatch')));
  await h.store.mutateRoom('room-a', 'unmatch');
  gate.resolve();
  await start;
  await h.connection.flush();
  expect(
    h.connections[0].invoke.mock.calls.filter(([, id]) => id === 'room-a'),
  ).toEqual([
    ['JoinRoom', 'room-a'],
    ['LeaveRoom', 'room-a'],
  ]);
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('closed');
});
test('private mutation port rejects unrelated endpoints and strips identity/extra fields', async () => {
  const fetchImpl = jest.fn(async () => http(200, result('report')));
  const port = createPrivateChatPorts({
    capture: () => ({}),
    current: () => true,
    token: async () => 'synthetic-private',
    baseUrl: 'http://127.0.0.1:5999/api',
    request: (lease, transport) => transport({ fetchImpl }),
  });
  for (const path of [
    'https://example.invalid',
    '/firebase-chat-rooms/room-a/end-chat',
    '/firebase-chat-rooms/room-a/reports?x=1',
  ])
    await expect(
      port.authorizedRoomMutation({ method: 'POST', path, body: requestBody }),
    ).rejects.toMatchObject({ code: 'invalid_request' });
  expect(fetchImpl).not.toHaveBeenCalled();
  await port.authorizedRoomMutation({
    method: 'POST',
    path: '/firebase-chat-rooms/room-a/reports',
    body: { ...requestBody, reporterId: 'forged', targetUid: 'forged' },
  });
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual(requestBody);
  expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe(
    'Bearer synthetic-private',
  );
});
