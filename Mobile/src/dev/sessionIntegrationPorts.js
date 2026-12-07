import { createFirebaseSessionAdapter } from '../app/session/sessionAdapter';

export const fixtureInput = account => ({
  email: `session-${account}@example.invalid`,
  password: 'offline-fixture-only',
});
const reply = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});

/** DEV ONLY: in-memory transport responses, not a Firebase emulator or network.
 * The real adapter still requires Auth AND /me acceptance and credential save.
 * Never call fetch, native configuration, Keychain or an external endpoint here.
 */
export function createSessionIntegrationPorts() {
  if (!__DEV__) throw new Error('Development integration unavailable');
  let scenario = 'eligible';
  let saved = null;
  let invalidations = 0;
  const subject = token => /^offline-(?:id|refresh)-([ab])$/.exec(token)?.[1];
  const inputSubject = input =>
    ['a', 'b'].find(
      id =>
        input.email === fixtureInput(id).email &&
        input.password === fixtureInput(id).password,
    );
  const auth = id => ({
    localId: id,
    idToken: `offline-id-${id}`,
    refreshToken: `offline-refresh-${id}`,
    expiresIn: '3600',
  });
  async function fetchImpl(url, options) {
    const endpoint = new URL(url);
    const path = endpoint.pathname;
    if (
      endpoint.origin === 'https://identitytoolkit.googleapis.com' &&
      path === '/v1/accounts:signInWithPassword' &&
      endpoint.search === '?key=offline-integration-key'
    ) {
      const id = inputSubject(JSON.parse(options.body));
      return id
        ? reply(200, auth(id))
        : reply(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
    }
    if (
      endpoint.origin === 'https://identitytoolkit.googleapis.com' &&
      path === '/v1/accounts:lookup' &&
      endpoint.search === '?key=offline-integration-key' &&
      scenario === 'verification'
    )
      return reply(503, { error: { message: 'FIXTURE_LOOKUP_UNAVAILABLE' } });
    if (
      endpoint.origin === 'https://securetoken.googleapis.com' &&
      path === '/v1/token' &&
      endpoint.search === '?key=offline-integration-key'
    ) {
      const encoded = /(?:^|&)refresh_token=([^&]+)/.exec(options.body)?.[1];
      const id = subject(decodeURIComponent(encoded || ''));
      return id
        ? reply(200, {
            user_id: id,
            id_token: `offline-id-${id}`,
            refresh_token: `offline-refresh-${id}`,
            expires_in: '3600',
          })
        : reply(400, { error: { message: 'INVALID_REFRESH_TOKEN' } });
    }
    if (endpoint.origin !== 'http://127.0.0.1:5999')
      throw new Error('Unexpected isolated transport destination');
    if (path === '/api/firebase-auth/register') {
      const id = inputSubject(JSON.parse(options.body));
      return id
        ? reply(200, {
            userId: id,
            emailVerificationRequired: true,
            verificationEmailSent: false,
          })
        : reply(400, {});
    }
    const id = subject(
      (options.headers?.Authorization || '').replace(/^Bearer /, ''),
    );
    if (!id) return reply(401, {});
    if (path === '/api/firebase-session/me') {
      if (scenario === 'unavailable') return reply(503, {});
      if (scenario === 'denied' || scenario === 'verification')
        return reply(403, {});
      return reply(200, { success: true, userId: id });
    }
    if (path === '/api/firebase-auth/sync-verification')
      return scenario === 'verification'
        ? reply(400, { success: false, message: 'Unavailable or unverified' })
        : reply(200, { success: true });
    throw new Error('Unexpected isolated transport path');
  }
  return {
    setScenario(value) {
      if (
        ![
          'eligible',
          'verification',
          'denied',
          'unavailable',
          'storageFailure',
        ].includes(value)
      )
        throw new Error('Unknown fixture scenario');
      scenario = value;
    },
    getInvalidationCount: () => invalidations,
    createAdapter({ onAccountInvalidated } = {}) {
      return createFirebaseSessionAdapter({
        baseUrl: 'http://127.0.0.1:5999/api',
        apiKey: 'offline-integration-key',
        fetchImpl,
        storage: {
          readToken: async () => saved,
          saveToken: async token => {
            saved = token;
          },
          clearToken: async () => {
            if (scenario === 'storageFailure')
              throw new Error('Fixture storage failure');
            saved = null;
          },
        },
        onAccountInvalidated: scope => {
          invalidations += 1;
          onAccountInvalidated?.(scope);
        },
      });
    },
  };
}
