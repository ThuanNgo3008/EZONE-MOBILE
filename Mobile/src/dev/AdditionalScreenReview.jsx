import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../shared/ui';
import { useTranslation } from '../shared/i18n';
import { colors } from '../shared/theme';
import { PRODUCT_SCREENS } from './productScreenCatalog';
import { ROUTES } from '../app/navigation/routes';
import { chatRooms, chatMessages } from './chatFixtures';

/** All authorization/permission and identity values here are synthetic presentation fixtures.
 * No callback performs a service request, grants permission or commits a successful outcome.
 */
export default function AdditionalScreenReview({
  route,
  onBack,
  reducedMotion,
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState('unavailable'),
    [selectedRoom, setSelectedRoom] = useState('preview-room-a');
  const [kind, setKind] = useState('voice'),
    [sharingKind, setSharingKind] = useState('image');
  const [permission, setPermission] = useState(false),
    [event, setEvent] = useState(''),
    [expanded, setExpanded] = useState(true);
  const source = chatRooms.find(r => r.roomId === selectedRoom) || chatRooms[0];
  const room = {
    ...source,
    myNickname: source.myRole === 'User1' ? 'Anonymous Fox' : 'Anonymous Panda',
    ...(mode === 'closed' ? { status: 'Closed' } : {}),
  };
  const identity = {
    displayName: 'An Nguyễn',
    majorCode: 'CIT',
    cohort: 'K22',
  };
  const access =
    mode === 'unavailable'
      ? undefined
      : {
          roomId: room.roomId,
          membership: 'authorized',
          revealStatus:
            mode === 'eligible'
              ? 'eligible'
              : mode === 'waiting'
              ? 'ownConsentRecorded'
              : ['authorized', 'restricted', 'closed'].includes(mode)
              ? 'confirmed'
              : 'unavailable',
          policyVersion: 'fictional-policy-only',
          disclosedFields: ['displayName', 'majorCode', 'cohort'],
          identity,
          ...(mode === 'restricted' ? { chatRestricted: true } : {}),
          capabilities: {
            requestReveal: true,
            textChat: true,
            voiceCall: true,
            videoCall: true,
            imageSharing: true,
            camera: true,
            locationSharing: true,
          },
        };
  const profile = {
    fullname: 'Minh An',
    email: 'student@eiu.edu.vn',
    majorCode: 'CIT',
    cohort: 'K22',
    birthYear: 2004,
    interests: ['Âm nhạc', 'Đọc sách', 'Cầu lông'],
    anonymousAnimal: 'Anonymous Fox',
  };
  const note =
    label =>
    (..._args) =>
      setEvent(
        label +
          ' intent only. No API, credential change, device access or success transition.',
      );
  const control = (label, fn, selected = false) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={fn}
      style={[styles.control, selected && styles.selected]}
    >
      <AppText variant="labelSmall">{label}</AppText>
    </Pressable>
  );
  const Screen = PRODUCT_SCREENS[route];
  const props = {
    roomId: room.roomId,
    room,
    access,
    onBack,
    reducedMotion,
    safeAreaEdges: ['left', 'right', 'bottom'],
    profile,
    profileKey: 'fictional-owner-only',
    loading: mode === 'loading',
    busy: mode === 'loading',
    error: mode === 'error' ? t('chat.error') : undefined,
  };
  if (route === ROUTES.UNMATCH_CONFIRMATION)
    Object.assign(props, { onConfirm: note('Unmatch'), onCancel: onBack });
  if (route === ROUTES.REPORT_USER)
    Object.assign(props, {
      messageId: 'preview-evidence',
      evidence: {
        roomId: room.roomId,
        messageId: 'preview-evidence',
        senderRole: room.myRole === 'User1' ? 'User2' : 'User1',
        excerpt: 'Một lời nhắn hư cấu để xem bố cục báo cáo.',
      },
      onSubmit: note('Report'),
    });
  if (route === ROUTES.AFFINITY_IDENTITY_REVEAL)
    Object.assign(props, {
      onConsent: note('Consent'),
      onRefresh: note('Refresh'),
      onContinue: note('Continue'),
      animate: mode === 'authorized',
    });
  if (route === ROUTES.REVEALED_CHAT)
    Object.assign(props, {
      messages: chatMessages(room.roomId),
      connectionStatus: 'connected',
      onSend: note('Send'),
      onRoomActions: note('Room actions'),
      onCall: note('Call'),
      onSharing: note('Sharing'),
      onRestrictionInfo: note('Restriction information'),
    });
  if (route === ROUTES.VOICE_VIDEO_CALL)
    Object.assign(props, {
      kind,
      permissions: {
        microphone: permission ? 'granted' : 'unknown',
        camera: permission ? 'granted' : 'unknown',
      },
      onReviewPermissions: note('Permission review'),
      onRequestCall: note('Call request'),
    });
  if (route === ROUTES.MEDIA_LOCATION_SHARING)
    Object.assign(props, {
      kind: sharingKind,
      permissions: {
        camera: permission ? 'granted' : 'unknown',
        location: permission ? 'granted' : 'unknown',
      },
      onChooseMedia: note('Media selection'),
      onReviewLocationPermission: note('Location permission review'),
      onShareLocation: note('Location sharing'),
    });
  if (route === ROUTES.MY_PROFILE)
    Object.assign(props, {
      onEdit: note('Edit'),
      onSettings: note('Settings'),
      onRetry: note('Retry'),
    });
  if (route === ROUTES.EDIT_PROFILE)
    Object.assign(props, {
      canEdit: mode === 'authorized',
      onSave: note('Save'),
    });
  if (route === ROUTES.SETTINGS)
    Object.assign(props, {
      onGuidelines: note('Guidelines'),
      onAbout: note('About'),
      onLogout: note('Logout'),
      restriction: mode === 'restricted' ? { scope: 'chat' } : undefined,
      onSubmitAppeal: note('Appeal'),
    });
  if (route === ROUTES.LOGOUT_CONFIRMATION)
    Object.assign(props, { onConfirm: note('Logout'), onCancel: onBack });
  return (
    <View style={styles.root}>
      <View style={styles.chrome}>
        {control(expanded ? 'Hide final fixtures' : 'Show final fixtures', () =>
          setExpanded(v => !v),
        )}
        {expanded ? (
          <>
            <AppText variant="labelSmall">
              Fictional people and rooms. Authorization and device permissions
              are synthetic. No live services or real successful outcomes.
            </AppText>
            <ScrollView horizontal>
              {[
                'unavailable',
                'eligible',
                'waiting',
                'authorized',
                'restricted',
                'closed',
                'loading',
                'error',
              ].map(value =>
                control(
                  'Final fixture: ' + value,
                  () => {
                    setMode(value);
                    setEvent('');
                  },
                  mode === value,
                ),
              )}
            </ScrollView>
            <ScrollView horizontal>
              {chatRooms.map(r =>
                control(
                  'Final room: ' + r.roomId,
                  () => setSelectedRoom(r.roomId),
                  r.roomId === selectedRoom,
                ),
              )}
            </ScrollView>
            {route === ROUTES.VOICE_VIDEO_CALL ? (
              <ScrollView horizontal>
                {['voice', 'video'].map(value =>
                  control(
                    'Call fixture: ' + value,
                    () => setKind(value),
                    kind === value,
                  ),
                )}
              </ScrollView>
            ) : null}
            {route === ROUTES.MEDIA_LOCATION_SHARING ? (
              <ScrollView horizontal>
                {['image', 'camera', 'location'].map(value =>
                  control(
                    'Sharing fixture: ' + value,
                    () => setSharingKind(value),
                    sharingKind === value,
                  ),
                )}
              </ScrollView>
            ) : null}
            {[ROUTES.VOICE_VIDEO_CALL, ROUTES.MEDIA_LOCATION_SHARING].includes(
              route,
            )
              ? control(
                  'Synthetic permissions: ' +
                    (permission ? 'granted' : 'unknown'),
                  () => setPermission(v => !v),
                )
              : null}
          </>
        ) : null}
        {event ? (
          <AppText variant="labelSmall" accessibilityLiveRegion="polite">
            {event}
          </AppText>
        ) : null}
      </View>
      <View style={styles.product}>
        {Screen ? <Screen {...props} /> : null}
      </View>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  chrome: {
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  control: { minHeight: 48, paddingHorizontal: 12, justifyContent: 'center' },
  selected: { backgroundColor: colors.lavender },
  product: { flex: 1 },
});
