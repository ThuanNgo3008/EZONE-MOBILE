import { createMatchingApi, MatchingError } from '../matchingApi';
import { createMatchingCoordinator } from '../matchingCoordinator';
import { createSessionMatchingIntegration } from '../sessionMatchingIntegration';
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
};
const ticks = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
const owners = [];
const room = id => ({
  roomId: id,
  status: 'Active',
  myRole: 'User2',
  partnerNickname: 'Anonymous Fox',
});
function setup(options = {}) {
  const api = {
    find: jest.fn(async () => ({ status: 'Waiting', reservationId: null })),
    heartbeat: jest.fn(async () => ({
      status: 'Waiting',
      reservationId: null,
    })),
    ready: jest.fn(async () => ({ status: 'Waiting', roomId: null })),
    cancel: jest.fn(async () => ({ status: 'Cancelled' })),
    ...options.api,
  };
  const resolveRoom = jest.fn(async id => room(id));
  const m = createMatchingCoordinator({
    api,
    resolveRoom,
    intervalMs: 1000,
    ...options,
  });
  owners.push(m);
  m.setSession({ status: 'authenticated', accountKey: 'scope-a' });
  return { m, api, resolveRoom };
}
async function reserved(options = {}) {
  const h = setup(options);
  h.api.find.mockResolvedValueOnce({
    status: 'Reserved',
    reservationId: 'reservation-a',
  });
  await h.m.start();
  return h;
}
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
});

test('a quota failure stops automatic heartbeat and never replays find', async () => {
  const { m, api } = setup();
  api.heartbeat.mockRejectedValueOnce(new MatchingError('firestore_quota'));
  await m.start();
  jest.advanceTimersByTime(1000);
  await ticks();
  expect(m.getSnapshot()).toMatchObject({ state: 'uncertain', error: 'firestore_quota' });
  jest.advanceTimersByTime(120000);
  await ticks();
  expect(api.find).toHaveBeenCalledTimes(1);
  expect(api.heartbeat).toHaveBeenCalledTimes(1);
});

