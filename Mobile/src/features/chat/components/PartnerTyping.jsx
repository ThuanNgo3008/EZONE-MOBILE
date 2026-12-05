import React, { useEffect, useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { AnimalArtwork } from '../../../shared/artwork';
import useReducedMotion from '../../matching/components/useReducedMotion';
import AliasAvatar from './AliasAvatar';
import { nicknameKey } from './presentation';

export default function PartnerTyping({ room, alias, photo }) {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    pulse.setValue(0);
    if (reduced) return;
    const motion = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1150,
        useNativeDriver: false,
        isInteraction: false,
      }),
    );
    motion.start();
    return () => motion.stop();
  }, [pulse, reduced]);
  return (
    <View
      testID="partner-typing"
      style={styles.typingRow}
      accessible
      accessibilityLabel={t('chat.typingPartner', {
        name: alias || t(nicknameKey(room?.partnerNickname)),
      })}
    >
      {alias ? (
        <AliasAvatar alias={alias} size={26} photo={photo} />
      ) : (
        <AnimalArtwork identifier={room?.partnerNickname} size={26} decorative />
      )}
      <View
        style={styles.typingPill}
        importantForAccessibility="no-hide-descendants"
      >
        {[0, 1, 2].map(index => {
          const peak = 0.22 + index * 0.23;
          const opacity = reduced
            ? 0.7
            : pulse.interpolate({
                inputRange: [0, peak, 1],
                outputRange: [0.4, 0.88, 0.4],
              });
          return (
            <Animated.View
              key={index}
              style={[styles.typingDot, { opacity }]}
            />
          );
        })}
        <AppText variant="labelSmall" color={colors.textSecondary}>
          {t('chat.typing')}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  typingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingBottom: 6,
  },
  typingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.background,
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  typingDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
});
