import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { AnimalArtwork } from '../../../shared/artwork';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import AliasAvatar from './AliasAvatar';

/** Presentation only: an optional caller-owned Back action, never a room mutation. */
export default function ChatPresentationHeader({
  title,
  subtitle,
  animalIdentifier,
  revealedName,
  revealedPhoto,
  showAvatar = false,
  whiteSurface = false,
  onBack,
  actions,
}) {
  const { t } = useTranslation();
  return (
    <View style={[styles.header, showAvatar && styles.conversation, whiteSurface && styles.white]}>
      {onBack ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('chat.back')}
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        >
          <View style={styles.chevron} accessible={false} />
        </Pressable>
      ) : (
        <View style={styles.back} />
      )}
      {showAvatar ? (
        <View style={styles.avatar}>
          {revealedName ? <AliasAvatar alias={revealedName} size={44} photo={revealedPhoto} /> :
            <AnimalArtwork identifier={animalIdentifier} size={44} decorative />}
        </View>
      ) : null}
      <View style={styles.identity}>
        <AppText
          variant="bodyMedium"
          accessibilityRole="header"
          numberOfLines={actions ? 2 : undefined}
          style={[styles.title, !showAvatar && styles.centered, whiteSurface && styles.pageTitle]}
        >
          {title}
        </AppText>
        {subtitle ? (
          <AppText
            variant="labelSmall"
            color={colors.textSecondary}
            numberOfLines={actions ? 1 : undefined}
          >
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {actions || (!showAvatar ? <View style={styles.back} /> : null)}
    </View>
  );
}
const styles = StyleSheet.create({
  header: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 6,
    paddingVertical: 6,
    backgroundColor: colors.lavender,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  back: {
    width: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.lavenderPressed },
  chevron: {
    width: 10,
    height: 10,
    borderLeftWidth: 1.7,
    borderBottomWidth: 1.7,
    borderColor: colors.text,
    transform: [{ rotate: '45deg' }],
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.lavender,
  },
  white: { backgroundColor: colors.surface, borderBottomWidth: 0 },
  pageTitle: { fontWeight: '700' },
  conversation: { backgroundColor: colors.surface },
  identity: { flex: 1, minWidth: 0, paddingRight: 6, gap: 2 },
  title: { fontWeight: '600', lineHeight: 20, alignSelf: 'stretch' },
  centered: { textAlign: 'center' },
});
