import {
  AppState,
  NativeModules,
  PermissionsAndroid,
  Platform,
} from 'react-native';

/** Foreground Android WebRTC. Local demos use host candidates on a reachable network. */
export function createNativeCallingMedia({ diagnostics = false } = {}) {
  if (Platform.OS !== 'android' || !NativeModules.WebRTCModule)
    return undefined;

  let permissionPending = false;
  let audioSequence = 0;
  const audioRouting = NativeModules.EZoneCallAudio;
  const isForeground = () => AppState.currentState === 'active';

  function waitForForeground() {
    if (isForeground()) return Promise.resolve(true);
    // The permission result may precede the activity's resume event.
    return new Promise(resolve => {
      const finish = active => {
        clearTimeout(timeout);
        subscription.remove();
        resolve(active);
      };
      const subscription = AppState.addEventListener('change', state => {
        if (state === 'active') finish(true);
      });
      const timeout = setTimeout(() => finish(false), 2000);
      if (isForeground()) finish(true);
    });
  }

  function log(event, value) {
    if (diagnostics) console.info('[EZone WebRTC]', event, value);
  }

  function sdk() {
    return require('react-native-webrtc');
  }

  return {
    isForeground,
    permissionPromptActive: () => permissionPending,
    async requestPermissions(kind) {
      if (!isForeground() || permissionPending) return false;
      const required = [PermissionsAndroid.PERMISSIONS.RECORD_AUDIO];
      if (kind === 'video')
        required.push(PermissionsAndroid.PERMISSIONS.CAMERA);
      permissionPending = true;
      try {
        const grants = await PermissionsAndroid.requestMultiple(required);
        return (
          required.every(
            permission =>
              grants[permission] === PermissionsAndroid.RESULTS.GRANTED,
          ) && (await waitForForeground())
        );
      } finally {
        permissionPending = false;
      }
    },

    renderComponent() {
      return sdk().RTCView;
    },

    async open(kind, events) {
      if (!isForeground()) throw new Error('media_unavailable');
      const { mediaDevices, RTCPeerConnection } = sdk();
      const video = kind === 'video';
      const audioOwner = String(++audioSequence);
      let facingMode = 'user';
      let localStream, peer, remote;
      let routing = false;
      let remoteAudio = false;
      let remoteVideo;
      let closed = false;
      let statsTimer;
      function close() {
        if (closed) return;
        closed = true;
        clearTimeout(statsTimer);
        if (peer) {
          peer.onicecandidate = null;
          peer.oniceconnectionstatechange = null;
          peer.onicegatheringstatechange = null;
          peer.onconnectionstatechange = null;
          peer.ontrack = null;
          peer.close();
        }
        if (localStream) {
          for (const track of localStream.getTracks()) track.stop();
          localStream.release();
        }
        if (routing) audioRouting.end(audioOwner);
        log('media', 'released');
      }
      try {
        localStream = await mediaDevices.getUserMedia({
          audio: true,
          video: video
            ? { facingMode, width: 640, height: 480, frameRate: 24 }
            : false,
        });
        if (
          !isForeground() ||
          !localStream.getAudioTracks().length ||
          (video && !localStream.getVideoTracks().length)
        )
          throw new Error('media_unavailable');
        if (audioRouting)
          routing = await audioRouting.begin(audioOwner).catch(() => false);
        if (!isForeground()) throw new Error('media_unavailable');
        log('local tracks', video ? 'audio+video' : 'audio');
        peer = new RTCPeerConnection({ iceServers: [] });
        for (const track of localStream.getTracks())
          peer.addTrack(track, localStream);
        peer.onicecandidate = event => {
          if (!closed && event.candidate)
            events.onIce(event.candidate.toJSON());
        };
        peer.onconnectionstatechange = () => {
          if (closed) return;
          const state = peer.connectionState;
          if (
            [
              'new',
              'connecting',
              'connected',
              'disconnected',
              'failed',
              'closed',
            ].includes(state)
          )
            log('peer', state);
          events.onConnectionState(state);
          if (diagnostics && state === 'connected' && !statsTimer)
            statsTimer = setTimeout(async () => {
              try {
                const stats = await peer.getStats();
                if (closed) return;
                const reports = [...stats.values()];
                const pair = stats.get(
                  reports.find(report => report.type === 'transport')
                    ?.selectedCandidatePairId,
                );
                if (pair) {
                  const localCandidate = stats.get(pair.localCandidateId);
                  const remoteCandidate = stats.get(pair.remoteCandidateId);
                  const types = ['host', 'srflx', 'prflx', 'relay'];
                  if (
                    types.includes(localCandidate?.candidateType) &&
                    types.includes(remoteCandidate?.candidateType)
                  )
                    log('selected ICE pair', {
                      local: localCandidate.candidateType,
                      remote: remoteCandidate.candidateType,
                      protocol:
                        localCandidate.protocol === 'udp'
                          ? 'udp'
                          : localCandidate.protocol === 'tcp'
                          ? 'tcp'
                          : 'unknown',
                    });
                }
                for (const report of reports) {
                  if (
                    report.type === 'inbound-rtp' &&
                    ['audio', 'video'].includes(report.kind)
                  )
                    log('inbound media', {
                      kind: report.kind,
                      packets: Number(report.packetsReceived) || 0,
                      frames: Number(report.framesDecoded) || 0,
                    });
                }
              } catch {
                // Diagnostics must never affect the call.
              }
            }, 2000);
        };
        peer.onicegatheringstatechange = () => {
          const state = peer.iceGatheringState;
          if (!closed && ['new', 'gathering', 'complete'].includes(state))
            log('ice gathering', state);
        };
        peer.oniceconnectionstatechange = () => {
          const state = peer.iceConnectionState;
          if (
            !closed &&
            [
              'new',
              'checking',
              'connected',
              'completed',
              'failed',
              'disconnected',
              'closed',
            ].includes(state)
          )
            log('ice', state);
        };
        peer.ontrack = event => {
          if (closed || !event.track) return;
          const { track, streams = [] } = event;
          const stream = streams.find(value =>
            value.getTracks().some(candidate => candidate.id === track.id),
          );
          if (track.kind === 'audio') {
            remoteAudio = true;
            if (!video) remoteVideo = stream;
          } else if (video && track.kind === 'video') {
            // This stream and track are already registered together by the native
            // peer. A JS-created stream would add the track asynchronously.
            remoteVideo = stream;
          } else return;
          log('remote track', track.kind);
          if (remoteAudio && remoteVideo && remoteVideo !== remote) {
            remote = remoteVideo;
            events.onRemoteStream(remote);
          }
        };
        const describe = async method => {
          const description = await peer[method]();
          await peer.setLocalDescription(description);
          return description.sdp;
        };
        return {
          localStream,
          createOffer: () => describe('createOffer'),
          createAnswer: () => describe('createAnswer'),
          setRemoteDescription: (type, sdp) =>
            peer.setRemoteDescription({ type, sdp }),
          addIceCandidate: candidate => peer.addIceCandidate(candidate),
          setMicEnabled(enabled) {
            for (const track of localStream.getAudioTracks())
              track.enabled = enabled;
          },
          setSpeaker: routing
            ? enabled => audioRouting.setSpeaker(audioOwner, enabled)
            : undefined,
          setCameraEnabled(enabled) {
            for (const track of localStream.getVideoTracks())
              track.enabled = enabled;
          },
          async switchCamera() {
            const track = localStream.getVideoTracks()[0];
            if (!track || closed) return;
            const next = facingMode === 'user' ? 'environment' : 'user';
            await track.applyConstraints({
              ...track.getConstraints(),
              facingMode: next,
            });
            facingMode = next;
            return next;
          },
          close,
        };
      } catch (error) {
        close();
        throw error;
      }
    },
  };
}
