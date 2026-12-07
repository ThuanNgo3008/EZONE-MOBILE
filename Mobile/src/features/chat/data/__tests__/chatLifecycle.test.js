import { prepareChatSend } from '../sendIntent';
import { ChatDataError, isOwnMessage } from '../chatApi';
import { deferred, detailDto, messageDto } from './fixtures';
import { http, integrationHarness, ticks } from './integrationFixtures';
import { CHAT_RECOVERY_DELAYS_MS } from '../chatConnectionManager';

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
test('automatic recovery uses exponential delays capped at 30 seconds', () => {
  expect(CHAT_RECOVERY_DELAYS_MS).toEqual([1000, 2000, 4000, 8000, 16000, 30000]);
  expect(CHAT_RECOVERY_DELAYS_MS.at(-1)).toBeLessThanOrEqual(30000);
});
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});
async function connected(options) {
  const h = setup(options);
  await h.signIn();
  await h.connection.start();
  return h;
}

test('signed-out/ineligible session creates no connection and does not retry', async () => {
  const h = setup();
  await expect(h.connection.start()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
  h.server.override = url =>
    url.endsWith('/firebase-session/me') ? http(403) : null;
  await h.signIn();
  await expect(h.connection.start()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
  expect(h.connections).toHaveLength(0);
});
test('verified startup is single-flight and registers exactly the actual server handlers', async () => {
  const h = setup();
  await h.signIn();
  const first = h.connection.start();
  expect(h.connection.start()).toBe(first);
  await first;
  expect(h.connection.getSnapshot().state).toBe('connected');
  expect(h.connections).toHaveLength(1);
  expect([...h.connections[0].handlers.keys()]).toEqual([
    'InboxChanged',
    'ReceiveMessage',
    'RoomTypingChanged',
    'JoinedRoom',
  ]);
  await h.connection.start();
  expect(h.connections[0].on).toHaveBeenCalledTimes(4);
});
test('typing uses room and boolean only, rejects foreign and own role, and expires on delay or reconnect', async () => {
  const h = await connected();
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  await h.store.loadRoom('room-a');
  const socket = h.connections[0];
  await h.connection.setTyping('room-a', true);
  expect(socket.invoke).toHaveBeenCalledWith('SetTyping', 'room-a', true);
  socket.emit('RoomTypingChanged', { roomId: 'room-a', senderRole: 'User1', active: true });
  socket.emit('RoomTypingChanged', { roomId: 'room-b', senderRole: 'User2', active: true });
  const active = () => h.connection.getSnapshot().rooms['room-a'].partnerTyping;
  expect(active()).toBeUndefined();
  socket.emit('RoomTypingChanged', { roomId: 'room-a', senderRole: 'User2', active: true });
  expect(active()).toBe(true);
  jest.advanceTimersByTime(3600);
  expect(active()).toBeUndefined();
  socket.emit('RoomTypingChanged', { roomId: 'room-a', senderRole: 'User2', active: true });
  socket.lifecycle.reconnecting();
  expect(active()).toBeUndefined();
  watched.release();
});
test('startup failure is sanitized and stops failed connection', async () => {
  const h = await connected({
    configureConnection: c =>
      c.start.mockRejectedValueOnce(new Error('Bearer private')),
  });
  await h.connection.flush();
  expect(h.connection.getSnapshot()).toMatchObject({
    state: 'failed',
    error: 'connection_start_failed',
  });
  expect(h.connections[0].stop).toHaveBeenCalled();
});
test('multiple independent rooms use JoinRoom(roomId), with reference-counted screen ownership', async () => {
  const h = await connected();
  const a = h.connection.watchRoom('room-a'),
    again = h.connection.watchRoom('room-a'),
    b = h.connection.watchRoom('room-b');
  await Promise.all([a.ready, again.ready, b.ready]);
  const c = h.connections[0];
  expect(
    c.invoke.mock.calls.filter(([method]) => method === 'JoinRoom'),
  ).toEqual([
    ['JoinRoom', 'room-a'],
    ['JoinRoom', 'room-b'],
  ]);
  a.release();
  expect(h.connection.getSnapshot().rooms['room-a'].subscriptions).toBe(1);
  again.release();
  await ticks();
  expect(c.invoke).toHaveBeenCalledWith('LeaveRoom', 'room-a');
  expect(h.connection.getSnapshot().rooms['room-b'].status).toBe('joined');
  expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Active'); // Leave is not Unmatch.
  b.release();
});
test('unscoped event never injects its content into a guessed room; REST reconciles both rooms', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  await h.connection.watchRoom('room-b').ready;
  h.server.messages.set('room-a', [
    messageDto('new-a'),
    messageDto('message-a'),
  ]);
  h.connections[0].emit('ReceiveMessage', {
    ...messageDto('untrusted-event'),
    content: 'must not append directly',
  });
  await h.connection.flush();
  expect(
    h.store.getSnapshot().transcripts['room-a'].messages.map(m => m.messageId),
  ).toEqual(['message-a', 'new-a']);
  expect(
    h.store.getSnapshot().transcripts['room-b'].messages.map(m => m.messageId),
  ).toEqual(['message-b']);
  expect(JSON.stringify(h.store.getSnapshot())).not.toContain(
    'must not append directly',
  );
});
test('duplicate realtime hints and overlapping REST rows do not duplicate authoritative message IDs', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  for (let n = 0; n < 8; n += 1)
    h.connections[0].emit('ReceiveMessage', messageDto('message-a'));
  await h.connection.flush();
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
  expect(
    isOwnMessage(
      h.store.getSnapshot().transcripts['room-a'].messages[0],
      h.store.getSnapshot().rooms['room-a'].room,
    ),
  ).toBe(true);
});
test.each([
  {},
  { ...messageDto(), messageId: '' },
  { ...messageDto(), createdAt: undefined },
  { ...messageDto(), senderRole: 'UID' },
])('malformed event %# triggers no history read', async dto => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  const before = h.fetchImpl.mock.calls.length;
  h.connections[0].emit('ReceiveMessage', dto);
  await h.connection.flush();
  expect(h.fetchImpl).toHaveBeenCalledTimes(before);
});
test('unsolicited JoinedRoom does not grant authorization', async () => {
  const h = await connected();
  h.connections[0].emit('JoinedRoom', 'other-room');
  expect(h.connection.getSnapshot().rooms).toEqual({});
  expect(h.store.getSnapshot().rooms).toEqual({});
});
test('reconnect rejoins each interested room and reconciles without registering duplicate handlers', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  await h.connection.watchRoom('room-b').ready;
  const c = h.connections[0];
  c.lifecycle.reconnecting();
  expect(h.connection.getSnapshot().state).toBe('reconnecting');
  expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Active');
  c.lifecycle.reconnected();
  await h.connection.flush();
  expect(
    c.invoke.mock.calls.filter(([method]) => method === 'JoinRoom'),
  ).toHaveLength(4);
  expect(c.on.mock.calls.map(([event]) => event).sort()).toEqual([
    'InboxChanged',
    'JoinedRoom',
    'ReceiveMessage',
    'RoomTypingChanged',
  ]);
  expect(h.connection.getSnapshot().rooms['room-a'].historyGapPossible).toBe(
    true,
  );
});
test('reconnect exhaustion automatically rejoins and reconciles missed messages', async () => {
  const h = await connected();
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  const c = h.connections[0];
  c.lifecycle.reconnecting();
  c.lifecycle.close(new Error('private details'));
  await h.connection.flush();
  expect(h.connection.getSnapshot()).toMatchObject({
    state: 'failed',
    error: 'connection_closed',
  });
  h.server.messages.set('room-a', [messageDto('missed-during-outage')]);
  await jest.advanceTimersByTimeAsync(999);
  expect(h.connections).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(1);
  await h.connection.flush();
  expect(h.connections).toHaveLength(2);
  expect(h.connection.getSnapshot().state).toBe('connected');
  expect(h.connection.getSnapshot().rooms['room-a']).toMatchObject({
    status: 'joined',
    error: null,
    recovering: false,
  });
  expect(h.store.getSnapshot().transcripts['room-a'].messages.map(x => x.messageId))
    .toContain('missed-during-outage');
  expect(h.connections[1].invoke).toHaveBeenCalledWith('JoinRoom', 'room-a');
  watched.release();
});