test('a connection check can recover the same held reservation without consenting to Ready', async () => {
  const { m, api } = await reserved();
  api.cancel.mockRejectedValueOnce(new MatchingError('network_unavailable'));
  await expect(m.cancel()).rejects.toMatchObject({ code: 'network_unavailable' });
  expect(m.getSnapshot().canRetry).toBe(true);
  api.heartbeat.mockResolvedValueOnce({
    status: 'Reserved', reservationId: 'reservation-a', ownAnimal: 'Anonymous Cat', partnerAnimal: 'Anonymous Owl',
  });
  await m.retry();
  expect(m.getSnapshot()).toMatchObject({ state: 'reserved', partnerAnimal: 'Anonymous Owl', localReady: false });
  expect(api.ready).not.toHaveBeenCalled();
  expect(api.find).toHaveBeenCalledTimes(1);
});
afterEach(async () => {
  for (const owner of owners.splice(0)) await owner.dispose();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('adapter sends exact empty POST operations and validates actual response DTOs', async () => {
  const request = jest
    .fn()
    .mockResolvedValueOnce({
      status: 200,
      body: { status: 'Reserved', reservationId: 'reservation a' },
    })
    .mockResolvedValueOnce({
      status: 200,
      body: { status: 'Waiting', reservationId: null },
    })
    .mockResolvedValueOnce({
      status: 200,
      body: { status: 'Waiting', roomId: null },
    })
    .mockResolvedValueOnce({ status: 200, body: { status: 'Cancelled' } });
  const api = createMatchingApi({ authorizedRequest: request });
  await api.find();
  await api.heartbeat();
  await api.ready('reservation a');
  await api.cancel();
  expect(request.mock.calls.map(([r]) => [r.method, r.path, r.body])).toEqual([
    ['POST', '/firebase-random-match/find', undefined],
    ['POST', '/firebase-random-match/heartbeat', undefined],
    ['POST', '/firebase-match-reservations/reservation%20a/ready', undefined],
    ['POST', '/firebase-random-match/cancel', undefined],
  ]);
});
test.each([
  [400, 'invalid_request'],
  [401, 'unauthorized'],
  [403, 'forbidden'],
  [409, 'conflict'],
  [503, 'service_unavailable'],
])(
  'HTTP %s stays %s without parsing server exception text',
  async (status, code) => {
    const api = createMatchingApi({
      authorizedRequest: async () => ({
        status,
        body: { error: 'Private exception; reservation expired or cancelled' },
      }),
    });
    await expect(api.ready('reservation-a')).rejects.toMatchObject({
      code,
      message: 'Matching operation unavailable',
    });
  },
);
test.each([
  { status: 'Matched', roomId: null },
  { status: 'Waiting', roomId: 'invented' },
  { status: 'Cancelled', roomId: null },
  null,
])('invalid Ready response %# cannot produce match', async body => {
  await expect(
    createMatchingApi({
      authorizedRequest: async () => ({ status: 200, body }),
    }).ready('reservation-a'),
  ).rejects.toMatchObject({ code: 'invalid_response' });
});
test.each(['', '../id', null])(
  'invalid reservation identifier %s makes no request',
  async id => {
    const request = jest.fn();
    await expect(
      createMatchingApi({ authorizedRequest: request }).ready(id),
    ).rejects.toMatchObject({ code: 'invalid_request' });
    expect(request).not.toHaveBeenCalled();
  },
);
test('start is single-flight, searching heartbeat updates status and acquires exact reservation ID', async () => {
  const h = setup();
  const first = h.m.start();
  expect(h.m.start()).toBe(first);
  await first;
  expect(h.m.getSnapshot().state).toBe('searching');
  h.api.heartbeat.mockResolvedValueOnce({
    status: 'Reserved',
    reservationId: 'reservation-b',
  });
  await jest.advanceTimersByTimeAsync(1000);
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'reserved',
    reservationId: 'reservation-b',
    localReady: false,
    partnerReady: null,
  });
  expect(h.api.find).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
});
test('signed-out/unavailable session never makes a request', async () => {
  const h = setup();
  h.m.setSession({ status: 'signedOut' });
  await expect(h.m.start()).rejects.toMatchObject({
    code: 'session_unavailable',
  });
  expect(h.api.find).not.toHaveBeenCalled();
});
test('heartbeat failure is uncertain, not expiry, and stops automatic retry', async () => {
  const h = setup();
  await h.m.start();
  h.api.heartbeat.mockRejectedValueOnce(
    new MatchingError('network_unavailable'),
  );
  await jest.advanceTimersByTimeAsync(1000);
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'uncertain',
    error: 'network_unavailable',
  });
  await jest.advanceTimersByTimeAsync(50000);
  expect(h.api.heartbeat).toHaveBeenCalledTimes(1);
});
test('one Ready waits and duplicate concurrent clicks share one request', async () => {
  const h = await reserved();
  const first = h.m.ready('reservation-a');
  expect(h.m.ready('reservation-a')).toBe(first);
  await first;
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'waiting',
    localReady: true,
    partnerReady: null,
    room: null,
  });
  expect(h.api.ready).toHaveBeenCalledTimes(1);
  expect(h.resolveRoom).not.toHaveBeenCalled();
});
test('both-ready backend Matched requires authorized matching Active room before handoff', async () => {
  const h = await reserved();
  h.api.ready.mockResolvedValueOnce({
    status: 'Matched',
    roomId: 'room-confirmed',
  });
  await h.m.ready('reservation-a');
  expect(h.resolveRoom).toHaveBeenCalledWith('room-confirmed');
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'matched',
    room: room('room-confirmed'),
    partnerReady: true,
  });
  expect(h.m.completeHandoff('wrong-room')).toBe(false);
  expect(h.m.completeHandoff('room-confirmed')).toBe(true);
  await h.m.start();
  expect(h.api.find).toHaveBeenCalledTimes(2);
});
test.each([
  { roomId: 'wrong', status: 'Active', myRole: 'User1' },
  { roomId: 'room-a', status: 'Closed', myRole: 'User1' },
  { roomId: 'room-a', status: 'Active', myRole: 'unknown' },
])('invalid room lookup %# blocks premature Chat', async selected => {
  const h = await reserved();
  h.resolveRoom.mockResolvedValueOnce(selected);
  h.api.ready.mockResolvedValueOnce({ status: 'Matched', roomId: 'room-a' });
  await expect(h.m.ready('reservation-a')).rejects.toMatchObject({
    code: 'room_unavailable',
  });
  expect(h.m.getSnapshot().state).toBe('uncertain');
  expect(h.m.getSnapshot().room).toBe(null);
});
test('server Expired is terminal; advancing local clock alone cannot expire a reserved match', async () => {
  const h = await reserved();
  await jest.advanceTimersByTimeAsync(120000);
  expect(h.m.getSnapshot().state).toBe('reserved');
  expect(h.api.ready).not.toHaveBeenCalled();
  h.api.ready.mockResolvedValueOnce({ status: 'Expired', roomId: null });
  await h.m.ready('reservation-a');
  expect(h.m.getSnapshot().state).toBe('expired');
  expect(jest.getTimerCount()).toBe(0);
});
test('partner cancellation/rejection generic conflict remains uncertain, not falsely classified', async () => {
  const h = await reserved();
  await h.m.ready('reservation-a');
  h.api.ready.mockRejectedValueOnce(new MatchingError('conflict'));
  await expect(h.m.observe()).rejects.toMatchObject({ code: 'conflict' });
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'uncertain',
    reservationId: 'reservation-a',
    error: 'conflict',
    room: null,
  });
});
test('explicit cancellation confirms cancellation and stops heartbeat', async () => {
  const h = setup();
  await h.m.start();
  await h.m.cancel();
  expect(h.m.getSnapshot().state).toBe('cancelled');
  await jest.advanceTimersByTimeAsync(10000);
  expect(h.api.heartbeat).not.toHaveBeenCalled();
});
test('cancel during pending find serializes after it and does not allow stale reservation to win', async () => {
  const h = setup();
  const pending = deferred();
  h.api.find.mockReturnValueOnce(pending.promise);
  const find = h.m.start();
  await ticks();
  const cancel = h.m.cancel();
  expect(h.api.cancel).not.toHaveBeenCalled();
  pending.resolve({ status: 'Reserved', reservationId: 'reservation-a' });
  await Promise.all([find, cancel]);
  expect(h.m.getSnapshot().state).toBe('cancelled');
  expect(h.api.cancel).toHaveBeenCalledTimes(1);
});
test('Ready wins a queued Cancel without closing an already-created room', async () => {
  const h = await reserved();
  const pending = deferred();
  h.api.ready.mockReturnValueOnce(pending.promise);
  const ready = h.m.ready('reservation-a');
  await ticks();
  const cancel = h.m.cancel();
  pending.resolve({ status: 'Matched', roomId: 'room-a' });
  await Promise.all([ready, cancel]);
  expect(h.m.getSnapshot().state).toBe('matched');
  expect(h.api.cancel).not.toHaveBeenCalled();
});
test('cancel Matched/NotSearching can recover room only after prior Ready consent', async () => {
  const h = await reserved();
  await h.m.ready('reservation-a');
  h.api.cancel.mockResolvedValueOnce({ status: 'NotSearching' });
  h.api.ready.mockResolvedValueOnce({ status: 'Matched', roomId: 'room-a' });
  await h.m.cancel();
  expect(h.m.getSnapshot().room.roomId).toBe('room-a');
});
test('cancel Matched without consent never invokes Ready to discover a room', async () => {
  const h = await reserved();
  h.api.cancel.mockResolvedValueOnce({ status: 'Matched' });
  await h.m.cancel();
  expect(h.api.ready).not.toHaveBeenCalled();
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'uncertain',
    error: 'matched_room_unresolved',
  });
});
test('uncertain write plus later cancellation does not pretend all server work stopped', async () => {
  const h = setup();
  h.api.find.mockRejectedValueOnce(new MatchingError('timeout'));
  await expect(h.m.start()).rejects.toMatchObject({ code: 'timeout' });
  await h.m.cancel();
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'uncertain',
    error: 'write_outcome_unknown',
  });
  await expect(h.m.start()).rejects.toMatchObject({ code: 'attempt_active' });
});
test('lost Ready response can retry same consented ID, not a different reservation', async () => {
  const h = await reserved();
  h.api.ready.mockRejectedValueOnce(new MatchingError('network_unavailable'));
  await expect(h.m.ready('reservation-a')).rejects.toMatchObject({
    code: 'network_unavailable',
  });
  expect(h.m.getSnapshot().localReady).toBe(false);
  await expect(h.m.ready('reservation-b')).rejects.toMatchObject({
    code: 'stale_reservation',
  });
  h.api.ready.mockResolvedValueOnce({ status: 'Matched', roomId: 'room-a' });
  await h.m.retry();
  expect(h.m.getSnapshot().state).toBe('matched');
});
test('no Ready consent means no mutating status polling of a reservation', async () => {
  const h = await reserved();
  await expect(h.m.observe()).rejects.toMatchObject({
    code: 'status_unavailable',
  });
  expect(h.api.ready).not.toHaveBeenCalled();
  expect(h.m.getSnapshot().canRetry).toBe(false);
});
test('logout ignores delayed old reservation and removes all timers', async () => {
  const h = setup();
  const pending = deferred();
  h.api.find.mockReturnValueOnce(pending.promise);
  const first = h.m.start();
  await ticks();
  h.m.setSession({ status: 'signedOut' });
  pending.resolve({ status: 'Reserved', reservationId: 'private-a' });
  expect(await first).toEqual({ accepted: false });
  expect(h.m.getSnapshot().reservationId).toBe(null);
  expect(jest.getTimerCount()).toBe(0);
});
test('account switching during Ready and queued cancellation cannot act on B', async () => {
  const h = await reserved();
  const pending = deferred();
  h.api.ready.mockReturnValueOnce(pending.promise);
  const ready = h.m.ready('reservation-a');
  await ticks();
  const cancel = h.m.cancel();
  h.m.setSession({ status: 'authenticated', accountKey: 'scope-b' });
  pending.resolve({ status: 'Matched', roomId: 'room-a' });
  await Promise.all([ready, cancel]);
  expect(h.m.getSnapshot().room).toBe(null);
  expect(h.api.cancel).not.toHaveBeenCalled();
});
test('background suspends observation without cancelling; foreground resumes bounded work', async () => {
  const h = setup();
  await h.m.start();
  h.m.setForeground(false);
  await jest.advanceTimersByTimeAsync(20000);
  expect(h.api.heartbeat).not.toHaveBeenCalled();
  expect(h.api.cancel).not.toHaveBeenCalled();
  h.m.setForeground(true);
  await jest.advanceTimersByTimeAsync(1000);
  expect(h.api.heartbeat).toHaveBeenCalledTimes(1);
});
test('observation budget stops polling without fabricating timeout/expiry', async () => {
  const h = setup({ maxObservations: 2 });
  await h.m.start();
  await jest.advanceTimersByTimeAsync(10000);
  expect(h.api.heartbeat).toHaveBeenCalledTimes(2);
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'uncertain',
    error: 'observation_limit',
  });
});
test('a changed reservation is rejected, never silently replaces the current one', async () => {
  const h = await reserved();
  await expect(h.m.ready('other-reservation')).rejects.toMatchObject({
    code: 'stale_reservation',
  });
  expect(h.m.getSnapshot().reservationId).toBe('reservation-a');
});
test('fresh coordinator never restores an old reservation from a snapshot', () => {
  const h = setup();
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'idle',
    reservationId: null,
    room: null,
  });
});

