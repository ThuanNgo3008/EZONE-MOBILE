import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppButton, AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import { SettingsRow } from './SettingsScreen';

export function SafetySupportScreen({ onBack, onReports, onAppeals }) {
  const { t } = useTranslation();
  return (
    <PresentationScreen
      title={t('support.title')}
      whiteSurface
      showHero={false}
      onBack={onBack}
    >
      <View>
        <SettingsRow label={t('support.reports')} onPress={onReports} />
        <SettingsRow label={t('support.appeals')} onPress={onAppeals} />
      </View>
    </PresentationScreen>
  );
}

export function MyReportsScreen({ onBack, loadReports }) {
  const { t, language } = useTranslation();
  const [rows, setRows] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const active = useRef(null);
  const loader = useRef(loadReports);
  loader.current = loadReports;
  const load = async position => {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setLoading(true);
    setError(false);
    try {
      const page = await loader.current?.({ cursor: position, signal: request.signal });
      if (request.signal.aborted) return;
      if (!page || (position !== null && page.nextCursor === position))
        throw new Error('invalid_report_page');
      setRows(previous => [...new Map(
        [...(position === null ? [] : previous), ...page.reports].map(row => [row.reportId, row]),
      ).values()]);
      setCursor(page.nextCursor);
    } catch {
      if (!request.signal.aborted) setError(true);
    } finally {
      if (active.current === request) {
        active.current = null;
        setLoading(false);
      }
    }
  };
  useEffect(() => {
    load(null);
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, []);
  return (
    <PresentationScreen
      title={t('support.reports')}
      whiteSurface
      showHero={false}
      onBack={onBack}
    >
      <Feedback error={error ? t('support.reportError') : undefined} pending={loading ? t('chat.loading') : undefined} />
      {!loading && !error && !rows.length ? (
        <AppText color={colors.textSecondary}>{t('support.emptyReports')}</AppText>
      ) : null}
      {rows.map(report => (
        <View key={report.reportId} style={styles.card}>
          <View style={styles.heading}>
            <AppText variant="titleSmall" style={styles.title}>{t('report.' + report.reason)}</AppText>
            <AppText variant="labelSmall" color={colors.primary} style={styles.status}>
              {t('support.status.' + report.status)}
            </AppText>
          </View>
          <AppText variant="labelSmall" color={colors.textSecondary}>
            {new Date(report.createdAt).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-US')}
          </AppText>
          <AppText variant="bodyMedium">{t('support.explanation.' + report.status)}</AppText>
          <AppText variant="labelSmall" color={colors.textSecondary}>
            {t('support.reference', { reference: report.reportId })}
          </AppText>
        </View>
      ))}
      {cursor ? (
        <AppButton title={t('support.moreReports')} variant="outlined" disabled={loading} onPress={() => load(cursor)} />
      ) : null}
      <AppButton title={t('support.refresh')} variant="text" disabled={loading} onPress={() => load(null)} />
    </PresentationScreen>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.background, borderColor: colors.divider, borderWidth: 1, borderRadius: 16, padding: 16, gap: 10 },
  heading: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  title: { flex: 1, minWidth: 130 },
  status: { backgroundColor: colors.lavender, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 14 },
});
