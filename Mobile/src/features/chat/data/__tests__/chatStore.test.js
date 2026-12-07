import { createChatApi } from '../chatApi';
import { createChatStore } from '../chatStore';
import { deferred, detailDto, messageDto, ok, roomDto } from './fixtures';

const active = accountKey => ({ status: 'authenticated', accountKey });
function setup() {
  const request = jest.fn();
  const api = createChatApi({ authorizedRequest: request });
  const store = createChatStore({ api });
  store.setSession(active('account-a'));
  return { request, store };
}
const list = (rooms, nextCursor = null) => ok({ rooms, nextCursor });
const tick = () => Promise.resolve();

test('quota failure keeps the cached inbox and its cursor', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(list([roomDto('room-a')], 'next'));
  await store.loadRooms();
  request.mockResolvedValueOnce({ status: 503, body: { code: 'firestore_quota' } });
  await expect(store.refreshInbox()).rejects.toMatchObject({ code: 'firestore_quota' });
  expect(store.getSnapshot().list).toMatchObject({
    loaded: true, nextCursor: 'next', error: 'firestore_quota', rooms: [{ roomId: 'room-a' }],
  });
});

test('only a positive read receipt is reused for the same room and account', async () => {
  const markRead = jest.fn()
    .mockResolvedValueOnce(ok({ markedRead: false }))
    .mockResolvedValue(ok({ markedRead: true }));
  const store = createChatStore({
    api: createChatApi({ authorizedRequest: jest.fn(), authorizedReadReceiptRequest: markRead }),
  });
  store.setSession(active('account-a'));
  await store.markRead('room-a', 'latest');
  await store.markRead('room-a', 'latest');
  await store.markRead('room-a', 'latest');
  expect(markRead).toHaveBeenCalledTimes(2);
  store.setSession(active('account-b'));
  await store.markRead('room-a', 'latest');
  expect(markRead).toHaveBeenCalledTimes(3);
});

test('a confirmed read receipt clears only that conversation unread badge', async () => {
  const request = jest.fn().mockResolvedValueOnce(list([
    { ...roomDto('room-a'), unreadCount: 3 },
    { ...roomDto('room-b'), unreadCount: 5 },
  ]));
  const markRead = jest.fn()
    .mockResolvedValueOnce(ok({ markedRead: false }))
    .mockResolvedValueOnce(ok({ markedRead: true }));
  const store = createChatStore({
    api: createChatApi({ authorizedRequest: request, authorizedReadReceiptRequest: markRead }),
  });
  store.setSession(active('account-a'));
  await store.loadRooms();

  await store.markRead('room-a', 'newest');
  expect(store.getSnapshot().list.rooms.map(room => room.unreadCount)).toEqual([3, 5]);
  await store.markRead('room-a', 'newest');
  expect(store.getSnapshot().list.rooms.map(room => room.unreadCount)).toEqual([0, 5]);
  await store.markRead('room-a', 'newest');
  expect(markRead).toHaveBeenCalledTimes(2);
  expect(store.getSnapshot().list.rooms.map(room => room.unreadCount)).toEqual([0, 5]);
});

