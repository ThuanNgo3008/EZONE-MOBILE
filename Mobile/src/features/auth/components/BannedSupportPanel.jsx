import React, { useEffect, useRef, useState } from 'react';
import EntryLayout from './EntryLayout';
import { AppNotice, AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function BannedSupportPanel({
  onSubmitAppeal,
  onGetStatus,
  onSignOut,
  onRefresh,
  onAppeals,
  onSafetySupport,
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    Promise.resolve()
      .then(() => onGetStatus?.())
      .then(result => {
        if (mounted.current && result?.accepted)
          setStatus(result.accountAppealStatus || null);
      })
      .catch(() => {
        if (mounted.current) setError(true);
      });
    return () => {
      mounted.current = false;
    };
  }, [onGetStatus]);
  return (
    <EntryLayout
      title={t('enforcement.bannedTitle')}
      showWordmark={false}
      avoidKeyboard
    >
      <AppNotice tone="danger">{t('enforcement.bannedBody')}</AppNotice>
      {status ? (
        <AppText accessibilityLiveRegion="polite">
          {t('enforcement.appeal.' + status)}
        </AppText>
      ) : null}
      {error ? <AppNotice>{t('appeals.error')}</AppNotice> : null}
      {onAppeals ? (
        <AppButton title={t('appeals.title')} onPress={onAppeals} />
      ) : (
        <>
          <AppTextInput
            label={t('settings.appealDescription')}
            value={reason}
            onChangeText={setReason}
            multiline
            maxLength={1000}
            editable={!busy && !status}
          />
          <AppButton
            title={t('settings.appeal')}
            disabled={busy || !!status || !reason.trim() || !onSubmitAppeal}
            loading={busy}
            onPress={() => {
              setBusy(true);
              setError(false);
              Promise.resolve()
                .then(() => onSubmitAppeal(reason))
                .then(result => {
                  if (mounted.current) {
                    if (result?.accepted)
                      setStatus(result.accountAppealStatus || 'Pending');
                    else setError(true);
                  }
                })
                .catch(() => {
                  if (mounted.current) setError(true);
                })
                .finally(() => {
                  if (mounted.current) setBusy(false);
                });
            }}
          />
        </>
      )}
      {onSafetySupport ? (
        <AppButton title={t('support.title')} variant="text" onPress={onSafetySupport} />
      ) : null}
      <AppButton
        title={t('enforcement.refresh')}
        variant="outlined"
        disabled={busy || !onRefresh}
        onPress={onRefresh}
      />
      <AppButton
        title={t('enforcement.signOut')}
        variant="text"
        disabled={busy || !onSignOut}
        onPress={onSignOut}
      />
    </EntryLayout>
  );
}
