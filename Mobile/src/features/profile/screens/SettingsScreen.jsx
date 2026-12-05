import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton, AppText } from '../../../shared/ui';
import LanguageSelector from '../../../shared/i18n/LanguageSelector';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';

export function SettingsRow({ label, onPress }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={!onPress}
      onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <AppText variant="bodyLarge" style={styles.label}>{label}</AppText>
      <View accessible={false} style={styles.chevron} />
    </Pressable>
  );
}

export default function SettingsScreen({
  onBack,
  safeAreaEdges,
  onGuidelines,
  onAbout,
  onLogout,
  restriction,
  onAppeals,
  onSafety,
  appealBusy = false,
  error,
}) {
  const { t, isSaving, storageError, savedRevision } = useTranslation();
  const shownRevision = useRef(savedRevision);
  const [showSaved, setShowSaved] = useState(false);
  useEffect(() => {
    if (isSaving || storageError) setShowSaved(false);
    if (!savedRevision || savedRevision === shownRevision.current) return;
    shownRevision.current = savedRevision;
    setShowSaved(true);
    const timeout = setTimeout(() => setShowSaved(false), 2500);
    return () => clearTimeout(timeout);
  }, [isSaving, storageError, savedRevision]);
  return (
    <PresentationScreen
      title={t('settings.title')}
      whiteSurface
      showHero={false}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
    >
      <View style={styles.list}>
        <LanguageSelector row />
        <SettingsRow label={t(onSafety ? 'support.title' : 'appeals.title')}
          onPress={appealBusy ? undefined : onSafety || onAppeals} />
        {restriction ? (
          <AppText variant="bodyMedium" color={colors.textSecondary} style={styles.restriction}>
            {t(restriction.scope === 'review' ? 'safetyNotice.review' : restriction.scope === 'chat'
              ? 'safetyNotice.restricted' : 'safetyNotice.warning')}
          </AppText>
        ) : null}
        <SettingsRow label={t('welcome.guidelines')} onPress={onGuidelines} />
        <SettingsRow label={t('welcome.about')} onPress={onAbout} />
      </View>
      <Feedback
        error={
          storageError
            ? t(
                storageError === 'read'
                  ? 'language.readError'
                  : 'language.saveError',
              )
            : error
        }
        pending={isSaving ? t('language.saving') : null}
      />
      {showSaved && !isSaving && !storageError ? (
        <AppText variant="labelLarge" color={colors.secondary} accessibilityLiveRegion="polite">
          {t('settings.saved')}
        </AppText>
      ) : null}
      <AppButton
        title={t('logout.action')}
        variant="primary"
        onPress={onLogout}
        disabled={!onLogout}
      />
    </PresentationScreen>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.surface },
  row: {
    minHeight: 60,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
    paddingVertical: 6,
  },
  label: { flex: 1 },
  pressed: { backgroundColor: colors.lavender },
  chevron: {
    width: 8, height: 8, transform: [{ rotate: '45deg' }], marginRight: 4,
    borderRightWidth: 1.5, borderTopWidth: 1.5, borderColor: colors.primary,
  },
  restriction: { paddingHorizontal: 12, paddingVertical: 8 },
});
