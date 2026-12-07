import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred } from './fixtures';
import { parseChatMessage } from '../chatApi';
const owners = [];
const id = 'a'.repeat(64);
async function setup(
  io = {
    clear: jest.fn(),
    release: jest.fn(),
    transfer: jest.fn(async ({ upload, onProgress }) => {
      onProgress?.(0.5);
      return upload
        ? { status: 200, text: JSON.stringify({ messageId: id }) }
        : { status: 200, uri: 'file:///private/ezone-share-fixture.bin' };
    }),
  },
) {
  const h = integrationHarness({ sharingIO: io, enableMessageMutations: true });
  owners.push(h);
  await h.signIn();
  return h;
}
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test('sharing defaults off; private sharing paths never permit arbitrary URL or path traversal', async () => {
  const off = integrationHarness();
  owners.push(off);
  expect(off.store.sharingRequest).toBeUndefined();
  const h = await setup();
  const before = h.fetchImpl.mock.calls.length;
  await expect(
    h.store.sharingRequest('room-a', '../../other', {}),
  ).rejects.toMatchObject({ code: 'invalid_request' });
  expect(h.fetchImpl.mock.calls.length).toBe(before);
});
test('upload intents distinguish disabled service, closed room, media limit and Firestore quota', async () => {
  const intent = { kind: 'Image', mime: 'image/png', bytes: 256, operationId: 'fixture-operation' };
  const h = await setup();
  for (const code of ['sharing_disabled', 'sharing_not_active', 'sharing_quota', 'firestore_quota']) {
    h.server.override = url => url.endsWith('/sharing/uploads')
      ? http(code === 'firestore_quota' ? 503 : 409, { code }) : undefined;
    await expect(h.store.sharingRequest('room-a', 'uploads', intent)).rejects.toMatchObject({ code });
  }
});
test('native transfer quota pauses subsequent request and native transfer dispatch', async () => {
  const io = {
    clear: jest.fn(), release: jest.fn(),
    transfer: jest.fn(async () => ({
      status: 503, text: '{"code":"firestore_quota","retryAfterSeconds":120}',
    })),
  };
  const h = await setup(io);
  await expect(h.store.sharingTransfer('room-a', id, { upload: false })).rejects.toMatchObject({ code: 'firestore_quota' });
  const before = h.fetchImpl.mock.calls.length;
  await expect(h.store.sharingRequest('room-a', id)).rejects.toMatchObject({ code: 'firestore_quota' });
  await expect(h.store.sharingTransfer('room-a', id, { upload: false })).rejects.toMatchObject({ code: 'firestore_quota' });
  expect(h.fetchImpl).toHaveBeenCalledTimes(before);
  expect(io.transfer).toHaveBeenCalledTimes(1);
});
test('intent projection discards arbitrary URLs and server payload exposes only necessary allowed fields', async () => {
  const h = await setup();
  h.server.override = (url, req) =>
    url.endsWith('/sharing/uploads')
      ? http(200, {
          uploadId: id,
          expiresAt: '2026-11-28T10:00:00Z',
          publicUrl: 'https://never.invalid',
          Owner: 'private',
        })
      : undefined;
  const r = await h.store.sharingRequest('room-a', 'uploads', {
    kind: 'Image',
    mime: 'image/png',
    bytes: 256,
    operationId: 'fixture-operation',
    url: 'https://never.invalid',
    owner: 'other',
  });
  expect(r.value).toEqual({ uploadId: id, expiresAt: '2026-11-28T10:00:00Z' });
  const body = JSON.parse(
    h.fetchImpl.mock.calls.find(([url]) => url.endsWith('/sharing/uploads'))[1]
      .body,
  );
  expect(body).toEqual({
    kind: 'Image',
    mime: 'image/png',
    bytes: 256,
    operationId: 'fixture-operation',
  });
});
test('ambiguous sharing can check the same operation without issuing another write', async () => {
  const h = await setup();
  const route = '/sharing/operations/media-operation';
  h.server.override = url => url.endsWith(route)
    ? http(200, { status: 'Committed', messageId: id, Owner: 'private', publicUrl: 'https://never.invalid' })
    : undefined;
  const result = await h.store.sharingRequest('room-a', 'operations/media-operation');
  expect(result.value).toEqual({ status: 'Committed', messageId: id });
  expect(h.fetchImpl.mock.calls.filter(([url]) => url.endsWith(route))).toEqual([
    [expect.stringContaining(route), expect.objectContaining({ method: 'GET' })],
  ]);
});
test('binary transfer uses only the session-owned token, reports progress and returns no public download URL', async () => {
  const h = await setup();
  const progress = jest.fn();
  const sent = await h.store.sharingTransfer('room-a', id, {
    upload: true,
    uri: 'file:///private/ezone-share-selected.bin',
    onProgress: progress,
  });
  expect(sent).toEqual({ accepted: true, value: { messageId: id } });
  expect(progress).toHaveBeenCalledWith(0.5);
  const downloaded = await h.store.sharingTransfer('room-a', id, {
    upload: false,
  });
  expect(downloaded.value.uri).toMatch(/^file:/);
  expect(h.sharingIO.transfer).toHaveBeenCalledWith(
    expect.objectContaining({
      token: expect.stringMatching(/^fixture-/),
      url:
        'http://127.0.0.1:5999/api/firebase-chat-rooms/room-a/sharing/' +
        id +
        '/content',
    }),
  );
  expect(JSON.stringify(h.store.getSnapshot())).not.toContain('fixture-token');
});

