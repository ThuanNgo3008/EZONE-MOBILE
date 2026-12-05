import React from 'react';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function LogoutConfirmationScreen({
  onConfirm,
  onCancel,
  onBack,
  safeAreaEdges,
  loading = false,
  error,
}) {
  const { t } = useTranslation();
  return (
    <PresentationScreen
      title={t('logout.title')}
      body={t('logout.body')}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
    >
      <Feedback
        error={error}
        pending={!onConfirm ? t('flow.preparing') : null}
      />
      <AppButton
        title={t('logout.action')}
        variant="danger"
        loading={loading}
        disabled={!onConfirm}
        onPress={() => {
          if (!loading) onConfirm?.();
        }}
      />
      <AppButton
        title={t('logout.keep')}
        variant="text"
        disabled={!onCancel || loading}
        onPress={onCancel}
      />
    </PresentationScreen>
  );
}
