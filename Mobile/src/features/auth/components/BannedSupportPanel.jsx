import React, { useEffect, useRef, useState } from 'react';
import EntryLayout from './EntryLayout';
import { AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
export default function BannedSupportPanel({
  onSubmitAppeal,
  onGetStatus,
  onSignOut,
  onRefresh,
  onAppeals,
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
      body={t('enforcement.bannedBody')}
      showWordmark={false}
      avoidKeyboard
    >
      {status ? (
        <AppText accessibilityLiveRegion="polite">
          {t('enforcement.appeal.' + status)}
        </AppText>
      ) : null}
      {error ? (
        <AppText accessibilityLiveRegion="polite">{t('chat.error')}</AppText>
      ) : null}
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
