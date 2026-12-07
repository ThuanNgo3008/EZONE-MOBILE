import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { AppNotice, AppButton } from '../../shared/ui';
import { useTranslation } from '../../shared/i18n';
import { ROUTES, NAVIGATORS, SUPPORT_ROUTES } from './routes';
import AppealsScreen from '../../features/profile/screens/AppealsScreen';
import { MyReportsScreen, SafetySupportScreen } from '../../features/profile/screens/SafetySupportScreens';
import { routeAvailable } from './integration';
import { assertRouteParams } from './routeContracts';
import { SESSION_STATES } from './sessionContract';
import { sessionBranch, sessionTreeKey } from './integration';
import {
  NavigationIntegration,
  useNavigationIntegration,
} from './NavigationIntegration';
import { BOUND_SCREENS } from './RouteScreen';
import { SCREEN_COMPONENTS } from './screenRegistry';
import SignedOutNavigator from './SignedOutNavigator';
import VerificationRequiredNavigator from './VerificationRequiredNavigator';
import AuthenticatedNavigator from './AuthenticatedNavigator';
import { navigationCopy } from './navigationCopy';
const Stack = createNativeStackNavigator();
function SafetyRoute({ route, navigation }) {
  const { session, getScreenProps } = useNavigationIntegration();
  if (!routeAvailable(route.name, session)) return null;
  try { assertRouteParams(route.name, route.params); } catch { return null; }
  const onBack = () => navigation.goBack();
  if (route.name === SUPPORT_ROUTES.SAFETY) {
    const props = getScreenProps?.({ route, session }) || {};
    return (
      <SafetySupportScreen
        {...props}
        onBack={onBack}
        onReports={session.status === SESSION_STATES.AUTHENTICATED
          ? () => navigation.navigate(SUPPORT_ROUTES.REPORTS) : undefined}
        onAppeals={() => navigation.navigate(SUPPORT_ROUTES.APPEALS)}
      />
    );
  }
  const loadReports = getScreenProps?.({ route, session })?.loadReports;
  return <MyReportsScreen key={sessionTreeKey(session)} onBack={onBack} loadReports={loadReports} />;
}
function AppealsRoute({ route, navigation }) {
  const { session, getScreenProps } = useNavigationIntegration();
  let valid = routeAvailable(SUPPORT_ROUTES.APPEALS, session);
  try {
    assertRouteParams(SUPPORT_ROUTES.APPEALS, route.params);
  } catch {
    valid = false;
  }
  const props = valid ? getScreenProps?.({ route, session }) : null;
  if (!props) return null;
  return (
    <AppealsScreen
      key={sessionTreeKey(session)}
      {...props}
      onBack={() => navigation.goBack()}
      onGuidelines={() => navigation.navigate(ROUTES.COMMUNITY_GUIDELINES)}
    />
  );
}
function BootstrapRoute() {
  const { session, sessionActions, getScreenProps } = useNavigationIntegration();
  const { language } = useTranslation();
  const Splash = SCREEN_COMPONENTS[ROUTES.SPLASH];
  const unavailable = session.status === SESSION_STATES.RESTORE_UNAVAILABLE;
  const notice = unavailable
    ? getScreenProps?.({ route: { name: ROUTES.SPLASH }, session })?.notice
    : undefined;
  return (
    <View style={styles.root}>
      <Splash />
      {unavailable ? (
        <View style={styles.notice}>
          <AppNotice tone={notice ? 'info' : 'error'}>
            {notice || navigationCopy(language, 'restore')}
          </AppNotice>
          <AppButton
            title={navigationCopy(language, 'retry')}
            onPress={sessionActions.retry}
            disabled={!sessionActions.retry}
          />
          <AppButton
            title={navigationCopy(language, 'signOut')}
            onPress={sessionActions.signOut}
            disabled={!sessionActions.signOut}
            variant="text"
          />
        </View>
      ) : null}
    </View>
  );
}
function SignedOutBranch() {
  const { session, entryRoute } = useNavigationIntegration();
  return (
    <SignedOutNavigator
      entryRoute={entryRoute}
      ineligible={session.status === SESSION_STATES.ACCOUNT_INELIGIBLE}
    />
  );
}
/** UNMOUNTED. Eventual owner supplies SafeAreaProvider > LanguageProvider >
 * VerifiedSessionProvider > one NavigationContainer > this navigator.
 * No container, language provider, auth mock or service initialization here.
 */
export default function RootNavigator({
  session: input,
  getScreenProps,
  routeComponents,
  sessionActions = {},
  entryRoute = ROUTES.WELCOME,
}) {
  const status = sessionBranch(input);
  const session = useMemo(() => ({ ...input, status }), [input, status]);
  const value = useMemo(
    () => ({
      session,
      getScreenProps,
      sessionActions,
      entryRoute,
      routeComponents,
    }),
    [session, getScreenProps, sessionActions, entryRoute, routeComponents],
  );
  return (
    <NavigationIntegration value={value}>
      <Stack.Navigator
        key={sessionTreeKey(session)}
        screenOptions={{ headerShown: false }}
      >
        {status === SESSION_STATES.AUTHENTICATED ? (
          <Stack.Screen
            name={NAVIGATORS.APP}
            component={AuthenticatedNavigator}
          />
        ) : status === SESSION_STATES.VERIFICATION_REQUIRED ? (
          <Stack.Screen
            name={NAVIGATORS.VERIFICATION}
            component={VerificationRequiredNavigator}
          />
        ) : status === SESSION_STATES.SIGNED_OUT ||
          status === SESSION_STATES.ACCOUNT_INELIGIBLE ? (
          <Stack.Screen
            name={NAVIGATORS.SIGNED_OUT}
            component={SignedOutBranch}
          />
        ) : (
          <Stack.Screen name={ROUTES.SPLASH} component={BootstrapRoute} />
        )}
        <Stack.Screen
          name={ROUTES.COMMUNITY_GUIDELINES}
          component={BOUND_SCREENS[ROUTES.COMMUNITY_GUIDELINES]}
        />
        <Stack.Screen
          name={ROUTES.ABOUT_EZONE}
          component={BOUND_SCREENS[ROUTES.ABOUT_EZONE]}
        />
        {status === SESSION_STATES.AUTHENTICATED || status === SESSION_STATES.ACCOUNT_INELIGIBLE ? (
          <Stack.Screen name={SUPPORT_ROUTES.SAFETY} component={SafetyRoute} />
        ) : null}
        {status === SESSION_STATES.AUTHENTICATED ? (
          <>
            <Stack.Screen name={SUPPORT_ROUTES.REPORTS} component={SafetyRoute} />
          </>
        ) : null}
        {status === SESSION_STATES.AUTHENTICATED ||
        status === SESSION_STATES.ACCOUNT_INELIGIBLE ? (
          <Stack.Screen
            name={SUPPORT_ROUTES.APPEALS}
            component={AppealsRoute}
          />
        ) : null}
      </Stack.Navigator>
    </NavigationIntegration>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  notice: { padding: 24, gap: 12 },
});
