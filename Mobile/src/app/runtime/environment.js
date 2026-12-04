import { NativeModules } from 'react-native';

const realProject = 'ezone-afa80';

export function resolveEnvironment(raw = {}) {
  const local = raw.localDemo === true;
  const localFirebaseHttps = raw.localFirebaseHttps === true;
  const backend = local ? 'http://127.0.0.1:5044' : raw.backend;
  const apiKey = local ? 'fake-api-key' : raw.firebaseKey;
  if (!backend || !apiKey) throw new Error('environment_unavailable');
  const url = new URL(backend);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== '/'
  ) {
    throw new Error('environment_unavailable');
  }
  if (
    !local &&
    (raw.firebaseProject !== realProject ||
      !/^AIza[\w-]{35}$/.test(apiKey) ||
      url.protocol !== 'https:' ||
      (localFirebaseHttps
        ? url.origin !== 'https://localhost:5443'
        : !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname) ||
          /(?:^|\.)(?:localhost|local)$/i.test(url.hostname)))
  ) {
    throw new Error('environment_unavailable');
  }
  return Object.freeze({
    local,
    backend: url.origin,
    apiKey,
    smartEnabled: true,
  });
}
export const nativeEnvironment = () =>
  resolveEnvironment(
    NativeModules.EZoneEnvironment?.getConstants?.() ||
      NativeModules.EZoneEnvironment,
  );
/** This adapter is only selected by the explicitly named native localDemo build.
 * It performs real emulator authentication and test-host exchange, never fixture success.
 */
export function localEmulatorFetch(network) {
  return async (url, options = {}) => {
    const target = new URL(url);
    const signIn =
      target.origin === 'https://identitytoolkit.googleapis.com' &&
      target.pathname === '/v1/accounts:signInWithPassword';
    const reset =
      target.origin === 'https://identitytoolkit.googleapis.com' &&
      target.pathname === '/v1/accounts:sendOobCode';
    const refresh =
      target.origin === 'https://securetoken.googleapis.com' &&
      target.pathname === '/v1/token';
    if (signIn || refresh || reset) {
      if (target.search !== '?key=fake-api-key')
        throw new Error('local_destination_rejected');
      const response = await network(
        'http://127.0.0.1:9099/' +
          (!refresh
            ? 'identitytoolkit.googleapis.com' + target.pathname
            : 'securetoken.googleapis.com/v1/token') +
          '?key=fake-api-key',
        options,
      );
      if (reset || response.status !== 200) return response;
      const body = JSON.parse(await response.text());
      const field = refresh ? 'id_token' : 'idToken';
      const exchanged = await network(
        'http://127.0.0.1:5044/api/test-dev-identity/exchange',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: body[field] }),
        },
      );
      if (exchanged.status !== 200) return exchanged;
      const signed = JSON.parse(await exchanged.text());
      if (typeof signed.idToken !== 'string' || !signed.idToken)
        throw new Error('local_exchange_unavailable');
      body[field] = signed.idToken;
      return { status: 200, text: async () => JSON.stringify(body) };
    }
    if (
      target.origin !== 'http://127.0.0.1:5044' ||
      !target.pathname.startsWith('/api/') ||
      target.pathname.startsWith('/api/test-dev-identity/')
    )
      throw new Error('local_destination_rejected');
    return network(url, options);
  };
}
