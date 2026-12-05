import React, { useEffect, useRef, useState } from 'react';
import { findNodeHandle, StyleSheet, View } from 'react-native';
import ScreenShell from '../../../shared/ui/ScreenShell';
import PasswordInput from '../components/PasswordInput';
import { EntryKeyboardLayout } from '../components/EntryLayout';
import { AppNotice, AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';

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
const fieldErrors = {
  fullname: 'register.nameError',
  email: 'shell.emailError',
  majorCode: 'register.majorError',
  cohort: 'register.cohortError',
  birthYear: 'register.yearError',
  interests: 'register.interestsError',
  password: 'shell.passwordError',
  confirmation: 'shell.confirmError',
};
const interestsFrom = value => value.split(',').map(part => part.trim()).filter(Boolean);

function validate(form) {
  const interests = interestsFrom(form.interests);
  const year = Number(form.birthYear);
  const invalid = {
    fullname: !form.fullname.trim(),
    email: !/^[a-z0-9._%+-]+@eiu\.edu\.vn$/i.test(form.email.trim()),
    majorCode: !form.majorCode.trim(),
    cohort: !form.cohort.trim(),
    birthYear: !/^\d{4}$/.test(form.birthYear) || year < 1900 ||
      year > Math.min(2100, new Date().getUTCFullYear()),
    interests: interests.length < 3 || interests.length > 10 ||
      new Set(interests.map(value => value.toLowerCase())).size !== interests.length,
    password: !form.password.trim() || form.password.length < 6,
    confirmation: !form.confirmation.trim() || form.password !== form.confirmation,
  };
  return Object.fromEntries(fields.filter(([name]) => invalid[name]).map(([name]) => [name, fieldErrors[name]]));
}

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
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [submissionError, setSubmissionError] = useState(false);
  const [focusRequest, setFocusRequest] = useState(null);
  const scroll = useRef(null);
  const inputs = useRef({});
  const offsets = useRef({});
  const flight = useRef(false);
  const validation = attempted ? { ...validate(form), ...serverErrors } : {};
  const firstInvalid = errors => {
    const name = fields.find(([field]) => errors[field])?.[0];
    if (name) setFocusRequest({ name });
  };

  useEffect(() => {
    if (!focusRequest || loading || submitting) return;
    const frame = setTimeout(() => {
      const name = focusRequest.name;
      const input = inputs.current[name];
      const y = offsets.current[name];
      if (typeof y === 'number') scroll.current?.scrollTo({ y: Math.max(0, y - 16), animated: false });
      input?.focus();
    }, 0);
    return () => clearTimeout(frame);
  }, [focusRequest, loading, submitting]);

  const submit = async () => {
    if (loading || !onSubmit || flight.current) return;
    setAttempted(true);
    setSubmissionError(false);
    setServerErrors({});
    const invalid = validate(form);
    if (Object.keys(invalid).length) {
      firstInvalid(invalid);
      return;
    }
    flight.current = true;
    setSubmitting(true);
    try {
      const result = await onSubmit({
        fullname: form.fullname.trim(),
        email: form.email.trim(),
        majorCode: form.majorCode.trim(),
        cohort: form.cohort.trim(),
        birthYear: Number(form.birthYear),
        interests: interestsFrom(form.interests),
        password: form.password,
      });
      const invalidFromServer = {};
      for (const [name] of fields)
        if (result?.registrationFields?.includes(name)) invalidFromServer[name] = fieldErrors[name];
      if (result?.reason === 'email_already_registered') invalidFromServer.email = 'register.duplicateEmail';
      setServerErrors(invalidFromServer);
      firstInvalid(invalidFromServer);
    } catch {
      setSubmissionError(true);
    } finally {
      flight.current = false;
      setSubmitting(false);
    }
  };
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
        scrollViewProps={{ ref: scroll }}
      >
        {fields.map(([name, key]) => {
          const Field = ['password', 'confirmation'].includes(name)
            ? PasswordInput
            : AppTextInput;
          return (
            <View key={name} style={styles.field}
              onLayout={event => { offsets.current[name] = event.nativeEvent.layout.y; }}>
              <Field
                ref={input => { inputs.current[name] = input; }}
                label={t(key)}
                value={form[name]}
                onChangeText={value => {
                  setForm(prev => ({ ...prev, [name]: value }));
                  setServerErrors(previous => {
                    const updated = { ...previous };
                    delete updated[name];
                    return updated;
                  });
                }}
                error={validation[name] ? t(validation[name]) : undefined}
                editable={!loading && !submitting}
                onFocus={() => {
                  const input = inputs.current[name];
                  if (validation[name] && input && scroll.current) {
                    const node = findNodeHandle(input);
                    if (node != null) scroll.current.scrollResponderScrollNativeHandleToKeyboard?.(node, 20, true);
                  }
                }}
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
        <AppNotice>{Object.keys(validation).length ? undefined : submissionError ? t('delivery.authError') : error}</AppNotice>
        {!onSubmit ? (
          <AppText color={colors.textSecondary}>{t('shell.pending')}</AppText>
        ) : null}
        <AppButton
          title={t('welcome.register')}
          onPress={() => { submit(); }}
          disabled={!onSubmit}
          loading={loading || submitting}
        />
      </ScreenShell>
    </EntryKeyboardLayout>
  );
}
const styles = StyleSheet.create({
  field: { gap: 6 },
  example: { fontStyle: 'italic' },
});