test('NotSearching before any reservation permits explicit recovery without automatically rejoining', async () => {
  const h = setup();
  await h.m.start();
  h.api.heartbeat.mockResolvedValueOnce({
    status: 'NotSearching',
    reservationId: null,
  });
  await h.m.observe();
  expect(h.m.getSnapshot()).toMatchObject({
    state: 'idle',
    error: 'not_searching',
    reservationId: null,
  });
  expect(h.api.find).toHaveBeenCalledTimes(1);
  expect(jest.getTimerCount()).toBe(0);
  await h.m.start();
  expect(h.api.find).toHaveBeenCalledTimes(2);
});

test('reentrant observers join the installed find promise rather than starting another attempt', async () => {
  const h = setup();
  let observed = false,
    joined;
  const remove = h.m.subscribe(() => {
    if (!observed && h.m.getSnapshot().pending === 'find') {
      observed = true;
      joined = h.m.start();
    }
  });
  const first = h.m.start();
  expect(joined).toBe(first);
  await first;
  remove();
  expect(h.api.find).toHaveBeenCalledTimes(1);
});
test('queued exit confirmation cannot approve departure for another account', async () => {
  const h = await reserved();
  const pending = deferred();
  h.api.cancel.mockReturnValueOnce(pending.promise);
  const exit = h.m.requestExit();
  await ticks();
  h.m.setSession({ status: 'authenticated', accountKey: 'scope-b' });
  pending.resolve({ status: 'Cancelled' });
  expect(await exit).toBe(false);
  expect(h.m.getSnapshot().state).toBe('idle');
});

