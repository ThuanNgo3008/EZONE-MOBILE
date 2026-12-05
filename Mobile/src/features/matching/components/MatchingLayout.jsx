import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppNotice, AppText, AppButton, ScreenContainer } from '../../../shared/ui';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { BackChevron } from './ConnectionArtwork';
import HeroHeading from '../../../shared/ui/HeroHeading';
/** No-scene consumers keep their original layout, including SmartMatching. */
export default function MatchingLayout({
  title,
  body,
  noticeTone,
  countdown,
  onBack,
  children,
  scene,
  actions,
  safeAreaEdges,
  breakTitle = false,
  matchMode = 'Random',
  quiet = false,
  status,
}) {
  const { t } = useTranslation();
  if (scene === undefined)
    return (
      <LegacyLayout
        title={title}
        body={body}
        countdown={countdown}
        onBack={onBack}
      >
        {children}
      </LegacyLayout>
    );
  return (
    <ScreenContainer
      scroll
      edges={safeAreaEdges}
      style={quiet ? styles.quietSurface : styles.surface}
      contentContainerStyle={[styles.content, quiet && styles.quietContent]}
    >
      <View style={styles.appbar}>
        {onBack ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('shell.back')}
            onPress={onBack}
            style={styles.icon}
          >
            <BackChevron />
          </Pressable>
        ) : (
          <View style={styles.icon} />
        )}
        <AppText variant="labelLarge" style={styles.barTitle}>
          {t(matchMode === 'Smart' ? 'match.smart' : 'match.random')}
        </AppText>
        <View style={styles.icon} accessible={false} />
      </View>
      {!quiet ? scene : null}
      <View style={[styles.copy, quiet && styles.quietCopy]}>
        <HeroHeading
          title={breakTitle ? title.replace('. ', '.\n') : title}
          body={noticeTone ? undefined : body}
          titleStyle={styles.headline}
          bodyStyle={styles.body}
          bodyVariant="bodyMedium"
          accessibilityLabel={title}
        >
          {countdown ? (
            <AppText
              variant="labelLarge"
              color={colors.primary}
              style={styles.countdown}
              accessibilityLiveRegion="none"
            >
              {countdown}
            </AppText>
          ) : null}
        </HeroHeading>
        {noticeTone ? <AppNotice tone={noticeTone}>{body}</AppNotice> : null}
        {children}
      </View>
      {quiet ? scene : null}
      {status ? <View style={styles.sceneStatus}>{status}</View> : null}
      <View testID="matching-actions" style={styles.actions}>
        {actions}
      </View>
    </ScreenContainer>
  );
}
function LegacyLayout({ title, body, countdown, onBack, children }) {
  const { t } = useTranslation();
  return (
    <ScreenContainer scroll contentContainerStyle={styles.legacyContent}>
      {onBack ? (
        <AppButton
          title={t('shell.back')}
          variant="text"
          onPress={onBack}
          style={styles.legacyBack}
        />
      ) : null}
      <HeroHeading title={title} body={body}>
        {countdown ? (
          <AppText
            variant="titleSmall"
            color={colors.primary}
            style={styles.countdown}
            accessibilityLiveRegion="none"
          >
            {countdown}
          </AppText>
        ) : null}
      </HeroHeading>
      {children}
    </ScreenContainer>
  );
}

export function MatchingAction({ variant = 'primary', ...props }) {
  return (
    <AppButton
      {...props}
      variant={variant}
      style={[styles.action, variant === 'secondary' && styles.secondary]}
      textStyle={variant === 'secondary' ? styles.secondaryText : undefined}
    />
  );
}
const styles = StyleSheet.create({
  legacyContent: { gap: spacing.lg, paddingBottom: spacing.section },
  legacyBack: { alignSelf: 'flex-start' },
  countdown: { textAlign: 'center' },
  surface: { backgroundColor: colors.lavender },
  quietSurface: { backgroundColor: colors.background },
  content: { padding: 0, flexGrow: 1, backgroundColor: colors.lavender },
  quietContent: { backgroundColor: colors.background },
  appbar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  icon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 14 },
  copy: { paddingHorizontal: 25, paddingTop: 15, paddingBottom: 8, gap: 12 },
  quietCopy: { paddingTop: 34, paddingBottom: 14 },
  sceneStatus: { alignItems: 'center', paddingHorizontal: spacing.xl },
  headline: {
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.6,
    maxWidth: 330,
  },
  body: { lineHeight: 22 },
  actions: {
    marginTop: 'auto',
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 8,
  },
  action: { minHeight: 52, borderRadius: 14 },
  secondary: { backgroundColor: '#FFFFFFB3', borderColor: 'transparent' },
  secondaryText: { color: colors.primary },
});
