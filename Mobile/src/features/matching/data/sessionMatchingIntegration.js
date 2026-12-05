import { createSessionChatIntegration } from '../../chat/data/sessionChatIntegration';
import { createMatchingApi } from './matchingApi';
import { createMatchingCoordinator } from './matchingCoordinator';
/** Explicit/unmounted owner, reusing ONE existing session and Chat integration.
 * All native/network/clock dependencies must be injected by an approved caller.
 */
export function createSessionMatchingIntegration({
  chatOptions,
  coordinatorOptions = {},
}) {
  let request, matching;
  const chat = createSessionChatIntegration({
    ...chatOptions,
    installMatchingRequest: value => {
      request = value;
    },
    sessionOptions: {
      ...chatOptions.sessionOptions,
      onAccountInvalidated: event => {
        matching?.invalidate();
        chatOptions.sessionOptions.onAccountInvalidated?.(event);
      },
    },
  });
  matching = createMatchingCoordinator({
    ...coordinatorOptions,
    api: createMatchingApi({ authorizedRequest: request }),
    resolveRoom: async id => {
      const receipt = await chat.store.loadRoom(id);
      return receipt.accepted ? chat.store.getSnapshot().rooms[id]?.room : null;
    },
  });
  const sync = snapshot => {
    if (snapshot.status === 'authenticated' && snapshot.pending) return;
    matching.setSession(snapshot);
  };
  const unsubscribe = chat.session.subscribe(sync);
  sync(chat.session.getSnapshot());
  return Object.freeze({
    ...chat,
    matching,
    async dispose() {
      unsubscribe();
      matching.dispose();
      return chat.dispose();
    },
  });
}
