import { createNativeSharingIO } from '../features/chat/data/nativeSharingIO';
import { createSessionMatchingIntegration } from '../features/matching/data/sessionMatchingIntegration';
import { createChatHubConnection } from '../features/chat/data/signalRConnection';
import { createDemoCredentials } from './demoCredentials';

export const LOCAL_BACKEND = 'http://127.0.0.1:5044';
const AUTH = 'http://127.0.0.1:9099';
const KEY = 'fake-api-key';

/** Emulator-only fetch boundary. Nothing runs on import. Every destination is
 * allowlisted before fetch; emulator ID tokens are exchanged only in the test
 * host. The signer/private key never enters JavaScript or production config.
 */
export function createLocalAndroidFetch(network) {
  return async (url, options = {}) => {
    if (!__DEV__) throw new Error('Local Android integration unavailable');
    const target = new URL(url);
    const signIn =
      target.origin === 'https://identitytoolkit.googleapis.com' &&
      target.pathname === '/v1/accounts:signInWithPassword';
    const refresh =
      target.origin === 'https://securetoken.googleapis.com' &&
      target.pathname === '/v1/token';
    if (signIn || refresh) {
      if (target.search !== `?key=${KEY}`)
        throw new Error('Local key required');
      const local = signIn
        ? `${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${KEY}`
        : `${AUTH}/securetoken.googleapis.com/v1/token?key=${KEY}`;
      const response = await network(local, options);
      if (response.status !== 200) return response;
      const body = JSON.parse(await response.text());
      const field = refresh ? 'id_token' : 'idToken';
      const exchanged = await network(
        `${LOCAL_BACKEND}/api/test-dev-identity/exchange`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: body[field] }),
        },
      );
      if (exchanged.status !== 200) return exchanged;
      const signed = JSON.parse(await exchanged.text());
      if (typeof signed.idToken !== 'string' || !signed.idToken)
        throw new Error('Local exchange unavailable');
      body[field] = signed.idToken;
      return { status: 200, text: async () => JSON.stringify(body) };
    }
    if (target.origin !== LOCAL_BACKEND || !target.pathname.startsWith('/api/'))
      throw new Error('Unexpected local destination');
    return network(url, options);
  };
}

export function createLocalAndroidPorts({ onAccountInvalidated } = {}) {
  if (!__DEV__) throw new Error('Local Android integration unavailable');
  const credentials = createDemoCredentials();
  const network = (url, options) => fetch(url, options);
  const fetchImpl = createLocalAndroidFetch(network);
  let received = 0;
  let smartEnabled = false;
  const integration = createSessionMatchingIntegration({
    chatOptions: {
      enableSending: true,
      enableModeration: true,
      enableReveal: true,
      enableMessageMutations: true,
      sharingIO: createNativeSharingIO(),
      enableRoomMutations: false,
      sessionOptions: {
        apiKey: KEY,
        baseUrl: `${LOCAL_BACKEND}/api`,
        fetchImpl,
        onAccountInvalidated,
        storage: credentials,
      },
      createConnection(options) {
        const connection = createChatHubConnection({
          ...options,
          hubUrl: `${LOCAL_BACKEND}/firebaseChatHub`,
        });
        connection.on('ReceiveMessage', () => {
          received += 1;
        });
        return connection;
      },
    },
  });
  const post = path =>
    fetchImpl(`${LOCAL_BACKEND}/api/test-dev-identity/${path}`, {
      method: 'POST',
    });
  return {
    integration: Object.freeze({
      ...integration,
      async dispose() {
        try {
          await integration.dispose();
        } finally {
          credentials.dispose();
        }
      },
    }),
    notice: 'Local demo emulators only — real HTTP and SignalR',
    canSmartMatch: () => smartEnabled,
    async signInLocal() {
      const response = await post('bootstrap');
      if (response.status !== 200)
        throw new Error('Local bootstrap unavailable');
      const {
        email,
        password,
        smartEnabled: enabled,
      } = JSON.parse(await response.text());
      smartEnabled = enabled === true;
      return { email, password }; // only passed directly to the session action
    },
    async confirmPartner() {
      const snapshot = integration.matching.getSnapshot();
      if (snapshot.mode === 'Smart') {
        return fetchImpl(
          `${LOCAL_BACKEND}/api/test-dev-identity/local-partner-smart`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reservationId: snapshot.reservationId }),
          },
        );
      }
      if (!snapshot.reservationId) return post('local-partner-match');
      return fetchImpl(
        `${LOCAL_BACKEND}/api/test-dev-identity/local-partner-ready`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reservationId: snapshot.reservationId }),
        },
      );
    },
    diagnostics: () =>
      `RT events ${received} / ${integration.connection.getSnapshot().state}`,
  };
}
