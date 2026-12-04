import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import ScreenShell from '../../../shared/ui/ScreenShell';
import PasswordInput from '../components/PasswordInput';
import { EntryKeyboardLayout } from '../components/EntryLayout';
import { AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
export default function RegisterScreen({
  onSubmit,
  onBack,
  loading = false,
  error,
}) {
  const { t } = useTranslation();
  const [form, setForm] = useState({
    fullname: '',
    email: '',
    majorCode: '',
    cohort: '',
    birthYear: '',
    interests: '',
    password: '',
    confirmation: '',
  });
  const [validation, setValidation] = useState(null);
  const submit = () => {
    if (loading || !onSubmit) return;
    const interests = form.interests
      .split(',')
      .map(v => v.trim())
      .filter(Boolean);
    const year = Number(form.birthYear);
    let key = null;
    if (Object.values(form).some(v => !v.trim())) key = 'shell.required';
    else if (!/^[a-z0-9._%+-]+@eiu\.edu\.vn$/i.test(form.email.trim()))
      key = 'shell.emailError';
    else if (form.password.length < 6) key = 'shell.passwordError';
    else if (form.password !== form.confirmation) key = 'shell.confirmError';
    else if (
      !/^\d{4}$/.test(form.birthYear) ||
      year < 1900 ||
      year > Math.min(2100, new Date().getUTCFullYear()) ||
      interests.length < 3 ||
      interests.length > 10 ||
      new Set(interests.map(v => v.toLowerCase())).size !== interests.length
    )
      key = 'shell.profileError';
    setValidation(key);
    if (!key)
      onSubmit({
        fullname: form.fullname.trim(),
        email: form.email.trim(),
        majorCode: form.majorCode.trim(),
        cohort: form.cohort.trim(),
        birthYear: year,
        interests,
        password: form.password,
      });
  };
  const fields = [
    ['fullname', 'register.name'],
    ['email', 'shell.email'],
    ['majorCode', 'register.major'],
    ['cohort', 'register.cohort'],
    ['birthYear', 'register.year'],
    ['interests', 'register.interests'],
    ['password', 'shell.password'],
    ['confirmation', 'register.confirm'],
  ];
  const examples = {
    majorCode: 'register.majorExample',
    cohort: 'register.cohortExample',
    interests: 'register.interestsExample',
  };
  return (
    <EntryKeyboardLayout>
      <ScreenShell
        title={t('register.title')}
        body={t('register.body')}
        onBack={onBack}
        compactBack
        compactBrandSpacing
      >
        {fields.map(([name, key]) => {
          const Field = ['password', 'confirmation'].includes(name)
            ? PasswordInput
            : AppTextInput;
          return (
            <View key={name} style={styles.field}>
              <Field
                label={t(key)}
                value={form[name]}
                onChangeText={value =>
                  setForm(prev => ({ ...prev, [name]: value }))
                }
                editable={!loading}
                autoCapitalize={name === 'fullname' ? 'words' : 'none'}
                autoCorrect={false}
                keyboardType={
                  name === 'birthYear'
                    ? 'number-pad'
                    : name === 'email'
                    ? 'email-address'
                    : 'default'
                }
                autoComplete={
                  ['password', 'confirmation'].includes(name)
                    ? 'new-password'
                    : name === 'email'
                    ? 'email'
                    : 'off'
                }
                accessibilityHint={
                  name === 'interests'
                    ? t('register.interestsHint')
                    : examples[name]
                    ? t(examples[name])
                    : undefined
                }
              />
              {name === 'interests' ? (
                <AppText
                  variant="bodyMedium"
                  color={colors.textSecondary}
                  style={styles.example}
                >
                  {t('register.interestsHint')}
                </AppText>
              ) : null}
              {examples[name] ? (
                <AppText
                  variant="bodyMedium"
                  color={colors.textSecondary}
                  style={styles.example}
                >
                  {t(examples[name])}
                </AppText>
              ) : null}
            </View>
          );
        })}
        {validation || error ? (
          <AppText color={colors.error} accessibilityLiveRegion="polite">
            {validation ? t(validation) : error}
          </AppText>
        ) : null}
        {!onSubmit ? (
          <AppText color={colors.textSecondary}>{t('shell.pending')}</AppText>
        ) : null}
        <AppButton
          title={t('welcome.register')}
          onPress={submit}
          disabled={!onSubmit}
          loading={loading}
        />
      </ScreenShell>
    </EntryKeyboardLayout>
  );
}
const styles = StyleSheet.create({
  field: { gap: 6 },
  example: { fontStyle: 'italic' },
});
