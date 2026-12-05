import { createFirebaseSessionAdapter } from './sessionAdapter';
import { createCredentialManager } from './credentialManager';

let nativeCredentials;
let nativeOwner;

/** Explicit native composition boundary. Importing this file does not load
 * Keychain/config or instantiate an adapter. App.jsx does not import it.
 */
export function createNativeFirebaseSessionAdapter({
  onAccountInvalidated,
} = {}) {
  const { API_BASE_URL, FIREBASE_API_KEY } = require('../../constants/config');
  const {
    getFirebaseRefreshToken,
    saveFirebaseSession,
    clearFirebaseSession,
  } = require('../../services/firebaseStorage');
  if (!nativeCredentials)
    nativeCredentials = createCredentialManager({
      readToken: getFirebaseRefreshToken,
      async saveToken(token) {
        await saveFirebaseSession(token);
        // Existing wrapper discards Keychain's boolean return. Verify the result
        // inside the same serialized manager task instead of changing that service.
        if ((await getFirebaseRefreshToken()) !== token)
          throw new Error('Credential write failed');
      },
      async clearToken() {
        await clearFirebaseSession();
        if ((await getFirebaseRefreshToken()) !== null)
          throw new Error('Credential deletion failed');
      },
    });
  // Replace an obsolete owner without permitting its in-flight native clear to
  // overtake a new owner's save. The SAME queue survives owner disposal/remount.
  nativeOwner?.dispose();
  nativeOwner = createFirebaseSessionAdapter({
    baseUrl: API_BASE_URL,
    apiKey: FIREBASE_API_KEY,
    fetchImpl: (url, options) => fetch(url, options),
    onAccountInvalidated,
    credentialManager: nativeCredentials,
  });
  return nativeOwner;
}
