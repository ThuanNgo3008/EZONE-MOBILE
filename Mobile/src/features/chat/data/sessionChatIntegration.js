import { createFirebaseSessionAdapter } from '../../../app/session/sessionAdapter';
import { createChatApi } from './chatApi';
import { createChatStore } from './chatStore';
import { createChatConnectionManager } from './chatConnectionManager';
import { createChatHubConnection } from './signalRConnection';

/** Explicit, inert, UNMOUNTED composition. All production/native configuration,
 * storage and network dependencies must be supplied by a separately approved root.
 */
export function createSessionChatIntegration({
  sessionOptions,
  hubUrl,
  createConnection,
  connectionOptions = {},
  installMatchingRequest,
  installProfileRequest,
  installPushRequest,
  enableSending = false,
  enableRoomMutations = false,
  enableModeration = false,
  enableReveal = false,
  enableMessageMutations = false,
  sharingIO,
  callingMedia,
}) {
  let ports;
  let manager;
  let store;
  const session = createFirebaseSessionAdapter({
    ...sessionOptions,
    sharingTransfer: sharingIO?.transfer,
    installPrivateMatchingPort: installMatchingRequest,
    installPrivateChatPorts(value) {
      ports = value;
      installProfileRequest?.(value.authorizedProfileRequest);
      installPushRequest?.(value.authorizedPushRequest);
    },
    onAccountInvalidated(event) {
      store?.invalidateAccount();
      manager?.invalidateAccount();
      sharingIO?.clear?.();
      sessionOptions.onAccountInvalidated?.(event);
    },
  });
  const api = createChatApi({
    authorizedRequest: ports.authorizedRequest,
    authorizedNicknameRequest: ports.authorizedNicknameRequest,
    authorizedReadReceiptRequest: ports.authorizedReadReceiptRequest,
    authorizedSharingRequest: sharingIO
      ? ports.authorizedSharingRequest
      : undefined,
    authorizedSharingTransfer: sharingIO
      ? ports.authorizedSharingTransfer
      : undefined,
    authorizedMessageMutation:
      enableMessageMutations === true
        ? ports.authorizedMessageMutation
        : undefined,
    authorizedRevealRequest:
      enableReveal === true ? ports.authorizedRevealRequest : undefined,
    authorizedModerationRequest:
      enableModeration === true ? ports.authorizedModerationRequest : undefined,
    authorizedSendRequest:
      enableSending === true ? ports.authorizedSendRequest : undefined,
    authorizedRoomMutation:
      enableRoomMutations === true ? ports.authorizedRoomMutation : undefined,
  });
  store = createChatStore({
    api,
    enableSharing: !!sharingIO,
    enableSending,
    enableMessageMutations,
    enableReveal,
    enableRoomMutations,
    enableModeration,
    onAccountBanned: () => {
      manager?.invalidateAccount();
      session.refreshSession().catch(() => {});
    },
    onRoomClosed: roomId => manager?.closeRoom(roomId),
    onAccessSuspended: () => manager?.invalidateAccount(),
  });
  manager = createChatConnectionManager({
    ...connectionOptions,
    store,
    callingMedia,
    createAccessTokenFactory: ports.createAccessTokenFactory,
    createConnection:
      createConnection ||
      (options => createChatHubConnection({ ...options, hubUrl })),
  });
  const update = snapshot => {
    // A pending operation is not fresh evidence to reopen a suspended Chat scope.
    if (snapshot.status === 'authenticated' && snapshot.pending) return;
    store.setSession(snapshot);
    manager.setSession(snapshot);
  };
  const unsubscribe = session.subscribe(update);
  update(session.getSnapshot());
  return Object.freeze({
    sharingIO,
    renderCallVideo: callingMedia?.renderComponent,
    session,
    store,
    connection: manager,
    async dispose() {
      unsubscribe();
      session.dispose();
      store.dispose();
      return manager.dispose();
    },
  });
}
