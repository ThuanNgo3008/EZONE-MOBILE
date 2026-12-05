import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import ScreenContainer from './ScreenContainer';
import AppButton from './AppButton';
import HeroHeading from './HeroHeading';
import { colors, spacing } from '../theme';
import { useTranslation } from '../i18n';

/** Presentation only. Requires the existing LanguageProvider and SafeAreaProvider.
 * title/body are translated by the screen; onBack is optional and never inferred.
 */
export default function ScreenShell({
  title,
  body,
  onBack,
  children,
  compactBack = false,
  compactBrandSpacing = false,
  safeAreaEdges,
  scrollViewProps,
}) {
  const { t } = useTranslation();
  return (
    <ScreenContainer
      scroll
      edges={safeAreaEdges}
      scrollViewProps={scrollViewProps}
      contentContainerStyle={styles.content}
    >
      {onBack ? (
        compactBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('shell.back')}
            onPress={onBack}
            style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          >
            <View style={styles.chevron} accessible={false} />
          </Pressable>
        ) : (
          <AppButton title={t('shell.back')} variant="text" onPress={onBack} />
        )
      ) : null}
      <View
        style={
          compactBrandSpacing ? [styles.mark, styles.compactMark] : styles.mark
        }
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <View style={styles.bubble}>
          <Text
            accessible={false}
            allowFontScaling={false}
            style={styles.letter}
          >
            E
          </Text>
        </View>
        <View style={[styles.bubble, styles.second]}>
          <Text
            accessible={false}
            allowFontScaling={false}
            style={styles.letter}
          >
            Z
          </Text>
        </View>
      </View>
      <HeroHeading title={title} body={body} />
      {children}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  back: {
    width: 48,
    minHeight: 48,
    alignSelf: 'flex-start',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.lavender },
  chevron: {
    width: 10,
    height: 10,
    borderLeftWidth: 1.8,
    borderBottomWidth: 1.8,
    borderColor: colors.primary,
    transform: [{ rotate: '45deg' }],
  },
  content: { gap: spacing.xxl, paddingBottom: spacing.section },
  mark: {
    height: 48,
    width: 72,
    alignSelf: 'center',
    marginVertical: spacing.md,
  },
  compactMark: { marginVertical: 0 },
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
});
