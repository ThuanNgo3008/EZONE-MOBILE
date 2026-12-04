import React, { useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  StatusBar,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  NavigationContainer,
  createNavigationContainerRef,
} from '@react-navigation/native';
import RootNavigator from '../app/navigation/RootNavigator';
import { ROUTES, NAVIGATORS } from '../app/navigation/routes';
import { LanguageProvider, useTranslation } from '../shared/i18n';
import { AppText } from '../shared/ui';
import { colors } from '../shared/theme';
import {
  navigationQASession,
  navigationQABindings,
  QA_LAYOUTS,
} from './navigationQAFixtures';

export default function NavigationQA() {
  if (!__DEV__) return null;
  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <QARoot />
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
function QARoot() {
  const { language, setLanguage, t } = useTranslation();
  const ref = useRef(createNavigationContainerRef());
  const [layout, setLayout] = useState('signedOut');
  const [revision, setRevision] = useState(0);
  const [controls, setControls] = useState(false);
  const [scene, setScene] = useState('ready');
  const [older, setOlder] = useState(false);
  const [revealedLayout, setRevealedLayout] = useState(false);
  const [event, setEvent] = useState(
    'No Firebase, API, Keychain, account or SignalR connection.',
  );
  const [currentRoute, setCurrentRoute] = useState(ROUTES.WELCOME);
  const session = useMemo(
    () => navigationQASession(layout, revision),
    [layout, revision],
  );
  const open = (name, params) => {
    if (!__DEV__ || !ref.current.isReady()) return false;
    setControls(false);
    if ([ROUTES.COMMUNITY_GUIDELINES, ROUTES.ABOUT_EZONE].includes(name))
      ref.current.navigate(name);
    else if (layout === 'app')
      ref.current.navigate(NAVIGATORS.APP, { screen: name, params });
    else if (layout === 'signedOut')
      ref.current.navigate(NAVIGATORS.SIGNED_OUT, { screen: name, params });
    return true;
  };
  const getScreenProps = navigationQABindings({
    t,
    navigate: open,
    record: setEvent,
    scene,
    older,
    onOlder: () => {
      setOlder(true);
      setEvent('One local transcript page appended. No fetch.');
    },
    revealedLayout,
  });
  const selectLayout = value => {
    if (!__DEV__ || !Object.hasOwn(QA_LAYOUTS, value)) return;
    setLayout(value);
    setRevision(v => v + 1);
    setOlder(false);
    setRevealedLayout(false);
    setControls(false);
    setEvent(
      'Selected ' +
        value +
        ' layout fixture. This is not Firebase authentication.',
    );
  };
  const button = (label, press, disabled = false) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ disabled }}
      onPress={press}
      style={({ pressed }) => [
        styles.button,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
    >
      <AppText variant="labelSmall">{label}</AppText>
    </Pressable>
  );
  return (
    <View style={styles.root}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.background} />
      <SafeAreaView edges={['top']} style={styles.chrome}>
        <View style={styles.toolbar}>
          {button('OFFLINE QA', () => setControls(true))}
          <AppText numberOfLines={1} variant="labelSmall" style={styles.route}>
            {currentRoute}
          </AppText>
          {button(language === 'vi' ? 'VI / EN' : 'EN / VI', () =>
            setLanguage(language === 'vi' ? 'en' : 'vi'),
          )}
        </View>
      </SafeAreaView>
      {/* Native SafeAreaView measures its nearest native provider, not a JS-only
          context override. This QA-only reduced viewport starts BELOW the rail. */}
      <SafeAreaProvider style={styles.product}>
        <View style={styles.product}>
          <NavigationContainer
            ref={ref}
            onReady={() =>
              setCurrentRoute(ref.current.getCurrentRoute()?.name || '')
            }
            onStateChange={() =>
              setCurrentRoute(ref.current.getCurrentRoute()?.name || '')
            }
          >
            <RootNavigator
              key={revision}
              session={session}
              getScreenProps={getScreenProps}
              sessionActions={{
                retry: () => setEvent('Fixture retry only. No request.'),
                signOut: () => selectLayout('signedOut'),
              }}
            />
          </NavigationContainer>
        </View>
      </SafeAreaProvider>
      <Modal
        visible={controls}
        animationType="none"
        onRequestClose={() => setControls(false)}
      >
        <SafeAreaView style={styles.root}>
          <ScrollView
            contentContainerStyle={styles.panel}
            keyboardShouldPersistTaps="handled"
          >
            <AppText variant="titleSmall">Offline Navigation QA</AppText>
            <AppText>
              Layout fixtures only. No authentication, verification, matching,
              message delivery, reports or calls are performed.
            </AppText>
            <AppText accessibilityLiveRegion="polite">{event}</AppText>
            {button('Close QA controls', () => setControls(false))}
            <AppText>Session layout fixtures</AppText>
            {Object.keys(QA_LAYOUTS).map(value =>
              button('Layout: ' + value, () => selectLayout(value)),
            )}
            <AppText>Signed-out navigation</AppText>
            {[ROUTES.WELCOME, ROUTES.LOGIN, ROUTES.REGISTER].map(name =>
              button(name, () => open(name), layout !== 'signedOut'),
            )}
            <AppText>App routes (app layout fixture only)</AppText>
            {[ROUTES.SETTINGS, ROUTES.EDIT_PROFILE].map(name =>
              button(name, () => open(name), layout !== 'app'),
            )}
            {button(
              'Chat details fixture',
              () =>
                open(ROUTES.CHAT_ROOM_DETAILS, { roomId: 'preview-room-a' }),
              layout !== 'app',
            )}
            {button(
              'Second anonymous room fixture',
              () => open(ROUTES.ANONYMOUS_CHAT, { roomId: 'preview-room-b' }),
              layout !== 'app',
            )}
            {button(
              'Closed history fixture',
              () => open(ROUTES.CHAT_HISTORY, { roomId: 'preview-room-c' }),
              layout !== 'app',
            )}
            {button(
              'Revealed layout fixture (no real disclosure)',
              () => {
                setRevealedLayout(true);
                open(ROUTES.REVEALED_CHAT, { roomId: 'preview-room-a' });
              },
              layout !== 'app',
            )}
            {button(
              'Report form fixture (submission disabled)',
              () => open(ROUTES.REPORT_USER, { roomId: 'preview-room-a' }),
              layout !== 'app',
            )}
            <AppText>
              Matching scenes (static 17-second countdown, no backend)
            </AppText>
            {button(
              'Searching fixture',
              () => open(ROUTES.RANDOM_MATCHING),
              layout !== 'app',
            )}
            {['reserved', 'ready', 'waiting', 'expired', 'uncertain'].map(
              value =>
                button(
                  'Matching: ' + value,
                  () => {
                    setScene(value);
                    open(ROUTES.READY_CONFIRMATION, {
                      reservationId: 'qa-reservation-1',
                    });
                  },
                  layout !== 'app',
                ),
            )}
            {button(
              'Matched artwork fixture (manual only)',
              () => {
                setScene('matched');
                open(ROUTES.MATCH_SUCCESS, { roomId: 'preview-room-a' });
              },
              layout !== 'app',
            )}
            {[ROUTES.COMMUNITY_GUIDELINES, ROUTES.ABOUT_EZONE].map(name =>
              button(name, () => open(name)),
            )}
            <AppText>
              Revealed layout is an explicit fictional presentation only. No
              real consent, identity disclosure, calls, uploads or location
              access.
            </AppText>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  chrome: {
    backgroundColor: colors.lavender,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  toolbar: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  route: { flex: 1, textAlign: 'center' },
  product: { flex: 1 },
  panel: { padding: 16, gap: 8, paddingBottom: 32 },
  button: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  pressed: { backgroundColor: colors.lavender },
  disabled: { opacity: 0.45 },
});
