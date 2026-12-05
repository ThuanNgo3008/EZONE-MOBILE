import React from 'react';
import ScreenShell, { MatchingAction } from '../components/MatchingLayout';
import { AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import MatchingScene from '../components/MatchingScene';
import { StyleSheet, View } from 'react-native';
import { colors } from '../../../shared/theme';
import AnimatedStatus from '../components/AnimatedStatus';
const states = {
  reserved: 'reservedTitle',
  ready: 'readyTitle',
  submitting: 'submittingTitle',
  waiting: 'waitingTitle',
  uncertain: 'uncertainTitle',
  expired: 'expiredTitle',
};
/** remainingSeconds is supplied by an authoritative future caller, never derived here.
 * Changing it to zero does not expire the reservation or advance matching.
 */
export default function ReadyConfirmationScreen({
  state = 'reserved',
  quotaPaused = false,
  matchMode = 'Random',
  reservationId,
  remainingSeconds,
  onReady,
  onCancel,
  onRetry,
  onRestart,
  youArtwork,
  partnerArtwork,
  reducedMotion,
  youIdentifier,
  partnerIdentifier,
  safeAreaEdges,
  onBack,
}) {
  const { t } = useTranslation();
  const current = Object.hasOwn(states, state) ? state : 'uncertain';
  const valid = typeof reservationId === 'string' && !!reservationId.trim();
  const countdown =
    Number.isFinite(remainingSeconds) &&
    remainingSeconds >= 0 &&
    remainingSeconds <= 30;
  const title = t('match.' + states[current]);
  const description = t(
    quotaPaused
      ? 'chat.firestoreQuota'
      : current === 'waiting'
      ? 'match.waitingBody'
      : current === 'uncertain'
      ? 'match.uncertainBody'
      : current === 'expired'
      ? 'match.expiredBody'
      : 'match.readyBody',
  );
  const countdownText = countdown
    ? t('match.holding', {
        time: `00:${String(Math.ceil(remainingSeconds)).padStart(2, '0')}`,
      })
    : undefined;
  return (
    <ScreenShell
      matchMode={matchMode}
      title={title}
      breakTitle={current === 'ready' || current === 'waiting'}
      countdown={countdownText}
      body={description}
      noticeTone={quotaPaused || current === 'expired' ? 'warning' : current === 'uncertain' ? 'error' : undefined}
      safeAreaEdges={safeAreaEdges}
      onBack={onBack}
      scene={
        <MatchingScene
          paired
          state={current}
          youArtwork={youArtwork}
          partnerArtwork={partnerArtwork}
          youIdentifier={youIdentifier}
          partnerIdentifier={partnerIdentifier}
          reducedMotion={reducedMotion}
        />
      }
      actions={
        <>
          {['reserved', 'ready', 'submitting'].includes(current) ? (
            <MatchingAction
              title={t('match.submit')}
              loading={current === 'submitting'}
              disabled={!valid || !onReady || current === 'submitting'}
              onPress={() => {
                if (valid && onReady && current !== 'submitting')
                  onReady(reservationId);
              }}
            />
          ) : null}
          {current === 'uncertain' ? (
            <MatchingAction
              title={t('match.retry')}
              disabled={!valid || !onRetry}
              onPress={() => onRetry?.(reservationId)}
            />
          ) : null}
          {current === 'expired' ? (
            <MatchingAction
              title={t('match.restart')}
              disabled={!onRestart}
              onPress={onRestart}
            />
          ) : (
            <MatchingAction
              title={t('match.cancelReservation')}
              variant="secondary"
              disabled={!valid || !onCancel || current === 'submitting'}
              onPress={() => onCancel?.(reservationId)}
            />
          )}
        </>
      }
    >
      {!countdown &&
      ['reserved', 'ready', 'submitting', 'waiting'].includes(current) ? (
        <AppText variant="labelSmall" color={colors.textSecondary}>
          {t('match.noDeadline')}
        </AppText>
      ) : null}
      {['reserved', 'ready', 'submitting', 'waiting'].includes(current) ? (
        <View style={styles.readiness}>
          <View style={styles.side}>
            <AppText variant="labelSmall" color={colors.textSecondary}>
              {t('match.you')}
            </AppText>
            <AppText variant="labelLarge">
              {t(current === 'waiting' ? 'match.ready' : 'match.choice')}
            </AppText>
          </View>
          <View style={styles.side}>
            <AppText variant="labelSmall" color={colors.textSecondary}>
              {t('match.partner')}
            </AppText>
            {current === 'waiting' ? (
              <AnimatedStatus
                text={t('match.waiting')}
                accessibilityLabel={t('match.waitingAccessible')}
                reducedMotion={reducedMotion}
                variant="labelLarge"
              />
            ) : (
              <AppText variant="labelLarge">{t('match.choice')}</AppText>
            )}
          </View>
        </View>
      ) : null}
    </ScreenShell>
  );
}
const styles = StyleSheet.create({
  readiness: { flexDirection: 'row', gap: 16, paddingTop: 12 },
  side: { flex: 1, gap: 3 },
});
