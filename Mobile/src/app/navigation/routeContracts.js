import { ROUTES, NAVIGATORS, TABS, SUPPORT_ROUTES } from './routes';

/** Serializable navigation hints only. IDs NEVER establish authorization.
 * @typedef {{roomId: string}} RoomParams
 * @typedef {{reservationId: string}} ReadyParams
 * @typedef {{roomId: string, messageId?: string}} ReportParams
 * @typedef {{roomId: string, kind: 'voice'|'video'}} CallParams
 * @typedef {{roomId: string, kind: 'image'|'camera'|'location'}} SharingParams
 * All other routes take no params. Do not pass tokens, UIDs, emails, private
 * identity payloads, server results or permission flags in navigation state.
 */
const empty = Object.freeze({});
const room = Object.freeze({ roomId: 'id' });
const callKinds = Object.freeze(['voice', 'video']);
const sharingKinds = Object.freeze(['image', 'camera', 'location']);
function contract(screenNumber, owner, required = empty, optional = empty) {
  return Object.freeze({
    screenNumber,
    owner,
    required: Object.freeze(required),
    optional: Object.freeze(optional),
  });
}
export const ROUTE_CONTRACTS = Object.freeze({
  [ROUTES.SPLASH]: contract(1, NAVIGATORS.ROOT),
  [ROUTES.WELCOME]: contract(2, NAVIGATORS.SIGNED_OUT),
  [ROUTES.LOGIN]: contract(3, NAVIGATORS.SIGNED_OUT),
  [ROUTES.REGISTER]: contract(4, NAVIGATORS.SIGNED_OUT),
  [ROUTES.EMAIL_VERIFICATION]: contract(5, NAVIGATORS.VERIFICATION),
  [ROUTES.HOME]: contract(6, TABS.HOME),
  [ROUTES.RANDOM_MATCHING]: contract(7, NAVIGATORS.APP),
  [ROUTES.SMART_MATCHING]: contract(8, NAVIGATORS.APP),
  [ROUTES.READY_CONFIRMATION]: contract(9, NAVIGATORS.APP, {
    reservationId: 'id',
  }),
  [ROUTES.MATCH_SUCCESS]: contract(10, NAVIGATORS.APP, room),
  [ROUTES.CHAT_ROOM_LIST]: contract(11, TABS.CHATS),
  [ROUTES.ANONYMOUS_CHAT]: contract(12, NAVIGATORS.APP, room),
  [ROUTES.CHAT_ROOM_DETAILS]: contract(13, NAVIGATORS.APP, room),
  [ROUTES.CHAT_HISTORY]: contract(14, NAVIGATORS.APP, room),
  [ROUTES.UNMATCH_CONFIRMATION]: contract(15, NAVIGATORS.APP, room),
  [ROUTES.REPORT_USER]: contract(16, NAVIGATORS.APP, room, { messageId: 'id' }),
  [ROUTES.AFFINITY_IDENTITY_REVEAL]: contract(17, NAVIGATORS.APP, room),
  [ROUTES.REVEALED_CHAT]: contract(18, NAVIGATORS.APP, room),
  [ROUTES.VOICE_VIDEO_CALL]: contract(19, NAVIGATORS.APP, {
    roomId: 'id',
    kind: callKinds,
  }),
  [ROUTES.MEDIA_LOCATION_SHARING]: contract(20, NAVIGATORS.APP, {
    roomId: 'id',
    kind: sharingKinds,
  }),
  [ROUTES.MY_PROFILE]: contract(21, TABS.PROFILE),
  [ROUTES.EDIT_PROFILE]: contract(22, NAVIGATORS.APP),
  [ROUTES.SETTINGS]: contract(23, NAVIGATORS.APP),
  [ROUTES.LOGOUT_CONFIRMATION]: contract(24, NAVIGATORS.APP),
  [ROUTES.COMMUNITY_GUIDELINES]: contract(25, NAVIGATORS.ROOT),
  [ROUTES.ABOUT_EZONE]: contract(26, NAVIGATORS.ROOT),
});

/** Validate hint shape at a future route entry. Does not fetch data, redirect,
 * mutate params or decide session, room membership, status or reveal eligibility.
 * Throws TypeError for programmer/input errors; screens own localized recovery.
 */
export function assertRouteParams(routeName, params) {
  if (Object.values(SUPPORT_ROUTES).includes(routeName)) {
    if (
      params !== undefined &&
      (!params ||
        Object.getPrototypeOf(params) !== Object.prototype ||
        Reflect.ownKeys(params).length)
    )
      throw new TypeError('Support routes take no parameters');
    return;
  }
  if (!Object.hasOwn(ROUTE_CONTRACTS, routeName))
    throw new TypeError('Unknown product route');
  const schema = ROUTE_CONTRACTS[routeName];
  const value = params === undefined ? {} : params;
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw new TypeError('Route params must be a plain record');
  const rules = { ...schema.required, ...schema.optional };
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== 'string' || !Object.hasOwn(rules, key))
      throw new TypeError('Unexpected route parameter');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (!Object.hasOwn(descriptor, 'value'))
      throw new TypeError('Route params cannot contain accessors');
  }
  for (const [key, rule] of Object.entries(rules)) {
    if (!Object.hasOwn(value, key)) {
      if (Object.hasOwn(schema.required, key))
        throw new TypeError(`Missing route parameter: ${key}`);
      continue;
    }
    const entry = value[key];
    if (
      rule === 'id'
        ? typeof entry !== 'string' || !entry.trim()
        : !rule.includes(entry)
    )
      throw new TypeError(`Invalid route parameter: ${key}`);
  }
}
