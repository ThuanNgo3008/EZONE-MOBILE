import React, { useEffect, useReducer, useRef } from 'react';
import Random from '../screens/RandomMatchingScreen';
import Ready from '../screens/ReadyConfirmationScreen';
import Success from '../screens/MatchSuccessScreen';
import { anonymousAnimal } from '../../../shared/artwork/animalNames';

/** Unmounted. Parent explicitly owns integration + foreground notifications.
 * Visiting another screen only detaches UI listeners, NEVER silently cancels.
 */
export default function MatchingExperience({
  integration,
  onConfirmedRoom,
  onRestart,
  selectedAnimal,
  reducedMotion,
  safeAreaEdges,
}) {
  const [, render] = useReducer(x => x + 1, 0);
  const handingOff = useRef(false);
  const mounted = useRef(true);
  const { matching, session } = integration;
  useEffect(() => {
    mounted.current = true;
    const remove = matching.subscribe(render),
      removeSession = session.subscribe(render);
    render();
    return () => {
      mounted.current = false;
      remove();
      removeSession();
    };
  }, [matching, session]);
  const snapshot = matching.getSnapshot();
  const account = session.getSnapshot();
  const scope =
    account.status === 'authenticated' && !account.cleanupRequired
      ? account.accountKey
      : null;
  const perform = action => () => {
    const current = session.getSnapshot();
    if (
      mounted.current &&
      scope &&
      matching.getSnapshot().attemptId === snapshot.attemptId &&
      current.status === 'authenticated' &&
      current.accountKey === scope
    )
      Promise.resolve(action()).catch(() => {});
  };
  const props = {
    matchMode: snapshot.mode,
    reducedMotion,
    safeAreaEdges,
    youIdentifier: snapshot.ownAnimal ?? (scope ? anonymousAnimal(selectedAnimal) : undefined) ?? 'unknown',
    partnerIdentifier: snapshot.partnerAnimal ?? 'unknown',
  };
  const cancel = perform(() => matching.cancel());
  const restart = perform(() =>
    matching.restart ? matching.restart() : matching.start(),
  );
  if (snapshot.error === 'chat_restricted')
    return (
      <Random
        {...props}
        state="restricted"
        onCancel={cancel}
        busy={!!snapshot.pending}
      />
    );
  if (snapshot.state === 'matched' && scope && snapshot.room) {
    const room = snapshot.room;
    return (
      <Success
        {...props}
        status="Matched"
        roomId={room.roomId}
        youIdentifier={
          room.myNickname ?? (room.myRole === 'User1' ? 'Anonymous Fox' : 'Anonymous Panda')
        }
        partnerIdentifier={room.partnerNickname}
        onContinue={
          onConfirmedRoom
            ? perform(async () => {
                const current = matching.getSnapshot();
                if (
                  current.state === 'matched' &&
                  current.room?.roomId === room.roomId &&
                  !handingOff.current
                ) {
                  handingOff.current = true;
                  try {
                    const opened = await onConfirmedRoom(room.roomId);
                    const owner = session.getSnapshot();
                    if (
                      opened !== false &&
                      owner.status === 'authenticated' &&
                      owner.accountKey === scope &&
                      mounted.current &&
                      matching.getSnapshot().attemptId === snapshot.attemptId &&
                      matching.getSnapshot().reservationId ===
                        snapshot.reservationId
                    )
                      matching.completeHandoff(room.roomId);
                  } finally {
                    handingOff.current = false;
                  }
                }
              })
            : undefined
        }
      />
    );
  }
  if (!scope || ['idle', 'cancelled', 'failed'].includes(snapshot.state)) {
    const state =
      !scope || snapshot.state === 'failed'
        ? 'unavailable'
        : snapshot.pending === 'find'
        ? 'preparing'
        : snapshot.error === 'not_searching'
        ? 'stopped'
        : snapshot.state;
    return (
      <Random
        {...props}
        state={state}
        onRestart={state !== 'unavailable' ? restart : undefined}
        busy={!!snapshot.pending}
      />
    );
  }
  if (snapshot.state === 'searching' && !snapshot.error)
    return (
      <Random
        {...props}
        onCancel={cancel}
        busy={snapshot.pending === 'cancel'}
      />
    );
  if (!snapshot.reservationId)
    return (
      <Random
        {...props}
        state="uncertain"
        quotaPaused={snapshot.error === 'firestore_quota'}
        onRetry={perform(() => matching.retry())}
        onCancel={snapshot.canCancel ? cancel : undefined}
        busy={!!snapshot.pending}
      />
    );
  return (
    <Ready
      {...props}
      reservationId={snapshot.reservationId}
      quotaPaused={snapshot.error === 'firestore_quota'}
      state={
        (snapshot.pending === 'ready' && !snapshot.localReady) ||
        snapshot.state === 'resolving'
          ? 'submitting'
          : snapshot.state === 'waiting'
          ? 'waiting'
          : snapshot.state === 'reserved'
          ? 'reserved'
          : snapshot.state === 'expired'
          ? 'expired'
          : 'uncertain'
      }
      onReady={
        !snapshot.pending
          ? perform(() => matching.ready(snapshot.reservationId))
          : undefined
      }
      onRetry={
        snapshot.canRetry && !snapshot.pending
          ? perform(() => matching.retry())
          : undefined
      }
      onRestart={perform(
        onRestart ||
          (() => (matching.restart ? matching.restart() : matching.start())),
      )}
      onCancel={
        !snapshot.pending ? perform(() => matching.cancel()) : undefined
      }
    />
  );
}
