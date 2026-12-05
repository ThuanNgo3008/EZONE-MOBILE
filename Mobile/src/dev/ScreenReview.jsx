import React, { useEffect, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  StatusBar,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { AppText } from '../shared/ui';
import { colors, spacing } from '../shared/theme';
import { useTranslation } from '../shared/i18n';
import ChatReview from './ChatReview';
import Home from '../features/home/screens/HomeScreen';
import Random from '../features/matching/screens/RandomMatchingScreen';
import Smart from '../features/matching/screens/SmartMatchingScreen';
import Ready from '../features/matching/screens/ReadyConfirmationScreen';
import Success from '../features/matching/screens/MatchSuccessScreen';
import Splash from '../features/auth/screens/SplashScreen';
import Welcome from '../features/auth/screens/WelcomeScreen';
import Login from '../features/auth/screens/LoginScreen';
import Register from '../features/auth/screens/RegisterScreen';
import Verification from '../features/auth/screens/EmailVerificationScreen';
import Guidelines from '../features/information/screens/CommunityGuidelinesScreen';
import About from '../features/information/screens/AboutEZoneScreen';
import { ADDITIONAL_PREVIEWS } from './additionalPreviewRoutes';
const screens = {
  components: 'Components',
  artwork: 'Animal Artwork',
  home: 'Home',
  random: 'Random Matching',
  smart: 'Smart Matching',
  ready: 'Ready Confirmation',
  success: 'Match Success',
  splash: 'Splash',
  welcome: 'Welcome',
  login: 'Login',
  register: 'Register',
  verification: 'Email Verification',
  guidelines: 'Guidelines',
  about: 'About',
  'chat-list': 'Chat Room List',
  'chat-chat': 'Anonymous Chat',
  'chat-details': 'Chat Room Details',
  'chat-history': 'Chat History',
  ...Object.fromEntries(
    Object.entries(ADDITIONAL_PREVIEWS).map(([route, label]) => [
      'final-' + route,
      label,
    ]),
  ),
};
const states = {
  reserved: 'Candidate Reserved',
  ready: 'Ready Confirmation',
  submitting: 'Submitting Ready',
  waiting: 'Waiting for Partner',
  expired: 'Reservation Expired',
  uncertain: 'Network Error',
};
/** Developer fixtures only. No product route, credential, account or API state. */
export default function ScreenReview({ children }) {
  const { language, setLanguage } = useTranslation();
  const [screen, setScreen] = useState('components');
  const [focused, setFocused] = useState(false);
  const isMatching = ['random', 'ready', 'success'].includes(screen);
  const isEntry = ['welcome', 'login', 'splash'].includes(screen);
  const [state, setState] = useState('reserved');
  const [reduced, setReduced] = useState(undefined);
  const [replay, setReplay] = useState(0);
  const [seconds, setSeconds] = useState(30);
  const [event, setEvent] = useState('');
  const [resendSeconds, setResendSeconds] = useState(null);
  const choose = value => {
    setScreen(value);
    setEvent('');
    setSeconds(30);
    setResendSeconds(null);
    setReplay(v => v + 1);
  };
  const nextMatchingFixture = () => {
    const frames = [
      ['random'],
      ['ready', 'reserved'],
      ['ready', 'ready'],
      ['ready', 'waiting'],
      ['ready', 'expired'],
      ['ready', 'uncertain'],
      ['success'],
    ];
    const index = frames.findIndex(
      ([name, value]) => name === screen && (!value || value === state),
    );
    const [name, value] = frames[(index + 1) % frames.length];
    choose(name);
    if (value) setState(value);
  };
  useEffect(() => {
    if (screen !== 'verification' || !(resendSeconds > 0)) return;
    const timer = setInterval(
      () => setResendSeconds(value => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [screen, resendSeconds]);
  useEffect(() => {
    const listener = BackHandler?.addEventListener('hardwareBackPress', () => {
      if (Keyboard?.isVisible?.()) {
        Keyboard.dismiss();
        return true;
      }
      if (screen === 'components') return false;
      choose('components');
      return true;
    });
    return () => listener?.remove();
  }, [screen]);
  useEffect(() => {
    // Focused review is a static 30-second fixture, not a live reservation clock.
    // The normal review retains its existing running countdown demonstration.
    if (screen !== 'ready' || state !== 'waiting' || focused) return;
    const timer = setInterval(
      () => setSeconds(value => Math.max(0, value - 1)),
      1000,
    );
    return () => clearInterval(timer);
  }, [screen, state, replay, focused]);
  useEffect(() => {
    if (screen === 'ready' && state === 'waiting' && seconds === 0)
      setState('expired');
  }, [screen, state, seconds]);
  const control = (label, onPress, selected = false) => (
    <Pressable
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={[styles.control, selected && styles.selected]}
    >
      <AppText variant="labelSmall">{label}</AppText>
    </Pressable>
  );
  const callbacks = { onBack: () => choose('components') };
  const motion = { reducedMotion: reduced };
  const matchingVisual = {
    youIdentifier: 'Anonymous Fox',
    partnerIdentifier: 'Anonymous Panda',
    safeAreaEdges: ['left', 'right', 'bottom'],
  };
  let content = children;
  if (screen.startsWith('final-')) {
    const AdditionalScreenReview = require('./AdditionalScreenReview').default;
    content = (
      <AdditionalScreenReview
        route={screen.slice(6)}
        onBack={() => choose('components')}
        reducedMotion={reduced}
      />
    );
  }
  if (screen === 'artwork') {
    const ArtworkReview = require('./ArtworkReview').default;
    content = <ArtworkReview />;
  }
  if (screen.startsWith('chat-'))
    content = (
      <ChatReview kind={screen.slice(5)} onBack={() => choose('components')} />
    );
  if (screen === 'home')
    content = (
      <Home
        onRandomMatch={() => choose('random')}
        onConversations={() =>
          setEvent('Conversation callback only; no Chat screen is mounted.')
        }
      />
    );
  if (screen === 'random')
    content = (
      <Random {...motion} {...matchingVisual} onCancel={() => choose('home')} />
    );
  if (screen === 'smart') content = <Smart {...callbacks} />;
  if (screen === 'ready')
    content = (
      <Ready
        {...matchingVisual}
        {...callbacks}
        {...motion}
        state={state}
        reservationId="fixture-reservation-only"
        remainingSeconds={state === 'waiting' ? seconds : undefined}
        onReady={() => {
          setState('waiting');
          setSeconds(30);
        }}
        onCancel={() => choose('home')}
        onRetry={() =>
          setEvent('Recovery callback only; outcome remains uncertain.')
        }
        onRestart={() => choose('random')}
      />
    );
  if (screen === 'success')
    content = (
      <Success
        {...matchingVisual}
        {...callbacks}
        {...motion}
        status="Matched"
        roomId="fixture-room-only"
        onContinue={() =>
          setEvent('Continue callback only; no Chat screen is mounted.')
        }
      />
    );
  if (screen === 'splash') content = <Splash />;
  if (screen === 'welcome')
    content = (
      <Welcome
        onLogin={() => choose('login')}
        onRegister={() => choose('register')}
        onGuidelines={() => choose('guidelines')}
        onAbout={() => choose('about')}
      />
    );
  if (screen === 'login')
    content = (
      <Login
        {...callbacks}
        onSubmit={() =>
          setEvent(
            'Local validation passed. No authentication request or session created.',
          )
        }
      />
    );
  if (screen === 'register')
    content = (
      <Register
        {...callbacks}
        onSubmit={() =>
          setEvent('Local validation passed. No account created.')
        }
      />
    );
  if (screen === 'verification')
    content = (
      <Verification
        {...callbacks}
        resendCooldownSeconds={resendSeconds}
        resendCooldownTotalSeconds={60}
        onRefresh={() =>
          setEvent('Status callback only; verification remains unconfirmed.')
        }
        onResend={() => {
          setResendSeconds(60);
          setEvent(
            'Simulated accepted resend. No email sent; cooldown fixture only.',
          );
        }}
      />
    );
  if (screen === 'guidelines') content = <Guidelines {...callbacks} />;
  if (screen === 'about') content = <About {...callbacks} />;
  return (
    <SafeAreaProvider>
      <View style={styles.root}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView edges={['top', 'left', 'right']} style={styles.chrome}>
          {focused && (isMatching || isEntry) ? (
            <View style={styles.focusControls}>
              {control('Review', () => setFocused(false))}
              {isMatching ? (
                <>
                  {control('Demo: next state', nextMatchingFixture)}
                  {control(language === 'en' ? 'Tiếng Việt' : 'English', () =>
                    setLanguage(language === 'en' ? 'vi' : 'en'),
                  )}
                </>
              ) : (
                control('Preview: next entry', () => {
                  const entries = ['welcome', 'login', 'splash'];
                  choose(
                    entries[(entries.indexOf(screen) + 1) % entries.length],
                  );
                })
              )}
            </View>
          ) : (
            <>
              {isMatching
                ? control('Focus matching preview', () => setFocused(true))
                : null}
              {isEntry
                ? control('Focus entry preview', () => setFocused(true))
                : null}
              <AppText variant="labelSmall">
                {language === 'vi'
                  ? 'Bản xem phát triển. Dữ liệu giả lập; không có kết nối máy chủ.'
                  : 'Development preview. Synthetic fixtures; no backend connection.'}
              </AppText>
              <ScrollView horizontal contentContainerStyle={styles.controls}>
                {control('Chat previews', () => choose('chat-list'))}
                {control('Animal artwork', () => choose('artwork'))}
                {control('Matching previews', () => choose('random'))}
                {Object.entries(screens).map(([key, label]) =>
                  control(
                    'Screen: ' + label,
                    () => choose(key),
                    screen === key,
                  ),
                )}
              </ScrollView>
              <ScrollView horizontal contentContainerStyle={styles.controls}>
                {control(
                  'Tiếng Việt',
                  () => {
                    setLanguage('vi');
                  },
                  language === 'vi',
                )}
                {control(
                  'English',
                  () => {
                    setLanguage('en');
                  },
                  language === 'en',
                )}
                {control(
                  'Motion: system',
                  () => setReduced(undefined),
                  reduced === undefined,
                )}
                {control(
                  'Reduced motion',
                  () => setReduced(true),
                  reduced === true,
                )}
                {control(
                  'Motion: on',
                  () => setReduced(false),
                  reduced === false,
                )}
                {control('Replay', () => {
                  setReplay(v => v + 1);
                  setSeconds(30);
                })}
              </ScrollView>
              {screen === 'verification' ? (
                <>
                  <AppText variant="labelSmall">
                    Simulated resend cooldown only. Zero never verifies an
                    account.
                  </AppText>
                  <ScrollView
                    horizontal
                    contentContainerStyle={styles.controls}
                  >
                    {control('Cooldown: 60 seconds', () =>
                      setResendSeconds(60),
                    )}
                    {control('Cooldown: 3 seconds', () => setResendSeconds(3))}
                    {control('Cooldown: available', () => setResendSeconds(0))}
                    {control('Cooldown: unknown', () => setResendSeconds(null))}
                  </ScrollView>
                </>
              ) : null}
              {screen === 'ready' ? (
                <>
                  <AppText variant="labelSmall">
                    Simulated countdown only. Zero selects an expiration
                    fixture, never success.
                  </AppText>
                  <ScrollView
                    horizontal
                    contentContainerStyle={styles.controls}
                  >
                    {Object.entries(states).map(([key, label]) =>
                      control(
                        'State: ' + label,
                        () => {
                          setState(key);
                          setSeconds(30);
                          setReplay(v => v + 1);
                        },
                        state === key,
                      ),
                    )}
                    {control('Fixture: Matched', () => choose('success'))}
                  </ScrollView>
                </>
              ) : null}
              {event ? (
                <AppText accessibilityLiveRegion="polite" variant="labelSmall">
                  {event}
                </AppText>
              ) : null}
            </>
          )}
        </SafeAreaView>
        <View style={styles.product} key={screen + ':' + replay}>
          {content}
        </View>
      </View>
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  focusControls: { flexDirection: 'row', flexWrap: 'wrap' },
  root: { flex: 1, backgroundColor: colors.background },
  chrome: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.outline,
  },
  controls: { gap: spacing.sm },
  control: {
    minHeight: 48,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  selected: { backgroundColor: colors.lavender },
  product: { flex: 1 },
});
