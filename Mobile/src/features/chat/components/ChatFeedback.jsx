import React from 'react';
import { AppButton, AppNotice } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';

export default function ChatFeedback({ children, pending = false, onRetry, style }) {
  const { t } = useTranslation();
  return (
    <AppNotice style={style} tone={pending ? 'info' : 'error'} pending={pending}
      action={onRetry ? <AppButton title={t('chat.retry')} variant="text" disabled={pending} onPress={onRetry} /> : null}>
      {children}
    </AppNotice>
  );
}
