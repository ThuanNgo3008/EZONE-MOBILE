import { ROUTE_CONTRACTS } from './routeContracts';
import { NAVIGATORS, ROUTES } from './routes';
export const FEATURE_ROUTES = Object.freeze(
  Object.keys(ROUTE_CONTRACTS).filter(
    name => ROUTE_CONTRACTS[name].owner === NAVIGATORS.APP,
  ),
);
export function featureOptions(name) {
  const matching = [ROUTES.RANDOM_MATCHING, ROUTES.READY_CONFIRMATION, ROUTES.MATCH_SUCCESS].includes(name);
  return {
    headerShown: false,
    ...([ROUTES.UNMATCH_CONFIRMATION, ROUTES.LOGOUT_CONFIRMATION].includes(name)
      ? { presentation: 'modal' }
      : {}),
    ...(matching ? { gestureEnabled: false } : {}),
    ...(matching || name === ROUTES.SMART_MATCHING || name === ROUTES.AFFINITY_IDENTITY_REVEAL
      ? { statusBarStyle: 'dark' }
      : {}),
  };
}
