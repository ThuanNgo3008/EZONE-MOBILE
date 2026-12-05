import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText, ScreenContainer } from '../../../shared/ui';
import HeroHeading from '../../../shared/ui/HeroHeading';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import LanguageSelector from '../../../shared/i18n/LanguageSelector';

/** Existing brand geometry, shared only by the entry surfaces and Splash. */
export function EntryLogo() {
  return (
    <View
      style={styles.mark}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.bubble}>
        <Text accessible={false} allowFontScaling={false} style={styles.letter}>
          E
        </Text>
      </View>
      <View style={[styles.bubble, styles.second]}>
        <Text accessible={false} allowFontScaling={false} style={styles.letter}>
          Z
        </Text>
      </View>
    </View>
  );
}
export function EntryBrand({ showWordmark = true }) {
  return (
    <View style={styles.brand}>
      <EntryLogo />
      {showWordmark ? (
        <AppText variant="headline" style={styles.wordmark}>
          EZone
        </AppText>
      ) : null}
    </View>
  );
}

/** Account for an enclosing preview/header without changing product navigation. */
export function EntryKeyboardLayout({ children }) {
  const frame = useRef(null);
  const [top, setTop] = useState(0);
  return (
    <View
      ref={frame}
      collapsable={false}
      style={styles.keyboard}
      onLayout={() => frame.current?.measureInWindow((_x, y) => setTop(y))}
    >
      <KeyboardAvoidingView
        style={styles.keyboard}
        behavior={Platform.OS === 'android' ? 'height' : 'padding'}
        keyboardVerticalOffset={top}
      >
        {children}
      </KeyboardAvoidingView>
    </View>
  );
}

/** Presentation only; language remains owned by the existing LanguageProvider. */
export default function EntryLayout({
  title,
  body,
  onBack,
  children,
  welcome = false,
  showWordmark = true,
  avoidKeyboard = false,
}) {
  const { t } = useTranslation();
  const content = (
    <ScreenContainer
      scroll
      style={styles.surface}
      contentContainerStyle={styles.content}
    >
      <View style={styles.topbar}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={t('shell.back')}
            style={styles.control}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" accessible={false}>
              <Path
                d="m14 5-7 7 7 7"
                fill="none"
                stroke={colors.primary}
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </Svg>
          </Pressable>
        ) : (
          <View style={styles.control} />
        )}
        <LanguageSelector />
      </View>
      <EntryBrand showWordmark={showWordmark} />
      <HeroHeading title={title} body={body} bodyStyle={styles.body} />
      <View style={[styles.form, welcome && styles.welcome]}>{children}</View>
    </ScreenContainer>
  );
  return avoidKeyboard ? (
    <EntryKeyboardLayout>{content}</EntryKeyboardLayout>
  ) : (
    content
  );
}
const styles = StyleSheet.create({
  keyboard: { flex: 1 },
  surface: { backgroundColor: colors.background },
  content: { padding: 24, paddingTop: 0, gap: 24, flexGrow: 1 },
  topbar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  control: {
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  brand: { alignItems: 'center', gap: 12, paddingVertical: 12 },
  mark: { width: 72, height: 48 },
  bubble: {
    position: 'absolute',
    width: 44,
    height: 32,
    borderRadius: 12,
    borderBottomLeftRadius: 3,
    backgroundColor: colors.primary,
  },
  second: {
    left: 24,
    top: 14,
    backgroundColor: colors.accent,
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 3,
  },
  // Logo lettering is fixed artwork, not interface copy. Bubble geometry is unchanged.
  letter: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 44,
    height: 32,
    fontSize: 22,
    lineHeight: 32,
    fontWeight: '700',
    color: colors.onPrimary,
    textAlign: 'center',
    includeFontPadding: false,
  },
  wordmark: { textAlign: 'center', letterSpacing: -0.5 },
  body: { lineHeight: 23 },
  form: { gap: 16, paddingBottom: 16 },
  welcome: { marginTop: 'auto', paddingTop: 12, gap: 12 },
});
