import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Image,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import useReducedMotion from '../../matching/components/useReducedMotion';
import { AppButton, AppText, ScreenContainer } from '../../../shared/ui';
import HeroHeading from '../../../shared/ui/HeroHeading';
import { AnimalArtwork } from '../../../shared/artwork';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import ChatPresentationHeader from '../components/ChatPresentationHeader';
import LavenderCanvas from '../components/LavenderCanvas';
import AliasAvatar from '../components/AliasAvatar';
import callGlyphs from '../assets/callGlyphs';
import {
  roomScope,
  disclosedIdentity,
  capability,
} from '../components/presentationAccess';

const ringSizes = [158, 191, 224];
function voiceRingStyles(progress, connected) {
  return ringSizes.map((size, index) => {
    const peak = (index + 1) / 4;
    const base = 0.40 - index * 0.07;
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      opacity: progress.interpolate({
        inputRange: [0, peak, 1],
        outputRange: [base, base + (connected ? 0.07 : 0.12), base],
      }),
      transform: [
        {
          scale: progress.interpolate({
            inputRange: [0, peak, 1],
            outputRange: [1, connected ? 1.024 : 1.075, 1],
          }),
        },
      ],
    };
  });
}

function CallControl({
  icon,
  label,
  onPress,
  selected,
  disabled,
  danger,
  light,
  answer,
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.control,
        light && styles.controlLight,
        selected && styles.controlSelected,
        answer && styles.controlAnswer,
        danger && styles.controlDanger,
        (pressed || disabled) && styles.controlPressed,
      ]}
    >
      <Image
        source={callGlyphs[icon]}
        style={[
          styles.controlGlyph,
          { tintColor: light && !selected && !danger && !answer ? colors.primary : colors.onPrimary },
        ]}
        fadeDuration={0}
        testID={`call-glyph-${icon}`}
        accessible={false}
      />
    </Pressable>
  );
}