test('concurrent authorized location reads receive the same complete projection', async () => {
  const h = await setup();
  const pending = deferred();
  const endpoint = '/sharing/' + id;
  h.server.override = url =>
    url.endsWith(endpoint) ? pending.promise : undefined;
  const a = h.store.sharingRequest('room-a', id);
  const b = h.store.sharingRequest('room-a', id);
  pending.resolve(
    http(200, {
      messageId: id,
      kind: 'Location',
      active: true,
      latitude: 10,
      longitude: 106,
      accuracy: 20,
      version: 1,
      expiresAt: '2030-01-01T00:00:00Z',
    }),
  );
  const [first, second] = await Promise.all([a, b]);
  expect(first).toMatchObject({
    accepted: true,
    value: { latitude: 10, longitude: 106 },
  });
  expect(second).toEqual(first);
  expect(
    h.fetchImpl.mock.calls.filter(([url]) => url.endsWith(endpoint)),
  ).toHaveLength(1);
});
test('late transfer after logout cannot restore cached data or another account scope', async () => {
  const pending = deferred();
  const io = {
    clear: jest.fn(),
    transfer: jest.fn(() => pending.promise),
    release: jest.fn(),
  };
  const h = await setup(io);
  const work = h.store.sharingTransfer('room-a', id, {
    upload: true,
    uri: 'file:///private/file',
  });
  await ticks();
  await h.session.signOut();
  await h.signIn('b');
  pending.resolve({ status: 200, text: JSON.stringify({ messageId: id }) });
  expect((await work).accepted).toBe(false);
  expect(io.clear).toHaveBeenCalled();
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
test('restriction and capability rejection cannot erase ordinary authorized Chat history', async () => {
  const h = await setup();
  await h.store.loadMessages('room-a');
  h.server.override = url =>
    url.endsWith('/sharing/location') ? http(403) : undefined;
  await expect(
    h.store.sharingRequest('room-a', 'location', {
      latitude: 10,
      longitude: 106,
      accuracy: 10,
      minutes: 0,
      operationId: 'fixture-operation',
    }),
  ).rejects.toMatchObject({ code: 'forbidden' });
  expect(h.store.getSnapshot().transcripts['room-a'].messages).toHaveLength(1);
});
test('location details scrub inactive coordinates; normal typed messages never import coordinates or objects', async () => {
  const h = await setup();
  h.server.override = url =>
    url.endsWith('/sharing/' + id)
      ? http(200, {
          messageId: id,
          kind: 'LiveLocation',
          version: 2,
          active: false,
          expiresAt: '2026-11-28T10:00:00Z',
          latitude: 10,
          longitude: 106,
          accuracy: 10,
          uid: 'private',
          objectPath: 'secret',
        })
      : undefined;
  const r = await h.store.sharingRequest('room-a', id, undefined);
  expect(r.value).toMatchObject({
    active: false,
    latitude: null,
    longitude: null,
    accuracy: null,
  });
  expect(JSON.stringify(r)).not.toContain('private');
  const message = parseChatMessage({
    messageId: id,
    kind: 'Image',
    senderRole: 'User1',
    content: '',
    createdAt: '2026-11-28T00:00:00Z',
    version: 0,
    recalled: false,
    latitude: 10,
    objectPath: 'secret',
    url: 'https://never.invalid',
  });
  expect(message.kind).toBe('Image');
  expect(message).not.toHaveProperty('url');
  expect(message).not.toHaveProperty('latitude');
});
test('room-scoped sharing notification reads one authorized message, deduplicates versions and ignores foreign/logout callbacks', async () => {
  const h = await setup();
  await h.store.loadRoom('room-a');
  await h.store.loadMessages('room-a');
  const watch = h.connection.watchRoom('room-a');
  await h.connection.start();
  await watch.ready;
  const c = h.connections[0];
  const before = h.fetchImpl.mock.calls.length;
  c.emit('SharingChanged', {
    roomId: 'foreign-room',
    messageId: id,
    version: 0,
  });
  await ticks();
  expect(h.fetchImpl.mock.calls.length).toBe(before);
  const sharedMessage = {
    messageId: id,
    kind: 'Image',
    senderRole: 'User2',
    content: '',
    createdAt: '2026-11-28T00:00:00Z',
    version: 0,
  };
  h.server.override = url => url.endsWith(`/firebase-chat-messages/room-a/${id}`)
    ? http(200, sharedMessage) : undefined;
  const pagesBefore = h.fetchImpl.mock.calls.filter(([url]) =>
    url.includes('/firebase-chat-messages/room-a?')).length;
  c.emit('SharingChanged', {
    roomId: 'room-a',
    messageId: id,
    version: 0,
    url: 'https://never.invalid',
  });
  c.emit('SharingChanged', { roomId: 'room-a', messageId: id, version: 0 });
  for (let i = 0; i < 4; i++) await ticks();
  expect(
    h.store
      .getSnapshot()
      .transcripts['room-a'].messages.filter(x => x.messageId === id),
  ).toHaveLength(1);
  expect(h.fetchImpl.mock.calls.filter(([url]) =>
    url.includes('/firebase-chat-messages/room-a?')).length).toBe(pagesBefore);
  expect(h.fetchImpl.mock.calls.filter(([url]) =>
    url.endsWith(`/firebase-chat-messages/room-a/${id}`))).toHaveLength(1);
  watch.release();
  await h.session.signOut();
  c.emit('SharingChanged', { roomId: 'room-a', messageId: id, version: 5 });
  await ticks();
  expect(h.store.getSnapshot().transcripts).toEqual({});
});
