import SafetyNotice from '../components/SafetyNotice';
import ChatFeedback from '../components/ChatFeedback';
import ChatToolButton from '../components/ChatToolButton';
import PartnerTyping from '../components/PartnerTyping';
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, View } from 'react-native';
import {
  AppText,
  AppButton,
  AppTextInput,
  ScreenContainer,
} from '../../../shared/ui';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { AnimalArtwork } from '../../../shared/artwork';
import AliasAvatar from '../components/AliasAvatar';
import { disclosedIdentity } from '../components/presentationAccess';
import useReducedMotion from '../../matching/components/useReducedMotion';
import EditableChatTranscript from '../components/EditableChatTranscript';
import { EntryKeyboardLayout } from '../../auth/components/EntryLayout';
import { nicknameKey, validId, validRole } from '../components/presentation';
const connectionKeys = {
  connected: 'chat.connected',
  connecting: 'chat.connecting',
  reconnecting: 'chat.reconnecting',
  disconnected: 'chat.disconnected',
};

function ConversationIdentity({ room, access, subtitle, focused }) {
  const { t } = useTranslation();
  const identity = disclosedIdentity(room, access);
  const alias = focused ? identity?.displayName : undefined;
  const [crossfading, setCrossfading] = useState(false);
  const progress = useRef(null);
  if (!progress.current) progress.current = new Animated.Value(1);
  const fade = progress.current;
  const previous = useRef(null);
  const reduced = useReducedMotion();
  const id = room?.roomId;
  const status = access?.revealStatus;
  useLayoutEffect(() => {
    if (!focused) {
      fade.setValue(1);
      setCrossfading(false);
      return;
    }
    const last = previous.current;
    previous.current = { id, alias, status };
    if (
      !alias ||
      reduced ||
      last?.id !== id ||
      last.alias ||
      !['eligible', 'ownConsentRecorded'].includes(last.status)
    ) {
      fade.setValue(1);
      setCrossfading(false);
      return;
    }
    fade.setValue(0);
    setCrossfading(true);
    const motion = Animated.timing(fade, {
      toValue: 1,
      duration: 300,
      useNativeDriver: false,
      isInteraction: false,
    });
    motion.start(({ finished }) => {
      if (finished) setCrossfading(false);
    });
    return () => motion.stop();
  }, [id, alias, status, reduced, fade, focused]);

  const nickname = t(nicknameKey(room?.partnerNickname));
  const outgoing = crossfading && !!alias;
  return (
    <View style={styles.identityRow}>
      <View
        style={styles.avatarSlot}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        {!alias || outgoing ? (
          <Animated.View
            style={
              outgoing && {
                opacity: fade.interpolate({
                  inputRange: [0, 1],
                  outputRange: [1, 0],
                }),
              }
            }
          >
            <AnimalArtwork
              identifier={room?.partnerNickname}
              size={40}
              decorative
            />
          </Animated.View>
        ) : null}
        {alias ? (
          <Animated.View
            style={[
              StyleSheet.absoluteFill,
              {
                opacity: fade,
                transform: [
                  {
                    scale: fade.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.85, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <AliasAvatar alias={alias} size={40} photo={identity?.profilePhoto} />
          </Animated.View>
        ) : null}
      </View>
      <View style={styles.identity}>
        <View>
          {outgoing ? (
            <Animated.View
              importantForAccessibility="no-hide-descendants"
              style={[
                StyleSheet.absoluteFill,
                {
                  opacity: fade.interpolate({
                    inputRange: [0, 1],
                    outputRange: [1, 0],
                  }),
                },
              ]}
            >
              <AppText
                variant="bodyMedium"
                style={styles.title}
                numberOfLines={2}
              >
                {nickname}
              </AppText>
            </Animated.View>
          ) : null}
          <Animated.View style={alias ? { opacity: fade } : undefined}>
            <AppText
              variant="bodyMedium"
              style={styles.title}
              accessibilityRole="header"
              numberOfLines={2}
            >
              {alias || nickname}
            </AppText>
          </Animated.View>
        </View>
        <AppText variant="labelSmall" color={colors.textSecondary}>
          {alias ? t('revealed.status') : subtitle}
        </AppText>
      </View>
    </View>
  );
}
/** Local geometric controls retain the existing labeled button semantics. No icon dependency. */
function ChatIconButton({ label, kind, disabled, loading, onPress }) {
  const ink = disabled
    ? colors.disabledForeground
    : kind === 'send'
    ? colors.onPrimary
    : colors.text;
  return (
    <View style={styles.iconTarget}>
      <AppButton
        title={label}
        accessibilityLabel={label}
        variant={kind === 'send' ? 'primary' : 'text'}
        disabled={disabled}
        loading={loading}
        onPress={onPress}
        style={styles.iconButton}
        textStyle={styles.iconLabel}
      />
      {!loading ? (
        <View
          style={styles.iconDrawing}
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          {kind === 'back' ? (
            <View style={[styles.chevron, { borderColor: ink }]} />
          ) : null}
          {kind === 'more'
            ? [0, 1, 2].map(dot => (
                <View
                  key={dot}
                  style={[styles.dot, { backgroundColor: ink }]}
                />
              ))
            : null}
          {kind === 'send'
            ? // Same five straight segments as the prototype's paper-plane outline.
              [
                [4, 11, 20, 4],
                [20, 4, 15, 20],
                [15, 20, 12, 14],
                [12, 14, 4, 11],
                [12, 14, 20, 4],
              ].map(([x1, y1, x2, y2], index) => {
                const width = Math.hypot(x2 - x1, y2 - y1);
                return (
                  <View
                    key={index}
                    style={[
                      styles.sendStroke,
                      {
                        width,
                        left: (x1 + x2 - width) / 2,
                        top: (y1 + y2) / 2 - 0.9,
                        backgroundColor: ink,
                        transform: [
                          { rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` },
                        ],
                      },
                    ]}
                  />
                );
              })
            : null}
        </View>
      ) : null}
    </View>
  );
}
/** Caller supplies authorized room and chronological messages. LeaveRoom is NOT Unmatch.
 * onSend(text) may return an authoritative confirmation receipt. Only that receipt
 * clears the matching draft; the screen never appends messages or closes a room.
 */
export default function AnonymousChatScreen({
  room,
  access,
  conversationFocused = true,
  partnerTyping = false,
  onCall,
  messages = [],
  onSharing,
  onOpenAttachments,
  onOpenSharing,
  mediaPreviews,
  sharingCards,
  sharingControls,
  onMutateMessage,
  connectionStatus = 'unknown',
  loading = false,
  error = false,
  sendError = false,
  moderationNotice,
  safetyState,
  reviewHeld = false,
  partnerTemporarilyUnableToSend = false,
  onModerationDetails,
  sending = false,
  sendBlocked = false,
  onReviewSend,
  sendReconciliationLoading = false,
  onSend,
  draftValue,
  onDraftChange,
  onRetry,
  olderError,
  loadingOlder,
  realtimeInterrupted,
  retrying,
  authorizedRest,
  onRoomActions,
  onBack,
  formatMessageTime,
  nextCursor = null,
  onLoadOlder,
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState({});
  const [attachmentRoom, setAttachmentRoom] = useState(null);
  const mounted = useRef(false);
  const submitting = useRef(false);
  const currentDraft = useRef('');
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const id = validId(room?.roomId) ? room.roomId : null;
  const draft =
    typeof draftValue === 'string'
      ? draftValue
      : id && Object.hasOwn(drafts, id)
      ? drafts[id]
      : '';
  currentDraft.current = draft;
  const closed = room?.status === 'Closed';
  const eligible = !!id && room?.status === 'Active' && validRole(room?.myRole);
  const disclosed = disclosedIdentity(room, access);
  const revealed = !!disclosed;
  const attachments = revealed && !sendBlocked && (onOpenAttachments || onSharing);
  const showAttachments = !!attachments && attachmentRoom === id;
  useEffect(() => {
    if (!attachments) setAttachmentRoom(null);
  }, [attachments]);
  const canSend =
    eligible &&
    (authorizedRest || connectionStatus === 'connected') &&
    !sending &&
    !sendBlocked &&
    !loading &&
    typeof onSend === 'function' &&
    !!draft.trim();
  return (
    <ScreenContainer
      style={styles.surface}
      contentContainerStyle={styles.content}
    >
      <EntryKeyboardLayout>
        <View style={styles.header}>
          {onBack ? (
            <ChatIconButton
              label={t('chat.back')}
              kind="back"
              onPress={onBack}
            />
          ) : null}
          <ConversationIdentity
            room={room}
            access={access}
            focused={conversationFocused}
            subtitle={t(
              closed
                ? 'chat.readOnly'
                : Object.hasOwn(connectionKeys, connectionStatus)
                ? connectionKeys[connectionStatus]
                : 'chat.connectionUnknown',
            )}
          />
          {revealed ? (
            <>
              <ChatToolButton
                kind="voice"
                label={t('call.voice')}
                disabled={!onCall || sendBlocked}
                onPress={() => onCall?.('voice')}
              />
              <ChatToolButton
                kind="video"
                label={t('call.video')}
                disabled={!onCall || sendBlocked}
                onPress={() => onCall?.('video')}
              />
            </>
          ) : null}
          <ChatIconButton
            label={t('chat.actions')}
            kind="more"
            disabled={!id || !onRoomActions}
            onPress={() => onRoomActions?.(id)}
          />
        </View>
        {error || realtimeInterrupted || retrying ? (
          <ChatFeedback onRetry={onRetry} pending={retrying}>
            {retrying ? t('chat.retrying') : error
              ? typeof error === 'string' ? error : t('chat.error') : t('chat.realtimeInterrupted')}
          </ChatFeedback>
        ) : null}
        {loading ? (
          <View>
            <ActivityIndicator color={colors.primary} />
            <AppText>{t('chat.loading')}</AppText>
          </View>
        ) : null}
        <EditableChatTranscript
          messages={messages}
          onOpenSharing={onOpenSharing}
          mediaPreviews={mediaPreviews}
          sharingCards={sharingCards}
          roomId={id}
          onMutateMessage={
            eligible && !sendBlocked ? onMutateMessage : undefined
          }
          onEditingChange={setEditing}
          myRole={room?.myRole}
          formatMessageTime={formatMessageTime}
          nextCursor={nextCursor}
          onLoadOlder={onLoadOlder}
          olderError={olderError}
          loadingOlder={loadingOlder}
          loading={loading}
          error={error}
        />
        {eligible && partnerTyping && conversationFocused ? (
          <PartnerTyping room={room} alias={disclosed?.displayName} photo={disclosed?.profilePhoto} />
        ) : null}
        {sharingControls}
        <SafetyNotice
          state={safetyState || (moderationNotice ? 'warning' : undefined)}
          onDetails={onModerationDetails}
        />
        {partnerTemporarilyUnableToSend ? (
          <AppText accessibilityLiveRegion="polite">
            {t('moderation.partnerRestricted')}
          </AppText>
        ) : null}
        {sendError && !reviewHeld ? (
          <ChatFeedback>
            {typeof sendError === 'string' ? sendError : t('chat.sendError')}
          </ChatFeedback>
        ) : null}
        {sendBlocked && onReviewSend ? (
          <AppButton
            title={sendReconciliationLoading ? t('chat.recoveringSend') : t('chat.reviewRecent')}
            variant="text"
            loading={sendReconciliationLoading}
            onPress={() => {
              const checkedDraft = draft;
              Promise.resolve(onReviewSend()).then(receipt => {
                if (mounted.current && receipt?.accepted && receipt.clearDraft === true &&
                    receipt.outcome === 'confirmed' &&
                    currentDraft.current === checkedDraft) {
                  onDraftChange?.('', checkedDraft);
                  setDrafts(previous => previous[id] === checkedDraft
                    ? { ...previous, [id]: '' } : previous);
                }
              }).catch(() => { /* The recovery state remains available for another check. */ });
            }}
          />
        ) : null}
        {showAttachments && !editing ? (
          <View style={styles.attachments}>
            <AppButton
              title={t('revealed.media')}
              variant="text"
              onPress={() => {
                setAttachmentRoom(null);
                onSharing('image');
              }}
            />
            <AppButton
              title={t('revealed.location')}
              variant="text"
              onPress={() => {
                setAttachmentRoom(null);
                onSharing('location');
              }}
            />
          </View>
        ) : null}
        {!closed && eligible && !editing ? (
          <View style={styles.composer}>
            {attachments ? (
              <ChatToolButton
                kind="plus"
                label={t('revealed.add')}
                expanded={showAttachments}
                onPress={onOpenAttachments || (() => setAttachmentRoom(showAttachments ? null : id))}
              />
            ) : null}
            <AppTextInput
              accessibilityLabel={t('chat.message')}
              placeholder={t('chat.message')}
              value={draft}
              onChangeText={text => {
                onDraftChange?.(text);
                setDrafts(prev => ({ ...prev, [id]: text }));
              }}
              multiline
              editable={!sending}
              maxLength={2000}
              inputStyle={styles.composerInput}
              style={styles.field}
            />
            <ChatIconButton
              label={t('chat.send')}
              kind="send"
              loading={sending}
              disabled={!canSend}
              onPress={() => {
                if (!canSend || submitting.current) return;
                submitting.current = true;
                // Old presentation callbacks returning void remain intent-only.
                let result;
                try {
                  result = onSend(draft.trim());
                } catch {
                  submitting.current = false;
                  return;
                }
                if (!result || typeof result.then !== 'function') {
                  submitting.current = false;
                  return;
                }
                Promise.resolve(result)
                  .then(receipt => {
                    if (
                      mounted.current &&
                      receipt?.accepted &&
                      receipt.outcome === 'confirmed'
                    ) {
                      onDraftChange?.('', draft);
                      setDrafts(previous =>
                        previous[id] === draft
                          ? { ...previous, [id]: '' }
                          : previous,
                      );
                    }
                  })
                  .catch(() => {
                    // The injected owner supplies safe error state; retain the draft.
                  })
                  .finally(() => {
                    submitting.current = false;
                  });
              }}
            />
          </View>
        ) : !closed && !editing ? (
          <AppText>{t('chat.notReady')}</AppText>
        ) : null}
      </EntryKeyboardLayout>
    </ScreenContainer>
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
  surface: { backgroundColor: colors.surface },
  content: { flex: 1, padding: 0, backgroundColor: colors.surface },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 6,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  identity: { flex: 1, minWidth: 0, gap: spacing.xs },
  identityRow: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  attachments: {
    backgroundColor: colors.lavender,
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    flexWrap: 'wrap',
  },
  title: { fontWeight: '600' },
  avatarSlot: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: colors.lavender,
  },
  iconTarget: { width: 48, height: 48, flexShrink: 0 },
  iconButton: {
    width: 48,
    minWidth: 48,
    minHeight: 48,
    height: 48,
    paddingHorizontal: 0,
    paddingVertical: 0,
    borderWidth: 0,
  },
  iconLabel: { display: 'none' },
  iconDrawing: {
    position: 'absolute',
    top: 12,
    left: 12,
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  chevron: {
    width: 10,
    height: 10,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }],
  },
  dot: { width: 3, height: 3, borderRadius: 2 },
  sendStroke: { position: 'absolute', height: 1.8, borderRadius: 1 },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  field: { flex: 1, minWidth: 0 },
  composerInput: {
    minHeight: 48,
    maxHeight: 144,
    fontSize: 14,
    lineHeight: 21,
    borderWidth: 1,
    backgroundColor: colors.background,
  },
});