export function LiveCall({
  state,
  controls,
  partnerName,
  partnerPhoto,
  avatar,
  revealed = false,
  Video,
  onBack,
  onReturnToChat,
  onRetry,
  reducedMotion,
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion(reducedMotion);
  const ring = useRef(new Animated.Value(0)).current;
  const [elapsed, setElapsed] = useState(0);
  const [renderedUrl, setRenderedUrl] = useState(null);
  const ended = state.phase === 'ended';
  const incoming = state.phase === 'incoming';
  const connected = state.phase === 'connected';
  const rings = useMemo(() => voiceRingStyles(ring, connected), [ring, connected]);
  const video = state.kind === 'video';
  const started =
    connected || state.phase === 'reconnecting' ? state.connectedAt : null;
  const showVideoDuration = video && connected && !!started;
  const remoteUrl = !ended && state.remoteStream?.toURL?.();
  const localUrl = !ended && state.localStream?.toURL?.();
  const hasVideo = !!(video && Video && remoteUrl);
  const title = t(video ? 'call.video' : 'call.voice');
  const status = t(
    'liveCall.' + (ended ? 'reason.' + state.reason : 'phase.' + state.phase),
  );
  const time = [Math.floor(elapsed / 60), elapsed % 60]
    .map(value => String(value).padStart(2, '0'))
    .join(':');

  useEffect(() => {
    if (!started) return;
    const update = () =>
      setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [started]);
  useEffect(() => {
    ring.setValue(0);
    if (video || ended || reduced) return;
    const motion = Animated.loop(
      Animated.timing(ring, {
        toValue: 1,
        duration: connected ? 4500 : 2800,
        useNativeDriver: true,
        isInteraction: false,
      }),
    );
    motion.start();
    return () => motion.stop();
  }, [video, ended, connected, reduced, ring]);

  if (ended) {
    const canRetry = !video && state.reason === 'disconnected' && onRetry;
    const close = !video && onReturnToChat ? onReturnToChat : onBack;
    return (
      <ScreenContainer
        testID="ended-call"
        insetBackgroundColor={colors.surface}
        contentContainerStyle={styles.endedSurface}
        accessibilityViewIsModal
      >
        <StatusBar barStyle="dark-content" />
        <ScrollView contentContainerStyle={styles.endedContent}>
          <AliasAvatar alias={partnerName || title} size={100} photo={revealed ? partnerPhoto : undefined} circular />
          <AppText variant="headline" style={styles.center} accessibilityRole="header">{status}</AppText>
          {state.reason === 'disconnected' ? (
            <AppText color={colors.textSecondary} style={styles.center}>{t('liveCall.lostHelp')}</AppText>
          ) : null}
        </ScrollView>
        <View style={styles.endedActions}>
          {canRetry ? <AppButton title={t('liveCall.retry')} onPress={onRetry} /> : null}
          <AppButton
            title={t(!video && onReturnToChat ? 'liveCall.returnToChat' : 'liveCall.close')}
            variant="secondary"
            onPress={close}
          />
        </View>
      </ScreenContainer>
    );
  }

  const microphone = (
    <CallControl
      icon={state.muted ? 'muted' : 'mic'}
      selected={state.muted}
      light={!video}
      label={t(state.muted ? 'liveCall.unmute' : 'liveCall.mute')}
      disabled={
        !localUrl || !controls.toggleMute || state.phase === 'reconnecting'
      }
      onPress={controls.toggleMute}
    />
  );
  const hangUp = (
    <CallControl
      icon="end"
      danger
      label={t('liveCall.hangUp')}
      onPress={onBack}
    />
  );
  return (
    <View style={[styles.callSurface, !video && styles.voiceSurface]}>
      <StatusBar barStyle={video ? 'light-content' : 'dark-content'} />
      {!video ? <LavenderCanvas /> : null}
      {hasVideo ? (
        <Video
          key={remoteUrl}
          style={StyleSheet.absoluteFill}
          streamURL={remoteUrl}
          objectFit="cover"
          zOrder={0}
          onDimensionsChange={({ nativeEvent }) => {
            if (nativeEvent.width > 0 && nativeEvent.height > 0)
              setRenderedUrl(remoteUrl);
          }}
        />
      ) : null}
      {video && insets.top > 0 ? (
        <View
          pointerEvents="none"
          style={[styles.statusFade, { height: insets.top }]}
        >
          <Svg key={insets.top} width="100%" height={insets.top} accessible={false}>
            <Defs>
              <LinearGradient
                id="call-system-icon-contrast"
                gradientUnits="userSpaceOnUse"
                x1={0}
                y1={0}
                x2={0}
                y2={insets.top}
              >
                <Stop offset={0} stopColor="#201B2A" stopOpacity={0.72} />
                <Stop offset={0.70} stopColor="#201B2A" stopOpacity={0.48} />
                <Stop offset={1} stopColor="#201B2A" stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect width="100%" height={insets.top} fill="url(#call-system-icon-contrast)" />
          </Svg>
        </View>
      ) : null}
      <ScreenContainer
        style={styles.callOverlay}
        contentContainerStyle={styles.root}
      >
        {video ? (
          <View style={styles.videoHeader} testID="live-call-video-status">
            <AppText
              variant={showVideoDuration ? 'titleMedium' : 'labelLarge'}
              color={showVideoDuration ? '#6B46C1' : colors.onPrimary}
              style={styles.videoTimer}
              accessibilityLiveRegion={showVideoDuration ? 'off' : 'polite'}
            >
              {showVideoDuration ? time : status}
            </AppText>
          </View>
        ) : null}
        <View style={styles.callBody}>
          <View
            style={[styles.callStage, !video && styles.voiceStage]}
            pointerEvents="none"
          >
            {!hasVideo || renderedUrl !== remoteUrl ? (
              <>
                {!video &&
                  rings.map((style, index) => (
                    <Animated.View
                      key={ringSizes[index]}
                      testID={'voice-call-ring-' + index}
                      style={[styles.callRing, style]}
                    />
                  ))}
                <View
                  style={revealed && partnerPhoto ? styles.photoPortrait : [styles.callPortrait, !video && styles.voicePortrait]}
                >
                  {revealed && partnerName ? (
                    <AliasAvatar alias={partnerName} size={video ? 90 : partnerPhoto ? 128 : 110} photo={partnerPhoto} circular />
                  ) : <AnimalArtwork
                    identifier={avatar}
                    size={video ? 90 : 110}
                    decorative
                  />}
                </View>
                {video &&
                (incoming || state.phase === 'outgoing') &&
                partnerName ? (
                  <AppText
                    variant="titleMedium"
                    color={colors.onPrimary}
                    style={styles.videoPartner}
                    numberOfLines={2}
                  >
                    {partnerName}
                  </AppText>
                ) : null}
                {video && connected ? (
                  <AppText
                    style={styles.videoWaiting}
                    color={styles.callSoft.color}
                  >
                    {t('liveCall.waitingVideo')}
                  </AppText>
                ) : null}
              </>
            ) : null}
          </View>
          {!video ? (
            <View style={styles.voiceIdentity}>
              <AppText
                variant="headline"
                style={styles.center}
                color={colors.text}
              >
                {partnerName || title}
              </AppText>
              <View style={styles.voiceCallStatus}>
                <AppText
                  variant="bodyMedium"
                  style={[styles.voiceSoft, styles.center]}
                  accessibilityLiveRegion="polite"
                >
                  {status}
                </AppText>
                {started ? (
                  <AppText variant="labelLarge" style={styles.timer}>
                    {time}
                  </AppText>
                ) : null}
              </View>
            </View>
          ) : null}
        </View>
        {video && Video && localUrl && state.cameraEnabled ? (
          <View style={styles.pip} pointerEvents="none">
            <Video
              key={localUrl}
              streamURL={localUrl}
              style={StyleSheet.absoluteFill}
              mirror={state.facing !== 'environment'}
              objectFit="cover"
              zOrder={1}
            />
          </View>
        ) : null}
        <View style={styles.dock}>
          {state.cameraError || state.speakerError ? (
            <AppText
              style={[
                video ? styles.callSoft : styles.voiceSoft,
                styles.center,
              ]}
              accessibilityLiveRegion="polite"
            >
              {t(
                state.cameraError
                  ? 'liveCall.cameraError'
                  : 'liveCall.speakerError',
              )}
            </AppText>
          ) : null}
          {incoming ? (
            <View style={[styles.invite, video && styles.videoControls]}>
              <CallControl
                icon="end"
                danger
                label={t('liveCall.reject')}
                onPress={controls.reject}
              />
              <CallControl
                icon="answer"
                answer
                label={t('liveCall.accept')}
                onPress={controls.accept}
              />
            </View>
          ) : (
            <View collapsable={false} style={[styles.callControls, video && styles.videoControls]}>
              {!video ? (
                <>
                  <CallControl
                    icon="speaker"
                    light
                    selected={state.speaker}
                    disabled={
                      !localUrl ||
                      !state.speakerAvailable ||
                      state.phase === 'reconnecting' ||
                      state.speakerPending
                    }
                    label={t(
                      state.speaker
                        ? 'liveCall.speakerAuto'
                        : 'liveCall.speakerOn',
                    )}
                    onPress={controls.toggleSpeaker}
                  />
                  {hangUp}
                  {microphone}
                </>
              ) : null}
              {localUrl && video ? microphone : null}
              {localUrl && video ? (
                <>
                  <CallControl
                    icon={state.cameraEnabled ? 'camera' : 'cameraOff'}
                    selected={!state.cameraEnabled}
                    label={t(
                      state.cameraEnabled
                        ? 'liveCall.cameraOff'
                        : 'liveCall.cameraOn',
                    )}
                    onPress={controls.toggleCamera}
                  />
                  <CallControl
                    icon="switchCamera"
                    disabled={!state.cameraEnabled || state.switching}
                    label={t('liveCall.switchCamera')}
                    onPress={controls.switchCamera}
                  />
                </>
              ) : null}
              {video ? hangUp : null}
            </View>
          )}
        </View>
      </ScreenContainer>
    </View>
  );
}
/** Permission review / call request intents only. No media SDK, device access or call outcome. */
export default function VoiceVideoCallScreen({
  roomId,
  room,
  access,
  kind,
  onBack,
  safeAreaEdges,
  onRequestCall,
  onReviewPermissions,
  permissions = {},
  busy = false,
  error,
}) {
  const { t } = useTranslation();
  const validKind = ['voice', 'video'].includes(kind);
  const identity = roomScope(room, roomId)
    ? disclosedIdentity(room, access)
    : null;
  const allowed =
    validKind &&
    roomScope(room, roomId) &&
    capability(room, access, kind === 'voice' ? 'voiceCall' : 'videoCall');
  const permission =
    permissions.microphone === 'granted' &&
    (kind !== 'video' || permissions.camera === 'granted');
  const title = t(kind === 'video' ? 'call.video' : 'call.voice');
  return (
    <ScreenContainer
      edges={safeAreaEdges}
      insetBackgroundColor="#FAF7FF"
      style={styles.voiceSurface}
      contentContainerStyle={styles.root}
    >
      <LavenderCanvas />
      <ChatPresentationHeader title={title} onBack={onBack} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.avatar}>
          {identity ? <AliasAvatar alias={identity.displayName} size={104} photo={identity.profilePhoto} /> :
            <AnimalArtwork identifier={roomScope(room, roomId) ? room.partnerNickname : undefined} size={104} decorative />}
        </View>
        <HeroHeading
          title={identity ? identity.displayName : title}
          body={t('call.body')}
          titleStyle={styles.voiceHeading}
          bodyStyle={styles.voiceSoft}
        />
        <AppText style={[styles.voiceSoft, styles.center]}>
          {t('call.pending')}
        </AppText>
        <AppText style={[styles.voiceSoft, styles.center]}>
          {t('call.permission')}
        </AppText>
        {error ? (
          <AppText color={colors.error} style={styles.center}>
            {error}
          </AppText>
        ) : null}
        <AppButton
          title={t('call.reviewPermissions')}
          variant="secondary"
          disabled={!allowed || !onReviewPermissions || busy}
          onPress={() => {
            if (allowed && !busy) onReviewPermissions?.(roomId, kind);
          }}
        />
        <AppButton
          title={t('call.prepare')}
          disabled={!allowed || !permission || !onRequestCall}
          loading={busy}
          onPress={() => {
            if (allowed && permission && !busy) onRequestCall?.(roomId, kind);
          }}
        />
      </ScrollView>
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, padding: 0 },
  surface: { backgroundColor: colors.background },
  content: { padding: 24, gap: 24, flexGrow: 1, justifyContent: 'center' },
  avatar: {
    alignSelf: 'center',
    padding: 16,
    borderRadius: 28,
    backgroundColor: '#FFFFFFEB',
    borderWidth: 1,
    borderColor: '#CDACEF',
    elevation: 2,
  },
  voiceHeading: { color: colors.text },
  endedSurface: { flex: 1, paddingHorizontal: 24, paddingTop: 12, paddingBottom: 24, backgroundColor: colors.surface },
  endedContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 20 },
  endedActions: { gap: 10 },
  callSurface: { flex: 1, backgroundColor: '#211832' },
  voiceSurface: { backgroundColor: '#F3EBFF' },
  statusFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  callOverlay: { backgroundColor: 'transparent' },
  callBody: { flex: 1, justifyContent: 'center' },
  voiceStage: { flex: 0, height: 242 },
  callStage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 130,
  },
  callRing: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#9C83CB',
  },
  callPortrait: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 142,
    height: 142,
    borderRadius: 71,
    backgroundColor: colors.lavender,
  },
  callSoft: { color: '#E0D7F5' },
  photoPortrait: { minHeight: 142, alignItems: 'center', justifyContent: 'center' },
  voicePortrait: {
    backgroundColor: '#FDF9FF',
    borderWidth: 1,
    borderColor: '#CDACEF',
    elevation: 3,
  },
  voiceSoft: { color: colors.textSecondary },
  voiceIdentity: {
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 10,
    paddingBottom: 10,
  },
  voiceCallStatus: { alignItems: 'center', gap: 2 },
  center: { textAlign: 'center' },
  timer: { color: colors.primary, fontVariant: ['tabular-nums'] },
  videoHeader: {
    alignSelf: 'center',
    maxWidth: '78%',
    marginTop: 10,
  },
  videoTimer: { textAlign: 'center', fontVariant: ['tabular-nums'] },
  videoPartner: { marginTop: 12, marginHorizontal: 24, textAlign: 'center' },
  videoWaiting: {
    position: 'absolute',
    bottom: 16,
    marginHorizontal: 18,
    textAlign: 'center',
  },
  pip: {
    position: 'absolute',
    top: 82,
    right: 16,
    width: 92,
    height: 128,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E0D7F5',
    backgroundColor: '#211832',
  },
  dock: {
    alignSelf: 'stretch',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 24,
    gap: 8,
    alignItems: 'center',
  },
  invite: { flexDirection: 'row', justifyContent: 'center', gap: 32 },
  callControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  videoControls: {
    backgroundColor: 'rgba(33, 24, 50, 0.85)',
    borderRadius: 42,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  control: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#51416B',
    overflow: 'hidden',
  },
  controlGlyph: { width: 25, height: 25 },
  controlSelected: {
    backgroundColor: colors.primary,
    borderWidth: 2,
    borderColor: colors.lavender,
  },
  controlLight: { backgroundColor: '#E4D5FB' },
  controlAnswer: {
    backgroundColor: colors.secondary,
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  controlDanger: {
    backgroundColor: '#BB2742',
    width: 58,
    height: 58,
    borderRadius: 29,
  },
  controlPressed: { opacity: 0.65 },
});
