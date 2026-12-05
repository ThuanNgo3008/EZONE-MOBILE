import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { validRole } from './presentation';
import LocationMapPreview from './LocationMapPreview';
import { MediaGlyph } from '../../../shared/ui/MediaSheet';
import { formatLocationCountdown } from '../data/locationCountdown';
import useLocationCountdown from './useLocationCountdown';

function RichMessage({ kind, preview, locationStatus, onStopLive, open, actions, own, label }) {
  const { t, language } = useTranslation();
  const [image, setImage] = useState(null);
  const live = kind === 'LiveLocation';
  const location = kind === 'Location' || live;
  const remaining = useLocationCountdown(locationStatus?.expiresAt, locationStatus?.active);
  const ended = locationStatus?.active === false || remaining === 0;
  const point = locationStatus?.active && remaining > 0 ? locationStatus.point : null;
  const endLabel = live && point
    ? new Date(locationStatus.expiresAt).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' }) : null;
  const showImage = kind === 'Image' && preview && !(image?.uri === preview && image.failed);
  const ratio = image && image.uri === preview ? image.ratio : 1.5;
  const Content = open && !ended || actions ? Pressable : View;
  return (
    <View style={[styles.richCard, own && styles.ownRichCard]}>
      <Content accessibilityRole={Content === Pressable ? 'button' : undefined}
        accessibilityLabel={[label, ended && t('sharingV2.expired'), endLabel && t('sharingV2.activeUntil', { time: endLabel })].filter(Boolean).join(', ')}
        accessibilityHint={open && !ended ? t('sharingV2.open') : undefined}
        onPress={open && !ended ? open : actions} onLongPress={actions} style={styles.richBody}>
        {showImage ? (
          <Image source={{ uri: preview }} resizeMode="cover" fadeDuration={0}
            style={[styles.preview, { aspectRatio: Math.min(2.2, Math.max(0.75, ratio || 1.5)) }]}
            onLoad={({ nativeEvent }) => {
              const { width, height } = nativeEvent.source || {};
              if (width > 0 && height > 0) setImage({ uri: preview, ratio: width / height });
            }} onError={() => setImage({ uri: preview, failed: true })} />
        ) : location ? <>
          <View style={styles.caption}>
            <MediaGlyph kind="location" size={18} />
            <AppText variant="labelLarge" style={styles.captionText}>{t('sharingV2.' + kind)}</AppText>
          </View>
          {ended ? <AppText variant="labelSmall" color={colors.textSecondary}>{t('sharingV2.expired')}</AppText>
            : <>
              {point ? <LocationMapPreview point={point} compact live={live} /> : null}
              {live && point ? <AppText variant="labelSmall" color={colors.secondary}>{t('sharingV2.remaining', { time: formatLocationCountdown(remaining) })}</AppText> : null}
              {open ? <AppText variant="labelLarge" color={colors.primary}>{t('sharingV2.viewLocation')}</AppText> : null}
            </>}
        </> : <View style={styles.caption}>
          <MediaGlyph kind="gallery" size={20} />
          <AppText variant="labelLarge" style={styles.captionText}>{t('sharingV2.' + kind)}</AppText>
        </View>}
      </Content>
      {live && own && !ended && onStopLive ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('sharingV2.stop')} onPress={onStopLive}
          style={styles.stop}><AppText variant="labelLarge" color={colors.error}>{t('sharingV2.stop')}</AppText></Pressable>
      ) : null}
    </View>
  );
}

