import React from 'react';
import { StyleSheet, View } from 'react-native';
import PresentationScreen, {
  Fact,
  Feedback,
} from '../../shared/PresentationScreen';
import { AppButton, AppText } from '../../../shared/ui';
import { AnimalArtwork } from '../../../shared/artwork';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';

/** profile is the current account's authorized summary; never a partner or route payload. */
export default function MyProfileScreen({
  profile,
  loading = false,
  error,
  onRetry,
  onEdit,
  onSettings,
  onBack,
  safeAreaEdges,
}) {
  const { t } = useTranslation();
  return (
    <PresentationScreen
      title={t('profile.title')}
      whiteSurface
      showHero={false}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
    >
      <AppText color={colors.textSecondary} style={styles.subtitle}>{t('profile.body')}</AppText>
      <View style={styles.avatar}>
        <AnimalArtwork
          identifier={profile?.anonymousAnimal}
          size={104}
          decorative
        />
        <AppText variant="labelSmall">{t('profile.anonymousAvatar')}</AppText>
      </View>
      <Feedback
        error={error}
        pending={
          loading
            ? t('flow.loading')
            : !profile
              ? t('profile.unavailable')
              : null
        }
      />
      {profile ? (
        <>
          {['fullname', 'email', 'majorCode', 'cohort'].map(key => (
            <Fact key={key} label={t('profile.' + key)} value={profile[key]} />
          ))}
          {Number.isInteger(profile.birthYear) ? (
            <Fact
              label={t('register.year')}
              value={String(profile.birthYear)}
            />
          ) : null}
          {Array.isArray(profile.interests) ? (
            <Fact
              label={t('register.interests')}
              value={profile.interests
                .filter(v => typeof v === 'string')
                .join(', ')}
            />
          ) : null}
        </>
      ) : null}
      {error ? (
        <AppButton
          title={t('chat.retry')}
          variant="text"
          onPress={onRetry}
          disabled={!onRetry || loading}
        />
      ) : null}
      <AppButton
        title={t('profile.edit')}
        onPress={onEdit}
        disabled={!profile || !onEdit || loading}
      />
      <AppButton
        title={t('settings.title')}
        variant="outlined"
        onPress={onSettings}
        disabled={!onSettings}
      />
    </PresentationScreen>
  );
}
const styles = StyleSheet.create({
  avatar: { alignItems: 'center', gap: 8 },
  subtitle: { textAlign: 'center' },
});
