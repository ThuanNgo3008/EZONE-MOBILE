import React from 'react';
import EntryLayout from '../components/EntryLayout';
import { AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function WelcomeScreen({
  onLogin,
  onRegister,
  onGuidelines,
  onAbout,
}) {
  const { t } = useTranslation();
  return (
    <EntryLayout
      welcome
      showWordmark={false}
      title={t('welcome.title')}
      body={t('welcome.body')}
    >
      <AppButton
        title={t('welcome.login')}
        onPress={onLogin}
        disabled={!onLogin}
      />
      <AppButton
        title={t('welcome.register')}
        variant="outlined"
        onPress={onRegister}
        disabled={!onRegister}
      />
      <AppButton
        title={t('welcome.guidelines')}
        variant="text"
        onPress={onGuidelines}
        disabled={!onGuidelines}
      />
      <AppButton
        title={t('welcome.about')}
        variant="text"
        onPress={onAbout}
        disabled={!onAbout}
      />
    </EntryLayout>
  );
}
