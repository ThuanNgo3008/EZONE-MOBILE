import { createFirebaseSessionAdapter } from './sessionAdapter';

/** Compatibility facade for the existing offline exercises. Production uses the
 * native composition factory. Both exercise the SAME session coordinator.
 */
export function createOfflineSignInCoordinator(options) {
  let token = null;
  const adapter = createFirebaseSessionAdapter({
    ...options,
    storage: {
      readToken: async () => token,
      saveToken: async value => {
        token = value;
      },
      clearToken: async () => {
        token = null;
      },
    },
  });
  return {
    signIn: adapter.signIn,
    signOutLocally: adapter.signOut,
    getNavigationSession: adapter.getNavigationSession,
    dispose: adapter.dispose,
  };
}
