import React from 'react';
import { StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { AnimalArtwork } from '../../../shared/artwork';
import { useTranslation } from '../../../shared/i18n';
import { nicknameKey } from './presentation';

export default function RoomIdentity({ room, privateDisplayLabel, size = 72 }) {
  const { t } = useTranslation();
  return (
    <View style={styles.identity}>
      <AnimalArtwork
        identifier={room?.partnerNickname}
        size={size}
        decorative
      />
      <AppText variant="titleMedium" style={styles.center}>
        {t(nicknameKey(room?.partnerNickname))}
      </AppText>
      {typeof privateDisplayLabel === 'string' && privateDisplayLabel.trim() ? (
        <AppText style={styles.center}>{privateDisplayLabel}</AppText>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  identity: { alignItems: 'center', gap: 8 },
  center: { textAlign: 'center' },
});
