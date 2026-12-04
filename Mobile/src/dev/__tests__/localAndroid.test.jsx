/* eslint-env jest */
import { createLocalAndroidFetch, createLocalAndroidPorts } from '../localAndroidPorts';

const reply = (status, value) => ({ status, text: async () => JSON.stringify(value) });
beforeEach(() => { global.__DEV__ = true; });
afterEach(() => { global.__DEV__ = true; });
test('Android password authentication targets Auth Emulator then test-host signer only', async () => {
  const network = jest.fn().mockResolvedValueOnce(reply(200, {
    localId: 'local-user', idToken: 'unsigned-emulator', refreshToken: 'refresh', expiresIn: '3600',
  })).mockResolvedValueOnce(reply(200, { idToken: 'signed-local' }));
  const request = createLocalAndroidFetch(network);
  const response = await request('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key', { method: 'POST', body: '{}' });
  expect(network.mock.calls[0][0]).toBe('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key');
  expect(network.mock.calls[1][0]).toBe('http://127.0.0.1:5044/api/test-dev-identity/exchange');
  expect(JSON.parse(await response.text())).toEqual({ localId: 'local-user', idToken: 'signed-local', refreshToken: 'refresh', expiresIn: '3600' });
});
test('refresh retains emulator refresh credential and exchanges renewed ID token', async () => {
  const network = jest.fn().mockResolvedValueOnce(reply(200, { user_id: 'u', id_token: 'renewed', refresh_token: 'r', expires_in: '3600' })).mockResolvedValueOnce(reply(200, { idToken: 'signed' }));
  const response = await createLocalAndroidFetch(network)('https://securetoken.googleapis.com/v1/token?key=fake-api-key', { method: 'POST' });
  expect(network.mock.calls[0][0]).toContain('127.0.0.1:9099/securetoken.googleapis.com');
  expect(JSON.parse(await response.text())).toMatchObject({ id_token: 'signed', refresh_token: 'r' });
});
test.each([
  'https://production.example/api/firebase-chat-rooms',
  'http://127.0.0.1:5044.evil.example/api/test',
  'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=real-key',
])('rejects nonlocal or unexpected auth destination %s before network', async url => {
  const network = jest.fn();
  await expect(createLocalAndroidFetch(network)(url)).rejects.toThrow();
  expect(network).not.toHaveBeenCalled();
});
test('failed signing exchange fails closed instead of returning unsigned success', async () => {
  const network = jest.fn().mockResolvedValueOnce(reply(200, { idToken: 'unsigned' })).mockResolvedValueOnce(reply(401, {}));
  const response = await createLocalAndroidFetch(network)('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key');
  expect(response.status).toBe(401);
});
test('release cannot invoke network or load native local credentials', async () => {
  global.__DEV__ = false;
  const network = jest.fn();
  await expect(createLocalAndroidFetch(network)('http://127.0.0.1:5044/api/test')).rejects.toThrow();
  expect(() => createLocalAndroidPorts()).toThrow();
  expect(network).not.toHaveBeenCalled();
});
