/* eslint-env jest */
import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred, detailDto } from './fixtures';
import { createPrivateChatPorts } from '../../../../app/session/privateChatPorts';
import {
  createChatRouteQAPorts,
  chatQAInput,
} from '../../../../dev/chatRouteQAPorts';
const owners = [];
async function setup(options = {}) {
  const h = integrationHarness({ enableSending: true, ...options });
  owners.push(h);
  await h.signIn();
  return h;
}
const posts = h =>
  h.fetchImpl.mock.calls.filter(
    ([url, request]) =>
      url.endsWith('/firebase-chat-messages') && request.method === 'POST',
  );
const ack = (id = 'saved-1', content = 'Xin chào') => ({
  messageId: id,
  senderRole: 'User1',
  content,
  createdAt: '2026-11-01T10:02:00Z',
});
function sendServer(h, respond = () => http(200, ack())) {
  h.server.override = (url, request) =>
    url.endsWith('/firebase-chat-messages') && request.method === 'POST'
      ? respond(request)
      : undefined;
}
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test('authoritative POST uses the private session, exact DTO and real ID/role/time only', async () => {
  const h = await setup();
  sendServer(h);
  expect(await h.store.sendMessage('room-a', '  Xin chào  ')).toEqual({
    accepted: true,
    outcome: 'confirmed',
  });
  expect(posts(h)).toHaveLength(1);
  const [url, request] = posts(h)[0];
  expect(url).toBe('http://127.0.0.1:5999/api/firebase-chat-messages');
  expect(JSON.parse(request.body)).toEqual({
    roomId: 'room-a',
    content: '  Xin chào  ',
  });
  expect(request.headers.Authorization).toMatch(/^Bearer fixture-token-a-/);
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toEqual([ack()]);
  expect(h.store.getSnapshot().transcripts['room-b']).toBeUndefined();
  expect(h.connections).toHaveLength(0);
  expect(JSON.stringify(h.store.getSnapshot())).not.toContain('fixture-token');
});
test.each(['', '   ', 'x'.repeat(2001), null])(
  'invalid input is not submitted (%p)',
  async content => {
    const h = await setup();
    expect(await h.store.sendMessage('room-a', content)).toEqual({
      accepted: false,
      outcome: 'not_submitted',
    });
    expect(posts(h)).toHaveLength(0);
  },
);
test('2000 UTF-16 code units are accepted and no invented idempotency key is sent', async () => {
  const h = await setup();
  const content = 'x'.repeat(2000);
  sendServer(h, () => http(200, ack('long', content)));
  expect((await h.store.sendMessage('room-a', content)).outcome).toBe(
    'confirmed',
  );
  expect(Object.keys(JSON.parse(posts(h)[0][1].body))).toEqual([
    'roomId',
    'content',
  ]);
});
test.each(['Closed', 'Temporary', 'AwaitingDecision'])(
  '%s is rejected by fresh preflight without POST',
  async status => {
    const h = await setup();
    h.server.rooms.set('room-a', detailDto('room-a', status));
    await h.store.sendMessage('room-a', 'Xin chào');
    expect(posts(h)).toHaveLength(0);
    expect(h.store.getSnapshot().sends['room-a'].error).toBe('not_active');
  },
);
test.each([403, 404, 503])(
  'preflight HTTP %i never dispatches POST',
  async status => {
    const h = await setup();
    h.server.override = url =>
      url.endsWith('/firebase-chat-rooms/room-a') ? http(status) : undefined;
    expect((await h.store.sendMessage('room-a', 'Xin chào')).outcome).toBe(
      'not_submitted',
    );
    expect(posts(h)).toHaveLength(0);
  },
);
test.each([400, 401, 403, 409])(
  'POST %i is a definitive rejection without unsafe retry',
  async status => {
    const h = await setup();
    sendServer(h, () => http(status));
    const result = await h.store.sendMessage('room-a', 'Xin chào');
    expect(result.accepted).toBe(false);
    expect(posts(h)).toHaveLength(1);
    expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
    if (status !== 401) expect(result.outcome).toBe('rejected');
    else expect(h.store.getSnapshot().sends).toEqual({});
  },
);
test.each([404, 500, 503, 200])(
  'ambiguous POST %i locks resubmission; history cannot prove the outcome',
  async status => {
    const h = await setup();
    sendServer(h, () => http(status, {}));
    expect((await h.store.sendMessage('room-a', 'Xin chào')).outcome).toBe(
      'uncertain',
    );
    await h.store.reconcileMessages('room-a');
    expect((await h.store.sendMessage('room-a', 'Xin chào')).outcome).toBe(
      'uncertain',
    );
    expect(posts(h)).toHaveLength(1);
    expect(h.session.getSnapshot().status).toBe('authenticated');
  },
);
test.each([
  'network',
  'unreadable',
  'wrong-role',
  'missing-time',
  'wrong-content',
])('unsafe acknowledgement %s remains uncertain', async kind => {
  const h = await setup();
  sendServer(h, () => {
    if (kind === 'network') throw new Error('sensitive internal error');
    if (kind === 'unreadable')
      return {
        status: 200,
        text: async () => {
          throw new Error('private');
        },
      };
    return http(200, {
      ...ack(),
      ...(kind === 'wrong-role'
        ? { senderRole: 'User2' }
        : kind === 'missing-time'
        ? { createdAt: null }
        : { content: 'other' }),
    });
  });
  await h.store.sendMessage('room-a', 'Xin chào');
  expect(h.store.getSnapshot().sends['room-a'].outcome).toBe('uncertain');
  expect(h.store.getSnapshot().sends['room-a'].error).toBe('send_uncertain');
  expect(posts(h)).toHaveLength(1);
});
test('duplicate taps share one pending write; no optimistic message exists', async () => {
  const h = await setup(),
    gate = deferred();
  sendServer(h, () => gate.promise);
  const one = h.store.sendMessage('room-a', 'Xin chào');
  const two = h.store.sendMessage('room-a', 'Xin chào');
  await ticks();
  expect(posts(h)).toHaveLength(1);
  expect(h.store.getSnapshot().sends['room-a'].outcome).toBe('sending');
  expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
  gate.resolve(http(200, ack()));
  expect(await Promise.all([one, two])).toEqual([
    { accepted: true, outcome: 'confirmed' },
    { accepted: true, outcome: 'confirmed' },
  ]);
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
});
test('late pre-send history cannot erase a confirmation; REST overlap deduplicates by ID', async () => {
  const h = await setup(),
    history = deferred();
  sendServer(h);
  const sendOverride = h.server.override;
  h.server.override = (url, request) =>
    url.includes('/firebase-chat-messages/')
      ? history.promise
      : sendOverride(url, request);
  const load = h.store.loadMessages('room-a');
  await ticks();
  await h.store.sendMessage('room-a', 'Xin chào');
  history.resolve(
    http(200, { messages: [], nextCursor: null, hasMore: false }),
  );
  await load;
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toEqual([ack()]);
  sendServer(h);
  h.server.messages.set('room-a', [ack()]);
  await h.store.reconcileMessages('room-a');
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toEqual([ack()]);
});
test.each(['logout', 'switch'])(
  'pending result after %s cannot update another account',
  async action => {
    const h = await setup(),
      gate = deferred();
    sendServer(h, () => gate.promise);
    const send = h.store.sendMessage('room-a', 'Xin chào');
    await ticks();
    if (action === 'logout') await h.session.signOut();
    else await h.signIn('b');
    gate.resolve(http(200, ack()));
    expect((await send).accepted).toBe(false);
    expect(h.store.getSnapshot().transcripts).toEqual({});
    expect(h.store.getSnapshot().sends).toEqual({});
  },
);
test('timeout is uncertain, does not delete credentials, and never retries on reconnect', async () => {
  jest.useFakeTimers();
  try {
    const h = await setup({ sessionOptions: { requestTimeoutMs: 100 } });
    const deletes = h.storage.clearToken.mock.calls.length;
    sendServer(h, () => new Promise(() => {}));
    const result = h.store.sendMessage('room-a', 'Xin chào');
    await ticks();
    await jest.advanceTimersByTimeAsync(101);
    expect((await result).outcome).toBe('uncertain');
    expect(h.storage.clearToken).toHaveBeenCalledTimes(deletes);
    await h.connection.start();
    expect(posts(h)).toHaveLength(1);
  } finally {
    jest.useRealTimers();
  }
});
test('default composition is read-only even if store method is called', async () => {
  const h = await setup({ enableSending: false });
  expect(h.store.sendMessage).toBeUndefined();
  expect(posts(h)).toHaveLength(0);
});

