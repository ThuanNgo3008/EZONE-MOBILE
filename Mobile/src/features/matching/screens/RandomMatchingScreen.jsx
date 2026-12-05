import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import MatchingLayout, { MatchingAction } from '../components/MatchingLayout';
import { useTranslation } from '../../../shared/i18n';
import MatchingScene from '../components/MatchingScene';
import AnimatedStatus from '../components/AnimatedStatus';
import { colors } from '../../../shared/theme';
import { AppText } from '../../../shared/ui';

const copy = {
  preparing: ['match.searchTitle', 'match.searchBody'],
  searching: ['match.searchTitle', 'match.searchBody'],
  idle: ['match.searchTitle', 'match.idleBody'],
  stopped: ['match.stoppedTitle', 'match.notSearchingNotice'],
  cancelled: ['match.cancelledNotice', 'match.idleBody'],
  uncertain: ['match.uncertainTitle', 'match.uncertainBody'],
  unavailable: ['match.unavailableTitle', 'chat.sessionUnavailable'],
  restricted: ['match.unavailableTitle', 'moderation.chat_restricted'],
};
export default function RandomMatchingScreen({
  onCancel,
  onRestart,
  onRetry,
  state = 'searching',
  quotaPaused = false,
  busy = false,
  matchMode = 'Random',
  youArtwork,
  youIdentifier,
  reducedMotion,
  safeAreaEdges,
}) {
  const { t } = useTranslation();
  const [title, subtitle] = copy[state] || copy.unavailable;
  const searching = state === 'searching';
  const preparing = state === 'preparing';
  const uncertain = state === 'uncertain';
  const noticeTone = quotaPaused || state === 'restricted' ? 'warning'
    : uncertain || state === 'unavailable' ? 'error' : undefined;
  const canRestart = ['idle', 'stopped', 'cancelled', 'unavailable'].includes(
    state,
  );
  return (
    <MatchingLayout
      quiet={!uncertain}
      matchMode={matchMode}
      title={t(title)}
      body={t(quotaPaused ? 'chat.firestoreQuota' : subtitle)}
      noticeTone={noticeTone}
      onBack={busy ? undefined : onCancel}
      safeAreaEdges={safeAreaEdges}
      scene={
        searching || preparing || uncertain ? (
          <MatchingScene
            searching={searching}
            solo
            youArtwork={youArtwork}
            youIdentifier={youIdentifier}
            reducedMotion={reducedMotion}
          />
        ) : null
      }
      status={
        searching ? (
          <AnimatedStatus
            text={t('match.searching')}
            reducedMotion={reducedMotion}
            centered
            variant="labelLarge"
            color={colors.primary}
          />
        ) : preparing ? (
          <View style={styles.status}>
            <ActivityIndicator color={colors.primary} />
            <AppText
              variant="labelLarge"
              color={colors.primary}
              accessibilityLiveRegion="polite"
            >
              {t('match.preparing')}
            </AppText>
          </View>
        ) : null
      }
      actions={
        <>
          {canRestart ? (
            <MatchingAction
              title={t('match.restart')}
              onPress={onRestart}
              disabled={busy || !onRestart}
            />
          ) : null}
          {state === 'uncertain' ? (
            <MatchingAction
              title={t('match.retry')}
              onPress={onRetry}
              disabled={busy || !onRetry}
            />
          ) : null}
          {searching || (uncertain && onCancel) || state === 'restricted' ? (
            <MatchingAction
              title={t('match.cancel')}
              variant="secondary"
              onPress={onCancel}
              disabled={busy || !onCancel}
            />
          ) : null}
        </>
      }
    />
  );
}

const styles = StyleSheet.create({
  status: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
});
