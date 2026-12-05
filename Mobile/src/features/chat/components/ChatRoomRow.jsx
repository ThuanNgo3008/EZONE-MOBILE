import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { nicknameKey } from './presentation';
import { AnimalArtwork } from '../../../shared/artwork';
import AliasAvatar from './AliasAvatar';
import { roomPartnerIdentity } from './presentationAccess';
/** summary is optional authorized presentation data, NOT part of the current room DTO. */
export default function ChatRoomRow({
  room,
  access,
  summary,
  privateDisplayLabel,
  onOpen,
}) {
  const { t } = useTranslation();
  const identity = roomPartnerIdentity(room, access);
  const anonymousName = t(nicknameKey(identity.animal));
  const displayName = identity.name || room.privateNickname || anonymousName;
  const code = !identity.name && !room.privateNickname ? room.conversationCode : null;
  const known = room.status === 'Active' || room.status === 'Closed';
  const unreadCount =
    Number.isSafeInteger(summary?.unreadCount) &&
      summary.unreadCount > 0
      ? summary.unreadCount
      : 0;

  const timeLabel =
    typeof summary?.lastMessageTimeLabel === 'string'
      ? summary.lastMessageTimeLabel.trim()
      : '';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={!known || !onOpen}
      accessibilityState={{ disabled: !known || !onOpen }}
      accessibilityHint={room.status === 'Closed' ? t('chat.readOnly') : undefined}
      onPress={() => {
        if (known) onOpen?.(room.roomId);
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.avatar} accessible={false}>
        {identity.revealed ? (
          <AliasAvatar alias={identity.name} size={46} photo={identity.photo} />
        ) : (
          <AnimalArtwork identifier={identity.animal} size={46} decorative />
        )}
      </View>
      <View style={styles.summary}>
        <View style={styles.topLine}>
          <View style={styles.nameLine}>
            <AppText
              variant="titleSmall"
              numberOfLines={1}
              style={[styles.name, unreadCount > 0 && styles.unreadName]}
            >
              {displayName}
            </AppText>
            {code ? (
              <AppText variant="labelSmall" color={colors.textSecondary} numberOfLines={1}>
                {`(${code})`}
              </AppText>
            ) : null}
          </View>

          {timeLabel ? (
            <AppText
              variant="labelSmall"
              color={colors.textSecondary}
              style={styles.time}
            >
              {timeLabel}
            </AppText>
          ) : null}
        </View>

        {!room.conversationCode && typeof privateDisplayLabel === 'string' &&
          privateDisplayLabel.trim() ? (
          <AppText
            variant="bodyMedium"
            color={colors.textSecondary}
            numberOfLines={1}
          >
            {privateDisplayLabel}
          </AppText>
        ) : null}

        <View style={styles.previewLine}>
          {typeof summary?.lastMessageText === 'string' ? (
            <AppText
              variant="bodyMedium"
              numberOfLines={1}
              color={
                unreadCount > 0
                  ? colors.text
                  : colors.textSecondary
              }
              style={styles.previewText}
            >
              {summary.lastMessageText}
            </AppText>
          ) : room.status === 'Closed' ? (
            <AppText
              variant="bodyMedium"
              color={colors.textSecondary}
              style={styles.previewText}
            >
              {t('chat.readOnly')}
            </AppText>
          ) : (
            <View style={styles.previewText} />
          )}

          {unreadCount > 0 ? (
            <View style={styles.unreadBadge}>
              <AppText
                variant="labelSmall"
                color={colors.onPrimary}
                style={styles.badgeText}
              >
                {unreadCount > 9 ? '9+' : String(unreadCount)}
              </AppText>
            </View>
          ) : null}
        </View>

      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  row: {
    minHeight: 76,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: 12,
    paddingRight: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  nameLine: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  name: { flexShrink: 1, minWidth: 0 },
  unreadName: { fontWeight: '700' },
  summary: { flex: 1, minWidth: 0, gap: 5 },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 16,
    backgroundColor: colors.lavender,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: colors.lavender },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },

  time: {
    flexShrink: 1,
    textAlign: 'right',
  },

  previewLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    minHeight: 24,
  },

  previewText: {
    flex: 1,
    minWidth: 0,
  },

  unreadBadge: {
    minWidth: 23,
    minHeight: 23,
    paddingHorizontal: 6,
    borderRadius: 12,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },

  badgeText: {
    fontWeight: '700',
    textAlign: 'center',
  },
});