test('preflight 401 suspends access, and signed-out calls never dispatch', async () => {
  const h = await setup();
  h.server.override = url =>
    url.endsWith('/firebase-chat-rooms/room-a') ? http(401) : undefined;
  await h.store.sendMessage('room-a', 'Xin chào');
  expect(h.store.getSnapshot().list.error).toBe('unauthorized');
  expect(posts(h)).toHaveLength(0);
  await h.session.signOut();
  expect((await h.store.sendMessage('room-a', 'Xin chào')).accepted).toBe(
    false,
  );
  expect(posts(h)).toHaveLength(0);
});
test('near-expiry token renews through the existing session before dispatch', async () => {
  let now = 1000000;
  const h = await setup({ sessionOptions: { now: () => now } });
  sendServer(h);
  now += 40000;
  await h.store.sendMessage('room-a', 'Xin chào');
  expect(posts(h)[0][1].headers.Authorization).toMatch(
    /^Bearer fixture-renewed-a-/,
  );
  expect(
    h.fetchImpl.mock.calls.filter(([url]) =>
      url.includes('securetoken.googleapis.com'),
    ),
  ).toHaveLength(1);
});
test('concurrent rooms remain independent; uncertainty in one cannot block another', async () => {
  const h = await setup();
  sendServer(h, request =>
    JSON.parse(request.body).roomId === 'room-a'
      ? http(503)
      : http(200, ack('saved-b')),
  );
  await h.store.sendMessage('room-a', 'Xin chào');
  expect((await h.store.sendMessage('room-b', 'Xin chào')).outcome).toBe(
    'confirmed',
  );
  expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
  expect(
    h.store.getSnapshot().transcripts['room-b'].messages[0].messageId,
  ).toBe('saved-b');
  expect(h.store.getSnapshot().sends['room-a'].outcome).toBe('uncertain');
});
test('membership revocation while sending cannot leave a spinner or resurrect cached messages', async () => {
  const h = await setup(),
    gate = deferred();
  sendServer(h, () => gate.promise);
  const send = h.store.sendMessage('room-a', 'Xin chào');
  await ticks();
  const old = h.server.override;
  h.server.override = (url, request) =>
    url.endsWith('/firebase-chat-rooms/room-a') ? http(403) : old(url, request);
  await expect(h.store.reconcileMessages('room-a')).rejects.toMatchObject({
    code: 'forbidden',
  });
  gate.resolve(http(200, ack()));
  expect((await send).accepted).toBe(false);
  expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
  expect(h.store.getSnapshot().sends['room-a']).toMatchObject({
    loading: false,
    outcome: 'uncertain',
  });
});
test('private send capability cannot call arbitrary endpoints or forward caller headers/extra fields', async () => {
  const fetchImpl = jest.fn(async () => http(200, ack()));
  const port = createPrivateChatPorts({
    capture: () => ({}),
    current: () => true,
    token: async () => 'synthetic-private-token',
    baseUrl: 'http://127.0.0.1:5999/api',
    request: (lease, transport) => transport({ fetchImpl }),
  });
  for (const path of [
    'https://example.invalid',
    '/firebase-chat-rooms/room-a/unmatch',
    '/firebase-chat-messages?x=1',
  ])
    await expect(
      port.authorizedSendRequest({
        method: 'POST',
        path,
        body: { roomId: 'room-a', content: 'Xin chào' },
      }),
    ).rejects.toMatchObject({ code: 'invalid_request' });
  expect(fetchImpl).not.toHaveBeenCalled();
  await port.authorizedSendRequest({
    method: 'POST',
    path: '/firebase-chat-messages',
    headers: { Authorization: 'caller-must-not-control-token' },
    body: {
      roomId: 'room-a',
      content: 'Xin chào',
      senderId: 'forged',
      messageId: 'invented',
    },
  });
  expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({
    roomId: 'room-a',
    content: 'Xin chào',
  });
  expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe(
    'Bearer synthetic-private-token',
  );
});
test('isolated QA fake ports support opt-in sending with matching owner and no global network', async () => {
  const previous = global.__DEV__,
    originalFetch = global.fetch;
  global.__DEV__ = true;
  global.fetch = jest.fn(() => {
    throw new Error('Live traffic forbidden');
  });
  const qa = createChatRouteQAPorts({ withSending: true, withMatching: true });
  try {
    await qa.integration.session.signIn(chatQAInput('a'));
    expect(
      (await qa.integration.store.sendMessage('offline-a-room-1', 'Xin chào'))
        .outcome,
    ).toBe('confirmed');
    await qa.integration.store.reconcileMessages('offline-a-room-1');
    const messages =
      qa.integration.store.getSnapshot().transcripts['offline-a-room-1']
        .messages;
    expect(
      messages.filter(message => message.content === 'Xin chào'),
    ).toHaveLength(1);
    expect(
      messages.find(message => message.content === 'Xin chào').senderRole,
    ).toBe('User2');
    expect(qa.activeConnectionCount()).toBe(0);
    expect(global.fetch).not.toHaveBeenCalled();
    expect(qa.integration.matching).toBeDefined();
  } finally {
    await qa.integration.dispose();
    global.fetch = originalFetch;
    global.__DEV__ = previous;
  }
});
