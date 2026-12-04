import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton, AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import { roomScope, capability } from '../components/presentationAccess';

export default function MediaLocationSharingScreen(props) {
  return <SharingRoom key={`${props.roomId}:${props.kind}`} {...props} />;
}
function SharingRoom({
  roomId,
  room,
  access,
  kind,
  onBack,
  safeAreaEdges,
  onChooseMedia,
  onReviewLocationPermission,
  onShareLocation,
  permissions = {},
  busy = false,
  error,
}) {
  const { t } = useTranslation();
  const [view, setView] = useState(kind),
    [locationConsent, setLocationConsent] = useState(false);
  const validKind = ['image', 'camera', 'location'].includes(kind);
  const scoped = roomScope(room, roomId) && validKind;
  const image = scoped && capability(room, access, 'imageSharing'),
    camera = scoped && capability(room, access, 'camera'),
    location = scoped && capability(room, access, 'locationSharing');
  const canShareLocation =
    location &&
    locationConsent &&
    permissions.location === 'granted' &&
    !busy &&
    !!onShareLocation;
  return (
    <PresentationScreen
      title={t('sharing.title')}
      body={t('sharing.body')}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
    >
      <View style={styles.tabs}>
        {['image', 'camera', 'location'].map(value => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={t('sharing.' + value)}
            accessibilityState={{ selected: view === value }}
            onPress={() => setView(value)}
            style={[styles.tab, view === value && styles.selected]}
          >
            <AppText style={styles.tabLabel}>{t('sharing.' + value)}</AppText>
          </Pressable>
        ))}
      </View>
      <AppText>{t('sharing.pending')}</AppText>
      {view === 'location' ? (
        <>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={t('sharing.allowLocation')}
            accessibilityState={{
              checked: locationConsent,
              disabled: !location || busy,
            }}
            disabled={!location || busy}
            onPress={() => setLocationConsent(v => !v)}
            style={[styles.tab, locationConsent && styles.selected]}
          >
            <AppText>{t('sharing.allowLocation')}</AppText>
          </Pressable>
          <AppButton
            title={t('sharing.permission')}
            variant="outlined"
            disabled={!location || !onReviewLocationPermission || busy}
            onPress={() => {
              if (location && !busy) onReviewLocationPermission?.(roomId);
            }}
          />
          <AppText>{t('sharing.livePending')}</AppText>
          <AppButton
            title={t('sharing.shareLocation')}
            disabled={!canShareLocation}
            loading={busy}
            onPress={() => {
              if (canShareLocation) onShareLocation(roomId);
            }}
          />
        </>
      ) : (
        <AppButton
          title={t(view === 'camera' ? 'sharing.take' : 'sharing.choose')}
          disabled={
            !(view === 'camera'
              ? camera && permissions.camera === 'granted'
              : image) ||
            !onChooseMedia ||
            busy
          }
          onPress={() => {
            if (
              !busy &&
              (view === 'camera'
                ? camera && permissions.camera === 'granted'
                : image)
            )
              onChooseMedia?.(roomId, view);
          }}
        />
      )}
      <Feedback error={error} />
    </PresentationScreen>
  );
}
const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: {
    minHeight: 48,
    minWidth: 96,
    padding: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  tabLabel: { alignSelf: 'stretch', textAlign: 'center' },
  selected: { backgroundColor: colors.lavender },
});
