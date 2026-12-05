/* eslint-env jest */
import { integrationHarness, http, ticks } from './integrationFixtures';
import { deferred } from './fixtures';
const owners = [];
const id = 'a'.repeat(64);
const status = overrides => ({
  confirmedCount: 0,
  chatRestricted: false,
  restrictedUntil: null,
  latestCaseId: id,
  restrictionScope: 'ChatOnly',
  caseStatus: 'PendingReview',
  appealStatus: null,
  ...overrides,
});
async function setup() {
  const h = integrationHarness({ enableSending: true, enableModeration: true });
  owners.push(h);
  await h.signIn();
  return h;
}
afterEach(async () => {
  for (const h of owners.splice(0)) await h.dispose();
});
test('automatic moderation checks share a fresh result and back off on failure', async () => {
  const h = await setup();
  const now = jest.spyOn(Date, 'now').mockReturnValue(100000);
  try {
    const requests = () => h.fetchImpl.mock.calls.filter(([url]) => url.endsWith('/firebase-moderation/status'));
    h.server.override = url => url.endsWith('/firebase-moderation/status') ? http(200, status()) : undefined;
    await h.store.loadModeration({ automatic: true });
    await h.store.loadModeration({ automatic: true });
    expect(requests()).toHaveLength(1);
    now.mockReturnValue(160000);
    h.server.override = url => url.endsWith('/firebase-moderation/status') ? http(503, {}) : undefined;
    await expect(h.store.loadModeration({ automatic: true })).rejects.toMatchObject({ code: 'service_unavailable' });
    await h.store.loadModeration({ automatic: true });
    expect(requests()).toHaveLength(2);
    expect(h.store.getSnapshot().moderation).toMatchObject({ loaded: true, caseStatus: 'PendingReview' });
  } finally {
    now.mockRestore();
  }
});
test.each([
  [422, 'moderation_review'],
  [422, 'moderation_blocked'],
  [423, 'chat_restricted'],
  [503, 'moderation_unavailable'],
  [422, 'moderation_length'],
])(
  'explicit pre-persistence rejection %s/%s is never delivery or an uncertain write',
  async (code, reason) => {
    const h = await setup();
    h.server.override = (url, request) =>
      url.endsWith('/firebase-chat-messages') && request.method === 'POST'
        ? http(code, { code: reason, rejected: true, caseId: id })
        : undefined;
    await h.store.sendMessage('room-a', 'Xin chào');
    expect(h.store.getSnapshot().sends['room-a']).toMatchObject({
      outcome: 'rejected',
      error: reason,
    });
    expect(h.store.getSnapshot().transcripts['room-a']).toBeUndefined();
    expect(
      h.fetchImpl.mock.calls.filter(
        ([url, request]) =>
          url.endsWith('/firebase-chat-messages') && request.method === 'POST',
      ),
    ).toHaveLength(1);
  },
);
test('unstructured 503 still has an uncertain write outcome; it is not invented moderation rejection', async () => {
  const h = await setup();
  h.server.override = (url, request) =>
    url.endsWith('/firebase-chat-messages') && request.method === 'POST'
      ? http(503, {})
      : undefined;
  await h.store.sendMessage('room-a', 'Xin chào');
  expect(h.store.getSnapshot().sends['room-a'].outcome).toBe('uncertain');
});
test('confirmed warning/restriction state and appeal are private, allowlisted and duplicate submission is prevented', async () => {
  const h = await setup();
  h.server.override = (url, request) =>
    url.endsWith('/firebase-moderation/status')
      ? http(
          200,
          status({
            confirmedCount: 2,
            chatRestricted: true,
            restrictedUntil: '2026-11-30T10:00:00Z',
            caseStatus: 'Confirmed',
            privateEvidence: 'never render',
          }),
        )
      : url.endsWith('/appeals') && request.method === 'POST'
      ? http(200, { status: 'Pending' })
      : undefined;
  await h.store.loadModeration();
  expect(h.store.getSnapshot().moderation).toMatchObject({
    loaded: true,
    confirmedCount: 2,
    chatRestricted: true,
  });
  expect(JSON.stringify(h.store.getSnapshot().moderation)).not.toContain(
    'privateEvidence',
  );
  await h.store.submitAppeal('Please review the context.');
  await h.store.submitAppeal('Duplicate');
  const appeals = h.fetchImpl.mock.calls.filter(([url]) =>
    url.endsWith('/appeals'),
  );
  expect(appeals).toHaveLength(1);
  expect(JSON.parse(appeals[0][1].body)).toEqual({
    reason: 'Please review the context.',
  });
  expect(h.store.getSnapshot().moderation.appealStatus).toBe('Pending');
});
test('late moderation response cannot leak across logout/account switching', async () => {
  const h = await setup();
  const pending = deferred();
  h.server.override = url =>
    url.endsWith('/firebase-moderation/status') ? pending.promise : undefined;
  const work = h.store.loadModeration();
  await ticks();
  await h.session.signOut();
  pending.resolve(http(200, status({ confirmedCount: 2 })));
  await work;
  expect(h.store.getSnapshot().moderation).toEqual({
    loading: false,
    loaded: false,
    error: null,
  });
  await h.signIn('b');
  expect(h.store.getSnapshot().moderation.loaded).toBe(false);
});