export default function ChatMessage({
  message,
  myRole,
  timeLabel,
  onMessageActions,
  onOpenSharing,
  mediaPreview,
  locationStatus,
  onStopLive,
}) {
  const { t } = useTranslation();
  // REST and SignalR expose senderRole, NOT senderId. Unknown roles are never outgoing.
  const own =
    validRole(myRole) &&
    validRole(message.senderRole) &&
    message.senderRole === myRole;
  const sender = validRole(message.senderRole)
    ? t(own ? 'chat.you' : 'chat.partner')
    : t('chat.senderUnknown');
  const content = message.recalled
    ? t('messageActions.recalled')
    : message.kind && message.kind !== 'Text'
    ? t('sharingV2.' + message.kind)
    : message.content;
  const edited =
    !message.recalled && message.editedAt ? t('messageActions.edited') : null;
  const actionable = own && !message.recalled && !!onMessageActions;
  const canOpen =
    !message.recalled &&
    message.kind &&
    message.kind !== 'Text' &&
    !!onOpenSharing;
  const rich = !message.recalled && ['Image', 'Video', 'Location', 'LiveLocation'].includes(message.kind);
  const label = [sender, content, edited, timeLabel].filter(Boolean).join(', ');
  const Row = !rich && (actionable || canOpen) ? Pressable : View;
  if (rich)
    return (
      <View style={[styles.row, own && styles.ownRow]}>
        <RichMessage kind={message.kind} preview={mediaPreview} locationStatus={locationStatus}
          onStopLive={onStopLive} own={own} label={label}
          open={canOpen ? () => onOpenSharing(message) : undefined}
          actions={actionable ? () => onMessageActions(message) : undefined} />
        {timeLabel ? <AppText variant="labelSmall" color={colors.textSecondary} style={styles.time}>{timeLabel}</AppText> : null}
      </View>
    );
  return (
    <Row
      style={[styles.row, own && styles.ownRow]}
      accessible
      disabled={!actionable && !canOpen}
      accessibilityRole={actionable || canOpen ? 'button' : undefined}
      accessibilityHint={actionable ? t('messageActions.hint') : undefined}
      onPress={
        canOpen
          ? () => onOpenSharing(message)
          : actionable
          ? () => onMessageActions(message)
          : undefined
      }
      onLongPress={actionable ? () => onMessageActions(message) : undefined}
      accessibilityActions={
        actionable || canOpen
          ? [
              {
                name: 'activate',
                label: t(canOpen ? 'sharingV2.open' : 'messageActions.title'),
              },
              ...(actionable
                ? [{ name: 'longpress', label: t('messageActions.title') }]
                : []),
            ]
          : undefined
      }
      onAccessibilityAction={event => {
        if (event.nativeEvent.actionName === 'activate') {
          if (canOpen) onOpenSharing(message);
          else if (actionable) onMessageActions(message);
        } else if (actionable && event.nativeEvent.actionName === 'longpress')
          onMessageActions(message);
      }}
      accessibilityLabel={label}
    >
      <View style={[styles.bubble, own && styles.ownBubble]}>
        <AppText
          variant="bodyMedium"
          style={styles.body}
          color={own ? colors.onPrimary : colors.text}
        >
          {content}
        </AppText>
      </View>
      {edited ? (
        <AppText
          variant="labelSmall"
          color={colors.textSecondary}
          style={styles.time}
        >
          {edited}
        </AppText>
      ) : null}
      {timeLabel ? (
        <AppText
          variant="labelSmall"
          color={colors.textSecondary}
          style={styles.time}
        >
          {timeLabel}
        </AppText>
      ) : null}
    </Row>
  );
}
const styles = StyleSheet.create({
  richCard: { width: 226, maxWidth: '88%', borderRadius: 16, overflow: 'hidden', backgroundColor: '#F2EEF8' },
  ownRichCard: { backgroundColor: colors.lavender },
  richBody: { padding: 9, gap: 7, minHeight: 48, justifyContent: 'center' },
  preview: { width: '100%', borderRadius: 11, backgroundColor: colors.background },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  captionText: { flex: 1 },
  stop: { minHeight: 48, paddingHorizontal: 10, justifyContent: 'center', borderTopColor: colors.divider,
    borderTopWidth: StyleSheet.hairlineWidth },
  row: { alignItems: 'flex-start', marginBottom: 6 },
  ownRow: { alignItems: 'flex-end' },
  bubble: {
    maxWidth: '88%',
    minWidth: 0,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 13,
    borderBottomLeftRadius: 3,
    // Approved prototype incoming-bubble surface; keep this local to chat.
    backgroundColor: '#F2EEF8',
  },
  ownBubble: {
    backgroundColor: colors.primary,
    borderBottomLeftRadius: 13,
    borderBottomRightRadius: 3,
  },
  body: { lineHeight: 21 },
  time: { marginHorizontal: 3, marginTop: 4, marginBottom: 6 },
});
