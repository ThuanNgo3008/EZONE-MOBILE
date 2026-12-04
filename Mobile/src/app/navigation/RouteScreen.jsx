import React, { useRef, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import { AppText, AppButton, ScreenContainer } from '../../shared/ui';
import { useTranslation } from '../../shared/i18n';
import { ROUTES, NAVIGATORS, TABS } from './routes';
import { SESSION_STATES } from './sessionContract';
import { assertRouteParams } from './routeContracts';
import { SCREEN_COMPONENTS } from './screenRegistry';
import { navigationCopy } from './navigationCopy';
import {
  scopedBinding,
  routeAvailable,
  canOpen,
  pureNavigationProps,
  isMatchingRoute,
  navigateChecked,
  sessionTreeKey,
} from './integration';
import { useNavigationIntegration } from './NavigationIntegration';
import { useDevelopmentChatRoute } from './DevelopmentChatRoutes';

export default function RouteScreen({ route, navigation, tabRoot = false }) {
  const DevelopmentOnly = useDevelopmentChatRoute(route.name);
  const { language } = useTranslation();
  const { session, getScreenProps, sessionActions, routeComponents } =
    useNavigationIntegration();
  const DevelopmentChat = routeComponents?.[route.name] || DevelopmentOnly;
  const [exitError, setExitError] = useState(false);
  const [completedExit, setCompletedExit] = useState(null);
  const exiting = useRef(false);
  const active = useRef(true);
  const exitScope = useRef();
  React.useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);
  let valid = routeAvailable(route.name, session),
    binding = null;
  try {
    assertRouteParams(route.name, route.params);
  } catch {
    valid = false;
  }
  if (valid)
    binding = scopedBinding(
      route,
      getScreenProps?.({
        route,
        session,
        navigate: (name, params) =>
          navigateChecked(navigation, name, params, session, getScreenProps),
      }),
    );
  exitScope.current = JSON.stringify([
    sessionTreeKey(session),
    route.key,
    valid ? route.params : null,
  ]);
  if (
    valid &&
    [
      ROUTES.REVEALED_CHAT,
      ROUTES.VOICE_VIDEO_CALL,
      ROUTES.MEDIA_LOCATION_SHARING,
    ].includes(route.name) &&
    !canOpen(route.name, route.params, session, binding)
  )
    binding = null;
  // An explicitly opted-in matching route owns its coordinator-aware removal
  // guard. Do not also apply the legacy presentation-binding cancellation guard.
  const guardedExit =
    valid && isMatchingRoute(route.name) && !!binding && !DevelopmentChat;
  const confirmedMatch =
    valid &&
    !DevelopmentChat &&
    route.name === ROUTES.MATCH_SUCCESS &&
    canOpen(route.name, route.params, session, binding);
  React.useEffect(() => {
    if (
      confirmedMatch &&
      completedExit !== null &&
      completedExit === exitScope.current
    )
      navigation.reset({
        index: 1,
        routes: [
          { name: NAVIGATORS.MAIN_TABS, params: { screen: TABS.CHATS } },
          {
            name: ROUTES.ANONYMOUS_CHAT,
            params: { roomId: route.params.roomId },
          },
        ],
      });
  }, [completedExit, confirmedMatch, navigation, route.params?.roomId]);
  usePreventRemove(
    guardedExit || (confirmedMatch && completedExit !== exitScope.current),
    async ({ data }) => {
      if (confirmedMatch) {
        setCompletedExit(exitScope.current);
        return;
      }
      if (exiting.current) return;
      if (typeof binding?.requestExit !== 'function') {
        setExitError(true);
        return;
      }
      exiting.current = true;
      setExitError(false);
      const scope = exitScope.current;
      try {
        // The owner must reconcile cancellation/Matched/expiry before returning true.
        const allowed = await binding.requestExit({
          reservationId: route.params?.reservationId,
          action: data.action,
        });
        if (active.current && exitScope.current === scope && allowed === true)
          navigation.dispatch(data.action);
      } catch {
        if (active.current) setExitError(true);
      } finally {
        exiting.current = false;
      }
    },
  );
  const back = () => {
    if (navigation.canGoBack()) navigation.goBack();
  };
  if (!valid || (isMatchingRoute(route.name) && !binding))
    return (
      <ScreenContainer>
        <AppText>{navigationCopy(language, 'invalid')}</AppText>
        <AppButton
          title={navigationCopy(language, 'back')}
          onPress={back}
          disabled={!navigation.canGoBack()}
        />
      </ScreenContainer>
    );
  if (DevelopmentChat)
    return (
      <DevelopmentChat
        route={route}
        navigation={navigation}
        tabRoot={tabRoot}
        selectedAnimal={isMatchingRoute(route.name) ? binding?.selectedAnimal : undefined}
      />
    );
  const Screen = SCREEN_COMPONENTS[route.name];
  const props = {
    ...pureNavigationProps(route.name, navigation, binding),
    ...(binding || {}),
    ...(route.params || {}),
  };
  delete props.requestExit;
  if (tabRoot) {
    props.safeAreaEdges = ['top', 'left', 'right'];
    props.onBack = undefined;
  }
  if (route.name === ROUTES.READY_CONFIRMATION)
    props.state = binding?.state || 'uncertain';
  if (isMatchingRoute(route.name)) {
    props.onBack = guardedExit && !binding.requestExit ? undefined : back;
    props.onCancel = guardedExit && !binding.requestExit ? undefined : back;
  }
  if (!binding && route.name === ROUTES.CHAT_ROOM_LIST)
    props.error = navigationCopy(language, 'pending');
  if (route.name === ROUTES.MATCH_SUCCESS) {
    props.status = confirmedMatch ? 'Matched' : undefined;
    props.onContinue = confirmedMatch
      ? () => setCompletedExit(exitScope.current)
      : undefined;
    if (confirmedMatch) props.onBack = props.onContinue;
  }
  const ineligible =
    route.name === ROUTES.LOGIN &&
    session.status === SESSION_STATES.ACCOUNT_INELIGIBLE;
  if (ineligible) {
    props.onSubmit = undefined;
    props.onBack = undefined;
    props.error = navigationCopy(language, 'ineligible');
  }
  return (
    <View style={styles.root}>
      <Screen {...props} />
      {ineligible && !(props.accountBanned && props.onAccountSignOut) ? (
        <View style={styles.error}>
          <AppButton
            title={navigationCopy(language, 'signOut')}
            onPress={sessionActions.signOut}
            disabled={!sessionActions.signOut}
          />
          {sessionActions.reviewRestriction ? (
            <AppButton
              title={navigationCopy(language, 'restriction')}
              variant="text"
              onPress={sessionActions.reviewRestriction}
            />
          ) : null}
        </View>
      ) : null}
      {exitError ? (
        <AppText accessibilityLiveRegion="polite" style={styles.error}>
          {navigationCopy(language, 'pending')}
        </AppText>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({ root: { flex: 1 }, error: { padding: 16 } });
export const BOUND_SCREENS = Object.freeze(
  Object.fromEntries(
    Object.keys(SCREEN_COMPONENTS).map(name => {
      function BoundScreen(props) {
        return <RouteScreen {...props} />;
      }
      BoundScreen.displayName = 'NavigationBinding(' + name + ')';
      return [name, BoundScreen];
    }),
  ),
);