test('avatar refresh revalidates only cached mutually revealed rooms in sequence', async () => {
  const photos = { 'room-a': 'old-a', 'room-b': 'old-b', 'room-c': 'anonymous' };
  const reveal = jest.fn(async roomId => ({
    status: roomId === 'room-c' ? 'Anonymous' : 'Revealed',
    partnerProfile: roomId === 'room-c' ? null : { displayName: 'Partner', profilePhoto: photos[roomId] },
  }));
  const api = {
    listRooms: jest.fn(async () => ({
      rooms: [
        { ...roomDto('room-a'), unreadCount: 2, revealAvailable: true },
        { ...roomDto('room-b'), revealAvailable: true },
        { ...roomDto('room-c'), revealAvailable: false },
      ],
      nextCursor: null,
    })),
    reveal,
  };
  const store = createChatStore({ api, enableReveal: true });
  store.setSession(active('account-a'));
  await store.loadRooms();
  store.setPrivateLabel('room-a', 'Private label');
  await store.loadReveal('room-a');
  await store.loadReveal('room-b');
  await store.loadReveal('room-c');

  photos['room-a'] = 'new-a';
  photos['room-b'] = 'new-b';
  const receipt = await store.refreshRevealedProfiles();

  expect(receipt).toEqual({ accepted: true, refreshed: 2 });
  expect(reveal.mock.calls.map(([id]) => id)).toEqual([
    'room-a', 'room-b', 'room-c', 'room-a', 'room-b',
  ]);
  expect(store.getSnapshot().reveals['room-a'].value.partnerProfile.profilePhoto).toBe('new-a');
  expect(store.getSnapshot().reveals['room-b'].value.partnerProfile.profilePhoto).toBe('new-b');
  expect(store.getSnapshot().reveals['room-c'].value.partnerProfile).toBeNull();
  expect(store.getSnapshot().list.rooms[0].unreadCount).toBe(2);
  expect(store.getSnapshot().privateLabelsByRoomId['room-a']).toBe('Private label');
});

test('a recreated chat store loads the current authorized avatar after app restart', async () => {
  let currentPhoto = 'old-photo';
  const api = {
    listRooms: jest.fn(async () => ({
      rooms: [{ ...roomDto('room-a'), revealAvailable: true }], nextCursor: null,
    })),
    reveal: jest.fn(async () => ({
      status: 'Revealed',
      partnerProfile: { displayName: 'Partner', profilePhoto: currentPhoto },
    })),
  };
  const first = createChatStore({ api, enableReveal: true });
  first.setSession(active('account-a'));
  await first.loadRooms();
  await first.loadReveal('room-a');
  expect(first.getSnapshot().reveals['room-a'].value.partnerProfile.profilePhoto).toBe('old-photo');
  first.dispose();

  currentPhoto = 'persisted-current-photo';
  const afterRestart = createChatStore({ api, enableReveal: true });
  afterRestart.setSession(active('account-a'));
  await afterRestart.loadRooms();
  await afterRestart.loadReveal('room-a');
  expect(afterRestart.getSnapshot().reveals['room-a'].value.partnerProfile.profilePhoto)
    .toBe('persisted-current-photo');
});

test('earlier history keeps its cursor and cached text through failure and a concurrent refresh', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(ok(detailDto())).mockResolvedValueOnce(ok({
    messages: [messageDto('newest')], nextCursor: 'cursor', hasMore: true,
  }));
  await store.loadMessages('room-a');
  const failure = deferred();
  request.mockResolvedValueOnce(ok(detailDto())).mockReturnValueOnce(failure.promise);
  const older = store.loadMessages('room-a', { older: true });
  const refresh = store.reconcileMessages('room-a');
  expect(refresh).toBe(older);
  failure.resolve({ status: 503 });
  await expect(older).rejects.toMatchObject({ code: 'service_unavailable' });
  expect(store.getSnapshot().transcripts['room-a']).toMatchObject({
    messages: [messageDto('newest')], olderError: 'service_unavailable', nextCursor: 'cursor', error: null,
  });
  request.mockResolvedValueOnce(ok(detailDto())).mockResolvedValueOnce(ok({
    messages: [messageDto('earlier', 'User2', '2026-10-01T00:00:00Z')], nextCursor: null, hasMore: false,
  }));
  await store.loadMessages('room-a', { older: true });
  expect(store.getSnapshot().transcripts['room-a']).toMatchObject({ olderError: null, nextCursor: null });
  expect(store.getSnapshot().transcripts['room-a'].messages.map(message => message.messageId)).toEqual(['earlier', 'newest']);
});

