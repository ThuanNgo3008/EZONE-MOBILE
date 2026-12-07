import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred } from './fixtures';
import { parseChatMessage } from '../chatApi';
const owners = [];
const dto = (overrides = {}) => ({
  messageId: 'message-a',
  senderRole: 'User1',
  content: 'Original text',
  createdAt: '2026-11-28T00:00:00Z',
  version: 0,
  recalled: false,
  ...overrides,
});
async function setup() {
  const h = integrationHarness({ enableMessageMutations: true });
  owners.push(h);
  await h.signIn();
  let value = dto();
  const writes = [];
  h.server.override = (url, request) => {
    if (url.includes('/firebase-chat-messages/room-a/message-a')) {
      if (request.method === 'GET') return http(200, { ...value });
      writes.push(JSON.parse(request.body));
      const body = writes.at(-1);
      if (body.expectedVersion !== value.version)
        return http(409, { code: 'message_version_conflict' });
      value = {
        ...value,
        version: value.version + 1,
        ...(url.endsWith('/recall')
          ? { content: '', recalled: true, recalledAt: '2026-11-28T00:01:00Z' }
          : { content: body.content, editedAt: '2026-11-28T00:01:00Z' }),
      };
      return http(200, { ...value });
    }
    if (url.includes('/firebase-chat-messages/room-a?'))
      return http(200, {
        messages: [{ ...value }],
        nextCursor: null,
        hasMore: false,
      });
  };
  await h.store.loadMessages('room-a');
  return {
    h,
    writes,
    get: () => value,
    set: v => {
      value = v;
    },
  };
}
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test('edit and recall use the private session port; only confirmed DTOs change text and drafts stay intact', async () => {
  const { h, writes } = await setup();
  h.store.setDraft('room-a', 'Unsent draft');
  expect(
    await h.store.mutateMessage(
      'room-a',
      'message-a',
      'edit',
      'Corrected text',
      0,
    ),
  ).toEqual({ accepted: true });
  let m = h.store.getSnapshot().transcripts['room-a'].messages[0];
  expect(m.content).toBe('Corrected text');
  expect(m.version).toBe(1);
  expect(m.editedAt).toBeTruthy();
  expect(
    await h.store.mutateMessage('room-a', 'message-a', 'recall', null, 1),
  ).toEqual({ accepted: true });
  m = h.store.getSnapshot().transcripts['room-a'].messages[0];
  expect(m.content).toBe('');
  expect(m.recalled).toBe(true);
  expect(m.version).toBe(2);
  expect(h.store.getSnapshot().drafts['room-a']).toBe('Unsent draft');
  expect(writes).toHaveLength(2);
  expect(writes[0].operationId).not.toBe(writes[1].operationId);
  expect(writes[0]).toEqual({
    expectedVersion: 0,
    operationId: expect.any(String),
    content: 'Corrected text',
  });
});
test('stale REST pages and confirmations cannot restore recalled text or roll back a newer edit', async () => {
  const { h } = await setup();
  await h.store.mutateMessage('room-a', 'message-a', 'recall', null, 0);
  h.server.override = url =>
    url.includes('/firebase-chat-messages/room-a?')
      ? http(200, { messages: [dto()], nextCursor: null, hasMore: false })
      : undefined;
  await h.store.reconcileMessages('room-a');
  await h.store.loadMessages('room-a');
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
  expect(h.store.getSnapshot().transcripts['room-a'].messages[0]).toMatchObject(
    { version: 1, recalled: true, content: '' },
  );
});
test('ambiguous writes are not retried automatically and reconcile through an authorized read', async () => {
  const { h } = await setup();
  let posts = 0;
  h.server.override = (url, req) => {
    if (url.includes('/room-a/message-a')) {
      if (req.method === 'POST') {
        posts++;
        throw new Error('lost response');
      }
      return http(200, dto({ version: 1, content: 'Committed edit' }));
    }
  };
  await expect(
    h.store.mutateMessage('room-a', 'message-a', 'edit', 'Committed edit', 0),
  ).rejects.toMatchObject({ code: 'message_mutation_uncertain' });
  expect(posts).toBe(1);
  expect(h.store.getSnapshot().transcripts['room-a'].messages[0].content).toBe(
    'Committed edit',
  );
});
test('stale version, partner ownership, Closed room and production default cannot dispatch mutation', async () => {
  const { h, writes } = await setup();
  expect(
    await h.store.mutateMessage('room-a', 'message-a', 'edit', 'Stale', 9),
  ).toEqual({ accepted: false });
  h.server.rooms.set('room-a', {
    ...h.server.rooms.get('room-a'),
    myRole: 'User2',
  });
  await h.store.loadRoom('room-a');
  expect(
    await h.store.mutateMessage('room-a', 'message-a', 'recall', null, 0),
  ).toEqual({ accepted: false });
  h.server.rooms.set('room-a', {
    ...h.server.rooms.get('room-a'),
    myRole: 'User1',
    status: 'Closed',
  });
  await h.store.loadRoom('room-a');
  expect(
    await h.store.mutateMessage('room-a', 'message-a', 'recall', null, 0),
  ).toEqual({ accepted: false });
  expect(writes).toHaveLength(0);
  const off = integrationHarness();
  owners.push(off);
  expect(off.store.mutateMessage).toBeUndefined();
});
test('late mutation cannot restore previous-account text or dispatch recovery under a new account', async () => {
  const { h } = await setup();
  const pending = deferred();
  h.server.override = (url, req) =>
    url.endsWith('/edit') && req.method === 'POST'
      ? pending.promise
      : undefined;
  const work = h.store.mutateMessage(
    'room-a',
    'message-a',
    'edit',
    'Old account',
    0,
  );
  await ticks();
  await h.session.signOut();
  await h.signIn('b');
  const before = h.fetchImpl.mock.calls.length;
  pending.resolve(http(200, dto({ version: 1, content: 'Old account' })));
  expect(await work).toEqual({ accepted: false });
  expect(h.fetchImpl.mock.calls.length).toBe(before);
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
test('room-scoped SignalR hint refreshes exact loaded message; foreign/stale/logout hints are ignored', async () => {
  const { h, set } = await setup();
  const watch = h.connection.watchRoom('room-a');
  await h.connection.start();
  await watch.ready;
  const c = h.connections[0];
  set(
    dto({
      version: 2,
      recalled: true,
      content: 'MUST NOT BE EXPOSED',
      recalledAt: '2026-11-28T00:01:00Z',
    }),
  );
  const before = h.fetchImpl.mock.calls.length;
  c.emit('MessageChanged', {
    roomId: 'other-room',
    messageId: 'message-a',
    version: 99,
  });
  await ticks();
  expect(h.fetchImpl.mock.calls.length).toBe(before);
  c.emit('MessageChanged', {
    roomId: 'room-a',
    messageId: 'message-a',
    version: 2,
    content: 'NEVER TRUST EVENT',
  });
  await ticks();
  expect(h.store.getSnapshot().transcripts['room-a'].messages[0]).toMatchObject(
    { version: 2, recalled: true, content: '' },
  );
  const after = h.fetchImpl.mock.calls.length;
  c.emit('MessageChanged', {
    roomId: 'room-a',
    messageId: 'message-a',
    version: 1,
  });
  await ticks();
  expect(h.fetchImpl.mock.calls.length).toBe(after);
  watch.release();
  await h.session.signOut();
  c.emit('MessageChanged', {
    roomId: 'room-a',
    messageId: 'message-a',
    version: 3,
  });
  await ticks();
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
test('reconnect refreshes loaded old history beyond the latest page while rooms stay independent', async () => {
  const { h } = await setup();
  await h.store.loadMessages('room-b');
  let changed = false;
  h.server.override = (url, req) => {
    if (req.method === 'GET' && url.includes('/room-a/message-a'))
      return http(
        200,
        dto({
          version: changed ? 1 : 0,
          recalled: changed,
          content: changed ? '' : 'Original text',
        }),
      );
    if (url.includes('/firebase-chat-messages/room-a?'))
      return http(200, {
        messages: [dto({ messageId: 'newest-message' })],
        nextCursor: null,
        hasMore: false,
      });
    if (req.method === 'GET' && url.includes('/room-a/newest-message'))
      return http(200, dto({ messageId: 'newest-message' }));
  };
  const watch = h.connection.watchRoom('room-a');
  await h.connection.start();
  await watch.ready;
  changed = true;
  const c = h.connections[0];
  c.lifecycle.reconnecting();
  c.lifecycle.reconnected();
  await h.connection.flush();
  const snapshot = h.store.getSnapshot();
  expect(
    snapshot.transcripts['room-a'].messages.find(
      x => x.messageId === 'message-a',
    ),
  ).toMatchObject({ recalled: true, content: '', version: 1 });
  expect(snapshot.transcripts['room-b'].messages[0].messageId).toBe(
    'message-b',
  );
  watch.release();
});
test('room recovery does not refetch message documents already reconciled in the latest page', async () => {
  const { h } = await setup();
  const watch = h.connection.watchRoom('room-a');
  await h.connection.start();
  await watch.ready;
  const duplicateMessageReads = h.fetchImpl.mock.calls.filter(([url, request]) =>
    request.method === 'GET' &&
    url.includes('/firebase-chat-messages/room-a/message-a'),
  );
  expect(duplicateMessageReads).toHaveLength(0);
  expect(h.store.getSnapshot().transcripts['room-a'].messages.map(x => x.messageId))
    .toContain('message-a');
  watch.release();
});
test('message projection scrubs recalled content and private internal metadata, rejecting invalid revisions', () => {
  expect(
    parseChatMessage(
      dto({
        recalled: true,
        content: 'secret original',
        OriginalContent: 'never expose',
        senderId: 'uid',
        LastOperationId: 'internal',
      }),
    ),
  ).toEqual({
    messageId: 'message-a',
    senderRole: 'User1',
    content: '',
    createdAt: '2026-11-28T00:00:00Z',
    version: 0,
    recalled: true,
    editedAt: undefined,
    recalledAt: undefined,
  });
  expect(() => parseChatMessage(dto({ version: -1 }))).toThrow();
});