test('automatic retries use increasing bounded delays after repeated failures', async () => {
  let starts = 0;
  const h = await connected({
    configureConnection: c => {
      starts += 1;
      if (starts === 2)
        c.start.mockRejectedValueOnce(new Error('temporary network outage'));
    },
  });
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  h.connections[0].lifecycle.close(new Error('connection lost'));
  await h.connection.flush();

  await jest.advanceTimersByTimeAsync(1000);
  await h.connection.flush();
  expect(h.connections).toHaveLength(2);
  expect(h.connection.getSnapshot().state).toBe('failed');

  await jest.advanceTimersByTimeAsync(1999);
  expect(h.connections).toHaveLength(2);
  await jest.advanceTimersByTimeAsync(1);
  await h.connection.flush();
  expect(h.connections).toHaveLength(3);
  expect(h.connection.getSnapshot().state).toBe('connected');
  watched.release();
});

test('foreground recovery pauses in background and resumes with backoff', async () => {
  const h = await connected();
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  h.connection.setForeground(false);
  h.connections[0].lifecycle.close(new Error('connection lost'));
  await h.connection.flush();
  await jest.advanceTimersByTimeAsync(50000);
  expect(h.connections).toHaveLength(1);

  h.connection.setForeground(true);
  await jest.advanceTimersByTimeAsync(999);
  expect(h.connections).toHaveLength(1);
  await jest.advanceTimersByTimeAsync(1);
  await h.connection.flush();
  expect(h.connections).toHaveLength(2);
  expect(h.connection.getSnapshot().state).toBe('connected');
  watched.release();
});

