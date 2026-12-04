import React, { useState } from 'react';
import EntryLayout from '../components/EntryLayout';
import PasswordInput from '../components/PasswordInput';
import BannedSupportPanel from '../components/BannedSupportPanel';
import { AppText, AppButton, AppTextInput } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
/** onSubmit receives form values only; caller owns loading/error and real session outcomes. */
export default function LoginScreen({
  onSubmit,
  onResetPassword,
  onBack,
  loading = false,
  error,
  accountBanned = false,
  onSubmitAccountAppeal,
  onGetAccountSupportStatus,
  onAccountSignOut,
  onRefreshAccountStatus,
  onAppeals,
}) {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [validation, setValidation] = useState(null);
  const [resetMode, setResetMode] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [resetResult, setResetResult] = useState(null);
  if (accountBanned)
    return (
      <BannedSupportPanel
        onAppeals={onAppeals}
        onSubmitAppeal={onSubmitAccountAppeal}
        onGetStatus={onGetAccountSupportStatus}
        onSignOut={onAccountSignOut}
        onRefresh={onRefreshAccountStatus}
      />
    );
  const submit = () => {
    const key =
      !email.trim() || !password
        ? 'shell.required'
        : !/^\S+@eiu\.edu\.vn$/i.test(email.trim())
        ? 'shell.emailError'
        : null;
    setValidation(key);
    if (!key && onSubmit && !loading)
      onSubmit({ email: email.trim(), password });
  };
  const resetPassword = async () => {
    if (!onResetPassword || resetPending) return;
    const target = email.trim();
    if (!/^[a-z0-9._%+-]+@eiu\.edu\.vn$/i.test(target)) {
      setResetResult('shell.emailError');
      return;
    }
    setResetPending(true);
    setResetResult(null);
    try {
      await onResetPassword(target);
      setResetResult('login.resetSent');
    } catch {
      setResetResult('login.resetUnavailable');
    } finally {
      setResetPending(false);
    }
  };
  const toggleReset = () => {
    setResetResult(null);
    setResetMode(!resetMode);
  };
  return (
    <EntryLayout
      title={t(resetMode ? 'login.resetTitle' : 'login.title')}
      body={t(resetMode ? 'login.resetBody' : 'login.body')}
      onBack={onBack}
      showWordmark={false}
      avoidKeyboard
    >
      <AppTextInput
        label={t('shell.email')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
        editable={!loading && !resetPending}
      />
      {resetMode ? (
        <>
          {resetResult ? (
            <AppText
              color={resetResult === 'login.resetSent' ? colors.textSecondary : colors.error}
              accessibilityLiveRegion="polite"
            >
              {t(resetResult)}
            </AppText>
          ) : null}
          <AppButton title={t('login.sendReset')} loading={resetPending} onPress={resetPassword} />
          <AppButton title={t('welcome.login')} variant="text" disabled={resetPending} onPress={toggleReset} />
        </>
      ) : (
        <>
      <PasswordInput
        label={t('shell.password')}
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        editable={!loading}
      />
      {validation || error ? (
        <AppText color={colors.error} accessibilityLiveRegion="polite">
          {validation ? t(validation) : error}
        </AppText>
      ) : null}
      {!onSubmit ? (
        <AppText color={colors.textSecondary}>{t('shell.pending')}</AppText>
      ) : null}
      <AppButton
        title={t('welcome.login')}
        onPress={submit}
        loading={loading}
        disabled={!onSubmit}
      />
      {onResetPassword ? (
        <AppButton title={t('login.forgotPassword')} variant="text" disabled={loading} onPress={toggleReset} />
      ) : null}
        </>
      )}
    </EntryLayout>
  );
}
