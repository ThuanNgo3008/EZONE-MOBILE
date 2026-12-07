const terminal = new Set([
  'ended',
  'declined',
  'disconnected',
  'timeout',
  'unavailable',
  'firestore_quota',
]);
const validSignal = signal =>
  /^[a-f0-9]{32}$/.test(signal?.callId || '') &&
  typeof signal.roomId === 'string' &&
  !!signal.roomId &&
  ['voice', 'video'].includes(signal.kind);

/** Owns one foreground call. The native media port supplies a real WebRTC peer. */
export function createCallSession({
  media,
  onChange,
  setTimer = setInterval,
  clearTimer = clearInterval,
  setRecoveryTimer = setTimeout,
  clearRecoveryTimer = clearTimeout,
}) {
  let invoke = null;
  let available = false;
  let call = null;
  const released = new Set();
  let snapshot = Object.freeze({ available: false, phase: 'idle' });

  const publish = (phase, extra = {}) => {
    snapshot = Object.freeze({ available, ...snapshot, ...extra, phase });
    onChange?.();
  };
  const alive = value => call === value && value.transport === invoke;
  const command = (value, event, data = null) =>
    alive(value)
      ? value.transport('UpdateCall', value.callId, event, data)
      : Promise.reject(new Error('call_ended'));

  function end(reason = 'ended', notify = true) {
    const value = call;
    if (!value) return;
    call = null;
    if (value.callId) {
      if (released.size >= 32) released.delete(released.values().next().value);
      released.add(value.callId);
    }
    if (value.heartbeat) clearTimer(value.heartbeat);
    if (value.recovery != null) clearRecoveryTimer(value.recovery);
    value.peer?.close();
    publish('ended', {
      reason,
      localStream: null,
      remoteStream: null,
      connectedAt: null,
    });
    if (notify && value.callId && value.transport === invoke)
      Promise.resolve(
        value.transport('UpdateCall', value.callId, 'end', null),
      ).catch(() => {});
  }

  async function flushCandidates(value) {
    while (alive(value) && value.localReady && value.localIce.length)
      await command(value, 'ice', value.localIce.shift());
  }

  async function reportConnected(value) {
    if (
      !alive(value) ||
      !value.descriptionSent ||
      !value.connected ||
      !value.remoteMedia ||
      value.reported
    )
      return;
    value.reported = true;
    await command(value, 'connected');
  }

  async function setup(value) {
    if (value.peer) return;
    const peer = await media.open(value.kind, {
      onIce(candidate) {
        if (!alive(value)) return;
        const data = JSON.stringify(candidate);
        if (data.length > 2048 || value.localIce.length >= 128) return;
        value.localIce.push(data);
        if (value.localReady)
          flushCandidates(value).catch(() => {
            if (alive(value)) end('unavailable');
          });
      },
      onRemoteStream(stream) {
        if (!alive(value)) return;
        value.remoteMedia = !!stream;
        publish(snapshot.phase, { remoteStream: stream });
        reportConnected(value).catch(() => {
          if (alive(value)) end('unavailable');
        });
      },
      onConnectionState(state) {
        if (!alive(value)) return;
        if (
          state === 'disconnected' &&
          value.kind === 'voice' &&
          snapshot.connectedAt
        ) {
          value.connected = false;
          if (value.recovery == null) {
            publish('reconnecting');
            value.recovery = setRecoveryTimer(() => {
              if (alive(value)) end('disconnected');
            }, 6500);
          }
          return;
        }
        if (
          state === 'disconnected' ||
          state === 'failed' ||
          state === 'closed'
        )
          end('disconnected');
        if (state === 'connected') {
          value.connected = true;
          if (value.recovery != null) {
            clearRecoveryTimer(value.recovery);
            value.recovery = null;
            publish('connected');
          }
          reportConnected(value).catch(() => {
            if (alive(value)) end('unavailable');
          });
        }
      },
    });
    if (!alive(value)) {
      peer.close();
      return;
    }
    value.peer = peer;
    publish('connecting', {
      localStream: peer.localStream,
      speakerAvailable: !!peer.setSpeaker,
      speaker: false,
      speakerError: false,
      speakerPending: false,
    });
  }

  function keepAlive(value) {
    if (value.heartbeat) return;
    value.heartbeat = setTimer(() => {
      if (!alive(value) || value.renewing) return;
      value.renewing = true;
      command(value, 'heartbeat')
        .catch(() => {
          if (alive(value)) end('unavailable');
        })
        .finally(() => {
          value.renewing = false;
        });
    }, 8000);
  }

  async function processSignal(value, signal) {
    if (!alive(value)) return;
    if (signal.event === 'accepted') {
      if (value.accepted) return;
      value.accepted = true;
      publish('connecting');
      keepAlive(value);
      if (!value.outgoing) return;
      await setup(value);
      if (!alive(value)) return;
      await command(value, 'offer', await value.peer.createOffer());
      value.localReady = true;
      await flushCandidates(value);
    } else if (signal.event === 'offer' || signal.event === 'answer') {
      if (
        !value.accepted ||
        value.remoteReady ||
        typeof signal.payload !== 'string' ||
        value.outgoing !== (signal.event === 'answer')
      )
        return;
      await setup(value);
      if (!alive(value)) return;
      await value.peer.setRemoteDescription(signal.event, signal.payload);
      if (!alive(value)) return;
      value.remoteReady = true;
      for (const candidate of value.remoteIce.splice(0)) {
        if (!alive(value)) return;
        await value.peer.addIceCandidate(candidate);
      }
      if (signal.event === 'offer') {
        await command(value, 'answer', await value.peer.createAnswer());
        value.localReady = true;
        await flushCandidates(value);
      }
      value.descriptionSent = true;
      await reportConnected(value);
    } else if (
      signal.event === 'ice' &&
      value.accepted &&
      typeof signal.payload === 'string' &&
      signal.payload.length <= 2048
    ) {
      const candidate = JSON.parse(signal.payload);
      if (typeof candidate?.candidate !== 'string') return;
      if (value.remoteReady) await value.peer.addIceCandidate(candidate);
      else if (value.remoteIce.length < 128) value.remoteIce.push(candidate);
    } else if (
      signal.event === 'connected' &&
      value.connected &&
      value.remoteMedia &&
      value.descriptionSent &&
      snapshot.phase === 'connecting'
    ) {
      publish('connected', { connectedAt: Date.now() });
    }
  }

  function receive(signal) {
    if (!invoke || !validSignal(signal) || released.has(signal.callId)) return;
    if (signal.event === 'incoming') {
      if (!available || call || media.isForeground?.() === false) return;
      call = create(signal.roomId, signal.kind, false, signal.callId);
      publish('incoming', {
        roomId: signal.roomId,
        kind: signal.kind,
        reason: null,
        muted: false,
        cameraEnabled: signal.kind === 'video',
        facing: 'user',
        switching: false,
        cameraError: false,
      });
      return;
    }
    const value = call;
    if (!value || value.roomId !== signal.roomId || value.kind !== signal.kind)
      return;
    if (!value.callId) {
      if (value.early.length < 128) value.early.push(signal);
      return;
    }
    if (value.callId !== signal.callId) return;
    if (terminal.has(signal.event)) {
      end(signal.event, false);
      return;
    }
    value.queue = value.queue
      .then(() => processSignal(value, signal))
      .catch(error => {
        if (alive(value))
          end(
            error?.code === 'permission_denied' ? 'permission' : 'unavailable',
          );
      });
  }

  function create(roomId, kind, outgoing, callId = null) {
    return {
      roomId,
      kind,
      outgoing,
      callId,
      transport: invoke,
      early: [],
      localIce: [],
      remoteIce: [],
      queue: Promise.resolve(),
    };
  }

  return Object.freeze({
    receive,
    getSnapshot: () => snapshot,
    isAwaitingPermission: () =>
      !!call &&
      (snapshot.phase === 'preparing' || snapshot.phase === 'accepting') &&
      media.permissionPromptActive?.() === true,
    async attach(transport) {
      if (invoke === transport) return;
      end('disconnected', false);
      invoke = transport;
      available = false;
      publish(snapshot.phase, { available });
      try {
        const ready = await transport('ListenForCalls');
        if (invoke === transport) {
          available = ready === true;
          publish(snapshot.phase, { available });
        }
      } catch {
        /* existing chat remains available */
      }
    },
    async resume(callId) {
      if (!available || call || !/^[a-f0-9]{32}$/.test(callId || '')) return false;
      const transport = invoke;
      try {
        const response = await transport('ResumeCall', callId);
        if (invoke !== transport || call || !validSignal(response) || response.callId !== callId ||
            response.event !== 'incoming') return false;
        const value = (call = create(response.roomId, response.kind, false, response.callId));
        publish('incoming', {
          callId: response.callId,
          roomId: response.roomId,
          kind: response.kind,
          reason: null,
          muted: false,
          cameraEnabled: response.kind === 'video',
          facing: 'user',
          switching: false,
          cameraError: false,
        });
        return alive(value);
      } catch {
        return false;
      }
    },
    detach(preserveFailure = false) {
      available = false;
      const transport = invoke;
      end('disconnected', false);
      invoke = null;
      released.clear();
      if (preserveFailure && snapshot.phase === 'ended') publish('ended', { available });
      else publish('idle', { available, roomId: null, kind: null, reason: null });
      if (transport)
        Promise.resolve(transport('StopListeningForCalls')).catch(() => {});
    },
    async start(roomId, kind) {
      if (!available || call || !['voice', 'video'].includes(kind))
        return false;
      const value = (call = create(roomId, kind, true));
      publish('preparing', {
        roomId,
        kind,
        reason: null,
        muted: false,
        cameraEnabled: kind === 'video',
        facing: 'user',
        switching: false,
        cameraError: false,
      });
      try {
        if (!(await media.requestPermissions(kind))) {
          if (alive(value)) end('permission', false);
          return false;
        }
        if (!alive(value)) return false;
        const response = await value.transport('StartCall', roomId, kind);
        if (
          !validSignal(response) ||
          response.roomId !== roomId ||
          response.kind !== kind ||
          response.event !== 'outgoing'
        )
          throw new Error('invalid_call');
        if (!alive(value)) {
          await value
            .transport('UpdateCall', response.callId, 'end', null)
            .catch(() => {});
          return false;
        }
        value.callId = response.callId;
        publish('outgoing');
        value.early.splice(0).forEach(receive);
        return alive(value);
      } catch (error) {
        if (alive(value)) {
          const message = String(error?.message);
          end(message.includes('firestore_quota') ? 'firestore_quota'
            : message.includes('call_busy') ? 'busy' : 'unavailable');
        }
        return false;
      }
    },
    async accept() {
      const value = call;
      if (!value || snapshot.phase !== 'incoming' || value.deciding) return;
      value.deciding = true;
      publish('accepting');
      try {
        if (!(await media.requestPermissions(value.kind))) {
          if (alive(value)) end('permission');
          return;
        }
        await command(value, 'accept');
      } catch (error) {
        if (alive(value)) end(String(error?.message).includes('firestore_quota')
          ? 'firestore_quota' : 'unavailable');
      }
    },
    async reject() {
      const value = call;
      if (!value || snapshot.phase !== 'incoming' || value.deciding) return;
      value.deciding = true;
      try {
        await command(value, 'reject');
      } catch {
        if (alive(value)) end('unavailable');
      } finally {
        if (alive(value)) end('declined', false);
      }
    },
    end,
    dismiss() {
      if (!call && snapshot.phase === 'ended')
        publish('idle', { roomId: null, kind: null, reason: null });
    },
    toggleMute() {
      if (!call?.peer) return;
      call.peer.setMicEnabled(snapshot.muted);
      publish(snapshot.phase, { muted: !snapshot.muted });
    },
    async toggleSpeaker() {
      const value = call;
      if (!value?.peer?.setSpeaker || snapshot.speakerPending) return;
      const enabled = !snapshot.speaker;
      publish(snapshot.phase, { speakerPending: true, speakerError: false });
      let applied = false;
      try {
        applied = await value.peer.setSpeaker(enabled);
      } catch {
        // Keep the prior selection if Android cannot change the route.
      }
      if (alive(value))
        publish(snapshot.phase, {
          speaker: applied ? enabled : snapshot.speaker,
          speakerError: !applied,
          speakerPending: false,
        });
    },
    toggleCamera() {
      if (call?.kind !== 'video' || !call.peer) return;
      call.peer.setCameraEnabled(!snapshot.cameraEnabled);
      publish(snapshot.phase, { cameraEnabled: !snapshot.cameraEnabled });
    },
    async switchCamera() {
      const value = call;
      if (value?.kind !== 'video' || !value.peer || value.switching) return;
      value.switching = true;
      publish(snapshot.phase, { switching: true, cameraError: false });
      try {
        const facing = await value.peer.switchCamera();
        if (alive(value)) publish(snapshot.phase, { facing });
      } catch {
        if (alive(value)) publish(snapshot.phase, { cameraError: true });
      } finally {
        value.switching = false;
        if (alive(value)) publish(snapshot.phase, { switching: false });
      }
    },
  });
}