test('automatic room recovery stops when server authorization denies membership', async () => {
  const h = await connected();
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  h.server.override = url =>
    url.endsWith('/firebase-chat-rooms/room-a') ? http(403) : null;
  const c = h.connections[0];
  c.lifecycle.reconnecting();
  c.lifecycle.reconnected();
  await h.connection.flush();

  expect(h.connection.getSnapshot().state).toBe('connected');
  expect(h.connection.getSnapshot().rooms['room-a']).toMatchObject({
    status: 'unavailable',
    error: 'forbidden',
  });
  const joinCount = c.invoke.mock.calls.filter(
    ([method, id]) => method === 'JoinRoom' && id === 'room-a',
  ).length;
  await jest.advanceTimersByTimeAsync(120000);
  expect(c.invoke.mock.calls.filter(
    ([method, id]) => method === 'JoinRoom' && id === 'room-a',
  )).toHaveLength(joinCount);
  watched.release();
});

test('session authorization failure during reconnect clears protected chat and stops retrying', async () => {
  const h = setup({
    configureConnection: c =>
      c.start.mockRejectedValueOnce(new ChatDataError('session_unavailable')),
  });
  await h.signIn();
  h.connection.watchRoom('room-a');
  expect(await h.connection.start()).toEqual({ accepted: false });
  await h.connection.flush();
  expect(h.connection.getSnapshot().state).toBe('disconnected');
  expect(h.connection.getSnapshot().rooms).toEqual({});
  await jest.advanceTimersByTimeAsync(120000);
  expect(h.connections).toHaveLength(1);
});
test('Closed history is never joined and has no send method', async () => {
  const h = await connected();
  h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
  await h.connection.watchRoom('room-a').ready;
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('closed');
  expect(h.connections[0].invoke).not.toHaveBeenCalledWith(
    'JoinRoom',
    'room-a',
  );
  await h.store.loadClosedHistory('room-a');
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
  expect(h.connection.sendMessage).toBeUndefined();
});
test('a Closed room detected on recovery leaves only that subscription', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  await h.connection.watchRoom('room-b').ready;
  h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
  await h.connection.reconcile();
  expect(h.connections[0].invoke).toHaveBeenCalledWith('LeaveRoom', 'room-a');
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('closed');
  expect(h.connection.getSnapshot().rooms['room-b'].status).toBe('joined');
});
test('membership revocation evicts protected room data and does not rejoin it automatically', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  await h.connection.watchRoom('room-b').ready;
  h.server.override = url =>
    url.endsWith('/firebase-chat-rooms/room-a') ? http(403) : null;
  await h.connection.reconcile();
  expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('unavailable');
  const c = h.connections[0];
  const before = c.invoke.mock.calls.filter(
    ([m, id]) => m === 'JoinRoom' && id === 'room-a',
  ).length;
  c.lifecycle.reconnecting();
  c.lifecycle.reconnected();
  await h.connection.flush();
  expect(
    c.invoke.mock.calls.filter(
      ([m, id]) => m === 'JoinRoom' && id === 'room-a',
    ),
  ).toHaveLength(before);
  expect(h.connection.getSnapshot().rooms['room-b'].status).toBe('joined');
});
test('Hub join error is classified by HTTP status, never exception message parsing', async () => {
  const h = await connected();
  const c = h.connections[0];
  c.invoke.mockRejectedValueOnce(new Error('Access denied.'));
  await h.connection.watchRoom('room-a').ready;
  expect(h.connection.getSnapshot().rooms['room-a']).toMatchObject({
    status: 'failed',
    error: 'room_subscription_failed',
  });
});
test('logout during startup stops both initially pending and late-started socket', async () => {
  const pending = deferred(),
    entered = deferred();
  const h = setup({
    configureConnection: c =>
      c.start.mockImplementation(async () => {
        entered.resolve();
        await pending.promise;
        c.state = 'Connected';
      }),
  });
  await h.signIn();
  const start = h.connection.start();
  await entered.promise;
  await h.session.signOut();
  await h.connection.flush();
  pending.resolve();
  expect(await start).toEqual({ accepted: false });
  await h.connection.flush();
  expect(h.connection.getSnapshot().state).toBe('disconnected');
  expect(h.connections[0].stop.mock.calls.length).toBeGreaterThanOrEqual(2);
});
test('logout during reconnect ignores subsequent callbacks and old ReceiveMessage handlers', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  const c = h.connections[0];
  const old = [...c.handlers.get('ReceiveMessage')][0];
  c.lifecycle.reconnecting();
  await h.session.signOut();
  c.lifecycle.reconnected();
  old(messageDto());
  await h.connection.flush();
  expect(h.connection.getSnapshot().state).toBe('disconnected');
  expect(h.store.getSnapshot().transcripts).toEqual({});
  expect(c.handlers.get('ReceiveMessage').size).toBe(0);
});
test('late old-account events cannot update a newly signed-in account', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  const callback = [...h.connections[0].handlers.get('ReceiveMessage')][0];
  await h.signIn('b');
  await h.connection.start();
  const before = h.fetchImpl.mock.calls.length;
  callback(messageDto());
  await h.connection.flush();
  expect(h.fetchImpl).toHaveBeenCalledTimes(before);
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
test('session expiration invalidates socket and rejects its token factory', async () => {
  const h = await connected();
  const factory = h.connections[0].options.accessTokenFactory;
  await jest.advanceTimersByTimeAsync(60001);
  await h.connection.flush();
  expect(h.session.getSnapshot().status).toBe('restoreUnavailable');
  expect(h.connection.getSnapshot().state).toBe('disconnected');
  await expect(factory()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
});
test('connection stop failure is surfaced and blocks replacement until explicit cleanup succeeds', async () => {
  const h = await connected();
  h.connections[0].stop.mockRejectedValueOnce(
    new Error('private stop failure'),
  );
  await h.connection.stop();
  expect(h.connection.getSnapshot().cleanupError).toBe(
    'connection_cleanup_failed',
  );
  expect(await h.connection.start()).toEqual({ accepted: false });
  expect(h.connections).toHaveLength(1);
  await h.connection.retryCleanup();
  expect(h.connection.getSnapshot().cleanupError).toBe(null);
  await h.connection.start();
  expect(h.connections).toHaveLength(2);
});
test('bounded startup timeout fails and late start is stopped', async () => {
  const pending = deferred(),
    entered = deferred();
  const h = setup({
    configureConnection: c =>
      c.start.mockImplementation(() => {
        entered.resolve();
        return pending.promise;
      }),
  });
  await h.signIn();
  const result = h.connection.start();
  await entered.promise;
  await jest.advanceTimersByTimeAsync(1001);
  expect(await result).toEqual({ accepted: false });
  pending.resolve();
  await ticks();
  await h.connection.flush();
  expect(h.connections[0].stop).toHaveBeenCalled();
  expect(h.connection.getSnapshot().state).toBe('failed');
});
test('releasing during a pending join leaves after the join and cannot revive a subscription', async () => {
  const h = await connected();
  const pending = deferred(),
    entered = deferred();
  const c = h.connections[0];
  c.invoke.mockImplementationOnce(async () => {
    entered.resolve();
    await pending.promise;
  });
  const watch = h.connection.watchRoom('room-a');
  await entered.promise;
  watch.release();
  pending.resolve();
  await watch.ready;
  await ticks();
  expect(c.invoke.mock.calls).toEqual([
    ['JoinRoom', 'room-a'],
    ['LeaveRoom', 'room-a'],
  ]);
  expect(h.connection.getSnapshot().rooms).toEqual({});
});
test('send descriptor uses actual method/parameters but does not invoke or claim delivery', () => {
  const value = prepareChatSend(detailDto(), 'Xin chào');
  expect(value).toEqual({
    method: 'SendMessage',
    args: ['room-a', 'Xin chào'],
  });
  expect(value).not.toHaveProperty('messageId');
  expect(() =>
    prepareChatSend(detailDto('room-a', 'Closed'), 'hello'),
  ).toThrow();
});

test('reconciliation retains older history cursor and messages while merging the recent window', async () => {
  const h = await connected();
  h.server.override = url =>
    url.includes('/firebase-chat-messages/room-a')
      ? http(200, {
          messages: [messageDto('middle')],
          nextCursor: 'older-history-position',
          hasMore: true,
        })
      : null;
  await h.store.loadMessages('room-a');
  h.server.override = url =>
    url.includes('/firebase-chat-messages/room-a')
      ? http(200, {
          messages: [messageDto('newer'), messageDto('middle')],
          nextCursor: 'different-recent-position',
          hasMore: true,
        })
      : null;
  await h.connection.watchRoom('room-a').ready;
  expect(h.store.getSnapshot().transcripts['room-a'].nextCursor).toBe(
    'older-history-position',
  );
  expect(
    h.store.getSnapshot().transcripts['room-a'].messages.map(m => m.messageId),
  ).toEqual(['middle', 'newer']);
});
test('timed-out JoinRoom retires the socket so late remote work cannot restore its subscription', async () => {
  const h = await connected();
  const pending = deferred(),
    entered = deferred();
  const c = h.connections[0];
  c.invoke.mockImplementationOnce(() => {
    entered.resolve();
    return pending.promise;
  });
  const watched = h.connection.watchRoom('room-a');
  await entered.promise;
  await jest.advanceTimersByTimeAsync(1001);
  await watched.ready;
  await h.connection.flush();
  expect(h.connection.getSnapshot()).toMatchObject({
    state: 'failed',
    error: 'transport_timeout',
  });
  expect(c.stop).toHaveBeenCalled();
  pending.resolve();
  await ticks();
  expect(h.connection.getSnapshot().rooms['room-a'].status).toBe('pending');
});
test('an event during a pending initial history read is marked for reconciliation, not applied directly', async () => {
  const h = await connected();
  const pending = deferred(),
    entered = deferred();
  h.server.override = url => {
    if (url.includes('/firebase-chat-messages/room-a')) {
      entered.resolve();
      return pending.promise;
    }
  };
  const watched = h.connection.watchRoom('room-a');
  await entered.promise;
  h.connections[0].emit('ReceiveMessage', messageDto('unscoped'));
  await ticks();
  pending.resolve(
    http(200, {
      messages: [messageDto('message-a')],
      nextCursor: null,
      hasMore: false,
    }),
  );
  await watched.ready;
  await h.connection.flush();
  expect(h.connection.getSnapshot().reconciliationPending).toBe(true);
  expect(
    h.store.getSnapshot().transcripts['room-a'].messages.map(m => m.messageId),
  ).toEqual(['message-a']);
  h.server.override = null;
  await h.connection.reconcile();
  expect(h.connection.getSnapshot().reconciliationPending).toBe(false);
});
test('releasing a pending room before connection creation invokes no LeaveRoom', async () => {
  const h = setup();
  await h.signIn();
  const watched = h.connection.watchRoom('room-a');
  watched.release();
  await h.connection.start();
  expect(h.connections[0].invoke).not.toHaveBeenCalled();
  expect(h.connection.getSnapshot().rooms).toEqual({});
});
test('leaving a preview retains authorized transcript and never calls an Unmatch endpoint', async () => {
  const h = await connected();
  const watched = h.connection.watchRoom('room-a');
  await watched.ready;
  watched.release();
  await ticks();
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
  expect(
    h.fetchImpl.mock.calls.every(
      ([, request]) => request.method === 'GET' || request.method === 'POST',
    ),
  ).toBe(true);
  expect(
    h.fetchImpl.mock.calls.some(([url]) =>
      /unmatch|end-chat|reports/.test(url),
    ),
  ).toBe(false);
});

test.each(['room-scoped', 'legacy'])(
  '%s notification remains an authorized REST hint with ID deduplication',
  async mode => {
    const h = await connected();
    await h.connection.watchRoom('room-a').ready;
    await h.connection.watchRoom('room-b').ready;
    const saved = messageDto('server-confirmed', 'User1');
    h.server.messages.set('room-a', [saved]);
    const event = {
      ...saved,
      ...(mode === 'room-scoped' ? { roomId: 'room-a' } : {}),
    };
    h.connections[0].emit('ReceiveMessage', event);
    h.connections[0].emit('ReceiveMessage', event);
    await h.connection.flush();
    expect(
      h.store
        .getSnapshot()
        .transcripts['room-a'].messages.filter(
          message => message.messageId === saved.messageId,
        ),
    ).toHaveLength(1);
    expect(
      h.store
        .getSnapshot()
        .transcripts['room-b'].messages.map(message => message.messageId),
    ).toEqual(['message-b']);
    expect(h.connections).toHaveLength(1);
  },
);
test('room-scoped ReceiveMessage reconciles only its subscribed authorized room', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  await h.connection.watchRoom('room-b').ready;
  const before = h.fetchImpl.mock.calls.length;
  h.connections[0].emit('ReceiveMessage', {
    ...messageDto('new-message'),
    roomId: 'room-a',
  });
  await h.connection.flush();
  const paths = h.fetchImpl.mock.calls.slice(before).map(([url]) => url);
  expect(paths.length).toBeGreaterThan(0);
  expect(paths.every(path => path.includes('/room-a'))).toBe(true);
  expect(paths.some(path => path.includes('/room-b'))).toBe(false);
});
test.each(['foreign-room', null, 'bad/room'])(
  'invalid or unwatched scoped room %p cannot trigger reconciliation',
  async roomId => {
    const h = await connected();
    await h.connection.watchRoom('room-a').ready;
    await h.connection.flush();
    const before = h.fetchImpl.mock.calls.length;
    h.connections[0].emit('ReceiveMessage', {
      ...messageDto('foreign'),
      roomId,
    });
    await h.connection.flush();
    expect(h.fetchImpl).toHaveBeenCalledTimes(before);
    expect(
      h.store
        .getSnapshot()
        .transcripts['room-a'].messages.map(message => message.messageId),
    ).toEqual(['message-a']);
  },
);
test('authoritative sender echo before REST acknowledgement merges once and never sends via Hub', async () => {
  const h = await connected({ enableSending: true });
  await h.connection.watchRoom('room-a').ready;
  const saved = { ...messageDto('echo', 'User1'), content: 'Hello' };
  let messageKey;
  h.server.override = (url, request) => {
    if (!url.endsWith('/firebase-chat-messages') || request.method !== 'POST')
      return undefined;
    const body = JSON.parse(request.body);
    messageKey = body.idempotencyKey;
    const message = { ...saved, messageId: body.idempotencyKey };
    h.server.messages.set('room-a', [message]);
    h.connections[0].emit('ReceiveMessage', { ...message, roomId: 'room-a' });
    return http(200, message);
  };
  expect((await h.store.sendMessage('room-a', 'Hello')).outcome).toBe(
    'confirmed',
  );
  await h.connection.flush();
  expect(
    h.store
      .getSnapshot()
      .transcripts['room-a'].messages.filter(
        message => message.messageId === messageKey,
      ),
  ).toHaveLength(1);
  expect(
    h.connections[0].invoke.mock.calls.some(
      ([method]) => method === 'SendMessage',
    ),
  ).toBe(false);
});
test('scoped notification after logout is ignored and reconnect only recovers the bounded recent history window', async () => {
  const h = await connected();
  await h.connection.watchRoom('room-a').ready;
  const handler = [...h.connections[0].handlers.get('ReceiveMessage')][0];
  h.connections[0].lifecycle.reconnecting();
  h.server.messages.set('room-a', [messageDto('recovered')]);
  await h.connections[0].lifecycle.reconnected();
  await h.connection.flush();
  expect(h.connection.getSnapshot().rooms['room-a'].historyGapPossible).toBe(
    true,
  );
  expect(
    h.store
      .getSnapshot()
      .transcripts['room-a'].messages.some(
        message => message.messageId === 'recovered',
      ),
  ).toBe(true);
  await h.session.signOut();
  const before = h.fetchImpl.mock.calls.length;
  handler({ ...messageDto('stale'), roomId: 'room-a' });
  await ticks();
  expect(h.fetchImpl).toHaveBeenCalledTimes(before);
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
