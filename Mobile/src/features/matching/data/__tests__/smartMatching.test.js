/* eslint-env jest */
import { createMatchingApi, smartPreferences } from '../matchingApi';
import { createMatchingCoordinator } from '../matchingCoordinator';
import { createPrivateChatPorts } from '../../../../app/session/privateChatPorts';

const preferences = { purpose: 'Discuss music', interests: ['music', 'guitar'] };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
test('Smart adapter uses separate endpoints and explicit preference body; Ready remains shared', async () => {
  const request = jest.fn(async ({ path }) => ({ status: 200, body: path.includes('/ready') ? { status: 'Waiting', roomId: null } : path.endsWith('/cancel') ? { status: 'Cancelled' } : { status: 'Waiting', reservationId: null } }));
  const api = createMatchingApi({ authorizedRequest: request });
  await api.find(undefined, preferences); await api.heartbeat(undefined, 'Smart'); await api.cancel(undefined, 'Smart'); await api.ready('real-reservation');
  expect(request.mock.calls.map(([x]) => x.path)).toEqual(['/firebase-smart-match/find', '/firebase-smart-match/heartbeat', '/firebase-smart-match/cancel', '/firebase-match-reservations/real-reservation/ready']);
  expect(request.mock.calls[0][0].body).toEqual(preferences);
});
test.each([null, { purpose: 123, interests: ['music'] }, { purpose: 'Music', interests: [] }])('invalid preferences fail closed %j', input => {
  expect(() => smartPreferences(input)).toThrow();
});
test('private authenticated port serializes only allowed preference fields and never replays 401', async () => {
  const lease = {};
  const network = jest.fn(async () => ({ status: 401, text: async () => '{}' }));
  const token = jest.fn(async () => 'fixture-secret');
  const ports = createPrivateChatPorts({ capture: () => lease, current: x => x === lease, token,
    request: (_, work) => work({ fetchImpl: network }), baseUrl: 'http://127.0.0.1:5044/api' });
  const result = await ports.authorizedMatchingRequest({ method: 'POST', path: '/firebase-smart-match/find', body: { ...preferences, email: 'must-not-transmit', uid: 'must-not-transmit' } });
  expect(result.status).toBe(401); expect(network).toHaveBeenCalledTimes(1); expect(token).toHaveBeenCalledTimes(1);
  expect(JSON.parse(network.mock.calls[0][1].body)).toEqual(preferences);
  expect(network.mock.calls[0][1].headers.Authorization).toBe('Bearer fixture-secret');
});
test('Smart waiting, heartbeat, cancel and restart never fall back to Random', async () => {
  const api = { find: jest.fn(async () => ({ status: 'Waiting' })), heartbeat: jest.fn(async () => ({ status: 'Waiting' })), cancel: jest.fn(async () => ({ status: 'Cancelled' })) };
  const owner = createMatchingCoordinator({ api, resolveRoom: jest.fn() });
  owner.setSession({ status: 'authenticated', accountKey: 'a' });
  try {
    await owner.startSmart(preferences); await owner.observe(); await owner.cancel(); await owner.restart();
    expect(owner.getSnapshot().mode).toBe('Smart');
    expect(api.find).toHaveBeenCalledTimes(2);
    expect(api.find.mock.calls.every(x => x[1]?.purpose === preferences.purpose)).toBe(true);
    expect(api.heartbeat.mock.calls[0][1]).toBe('Smart'); expect(api.cancel.mock.calls[0][1]).toBe('Smart');
  } finally { owner.dispose(); }
  expect(jest.getTimerCount()).toBe(0);
});
test('late Smart result cannot restore a reservation after logout/account switch', async () => {
  let resolve;
  const api = { find: () => new Promise(r => { resolve = r; }) };
  const owner = createMatchingCoordinator({ api, resolveRoom: jest.fn() });
  owner.setSession({ status: 'authenticated', accountKey: 'a' });
  const work = owner.startSmart(preferences);
  for (let tick = 0; tick < 5; tick++) await Promise.resolve();
  expect(typeof resolve).toBe('function');
  owner.setSession({ status: 'authenticated', accountKey: 'b' });
  resolve({ status: 'Reserved', reservationId: 'old' }); await work;
  expect(owner.getSnapshot()).toMatchObject({ state: 'idle', mode: 'Random', reservationId: null });
  owner.dispose();
});
