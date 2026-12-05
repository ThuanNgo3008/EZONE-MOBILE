import React from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { ScreenContainer } from '../../../shared/ui';
import { EntryLogo } from '../components/EntryLayout';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
export default function SplashScreen() {
  const { t } = useTranslation();
  return (
    <ScreenContainer scroll contentContainerStyle={styles.content}>
      <EntryLogo />
      <ActivityIndicator
        accessible
        color={colors.primary}
        accessibilityLabel={t('splash.loading')}
      />
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  content: { alignItems: 'center', justifyContent: 'center', gap: 20 },
});
