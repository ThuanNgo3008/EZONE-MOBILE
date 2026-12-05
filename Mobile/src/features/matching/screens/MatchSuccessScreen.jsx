import React from 'react';
import ScreenShell, { MatchingAction } from '../components/MatchingLayout';
import { useTranslation } from '../../../shared/i18n';
import MatchingScene from '../components/MatchingScene';
/** status and roomId must come from the future verified Matched response owner. */
export default function MatchSuccessScreen({
  status,
  matchMode = 'Random',
  roomId,
  onContinue,
  youArtwork,
  partnerArtwork,
  reducedMotion,
  youIdentifier,
  partnerIdentifier,
  safeAreaEdges,
  onBack,
}) {
  const { t } = useTranslation();
  const confirmed =
    status === 'Matched' && typeof roomId === 'string' && !!roomId.trim();
  return (
    <ScreenShell
      matchMode={matchMode}
      title={t(confirmed ? 'match.successTitle' : 'match.unconfirmed')}
      body={confirmed ? t('match.successBody') : undefined}
      safeAreaEdges={safeAreaEdges}
      onBack={onBack}
      scene={
        confirmed ? (
          <MatchingScene
            paired
            connected
            youArtwork={youArtwork}
            partnerArtwork={partnerArtwork}
            youIdentifier={youIdentifier}
            partnerIdentifier={partnerIdentifier}
            reducedMotion={reducedMotion}
          />
        ) : null
      }
      actions={
        <>
          <MatchingAction
            title={t('match.continue')}
            disabled={!confirmed || !onContinue}
            onPress={() => {
              if (confirmed) onContinue?.(roomId);
            }}
          />
        </>
      }
    />
  );
}
