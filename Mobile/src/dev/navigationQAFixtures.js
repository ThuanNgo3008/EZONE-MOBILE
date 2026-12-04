import { ROUTES } from '../app/navigation/routes';
import { SESSION_STATES as S } from '../app/navigation/sessionContract';
import {
  chatRooms,
  chatMessages,
  conversationNumbersByRoomId,
} from './chatFixtures';

export const QA_LAYOUTS = Object.freeze({
  signedOut: S.SIGNED_OUT,
  verification: S.VERIFICATION_REQUIRED,
  app: S.AUTHENTICATED,
  bootstrap: S.BOOTSTRAPPING,
  unavailable: S.RESTORE_UNAVAILABLE,
  ineligible: S.ACCOUNT_INELIGIBLE,
});
/** Layout selectors are not authentication. Never expose an eligible fixture in release. */
export function navigationQASession(layout, revision = 0) {
  if (!__DEV__ || !Object.hasOwn(QA_LAYOUTS, layout))
    return Object.freeze({ status: S.BOOTSTRAPPING, accountKey: null });
  return Object.freeze({
    status: QA_LAYOUTS[layout],
    accountKey: ['app', 'verification'].includes(layout)
      ? 'offline-qa-layout-' + revision
      : null,
  });
}

/** DEV ONLY. No request functions, token stores, Firebase provider or business outcomes. */
export function navigationQABindings({
  t,
  navigate,
  record,
  scene = 'ready',
  older = false,
  onOlder,
  revealedLayout = false,
}) {
  if (!__DEV__) return () => null;
  const privateLabelsByRoomId = Object.fromEntries(
    Object.entries(conversationNumbersByRoomId).map(([id, number]) => [
      id,
      t('chat.conversationLabel', { number }),
    ]),
  );
  const ignored = () =>
    record('Offline fixture intent only. No request or business result.');
  const commonMatching = {
    youIdentifier: 'Anonymous Fox',
    partnerIdentifier: 'Anonymous Panda',
  };
  return ({ route, navigate: checkedNavigate }) => {
    const open = checkedNavigate || navigate;
    const room = chatRooms.find(r => r.roomId === route.params?.roomId);
    const roomProps = room
      ? {
          roomId: room.roomId,
          room,
          privateDisplayLabel: privateLabelsByRoomId[room.roomId],
          messages: chatMessages(room.roomId, { long: true, older }),
          nextCursor: older ? null : 'offline-older-page',
          onLoadOlder: onOlder,
        }
      : null;
    switch (route.name) {
      case ROUTES.LOGIN:
      case ROUTES.REGISTER:
        return { onSubmit: ignored }; // Never retain or record form values.
      case ROUTES.EMAIL_VERIFICATION:
        return {
          email: 'student@example.invalid',
          onRefresh: ignored,
          onResend: ignored,
        };
      case ROUTES.HOME:
        return { onRandomMatch: () => open(ROUTES.RANDOM_MATCHING) };
      case ROUTES.CHAT_ROOM_LIST:
        return {
          rooms: chatRooms,
          privateLabelsByRoomId,
          onOpenRoom: id =>
            open(
              chatRooms.find(r => r.roomId === id)?.status === 'Closed'
                ? ROUTES.CHAT_HISTORY
                : ROUTES.ANONYMOUS_CHAT,
              { roomId: id },
            ),
        };
      case ROUTES.ANONYMOUS_CHAT:
        return roomProps
          ? {
              ...roomProps,
              connectionStatus: 'disconnected',
              onRoomActions: id =>
                open(ROUTES.CHAT_ROOM_DETAILS, { roomId: id }),
            }
          : null;
      case ROUTES.REVEALED_CHAT:
        // Explicit DEV presentation fixture only; never a real reveal outcome.
        if (!revealedLayout || room?.roomId !== 'preview-room-a') return null;
        return {
          ...roomProps,
          connectionStatus: 'disconnected',
          access: {
            roomId: room.roomId,
            membership: 'authorized',
            revealStatus: 'confirmed',
            disclosedFields: ['displayName'],
            identity: { displayName: 'QA Partner' },
            capabilities: {
              textChat: true,
              imageSharing: true,
              locationSharing: true,
            },
          },
          onSharing: ignored, // No upload, camera, location or API is accessed.
        };
      case ROUTES.CHAT_ROOM_DETAILS:
      case ROUTES.CHAT_HISTORY:
      case ROUTES.UNMATCH_CONFIRMATION:
      case ROUTES.REPORT_USER:
      case ROUTES.AFFINITY_IDENTITY_REVEAL:
        return roomProps; // No report/unmatch/reveal success callbacks.
      case ROUTES.RANDOM_MATCHING:
        return {
          ...commonMatching,
          requestExit: async () => {
            record(
              'Left a navigation fixture. No queue entry existed or was cancelled.',
            );
            return true;
          },
        };
      case ROUTES.READY_CONFIRMATION:
        if (route.params?.reservationId !== 'qa-reservation-1') return null;
        return {
          reservationId: 'qa-reservation-1',
          ...commonMatching,
          state: scene,
          remainingSeconds: 17,
          onReady: ignored,
          onRetry: ignored,
          requestExit: async () => {
            record(
              'Left a reservation layout fixture. No reservation was changed.',
            );
            return true;
          },
        };
      case ROUTES.MATCH_SUCCESS:
        return room && scene === 'matched'
          ? { ...commonMatching, ...roomProps, status: 'Matched' }
          : null;
      case ROUTES.MY_PROFILE:
      case ROUTES.EDIT_PROFILE:
        return {
          profile: {
            fullname: 'QA Student',
            email: 'student@example.invalid',
            majorCode: 'CIT',
            cohort: 'K22',
            anonymousAnimal: 'Anonymous Fox',
          },
        };
      case ROUTES.LOGOUT_CONFIRMATION:
        return {}; // Layout selector, not this action, controls the session fixture.
      default:
        return null; // No fabricated reveal, call, media or location authorization.
    }
  };
}
