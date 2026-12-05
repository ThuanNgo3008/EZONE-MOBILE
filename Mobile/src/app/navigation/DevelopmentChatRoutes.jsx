import React, { createContext, useContext } from 'react';
import { ROUTES } from './routes';
const Context = createContext(null);
const development = () => typeof __DEV__ !== 'undefined' && __DEV__;
const allowed = new Set([
  ROUTES.CHAT_ROOM_LIST,
  ROUTES.ANONYMOUS_CHAT,
  ROUTES.CHAT_ROOM_DETAILS,
  ROUTES.CHAT_HISTORY,
  ROUTES.AFFINITY_IDENTITY_REVEAL,
  ROUTES.REVEALED_CHAT,
]);
const matching = new Set([
  ROUTES.RANDOM_MATCHING,
  ROUTES.READY_CONFIRMATION,
  ROUTES.MATCH_SUCCESS,
]);
const mutations = new Set([ROUTES.REPORT_USER, ROUTES.UNMATCH_CONFIRMATION]);
/** No fixtures, services or fallback activation. Only an explicitly opted-in
 * development owner can supply components for the four existing Chat routes.
 */
export function DevelopmentChatRoutes({
  enabled = false,
  components,
  matchingEnabled = false,
  mutationsEnabled = false,
  children,
}) {
  return (
    <Context.Provider
      value={
        development() && enabled === true
          ? {
              components,
              matchingEnabled: matchingEnabled === true,
              mutationsEnabled: mutationsEnabled === true,
            }
          : null
      }
    >
      {children}
    </Context.Provider>
  );
}
export function useDevelopmentChatRoute(name) {
  const value = useContext(Context);
  const components = value?.components;
  return development() &&
    (allowed.has(name) ||
      (value?.matchingEnabled && matching.has(name)) ||
      (value?.mutationsEnabled && mutations.has(name))) &&
    components &&
    Object.hasOwn(components, name)
    ? components[name]
    : null;
}
