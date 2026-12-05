import React from 'react';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { roomScope } from '../components/presentationAccess';
import RoomIdentity from '../components/RoomIdentity';

export default function UnmatchConfirmationScreen({
  roomId,
  room,
  privateDisplayLabel,
  onConfirm,
  onCancel,
  onBack,
  safeAreaEdges,
  loading = false,
  error,
  blocked = false,
  notice,
  onReview,
}) {
  const { t } = useTranslation();
  const active = roomScope(room, roomId) && room.status === 'Active';
  return (
    <PresentationScreen
      title={t('unmatch.title')}
      body={t('unmatch.body')}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
    >
      {roomScope(room, roomId) ? (
        <RoomIdentity room={room} privateDisplayLabel={privateDisplayLabel} />
      ) : null}
      <Feedback
        error={error}
        pending={
          notice ||
          (!active
            ? t('flow.roomUnavailable')
            : !onConfirm
            ? t('flow.preparing')
            : null)
        }
      />
      <AppButton
        title={t('unmatch.confirm')}
        variant="danger"
        loading={loading}
        disabled={!active || !onConfirm || blocked}
        onPress={() => {
          if (active && !loading && !blocked) onConfirm?.(roomId);
        }}
      />
      {blocked && onReview ? (
        <AppButton
          title={t('chat.reviewRoom')}
          variant="text"
          onPress={onReview}
        />
      ) : null}
      <AppButton
        title={t('unmatch.keep')}
        variant="text"
        disabled={!onCancel || loading}
        onPress={onCancel}
      />
    </PresentationScreen>
  );
}
