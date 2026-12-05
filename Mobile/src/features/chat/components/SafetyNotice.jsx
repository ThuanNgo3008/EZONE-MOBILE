import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';

/** A short summary, never a replacement for authoritative enforcement details. */
export default function SafetyNotice({ state, onDetails }) {
  const { t } = useTranslation();
  if (!['warning', 'review', 'restricted'].includes(state)) return null;
  const title = t('safetyNotice.' + state);
  const body = t('safetyNotice.' + state + 'Body');
  return (
    <Pressable
      accessibilityRole={onDetails ? 'button' : undefined}
      accessibilityLabel={[
        title,
        body,
        onDetails ? t('moderation.details') : '',
      ]
        .filter(Boolean)
        .join('. ')}
      accessibilityLiveRegion="polite"
      onPress={onDetails}
      disabled={!onDetails}
      style={({ pressed }) => [styles.notice, pressed && styles.pressed]}
    >
      <View style={styles.copy}>
        <AppText
          variant="labelLarge"
          color={state === 'restricted' ? colors.warning : colors.primary}
        >
          {title}
        </AppText>
        <AppText variant="labelSmall" color={colors.textSecondary}>
          {body}
        </AppText>
      </View>
      {onDetails ? <View style={styles.chevron} accessible={false} /> : null}
    </Pressable>
  );
}
const styles = StyleSheet.create({
  notice: {
    marginHorizontal: 12,
    marginVertical: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    minHeight: 48,
    backgroundColor: colors.lavender,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { backgroundColor: colors.lavenderPressed },
  chevron: {
    width: 8,
    height: 8,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: colors.primary,
    transform: [{ rotate: '45deg' }],
    marginRight: 3,
  },
});
