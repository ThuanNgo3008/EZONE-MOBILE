import React, { useEffect, useRef } from 'react';
import { AppState, Modal, StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useChatUI } from './ChatUIProvider';
import { LiveCall } from '../screens/VoiceVideoCallScreen';
import { revealAccess } from './revealAccess';
import { roomPartnerIdentity } from '../components/presentationAccess';

/** One foreground call overlay per verified account, including incoming invites outside Chat. */
export default function CallOverlay({ onReturnToChat }) {
  const { scope, integration, data } = useChatUI();
  const { connection } = integration;
  const calling = connection.calling;
  const state = calling?.getSnapshot();
  const callRoom = state && data.rooms[state.roomId]?.room;
  const access = revealAccess(callRoom, state && data.reveals?.[state.roomId]);
  const identity = roomPartnerIdentity(callRoom, access);
  const foreground = useRef(false);
  useEffect(() => {
    if (!scope || !calling) return;
    const sync = value => {
      const active = value === 'active';
      foreground.current = active;
      if (active || !calling.isAwaitingPermission())
        connection.setCallingForeground(active);
      if (active) connection.start().catch(() => {});
    };
    sync(AppState.currentState);
    const subscription = AppState.addEventListener('change', sync);
    return () => {
      foreground.current = false;
      subscription.remove();
      connection.setCallingForeground(false);
    };
  }, [scope, connection, calling]);
  useEffect(() => {
    if (
      scope &&
      calling &&
      !foreground.current &&
      !calling.isAwaitingPermission()
    )
      connection.setCallingForeground(false);
  }, [scope, connection, calling, state?.phase]);
  useEffect(() => {
    if (scope && foreground.current && state?.phase === 'incoming')
      integration.store
        .loadRoom(state.roomId)
        .then(result => {
          if (
            result.accepted &&
            integration.session.getSnapshot().accountKey === scope
          )
            return integration.store.loadReveal(state.roomId);
        })
        .catch(() => {});
  }, [scope, state?.phase, state?.roomId, integration]);
  useEffect(() => {
    if (
      state?.phase !== 'idle' &&
      (data.moderation?.chatRestricted || callRoom?.status === 'Closed')
    )
      calling?.end('unavailable');
  }, [
    calling,
    callRoom?.status,
    data.moderation?.chatRestricted,
    state?.phase,
  ]);
  if (!scope || !state || state.phase === 'idle') return null;
  const close = () => {
    if (calling.getSnapshot().phase === 'ended') calling.dismiss();
    else calling.end();
  };
  const Video =
    state.kind === 'video' && (state.localStream || state.remoteStream)
      ? integration.renderCallVideo?.()
      : undefined;
  return (
    <Modal
      visible
      animationType="none"
      onRequestClose={close}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <SafeAreaProvider style={styles.window}>
        <LiveCall
          state={state}
          controls={calling}
          partnerName={identity.name}
          partnerPhoto={identity.photo}
          avatar={identity.animal}
          revealed={identity.revealed}
          onRetry={
            state.phase === 'ended' &&
            state.reason === 'disconnected' &&
            state.kind === 'voice' &&
            identity.revealed &&
            callRoom?.status === 'Active' &&
            !data.moderation?.chatRestricted &&
            calling.getSnapshot().available
              ? () => {
                  const targetRoom = state.roomId;
                  const targetKind = state.kind;
                  calling.dismiss();
                  calling.start(targetRoom, targetKind);
                }
              : undefined
          }
          onReturnToChat={
            identity.revealed && onReturnToChat
              ? () => {
                  close();
                  onReturnToChat(state.roomId);
                }
              : undefined
          }
          Video={Video}
          onBack={close}
        />
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({ window: { flex: 1 } });
