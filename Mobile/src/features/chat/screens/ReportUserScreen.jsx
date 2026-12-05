import React, { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppNotice, AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import { roomScope } from '../components/presentationAccess';
import { validId, validRole } from '../components/presentation';
import RoomIdentity from '../components/RoomIdentity';

/** Evidence is a caller-authorized room-scoped reference, not a route-hint lookup. */
export default function ReportUserScreen(props) {
  return <ReportForm key={props.roomId} {...props} />;
}
function ReportForm({
  roomId,
  room,
  messageId,
  evidence,
  privateDisplayLabel,
  onSubmit,
  onBack,
  safeAreaEdges,
  loading = false,
  error,
  closureConfirmationRequired = false,
  blocked = false,
  notice,
  onReview,
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState(null),
    [description, setDescription] = useState('');
  const [confirming, setConfirming] = useState(false);
  const active = roomScope(room, roomId) && room.status === 'Active';
  const messageReport = messageId !== undefined;
  const safeEvidence =
    active &&
    messageReport &&
    validId(messageId) &&
    !messageId.includes('/') &&
    evidence?.roomId === roomId &&
    evidence.messageId === messageId &&
    validRole(evidence.senderRole) &&
    evidence.senderRole !== room.myRole;
  const eligible = active && (!messageReport || safeEvidence);
  const submit = () => {
    if (
      !eligible ||
      !reason ||
      !onSubmit ||
      loading ||
      blocked ||
      description.length > 1000
    )
      return;
    if (closureConfirmationRequired && !confirming) {
      setConfirming(true);
      return;
    }
    onSubmit(roomId, {
      reportType: messageReport ? 'Message' : 'User',
      reason,
      description: description.trim(),
      ...(messageReport ? { reportedMessageId: messageId } : {}),
    });
  };
  return (
    <PresentationScreen
      title={t('report.title')}
      body={t('report.body')}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
      keyboard
    >
      {roomScope(room, roomId) ? (
        <RoomIdentity
          room={room}
          privateDisplayLabel={privateDisplayLabel}
          size={55}
        />
      ) : null}
      {['harassment', 'harmful', 'privacy', 'scam', 'other'].map(value => (
        <Pressable
          key={value}
          accessibilityRole="radio"
          accessibilityLabel={t('report.' + value)}
          accessibilityState={{ checked: reason === value, disabled: loading }}
          disabled={loading}
          onPress={() => {
            setReason(value);
            setConfirming(false);
          }}
          style={[styles.reason, reason === value && styles.selected]}
        >
          <AppText>{t('report.' + value)}</AppText>
        </Pressable>
      ))}
      {safeEvidence && typeof evidence.excerpt === 'string' ? (
        <AppText>{evidence.excerpt}</AppText>
      ) : null}
      <AppTextInput
        label={t('report.description')}
        value={description}
        multiline
        maxLength={1000}
        editable={!loading}
        onChangeText={value => {
          setDescription(value);
          setConfirming(false);
        }}
      />
      {closureConfirmationRequired ? (
        <AppNotice tone="warning">{t('report.closesConversation')}</AppNotice>
      ) : null}
      <Feedback
        error={error}
        pending={
          notice ||
          (!eligible
            ? t('report.unavailable')
            : !onSubmit
            ? t('flow.preparing')
            : null)
        }
      />
      <AppButton
        title={t(confirming ? 'report.confirmClosure' : 'report.submit')}
        loading={loading}
        disabled={!eligible || !reason || !onSubmit || blocked}
        onPress={submit}
      />
      {confirming && !loading && !blocked ? (
        <AppButton
          title={t('report.keepEditing')}
          variant="text"
          onPress={() => setConfirming(false)}
        />
      ) : null}
      {blocked && onReview ? (
        <AppButton
          title={t('chat.reviewRoom')}
          variant="text"
          onPress={onReview}
        />
      ) : null}
    </PresentationScreen>
  );
}
const styles = StyleSheet.create({
  reason: {
    minHeight: 48,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
    borderRadius: 12,
  },
  selected: { backgroundColor: colors.lavender },
});
