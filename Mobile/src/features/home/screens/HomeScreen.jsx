import React from 'react';
import ScreenShell from '../../../shared/ui/ScreenShell';
import { AppButton, AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function HomeScreen({
  onRandomMatch,
  onSmartMatch,
  matchingRestricted = false,
  restrictionNotice,
  onConversations,
  safeAreaEdges,
}) {
  const { t } = useTranslation();
  return (
    <ScreenShell
      title={t('home.title')}
      body={t('home.body')}
      safeAreaEdges={safeAreaEdges}
    >
      <AppButton
        title={t('match.random')}
        onPress={onRandomMatch}
        disabled={!onRandomMatch || matchingRestricted}
      />
      <AppButton title={t('match.smart')} variant="outlined" disabled={!onSmartMatch || matchingRestricted} onPress={onSmartMatch} />
      {restrictionNotice ? <AppText accessibilityLiveRegion="polite">{restrictionNotice}</AppText> : null}
      {!onSmartMatch ? <AppText>{t('match.future')}</AppText> : null}
      <AppButton
        title={t('match.chats')}
        variant="secondary"
        onPress={onConversations}
        disabled={!onConversations}
      />
    </ScreenShell>
  );
}
