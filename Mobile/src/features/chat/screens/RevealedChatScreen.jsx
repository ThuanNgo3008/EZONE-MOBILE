import SafetyNotice from '../components/SafetyNotice';
import ChatFeedback from '../components/ChatFeedback';
import PartnerTyping from '../components/PartnerTyping';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  AppText,
  AppTextInput,
  AppButton,
  ScreenContainer,
} from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import { EntryKeyboardLayout } from '../../auth/components/EntryLayout';
import ChatPresentationHeader from '../components/ChatPresentationHeader';
import EditableChatTranscript from '../components/EditableChatTranscript';
import ChatToolButton from '../components/ChatToolButton';
import {
  roomScope,
  memberAccess,
  disclosedIdentity,
  capability,
} from '../components/presentationAccess';
import { nicknameKey } from '../components/presentation';

/** No identity, tool or Send permission can come from navigation hints.
 * Caller owns fresh authorization, message pages, in-flight state and delivery.
 */
export default function RevealedChatScreen({
  roomId,
  room,
  access,
  messages = [],
  onOpenSharing,
  mediaPreviews,
  sharingCards,
  sharingControls,
  onMutateMessage,
  nextCursor = null,
  onLoadOlder,
  onSend,
  draftValue,
  onDraftChange,
  onBack,
  safeAreaEdges,
  onRoomActions,
  onCall,
  onSharing,
  onOpenAttachments,
  onRestrictionInfo,
  safetyState,
  sendBlocked = false,
  onReviewSend,
  sendReconciliationLoading = false,
  connectionStatus = 'unknown',
  conversationFocused = true,
  partnerTyping = false,
  sending = false,
  loading = false,
  error,
  onRetry,
  olderError,
  loadingOlder,
  retrying,
  realtimeInterrupted,
  authorizedRest,
  sendError,
  formatMessageTime,
}) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const [drafts, setDrafts] = useState({}),
    [attachmentRoom, setAttachmentRoom] = useState(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const scoped = roomScope(room, roomId) && memberAccess(room, access);
  const identity = scoped ? disclosedIdentity(room, access) : null;
  const closed = scoped && room.status === 'Closed';
  const visible = !!identity || closed;
  const draft =
    typeof draftValue === 'string'
      ? draftValue
      : typeof roomId === 'string' && Object.hasOwn(drafts, roomId)
      ? drafts[roomId]
      : '';
  const currentDraft = useRef('');
  currentDraft.current = draft;
  const canSend =
    !!identity &&
    capability(room, access, 'textChat') &&
    (authorizedRest || connectionStatus === 'connected') &&
    !sending &&
    !sendBlocked &&
    !loading &&
    !!onSend &&
    !!draft.trim() &&
    draft.trim().length <= 2000;
  const media = !!identity && capability(room, access, 'imageSharing'),
    location = !!identity && capability(room, access, 'locationSharing');
  const attachments = (media || location) && !!(onOpenAttachments || onSharing);
  const closeAttachments = () => setAttachmentRoom(null);
  const tools = identity ? (
    <View style={styles.tools}>
      <ChatToolButton
        kind="voice"
        label={t('call.voice')}
        disabled={!capability(room, access, 'voiceCall') || !onCall}
        onPress={() => onCall?.(roomId, 'voice')}
      />
      <ChatToolButton
        kind="video"
        label={t('call.video')}
        disabled={!capability(room, access, 'videoCall') || !onCall}
        onPress={() => onCall?.(roomId, 'video')}
      />
      <ChatToolButton
        kind="more"
        label={t('chat.actions')}
        disabled={!onRoomActions}
        onPress={() => onRoomActions?.(roomId)}
      />
    </View>
  ) : null;
  return (
    <ScreenContainer
      edges={safeAreaEdges}
      contentContainerStyle={styles.root}
      style={styles.surface}
    >
      <EntryKeyboardLayout>
        <View onTouchStart={closeAttachments}>
          <ChatPresentationHeader
            title={
              identity
                ? identity.displayName
                : t(nicknameKey(visible ? room?.partnerNickname : undefined))
            }
            subtitle={
              identity
                ? t('revealed.status')
                : closed
                ? t('chat.closed')
                : undefined
            }
            showAvatar={visible}
            animalIdentifier={visible ? room?.partnerNickname : undefined}
            revealedName={identity?.displayName}
            revealedPhoto={identity?.profilePhoto}
            onBack={onBack}
            actions={tools}
          />
        </View>
        {!visible ? (
          <AppText style={styles.notice}>{t('revealed.unavailable')}</AppText>
        ) : (
          <>
            {error || realtimeInterrupted || retrying ? (
              <ChatFeedback style={styles.feedback} onRetry={onRetry} pending={retrying}>
                {retrying ? t('chat.retrying') : error || t('chat.realtimeInterrupted')}
              </ChatFeedback>
            ) : null}
            <View style={styles.transcript} onTouchStart={closeAttachments}>
              <EditableChatTranscript
                olderError={olderError}
                loadingOlder={loadingOlder}
                messages={messages}
                onOpenSharing={onOpenSharing}
                mediaPreviews={mediaPreviews}
                sharingCards={sharingCards}
                roomId={roomId}
                onMutateMessage={
                  identity && !access.chatRestricted
                    ? onMutateMessage
                    : undefined
                }
                onEditingChange={setEditing}
                myRole={room.myRole}
                nextCursor={nextCursor}
                onLoadOlder={onLoadOlder}
                loading={loading}
                error={error}
                formatMessageTime={formatMessageTime}
              />
            </View>
            {!closed &&
            !editing &&
            identity &&
            partnerTyping &&
            conversationFocused ? (
              <PartnerTyping room={room} alias={identity.displayName} photo={identity.profilePhoto} />
            ) : null}
            {sharingControls}
            <SafetyNotice
              state={
                safetyState ||
                (access.chatRestricted ? 'restricted' : undefined)
              }
              onDetails={onRestrictionInfo}
            />
            {sendError ? <ChatFeedback style={styles.feedback}>{sendError}</ChatFeedback> : null}
            {!closed && sendBlocked && onReviewSend ? (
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
                      setDrafts(previous => previous[roomId] === checkedDraft
                        ? { ...previous, [roomId]: '' } : previous);
                    }
                  }).catch(() => { /* Keep the draft and allow another status check. */ });
                }}
              />
            ) : null}
            {closed ? (
              <AppText style={styles.notice}>{t('chat.readOnly')}</AppText>
            ) : access.chatRestricted || safetyState === 'restricted' || editing ? null : (
              <>
                {attachments && attachmentRoom === roomId ? (
                  <View style={styles.attachments}>
                    <AppButton
                      title={t('revealed.media')}
                      variant="text"
                      style={styles.attachmentAction}
                      disabled={!media}
                      onPress={() => {
                        closeAttachments();
                        if (media) onSharing?.(roomId, 'image');
                      }}
                    />
                    <AppButton
                      title={t('revealed.location')}
                      variant="text"
                      style={styles.attachmentAction}
                      disabled={!location}
                      onPress={() => {
                        closeAttachments();
                        if (location) onSharing?.(roomId, 'location');
                      }}
                    />
                    <ChatToolButton
                      kind="close"
                      label={t('revealed.closeAttachments')}
                      onPress={closeAttachments}
                    />
                  </View>
                ) : null}
                <View style={styles.composer}>
                  {attachments ? (
                    <ChatToolButton
                      kind="plus"
                      label={t('revealed.add')}
                      expanded={attachmentRoom === roomId}
                      onPress={onOpenAttachments || (() => setAttachmentRoom(v => (v === roomId ? null : roomId)))}
                    />
                  ) : null}
                  <AppTextInput
                    accessibilityLabel={t('chat.message')}
                    placeholder={t('chat.message')}
                    value={draft}
                    multiline
                    maxLength={2000}
                    style={styles.field}
                    inputStyle={styles.input}
                    editable={!sending}
                    onFocus={closeAttachments}
                    onChangeText={value => {
                      onDraftChange?.(value);
                      setDrafts(prev => ({ ...prev, [roomId]: value }));
                    }}
                  />
                  <ChatToolButton
                    kind="send"
                    label={t('chat.send')}
                    busy={sending}
                    disabled={!canSend}
                    onPress={() => {
                      if (canSend)
                        Promise.resolve(onSend(draft.trim()))
                          .then(receipt => {
                            if (
                              receipt?.accepted &&
                              receipt.outcome === 'confirmed'
                            ) {
                              onDraftChange?.('', draft);
                              setDrafts(prev =>
                                prev[roomId] === draft
                                  ? { ...prev, [roomId]: '' }
                                  : prev,
                              );
                            }
                          })
                          .catch(() => {});
                    }}
                  />
                </View>
              </>
            )}
          </>
        )}
      </EntryKeyboardLayout>
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, padding: 0 },
  surface: { backgroundColor: colors.surface },
  tools: { flexDirection: 'row' },
  transcript: { flex: 1 },
  notice: { padding: 16, gap: 8 },
  feedback: { marginHorizontal: 12, marginVertical: 6 },
  attachments: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    paddingHorizontal: 8,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  attachmentAction: { minWidth: 120, maxWidth: '100%' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    padding: 8,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  field: { flex: 1, minWidth: 0 },
  input: {
    minHeight: 48,
    maxHeight: 144,
    fontSize: 14,
    lineHeight: 21,
    backgroundColor: colors.background,
  },
});
