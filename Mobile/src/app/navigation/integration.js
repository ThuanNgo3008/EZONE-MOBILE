import { ROUTES, NAVIGATORS, TABS, SUPPORT_ROUTES } from './routes';
import { ROUTE_CONTRACTS, assertRouteParams } from './routeContracts';
import { SESSION_STATES } from './sessionContract';
import {
  roomScope,
  revealedAccess,
  capability,
} from '../../features/chat/components/presentationAccess';
const id = value => typeof value === 'string' && !!value.trim();
/** Reads a trusted future provider snapshot. This does NOT validate Firebase.
 * Token presence, route params and local sign-in booleans are never classified.
 * accountKey is an opaque cache/reset key, never a route param or eligibility proof.
 */
export function sessionBranch(session) {
  const status = session?.status;
  if (!Object.values(SESSION_STATES).includes(status))
    return SESSION_STATES.BOOTSTRAPPING;
  if (
    [
      SESSION_STATES.AUTHENTICATED,
      SESSION_STATES.VERIFICATION_REQUIRED,
    ].includes(status) &&
    !id(session.accountKey)
  )
    return SESSION_STATES.BOOTSTRAPPING;
  return status;
}
export const sessionTreeKey = session =>
  JSON.stringify([
    sessionBranch(session),
    id(session?.accountKey) ? session.accountKey : null,
  ]);
export const isMatchingRoute = name =>
  [ROUTES.RANDOM_MATCHING, ROUTES.READY_CONFIRMATION].includes(name);
export function routeAvailable(name, session) {
  if (name === SUPPORT_ROUTES.APPEALS)
    return [
      SESSION_STATES.AUTHENTICATED,
      SESSION_STATES.ACCOUNT_INELIGIBLE,
    ].includes(sessionBranch(session));
  if (name === SUPPORT_ROUTES.SAFETY)
    return [SESSION_STATES.AUTHENTICATED, SESSION_STATES.ACCOUNT_INELIGIBLE].includes(sessionBranch(session));
  if (name === SUPPORT_ROUTES.REPORTS)
    return sessionBranch(session) === SESSION_STATES.AUTHENTICATED;
  const owner = ROUTE_CONTRACTS[name]?.owner,
    status = sessionBranch(session);
  if (!owner) return false;
  if (owner === NAVIGATORS.ROOT) return true;
  if (owner === NAVIGATORS.SIGNED_OUT)
    return (
      status === SESSION_STATES.SIGNED_OUT ||
      (status === SESSION_STATES.ACCOUNT_INELIGIBLE && name === ROUTES.LOGIN)
    );
  if (owner === NAVIGATORS.VERIFICATION)
    return status === SESSION_STATES.VERIFICATION_REQUIRED;
  return status === SESSION_STATES.AUTHENTICATED;
}
/** Selectors may only return cached, caller-authorized props/callbacks. No hooks,
 * service calls, promises or mutations during render. Scope by room/reservation,
 * not one global current room. null means integration unavailable.
 */
