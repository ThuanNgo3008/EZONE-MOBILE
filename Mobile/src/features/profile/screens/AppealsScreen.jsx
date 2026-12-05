import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton, AppText, AppTextInput } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';

/** Account/case selection is caller-owned. No identity or case IDs in route params. */
export default function AppealsScreen({
  enforcement,
  accountBanned = false,
  status,
  loading,
  error,
  onRefresh,
  onSubmit,
  onBack,
  loadAppeals,
}) {
  const { t, language } = useTranslation();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [receiptStatus, setReceiptStatus] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyError, setHistoryError] = useState(false);
  const mounted = useRef(true),
    submitLock = useRef(false),
    refresh = useRef(onRefresh),
    historyRequest = useRef(null),
    historyLoader = useRef(loadAppeals);
  refresh.current = onRefresh;
  historyLoader.current = loadAppeals;
  const refreshHistory = async () => {
    if (!historyLoader.current) return;
    historyRequest.current?.abort();
    const request = new AbortController();
    historyRequest.current = request;
    setHistoryError(false);
    try {
      const items = await historyLoader.current({ signal: request.signal });
      if (!request.signal.aborted) setHistory(items);
    } catch {
      if (!request.signal.aborted) setHistoryError(true);
    }
  };
  useEffect(() => {
    mounted.current = true;
    refreshHistory();
    Promise.resolve()
      .then(() => refresh.current?.())
      .catch(() => {
        if (mounted.current) setFailed(true);
      });
    return () => {
      mounted.current = false;
      historyRequest.current?.abort();
    };
  }, []);
  const currentStatus = status || receiptStatus;
  const knownStatus = ['Pending', 'Approved', 'Denied'].includes(currentStatus);
  const kind = accountBanned
    ? 'account'
    : enforcement?.chatRestricted
      ? 'restricted'
      : enforcement?.caseStatus === 'PendingReview'
        ? 'review'
        : enforcement?.confirmedCount > 0
          ? 'warning'
          : 'none';
  const submit = async () => {
    if (
      !onSubmit ||
      !text.trim() ||
      busy ||
      submitLock.current ||
      knownStatus ||
      submitted
    )
      return;
    submitLock.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await onSubmit(text.trim());
      if (!mounted.current) return;
      if (!result?.accepted) {
        setFailed(true);
        return;
      }
      setSubmitted(true);
      if (
        ['Pending', 'Approved', 'Denied'].includes(result.accountAppealStatus)
      )
        setReceiptStatus(result.accountAppealStatus);
      setText('');
      refreshHistory();
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      submitLock.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const refreshStatus = async () => {
    if (!onRefresh || refreshing || busy) return;
    setRefreshing(true);
    setFailed(false);
    try {
      await Promise.all([onRefresh(), refreshHistory()]);
    } catch {
      if (mounted.current) setFailed(true);
    } finally {
      if (mounted.current) setRefreshing(false);
    }
  };
  const time =
    enforcement?.restrictedUntil &&
      Number.isFinite(Date.parse(enforcement.restrictedUntil))
      ? new Date(enforcement.restrictedUntil).toLocaleString(
        language === 'vi' ? 'vi-VN' : 'en-US',
      )
      : null;
  return (
    <PresentationScreen
      title={t('support.appeals')}
      whiteSurface
      showHero={false}
      onBack={onBack}
      keyboard
    >
      <View style={styles.summary}>
        <AppText variant="titleSmall" accessibilityRole="header">
          {t('appeals.' + kind)}
        </AppText>
        <AppText variant="bodyMedium">
          {!accountBanned && !enforcement?.loaded
            ? t('chat.loading')
            : t('appeals.' + kind + 'Body')}
        </AppText>
        {kind !== 'none' && enforcement?.policyCategory ? (
          <AppText variant="bodyMedium">
            {t('enforcement.reason', {
              category: t('enforcement.category.' + enforcement.policyCategory),
            })}
          </AppText>
        ) : null}
        {time ? (
          <AppText variant="bodyMedium">
            {t('enforcement.until', { time })}
          </AppText>
        ) : null}
        {knownStatus ? (
          <AppText accessibilityLiveRegion="polite" color={colors.primary}>
            {t('enforcement.appeal.' + currentStatus)}
          </AppText>
        ) : submitted ? (
          <AppText accessibilityLiveRegion="polite">
            {t('appeals.received')}
          </AppText>
        ) : null}
      </View>
      <Feedback
        error={failed || error ? t('appeals.error') : null}
        pending={loading ? t('chat.loading') : null}
      />
      {!knownStatus && !submitted && onSubmit ? (
        <>
          <AppTextInput
            label={t('settings.appealDescription')}
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1000}
            editable={!busy && !loading}
            inputStyle={styles.input}
          />
          <AppText variant="labelSmall" color={colors.textSecondary}>
            {t('appeals.hint')}
          </AppText>
          <AppButton
            title={t('settings.appeal')}
            onPress={submit}
            loading={busy}
            disabled={!text.trim() || loading || busy}
          />
        </>
      ) : null}
      {loadAppeals && (historyError || history.length > 0) ? (
        <View style={styles.history}>
          <AppText variant="titleSmall" accessibilityRole="header">{t('support.appealHistory')}</AppText>
          <Feedback error={historyError ? t('appeals.error') : null} />
          {history.map(item => (
            <View style={styles.historyRow} key={item.kind + ':' + item.reference}>
              <AppText variant="bodyMedium">{t('support.appealKind.' + item.kind)}</AppText>
              <AppText variant="labelSmall" color={colors.primary}>{t('enforcement.appeal.' + item.status)}</AppText>
              <AppText variant="labelSmall" color={colors.textSecondary}>
                {new Date(item.submittedAt).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-US')}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      <AppButton
        title={t('enforcement.refresh')}
        variant="outlined"
        onPress={refreshStatus}
        loading={refreshing}
        disabled={!onRefresh || loading || busy || refreshing}
      />
    </PresentationScreen>
  );
}
const styles = StyleSheet.create({
  summary: {
    backgroundColor: colors.surface,
    paddingVertical: 12,
    paddingHorizontal: 0,
    gap: 10,
  },
  input: { minHeight: 112, textAlignVertical: 'top' },
  history: { gap: 12 },
  historyRow: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider, paddingBottom: 10, gap: 4 },
});
