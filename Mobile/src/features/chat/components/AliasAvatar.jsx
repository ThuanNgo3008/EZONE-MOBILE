import React, { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { profilePhotoUri } from '../../../shared/artwork/profilePhoto';

export default function AliasAvatar({ alias, size, photo, draftPhoto = false, circular = false }) {
  const initial = Array.from(alias?.trim() || '')[0]?.toLocaleUpperCase();
  const [failedPhoto, setFailedPhoto] = useState(null);
  const image = profilePhotoUri(photo, draftPhoto);
  const hasPhoto = image && failedPhoto !== image;
  const radius = size * (hasPhoto || circular ? 0.5 : 0.36);
  return (
    <View
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.avatar,
        hasPhoto && styles.photoFrame,
        { width: size, height: size, borderRadius: radius },
      ]}
    >
      {hasPhoto ? (
        <Image
          source={{ uri: image }}
          resizeMode="cover"
          fadeDuration={0}
          onError={() => setFailedPhoto(image)}
          style={styles.photo}
        />
      ) : <View
        style={[
          styles.halo,
          {
            width: Math.round(size * 0.82),
            height: Math.round(size * 0.82),
            borderRadius: Math.round(size * (circular ? 0.41 : 0.3)),
          },
        ]}
      >
        <AppText
          color={colors.primary}
          allowFontScaling={false}
          style={[styles.initial, { fontSize: size * 0.44, lineHeight: size * 0.54 }]}
        >
          {initial}
        </AppText>
      </View>}
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: '100%', height: '100%' },
  photoFrame: { borderWidth: StyleSheet.hairlineWidth, borderColor: '#C5AEF7' },
  initial: { fontWeight: '700' },
  avatar: {
    backgroundColor: '#E8DDFB',
    borderWidth: 1.5,
    borderColor: '#C5AEF7',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  halo: {
    backgroundColor: '#FBF9FF',
    borderWidth: 1,
    borderColor: '#DDD0FA',
    justifyContent: 'center',
    alignItems: 'center',
  },
});