test('multiple independent same-animal rooms, Active/Closed filters and labels', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(
    list([roomDto('room-a'), roomDto('room-b'), roomDto('room-c', 'Closed')]),
  );
  store.setPrivateLabel('room-a', 'Music buddy');
  store.setPrivateLabel('room-b', 'Bạn mê game');
  await store.loadRooms();
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual([
    'room-a',
    'room-b',
    'room-c',
  ]);
  store.setFilter('Active');
  expect(store.getSnapshot().list.rooms).toHaveLength(2);
  store.setFilter('Closed');
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual(['room-c']);
  expect(store.getSnapshot().privateLabelsByRoomId).toEqual({
    'room-a': 'Music buddy',
    'room-b': 'Bạn mê game',
  });
  expect(request).toHaveBeenCalledTimes(1); // no invented status query or automatic fetch
});
test('empty list and null cursor stop pagination without I/O', async () => {
  const { store, request } = setup();
  request.mockResolvedValue(list([]));
  await store.loadRooms();
  await store.loadNextRooms();
  expect(store.getSnapshot().list).toMatchObject({
    rooms: [],
    nextCursor: null,
    loaded: true,
  });
  expect(request).toHaveBeenCalledTimes(1);
});
test('pagination single-flight, stable dedup, labels, cursor and explicit retry', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(
    list([roomDto('room-a'), roomDto('room-b')], 'opaque1'),
  );
  await store.loadRooms();
  store.setPrivateLabel('room-b', 'Private label');
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const first = store.loadNextRooms();
  const duplicate = store.loadNextRooms();
  expect(first).toBe(duplicate);
  await tick();
  pending.reject(new Error('offline'));
  await expect(first).rejects.toMatchObject({ code: 'network_unavailable' });
  expect(store.getSnapshot().list).toMatchObject({
    rooms: [roomDto('room-a'), roomDto('room-b')],
    nextCursor: 'opaque1',
    loading: false,
    error: 'network_unavailable',
  });
  request.mockResolvedValueOnce(
    list([roomDto('room-b', 'Closed'), roomDto('room-c')], null),
  );
  await store.loadNextRooms();
  await store.loadNextRooms();
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual([
    'room-a',
    'room-b',
    'room-c',
  ]);
  expect(store.getSnapshot().list.rooms[1].status).toBe('Closed');
  expect(store.getSnapshot().privateLabelsByRoomId['room-b']).toBe(
    'Private label',
  );
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2][0].path).toContain('cursor=opaque1');
});
test.each(['logout', 'switch', 'invalidate', 'dispose'])(
  'pending account data cannot return after %s',
  async operation => {
    const { store, request } = setup();
    const pending = deferred();
    request.mockReturnValueOnce(pending.promise);
    store.setPrivateLabel('room-a', 'Account A only');
    const old = store.loadRooms();
    await tick();
    if (operation === 'logout') store.setSession({ status: 'signedOut' });
    if (operation === 'switch') store.setSession(active('account-b'));
    if (operation === 'invalidate') store.invalidateAccount();
    if (operation === 'dispose') store.dispose();
    expect(request.mock.calls[0][0].signal.aborted).toBe(true);
    pending.resolve(list([roomDto()]));
    expect(await old).toEqual({ accepted: false });
    expect(store.getSnapshot().list.rooms).toEqual([]);
    expect(store.getSnapshot().privateLabelsByRoomId).toEqual({});
  },
);
test('old account rejection cannot erase a new account result', async () => {
  const { store, request } = setup();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const old = store.loadRooms();
  await tick();
  store.setSession(active('account-b'));
  request.mockResolvedValueOnce(list([roomDto('room-b')]));
  await store.loadRooms();
  pending.resolve({ status: 401, body: null });
  expect(await old).toEqual({ accepted: false });
  expect(store.getSnapshot().list.rooms[0].roomId).toBe('room-b');
});
test('filter change discards pending page even when transport ignores abort', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(list([roomDto()], 'opaque'));
  await store.loadRooms();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const old = store.loadNextRooms();
  await tick();
  store.setFilter('Closed');
  pending.resolve(list([roomDto('stale', 'Closed')]));
  expect(await old).toEqual({ accepted: false });
  expect(store.getSnapshot().list.rooms).toEqual([]);
  expect(store.getSnapshot().list.nextCursor).toBe('opaque');
});
test('superseded initial list cannot replace newer data', async () => {
  const { store, request } = setup();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const old = store.loadRooms();
  await tick();
  request.mockResolvedValueOnce(list([roomDto('new')]));
  await store.loadRooms();
  pending.resolve(list([roomDto('old')]));
  await old;
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual(['new']);
});
test('verified match appears immediately without replacing loaded rooms or their cursor', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(list([roomDto('existing')], 'opaque'));
  await store.loadRooms();
  store.setPrivateLabel('existing', 'Private label');
  store.includeMatchedRoom('not-verified');
  request.mockResolvedValueOnce(ok(detailDto('matched')));
  await store.loadRoom('matched');
  store.includeMatchedRoom('matched');
  store.includeMatchedRoom('matched');

  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual([
    'matched',
    'existing',
  ]);
  expect(store.getSnapshot().list.nextCursor).toBe('opaque');
  expect(store.getSnapshot().privateLabelsByRoomId.existing).toBe('Private label');
  expect(request).toHaveBeenCalledTimes(2);
});
test.each([false, true])(
  'stale list refresh does not lose a matched room or restore it after a switch (%s)',
  async switched => {
    const { store, request } = setup();
    const pending = deferred();
    request.mockReturnValueOnce(pending.promise);
    const load = store.loadRooms();
    await tick();
    request.mockResolvedValueOnce(ok(detailDto('matched')));
    await store.loadRoom('matched');
    store.includeMatchedRoom('matched');
    if (switched) store.setSession(active('account-b'));
    pending.resolve(list([roomDto('existing')]));
    await load;

    expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual(
      switched ? [] : ['matched', 'existing'],
    );
  },
);
test.each([401, 403])(
  'listing HTTP %s clears account cache and blocks reads until owner revalidates',
  async status => {
    const { store, request } = setup();
    request.mockResolvedValueOnce(list([roomDto()]));
    await store.loadRooms();
    request.mockResolvedValueOnce({ status, body: null });
    await expect(store.loadRooms()).rejects.toMatchObject({
      code: status === 401 ? 'unauthorized' : 'forbidden',
    });
    expect(store.getSnapshot().list.rooms).toEqual([]);
    await expect(store.loadRooms()).rejects.toMatchObject({
      code: 'session_unavailable',
    });
  },
);
test.each([403, 404])(
  'room HTTP %s evicts only that room, preserving unrelated rooms',
  async status => {
    const { store, request } = setup();
    request.mockResolvedValueOnce(list([roomDto('room-a'), roomDto('room-b')]));
    await store.loadRooms();
    request.mockResolvedValueOnce({ status, body: null });
    await expect(store.loadMessages('room-a')).rejects.toMatchObject({
      code: status === 403 ? 'forbidden' : 'not_found',
    });
    expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual([
      'room-b',
    ]);
    expect(store.getSnapshot().transcripts['room-a']).toBeUndefined();
  },
);
test('Closed transcript is role-based, chronological, deduplicated and read-only', async () => {
  const { store, request } = setup();
  request
    .mockResolvedValueOnce(ok(detailDto('room-a', 'Closed', 'User2')))
    .mockResolvedValueOnce(
      ok({
        messages: [
          messageDto('new', 'User2', '2026-11-02T00:00:00Z'),
          messageDto('middle'),
        ],
        nextCursor: 'middle',
        hasMore: true,
      }),
    );
  await store.loadClosedHistory('room-a');
  request
    .mockResolvedValueOnce(ok(detailDto('room-a', 'Closed', 'User2')))
    .mockResolvedValueOnce(
      ok({
        messages: [
          messageDto('middle'),
          messageDto('old', 'User1', '2026-10-01T00:00:00Z'),
        ],
        nextCursor: null,
        hasMore: false,
      }),
    );
  await store.loadClosedHistory('room-a', { older: true });
  expect(
    store.getSnapshot().transcripts['room-a'].messages.map(m => m.messageId),
  ).toEqual(['old', 'middle', 'new']);
  expect(store.getSnapshot().rooms['room-a'].room).toMatchObject({
    status: 'Closed',
    myRole: 'User2',
  });
  expect(store.sendMessage).toBeUndefined();
  expect(request.mock.calls.every(([r]) => r.method === 'GET')).toBe(true);
});
test('Active room is never relabeled Closed to satisfy history', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(ok(detailDto()));
  await expect(store.loadClosedHistory('room-a')).rejects.toMatchObject({
    code: 'not_closed',
  });
  expect(request).toHaveBeenCalledTimes(1);
  expect(store.getSnapshot().transcripts['room-a'].messages).toEqual([]);
});
test('Closed-only request supersedes a generic in-flight message request', async () => {
  const { store, request } = setup();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const old = store.loadMessages('room-a');
  await tick();
  request
    .mockResolvedValueOnce(ok(detailDto('room-a', 'Closed')))
    .mockResolvedValueOnce(
      ok({ messages: [], nextCursor: null, hasMore: false }),
    );
  await store.loadClosedHistory('room-a');
  pending.resolve(ok(detailDto()));
  expect(await old).toEqual({ accepted: false });
  expect(store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
});
test('logout between detail and messages does not initiate a second request', async () => {
  const { store, request } = setup();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const operation = store.loadMessages('room-a');
  await tick();
  store.invalidateAccount();
  pending.resolve(ok(detailDto()));
  expect(await operation).toEqual({ accepted: false });
  expect(request).toHaveBeenCalledTimes(1);
});
test('message next-page failure preserves transcript and cursor for explicit retry', async () => {
  const { store, request } = setup();
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockResolvedValueOnce(
      ok({ messages: [messageDto()], nextCursor: 'message-a', hasMore: true }),
    );
  await store.loadMessages('room-a');
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockResolvedValueOnce({ status: 503, body: null });
  await expect(
    store.loadMessages('room-a', { older: true }),
  ).rejects.toMatchObject({ code: 'service_unavailable' });
  expect(store.getSnapshot().transcripts['room-a']).toMatchObject({
    messages: [messageDto()],
    nextCursor: 'message-a',
    loading: false,
  });
});
test('repeated cursor fails safely without replacing loaded list', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(list([roomDto()], 'opaque'));
  await store.loadRooms();
  request.mockResolvedValueOnce(list([roomDto('room-b')], 'opaque'));
  await expect(store.loadNextRooms()).rejects.toMatchObject({
    code: 'invalid_response',
  });
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual(['room-a']);
});
test('snapshots cannot mutate owned state; reads continue after snapshot', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(ok(detailDto()));
  await store.loadRoom('room-a');
  const snapshot = store.getSnapshot();
  expect(Object.isFrozen(snapshot.rooms['room-a'].room)).toBe(true);
  request.mockResolvedValueOnce(ok(detailDto('room-a', 'Closed')));
  await store.loadRoom('room-a');
  expect(store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
  expect(snapshot.rooms['room-a'].room.status).toBe('Active');
});
test('ineligible and verification-required snapshots never authorize I/O', async () => {
  const { store, request } = setup();
  store.setSession({ status: 'verificationRequired', accountKey: 'account-a' });
  await expect(store.loadRooms()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
  expect(request).not.toHaveBeenCalled();
});

test('immediate logout before the transport microtask prevents I/O altogether', async () => {
  const { store, request } = setup();
  const pending = store.loadRooms();
  store.invalidateAccount();
  expect(await pending).toEqual({ accepted: false });
  expect(request).not.toHaveBeenCalled();
});
test('detail and older messages are single-flight independently for each real room ID', async () => {
  const { store, request } = setup();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const first = store.loadRoom('room-a');
  expect(store.loadRoom('room-a')).toBe(first);
  await tick();
  request.mockResolvedValueOnce(ok(detailDto('room-b')));
  await store.loadRoom('room-b');
  pending.resolve(ok(detailDto('room-a')));
  await first;
  expect(Object.keys(store.getSnapshot().rooms)).toEqual(['room-a', 'room-b']);
  const messages = deferred();
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockReturnValueOnce(messages.promise);
  const history = store.loadMessages('room-a');
  expect(store.loadMessages('room-a')).toBe(history);
  await tick();
  await tick();
  messages.resolve(ok({ messages: [], nextCursor: null, hasMore: false }));
  await history;
  await store.loadMessages('room-a', { older: true });
  expect(request).toHaveBeenCalledTimes(4);
});
test('room denial cancels a pending page that could resurrect inaccessible room', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(list([roomDto('room-b')], 'opaque'));
  await store.loadRooms();
  const pending = deferred();
  request.mockReturnValueOnce(pending.promise);
  const page = store.loadNextRooms();
  await tick();
  request.mockResolvedValueOnce({ status: 403, body: null });
  await expect(store.loadRoom('room-a')).rejects.toMatchObject({
    code: 'forbidden',
  });
  pending.resolve(list([roomDto('room-a')]));
  expect(await page).toEqual({ accepted: false });
  expect(store.getSnapshot().list.rooms.map(r => r.roomId)).toEqual(['room-b']);
});
test('optional missing message timestamps retain reverse backend order, never invented dates', async () => {
  const { store, request } = setup();
  request.mockResolvedValueOnce(ok(detailDto())).mockResolvedValueOnce(
    ok({
      messages: [
        { ...messageDto('new'), createdAt: null },
        { ...messageDto('old'), createdAt: null },
      ],
      nextCursor: null,
      hasMore: false,
    }),
  );
  await store.loadMessages('room-a');
  expect(
    store
      .getSnapshot()
      .transcripts['room-a'].messages.map(m => [m.messageId, m.createdAt]),
  ).toEqual([
    ['old', undefined],
    ['new', undefined],
  ]);
});
test('account invalidation removes previously loaded detail, messages and private labels', async () => {
  const { store, request } = setup();
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockResolvedValueOnce(
      ok({ messages: [messageDto()], nextCursor: null, hasMore: false }),
    );
  await store.loadMessages('room-a');
  store.setPrivateLabel('room-a', 'Private text');
  store.invalidateAccount();
  expect(store.getSnapshot()).toMatchObject({
    rooms: {},
    transcripts: {},
    privateLabelsByRoomId: {},
  });
  await expect(store.loadRoom('room-a')).rejects.toMatchObject({
    code: 'session_unavailable',
  });
});
test('message retry succeeds with the same cursor after a recoverable error', async () => {
  const { store, request } = setup();
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockResolvedValueOnce(
      ok({ messages: [messageDto()], nextCursor: 'message-a', hasMore: true }),
    );
  await store.loadMessages('room-a');
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockRejectedValueOnce(new Error('offline'));
  await expect(
    store.loadMessages('room-a', { older: true }),
  ).rejects.toMatchObject({ code: 'network_unavailable' });
  request.mockResolvedValueOnce(ok(detailDto())).mockResolvedValueOnce(
    ok({
      messages: [messageDto('older', 'User2', '2026-10-01T00:00:00Z')],
      nextCursor: null,
      hasMore: false,
    }),
  );
  await store.loadMessages('room-a', { older: true });
  expect(request.mock.calls[5][0].path).toContain('cursor=message-a');
  expect(
    store.getSnapshot().transcripts['room-a'].messages.map(m => m.messageId),
  ).toEqual(['older', 'message-a']);
});

test('an older history detail cannot overwrite a newer Closed detail', async () => {
  const { store, request } = setup();
  const messages = deferred();
  request
    .mockResolvedValueOnce(ok(detailDto()))
    .mockReturnValueOnce(messages.promise);
  const history = store.loadMessages('room-a');
  // Wait until the history request has reached its message stage.
  for (let step = 0; step < 12 && request.mock.calls.length < 2; step += 1)
    await tick();
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce(ok(detailDto('room-a', 'Closed')));
  await store.loadRoom('room-a');
  messages.resolve(
    ok({ messages: [messageDto()], nextCursor: null, hasMore: false }),
  );
  await history;
  expect(store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
});
