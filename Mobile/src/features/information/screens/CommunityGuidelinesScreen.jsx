import React from 'react';
import ScreenShell from '../../../shared/ui/ScreenShell';
import { AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function CommunityGuidelinesScreen({ onBack }) {
  const { t } = useTranslation();
  return (
    <ScreenShell
      title={t('guidelines.title')}
      body={t('guidelines.body')}
      onBack={onBack}
      compactBack
    >
      {['respect', 'privacy', 'consent', 'safety', 'processing'].map(key => (
        <AppText key={key}>{t('guidelines.' + key)}</AppText>
      ))}
    </ScreenShell>
  );
}
