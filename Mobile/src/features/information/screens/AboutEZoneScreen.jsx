import React from 'react';
import ScreenShell from '../../../shared/ui/ScreenShell';
import { AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function AboutEZoneScreen({ onBack }) {
  const { t } = useTranslation();
  return (
    <ScreenShell
      title={t('about.title')}
      body={t('about.body')}
      onBack={onBack}
      compactBack
    >
      <AppText>{t('about.current')}</AppText>
      <AppText>{t('about.future')}</AppText>
    </ScreenShell>
  );
}