test('real session-owned integration uses private POST capability; 401 is not automatically replayed', async () => {
  const calls = [];
  let stored = null;
  const response = (status, body) => ({
    status,
    text: async () => JSON.stringify(body),
  });
  const fetchImpl = jest.fn(async (url, options) => {
    calls.push([url, options]);
    if (url.includes('signInWithPassword'))
      return response(200, {
        localId: 'a',
        idToken: 'fixture-private-id',
        refreshToken: 'fixture-private-refresh',
        expiresIn: '3600',
      });
    if (url.endsWith('/firebase-session/me'))
      return response(200, { success: true, userId: 'a' });
    if (url.endsWith('/firebase-random-match/find')) return response(401, {});
    throw new Error('No live fallback');
  });
  const integration = createSessionMatchingIntegration({
    chatOptions: {
      sessionOptions: {
        baseUrl: 'http://127.0.0.1:5999/api',
        apiKey: 'fixture',
        fetchImpl,
        storage: {
          readToken: async () => stored,
          saveToken: async t => {
            stored = t;
          },
          clearToken: async () => {
            stored = null;
          },
        },
      },
      createConnection: () => {
        throw new Error('Not used by matching');
      },
    },
  });
  owners.push(integration);
  await integration.session.signIn({
    email: 'a@example.invalid',
    password: 'fake',
  });
  await expect(integration.matching.start()).rejects.toMatchObject({
    code: 'unauthorized',
  });
  expect(calls.filter(([url]) => url.endsWith('/find'))).toHaveLength(1);
  expect(calls.find(([url]) => url.endsWith('/find'))[1]).toMatchObject({
    method: 'POST',
    headers: { Authorization: 'Bearer fixture-private-id' },
  });
  expect(JSON.stringify(integration.matching.getSnapshot())).not.toMatch(
    /fixture-private|password/,
  );
  expect(integration.session.authorizedMatchingRequest).toBeUndefined();
});
