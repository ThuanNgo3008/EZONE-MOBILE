/* eslint-env jest */
import { resolveEnvironment, localEmulatorFetch } from './environment';
jest.mock('react-native', () => ({ NativeModules: {} }));
const real = {
  backend: 'https://approved.invalid',
  firebaseKey: 'AIza' + 'x'.repeat(35),
  firebaseProject: 'ezone-afa80',
};
test.each([
  {},
  { firebaseProject: 'demo-ezone' },
  { firebaseProject: undefined },
  { firebaseKey: 'fake-api-key' },
  ...[
    'http://approved.invalid',
    'https://approved.invalid/path',
    'https://user:secret@approved.invalid',
    'https://approved.invalid?x=1',
    'https://127.0.0.1',
    'https://demo.localhost',
    'https://demo.local',
  ].map(backend => ({ backend })),
])('unsafe official configuration fails closed: %j', overrides => {
  expect(() =>
    resolveEnvironment(
      Object.keys(overrides).length ? { ...real, ...overrides } : overrides,
    ),
  ).toThrow();
});
test('local mode stays fixed even with real settings; official mode uses explicit TLS configuration', () => {
  expect(resolveEnvironment({ ...real, localDemo: true })).toEqual(
    expect.objectContaining({
      backend: 'http://127.0.0.1:5044',
      apiKey: 'fake-api-key',
      local: true,
    }),
  );
  expect(resolveEnvironment(real)).toEqual(
    expect.objectContaining({ backend: real.backend, local: false }),
  );
});
test('debug localhost uses Cloud Firebase credentials and the fixed HTTPS ADB reverse endpoint', () => {
  const config = { ...real, backend: 'https://localhost:5443' };
  expect(() => resolveEnvironment(config)).toThrow();
  expect(resolveEnvironment({ ...config, localFirebaseHttps: true })).toEqual(
    expect.objectContaining({ local: false, apiKey: real.firebaseKey, backend: config.backend }),
  );
  for (const backend of ['http://localhost:5443','https://localhost:5444','https://127.0.0.1:5443',real.backend]) {
    expect(() => resolveEnvironment({ ...config, backend, localFirebaseHttps: true })).toThrow();
  }
  expect(() => resolveEnvironment({ ...config, firebaseProject: 'demo-ezone', localFirebaseHttps: true })).toThrow();
});
test('local authentication exchanges actual emulator response and does not call public Firebase', async () => {
  const http = body => ({
    status: 200,
    text: async () => JSON.stringify(body),
  });
  const network = jest
    .fn()
    .mockResolvedValueOnce(
      http({ idToken: 'emulator-token', localId: 'disposable' }),
    )
    .mockResolvedValueOnce(http({ idToken: 'backend-authorized-token' }));
  const response = await localEmulatorFetch(network)(
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key',
    { method: 'POST' },
  );
  expect(JSON.parse(await response.text()).idToken).toBe(
    'backend-authorized-token',
  );
  expect(
    network.mock.calls.every(([url]) => url.startsWith('http://127.0.0.1:')),
  ).toBe(true);
});
test.each(['lookup', 'sendOobCode'])('local verification %s uses only the Auth emulator', async action => {
  const network = jest.fn().mockResolvedValue({status: 200});
  const options = {method: 'POST', body: JSON.stringify({
    idToken: 'signed.fixturePayload.signature',
    ...(action === 'sendOobCode' ? {requestType: 'VERIFY_EMAIL'} : {}),
  })};
  await localEmulatorFetch(network)(
    'https://identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=fake-api-key', options);
  expect(network).toHaveBeenCalledTimes(1);
  expect(network.mock.calls[0][0]).toBe(
    'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:' + action + '?key=fake-api-key');
  expect(JSON.parse(network.mock.calls[0][1].body).idToken).toMatch(/\.fixturePayload\.$/);
});
test.each([
  'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=real',
  'https://external.invalid/api',
  'http://127.0.0.1:5044/api/test-dev-identity/bootstrap',
])('bundled local client rejects unexpected destination %s', async url => {
  const network = jest.fn();
  await expect(localEmulatorFetch(network)(url)).rejects.toThrow();
  expect(network).not.toHaveBeenCalled();
});

test.each([
  [401, '{"error":{"message":"INVALID_REFRESH_TOKEN"}}'],
  [401, ''],
  [503, ''],
])(
  'local renewal preserves exchange status %s and its authoritative evidence',
  async (status, body) => {
    const exchange = { status, text: async () => body };
    const network = jest
      .fn()
      .mockResolvedValueOnce({
        status: 200,
        text: async () => '{"id_token":"local-token"}',
      })
      .mockResolvedValueOnce(exchange);
    const result = await localEmulatorFetch(network)(
      'https://securetoken.googleapis.com/v1/token?key=fake-api-key',
    );
    expect(result).toBe(exchange);
    expect(await result.text()).toBe(body);
  },
);