export function scopedBinding(route, binding) {
  assertRouteParams(route.name, route.params);
  if (
    !binding ||
    typeof binding !== 'object' ||
    Array.isArray(binding) ||
    typeof binding.then === 'function'
  )
    return null;
  const params = route.params || {};
  if (params.roomId && binding.roomId !== params.roomId) return null;
  if (params.reservationId && binding.reservationId !== params.reservationId)
    return null;
  if (params.kind && binding.kind !== undefined && binding.kind !== params.kind)
    return null;
  if (
    params.roomId &&
    route.name !== ROUTES.MATCH_SUCCESS &&
    !roomScope(binding.room, params.roomId)
  )
    return null;
  if (route.name === ROUTES.CHAT_HISTORY && binding.room.status !== 'Closed')
    return null;
  return binding;
}
export function canOpen(name, params, session, binding) {
  try {
    assertRouteParams(name, params);
  } catch {
    return false;
  }
  if (!routeAvailable(name, session)) return false;
  if (name === ROUTES.MATCH_SUCCESS)
    return binding?.status === 'Matched' && binding.roomId === params.roomId;
  if (
    [
      ROUTES.REVEALED_CHAT,
      ROUTES.VOICE_VIDEO_CALL,
      ROUTES.MEDIA_LOCATION_SHARING,
    ].includes(name)
  ) {
    if (
      !roomScope(binding?.room, params.roomId) ||
      binding.roomId !== params.roomId ||
      !revealedAccess(binding.room, binding.access)
    )
      return false;
    if (name === ROUTES.VOICE_VIDEO_CALL)
      return capability(
        binding.room,
        binding.access,
        params.kind === 'voice' ? 'voiceCall' : 'videoCall',
      );
    if (name === ROUTES.MEDIA_LOCATION_SHARING)
      return capability(
        binding.room,
        binding.access,
        {
          image: 'imageSharing',
          camera: 'camera',
          location: 'locationSharing',
        }[params.kind],
      );
  }
  return true;
}
export function pureNavigationProps(name, navigation, props) {
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
  };
  const open = (target, params) => navigation.navigate(target, params);
  const result = { onBack: navigation.canGoBack() ? back : undefined };
  if (name === ROUTES.WELCOME)
    Object.assign(result, {
      onLogin: () => open(ROUTES.LOGIN),
      onRegister: () => open(ROUTES.REGISTER),
      onGuidelines: () => open(ROUTES.COMMUNITY_GUIDELINES),
      onAbout: () => open(ROUTES.ABOUT_EZONE),
    });
  if (name === ROUTES.HOME) result.onConversations = () => open(TABS.CHATS);
  if (name === ROUTES.MY_PROFILE)
    Object.assign(result, {
      onEdit: () => open(ROUTES.EDIT_PROFILE),
      onSettings: () => open(ROUTES.SETTINGS),
    });
  if (name === ROUTES.SETTINGS)
    Object.assign(result, {
      onGuidelines: () => open(ROUTES.COMMUNITY_GUIDELINES),
      onAbout: () => open(ROUTES.ABOUT_EZONE),
      onLogout: () => open(ROUTES.LOGOUT_CONFIRMATION),
      onSafety: () => open(SUPPORT_ROUTES.SAFETY),
    });
  if ([ROUTES.UNMATCH_CONFIRMATION, ROUTES.LOGOUT_CONFIRMATION].includes(name))
    result.onCancel = back;
  if (name === ROUTES.CHAT_ROOM_DETAILS && props?.room) {
    const roomId = props.room.roomId,
      closed = props.room.status === 'Closed';
    Object.assign(result, {
      onConversation: () =>
        open(closed ? ROUTES.CHAT_HISTORY : ROUTES.ANONYMOUS_CHAT, { roomId }),
      onConversations: () => open(NAVIGATORS.MAIN_TABS, { screen: TABS.CHATS }),
    });
    if (closed) result.onHistory = () => open(ROUTES.CHAT_HISTORY, { roomId });
    else
      Object.assign(result, {
        onReport: () => open(ROUTES.REPORT_USER, { roomId }),
        onUnmatchConfirmation: () =>
          open(ROUTES.UNMATCH_CONFIRMATION, { roomId }),
      });
  }
  return result;
}

/** Navigation-only helper for future adapters. A target is never proof of data. */
export function navigateChecked(
  navigation,
  name,
  params,
  session,
  getScreenProps,
) {
  const route = { name, params };
  let binding;
  try {
    assertRouteParams(name, params);
    binding = scopedBinding(route, getScreenProps?.({ route, session }));
  } catch {
    return false;
  }
  if (
    !canOpen(name, params, session, binding) ||
    (isMatchingRoute(name) && !binding)
  )
    return false;
  navigation.navigate(name, params);
  return true;
}

/** Stable stack identity. Different rooms never reuse one another's route state. */
export function routeIdentity(name, params) {
  try {
    assertRouteParams(name, params);
  } catch {
    return undefined;
  }
  if (params?.roomId)
    return JSON.stringify([params.roomId, params.kind || null]);
  return params?.reservationId;
}