test('a status poll cannot acknowledge an appeal, and polling cannot overwrite a pending submission', async () => {
  const h = await setup();
  h.server.override = url =>
    url.endsWith('/firebase-moderation/status')
      ? http(200, status())
      : undefined;
  await h.store.loadModeration();
  const read = deferred(),
    write = deferred();
  h.server.override = url =>
    url.endsWith('/firebase-moderation/status')
      ? read.promise
      : url.endsWith('/appeals')
      ? write.promise
      : undefined;
  const polling = h.store.loadModeration();
  const appeal = h.store.submitAppeal('Please review');
  await ticks();
  expect(
    h.fetchImpl.mock.calls.filter(([url]) => url.endsWith('/appeals')),
  ).toHaveLength(0);
  read.resolve(http(200, status()));
  await polling;
  await ticks();
  expect(
    h.fetchImpl.mock.calls.filter(([url]) => url.endsWith('/appeals')),
  ).toHaveLength(1);
  expect(await h.store.loadModeration()).toMatchObject({ accepted: false });
  expect(h.store.getSnapshot().moderation.appealStatus).toBeNull();
  write.resolve(http(200, { status: 'Pending' }));
  expect(await appeal).toMatchObject({ accepted: true });
  expect(h.store.getSnapshot().moderation.appealStatus).toBe('Pending');
});

test('an appeal queued behind a poll cannot move to a new case', async () => {
  const h = await setup();
  h.server.override = url =>
    url.endsWith('/firebase-moderation/status')
      ? http(200, status())
      : undefined;
  await h.store.loadModeration();
  const read = deferred();
  h.server.override = url =>
    url.endsWith('/firebase-moderation/status') ? read.promise : undefined;
  const polling = h.store.loadModeration();
  const appeal = h.store.submitAppeal('Intended for the first case');
  read.resolve(http(200, status({ latestCaseId: 'b'.repeat(64) })));
  await polling;
  expect(await appeal).toEqual({ accepted: false });
  expect(h.fetchImpl.mock.calls.some(([url]) => url.endsWith('/appeals'))).toBe(
    false,
  );
});

test('an explicit ban clears cached social state and revalidates the existing session owner', async () => {
  const h = await setup();
  await h.store.loadRooms();
  expect(h.store.getSnapshot().list.rooms.length).toBeGreaterThan(0);
  h.server.override = url =>
    url.includes('/firebase-chat-rooms') || url.endsWith('/firebase-session/me')
      ? http(403, { code: 'account_banned' })
      : undefined;
  await expect(h.store.loadRooms({ replace: true })).rejects.toMatchObject({
    code: 'account_banned',
  });
  await ticks();
  expect(h.store.getSnapshot().list.rooms).toEqual([]);
  expect(h.session.getSnapshot()).toMatchObject({
    status: 'accountIneligible',
    reason: 'account_banned',
  });
  expect(h.connection.getSnapshot().state).not.toBe('connected');
});

test('partner restriction is room scoped and an old account response cannot populate a new account', async () => {
  const h = await setup();
  const pending = deferred();
  h.server.override = url =>
    url.endsWith('/rooms/room-a/availability') ? pending.promise : undefined;
  const work = h.store.loadRoomAvailability('room-a');
  await ticks();
  await h.session.signOut();
  await h.signIn('b');
  pending.resolve(
    http(200, { partnerTemporarilyUnableToSend: true, reason: 'private' }),
  );
  await work;
  expect(h.store.getSnapshot().availability).toEqual({});
});
