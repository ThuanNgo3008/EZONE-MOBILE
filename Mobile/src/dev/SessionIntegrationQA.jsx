import React, { useMemo, useRef } from 'react';
import { ScrollView, View, StyleSheet } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { NavigationContainer } from '@react-navigation/native';
import { LanguageProvider, useTranslation } from '../shared/i18n';
import { AppText, AppButton } from '../shared/ui';
import { colors } from '../shared/theme';
import RootNavigator from '../app/navigation/RootNavigator';
import { ROUTES } from '../app/navigation/routes';
import {
  VerifiedSessionProvider,
  useVerifiedSession,
} from '../app/session/VerifiedSessionProvider';
import { navigationQABindings } from './navigationQAFixtures';
import {
  createSessionIntegrationPorts,
  fixtureInput,
} from './sessionIntegrationPorts';

/** Explicit opt-in only. No native adapter, network, Keychain or persisted session. */
export default function SessionIntegrationQA() {
  if (!__DEV__) return null;
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <SessionOwner />
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
function SessionOwner() {
  const ports = useRef(null);
  if (!ports.current) ports.current = createSessionIntegrationPorts();
  return (
    <VerifiedSessionProvider createAdapter={ports.current.createAdapter}>
      <IntegratedNavigation ports={ports.current} />
    </VerifiedSessionProvider>
  );
}
function IntegratedNavigation({ ports }) {
  const { session, actions, isPending, error } = useVerifiedSession();
  const { t } = useTranslation();
  const bindings = useMemo(() => {
    const fixtures = navigationQABindings({ t, record: () => {} });
    return context => {
      const name = context.route.name;
      if (name === ROUTES.LOGIN)
        return { onSubmit: actions.signIn, loading: isPending };
      if (name === ROUTES.REGISTER)
        return { onSubmit: actions.register, loading: isPending };
      if (name === ROUTES.EMAIL_VERIFICATION)
        return { onRefresh: actions.refreshVerificationStatus };
      if (name === ROUTES.LOGOUT_CONFIRMATION)
        return { onConfirm: actions.signOut, loading: isPending };
      if (
        [
          ROUTES.CHAT_ROOM_LIST,
          ROUTES.ANONYMOUS_CHAT,
          ROUTES.CHAT_ROOM_DETAILS,
          ROUTES.CHAT_HISTORY,
          ROUTES.MY_PROFILE,
        ].includes(name)
      )
        return fixtures(context);
      return null; // No matching/reveal/report/edit/call execution fixtures.
    };
  }, [t, actions, isPending]);
  const select = (scenario, operation) => async () => {
    ports.setScenario(scenario);
    await operation();
  };
  const control = (title, onPress) => (
    <AppButton key={title} title={title} variant="text" onPress={onPress} />
  );
  return (
    <View style={styles.root}>
      <SafeAreaView edges={['top']} style={styles.rail}>
        <AppText variant="labelSmall">
          Isolated session integration — fake I/O only
        </AppText>
        <AppText accessibilityLiveRegion="polite">
          {session.status}
          {error ? ' / operation unavailable' : ''}
        </AppText>
        <ScrollView
          horizontal
          style={styles.controls}
          keyboardShouldPersistTaps="handled"
        >
          {control(
            'Fixture A',
            select('eligible', () => actions.signIn(fixtureInput('a'))),
          )}
          {control(
            'Fixture B',
            select('eligible', () => actions.signIn(fixtureInput('b'))),
          )}
          {control(
            'Restricted verification',
            select('verification', async () => {
              await actions.register(fixtureInput('a'));
              await actions.signIn(fixtureInput('a'), {
                registrationVerification: true,
              });
            }),
          )}
          {control(
            'Refresh eligible',
            select('eligible', actions.refreshSession),
          )}
          {control(
            'Deny eligibility',
            select('denied', actions.refreshSession),
          )}
          {control(
            'Backend unavailable',
            select('unavailable', actions.refreshSession),
          )}
          {control('Logout', select('eligible', actions.signOut))}
          {control(
            'Fail credential deletion',
            select('storageFailure', actions.signOut),
          )}
        </ScrollView>
      </SafeAreaView>
      <SafeAreaProvider style={styles.root}>
        <NavigationContainer>
          <RootNavigator
            session={session}
            sessionActions={{
              retry: actions.refreshSession,
              signOut: actions.signOut,
            }}
            getScreenProps={bindings}
          />
        </NavigationContainer>
      </SafeAreaProvider>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  rail: { backgroundColor: colors.lavender, paddingHorizontal: 8 },
  controls: { flexGrow: 0, maxHeight: 64 },
});
