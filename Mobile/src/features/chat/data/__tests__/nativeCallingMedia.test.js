import { createNativeCallingMedia } from '../nativeCallingMedia';
import { AppState, NativeModules, PermissionsAndroid } from 'react-native';
import {
  mediaDevices,
  MediaStream,
  RTCPeerConnection,
} from 'react-native-webrtc';

jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: jest.fn() },
  NativeModules: {
    WebRTCModule: {},
    EZoneCallAudio: {
      begin: jest.fn(async () => true),
      setSpeaker: jest.fn(async () => true),
      end: jest.fn(),
    },
  },
  Platform: { OS: 'android' },
  PermissionsAndroid: {
    PERMISSIONS: { CAMERA: 'camera', RECORD_AUDIO: 'microphone' },
    RESULTS: { GRANTED: 'granted' },
    requestMultiple: jest.fn(),
  },
}));
jest.mock('react-native-webrtc', () => ({
  mediaDevices: { getUserMedia: jest.fn() },
  MediaStream: jest.fn(),
  RTCPeerConnection: jest.fn(),
}));

test('granted permission waits for Android to return to the foreground', async () => {
  const remove = jest.fn();
  let onChange;
  AppState.addEventListener.mockImplementationOnce((_, listener) => {
    onChange = listener;
    return { remove };
  });
  PermissionsAndroid.requestMultiple.mockImplementationOnce(async () => {
    AppState.currentState = 'background';
    return { microphone: 'granted' };
  });
  const media = createNativeCallingMedia();
  try {
    const result = media.requestPermissions('voice');
    expect(media.permissionPromptActive()).toBe(true);
    await Promise.resolve();
    expect(media.permissionPromptActive()).toBe(true);
    expect(await media.requestPermissions('voice')).toBe(false);
    await expect(media.open('voice', {})).rejects.toThrow('media_unavailable');
    expect(mediaDevices.getUserMedia).not.toHaveBeenCalled();
    AppState.currentState = 'active';
    onChange('active');
    expect(await result).toBe(true);
    expect(media.permissionPromptActive()).toBe(false);
    expect(remove).toHaveBeenCalledTimes(1);
  } finally {
    AppState.currentState = 'active';
  }
});

test('voice requests microphone alone and video also requires camera permission', async () => {
  PermissionsAndroid.requestMultiple.mockClear();
  PermissionsAndroid.requestMultiple.mockResolvedValue({
    microphone: 'granted',
    camera: 'denied',
  });
  const media = createNativeCallingMedia();
  expect(await media.requestPermissions('voice')).toBe(true);
  expect(await media.requestPermissions('video')).toBe(false);
  expect(PermissionsAndroid.requestMultiple.mock.calls).toEqual([
    [['microphone']],
    [['microphone', 'camera']],
  ]);
  expect(mediaDevices.getUserMedia).not.toHaveBeenCalled();
});

test.each([false, true])(
  'native adapter moves and releases tracks with diagnostics=%s',
  async diagnostics => {
    const log = jest.spyOn(console, 'info').mockImplementation(() => {});
    const audio = { id: 'mic', kind: 'audio', enabled: true, stop: jest.fn() };
    const camera = {
      id: 'camera',
      kind: 'video',
      enabled: true,
      stop: jest.fn(),
      getConstraints: () => ({}),
      applyConstraints: jest.fn(async () => {}),
    };
    const local = {
      getTracks: () => [audio, camera],
      getAudioTracks: () => [audio],
      getVideoTracks: () => [camera],
      release: jest.fn(),
    };
    const remoteTracks = [];
    const remote = {
      getTracks: () => remoteTracks,
      getAudioTracks: () =>
        remoteTracks.filter(track => track.kind === 'audio'),
      getVideoTracks: () =>
        remoteTracks.filter(track => track.kind === 'video'),
      addTrack: track => remoteTracks.push(track),
      release: jest.fn(),
    };
    const peer = {
      addTrack: jest.fn(),
      close: jest.fn(),
      connectionState: 'connected',
      iceConnectionState: 'checking',
      createOffer: jest.fn(async () => ({ type: 'offer', sdp: 'v=0 fixture' })),
      setLocalDescription: jest.fn(async () => {}),
      setRemoteDescription: jest.fn(async () => {}),
      addIceCandidate: jest.fn(async () => {}),
    };
    mediaDevices.getUserMedia.mockResolvedValueOnce(local);
    NativeModules.EZoneCallAudio.end.mockClear();
    RTCPeerConnection.mockImplementationOnce(() => peer);
    const events = {
      onIce: jest.fn(),
      onConnectionState: jest.fn(),
      onRemoteStream: jest.fn(),
    };
    const session = await createNativeCallingMedia({ diagnostics }).open(
      'video',
      events,
    );
    expect(mediaDevices.getUserMedia).toHaveBeenCalledWith({
      audio: true,
      video: expect.objectContaining({ facingMode: 'user' }),
    });
    expect(RTCPeerConnection).toHaveBeenCalledWith({ iceServers: [] });
    expect(peer.addTrack.mock.calls).toEqual([
      [audio, local],
      [camera, local],
    ]);
    expect(await session.createOffer()).toBe('v=0 fixture');
    await session.setRemoteDescription('answer', 'v=0 remote');
    await session.addIceCandidate({
      candidate: 'candidate:fixture',
      sdpMid: '0',
    });
    expect(peer.setRemoteDescription).toHaveBeenCalledWith({
      type: 'answer',
      sdp: 'v=0 remote',
    });
    expect(peer.addIceCandidate).toHaveBeenCalledTimes(1);
    const remoteMic = { id: 'peer-audio', kind: 'audio' };
    const remoteCamera = { id: 'peer-video', kind: 'video' };
    remote.addTrack(remoteMic);
    peer.ontrack({ track: remoteMic, streams: [remote] });
    expect(events.onRemoteStream).not.toHaveBeenCalled();
    remote.addTrack(remoteCamera);
    peer.ontrack({ track: remoteCamera, streams: [remote] });
    expect(MediaStream).not.toHaveBeenCalled();
    const candidate = { candidate: 'candidate:fixture 192.0.2.42' };
    peer.onicecandidate({ candidate: { toJSON: () => candidate } });
    peer.oniceconnectionstatechange();
    peer.onconnectionstatechange();
    expect(events.onIce).toHaveBeenCalledWith(candidate);
    expect(events.onRemoteStream).toHaveBeenCalledWith(remote);
    expect(events.onConnectionState).toHaveBeenCalledWith('connected');
    session.setMicEnabled(false);
    session.setCameraEnabled(false);
    expect(await session.setSpeaker(true)).toBe(true);
    expect(NativeModules.EZoneCallAudio.setSpeaker).toHaveBeenCalledWith(
      '1',
      true,
    );
    expect(audio.enabled).toBe(false);
    expect(camera.enabled).toBe(false);
    expect(await session.switchCamera()).toBe('environment');
    expect(camera.applyConstraints).toHaveBeenCalledWith({
      facingMode: 'environment',
    });
    session.close();
    session.close();
    for (const cleanup of [audio.stop, camera.stop, local.release, peer.close])
      expect(cleanup).toHaveBeenCalledTimes(1);
    expect(remote.release).not.toHaveBeenCalled();
    expect(NativeModules.EZoneCallAudio.end).toHaveBeenCalledTimes(1);
    expect(log.mock.calls).toEqual(
      diagnostics
        ? [
            ['[EZone WebRTC]', 'local tracks', 'audio+video'],
            ['[EZone WebRTC]', 'remote track', 'audio'],
            ['[EZone WebRTC]', 'remote track', 'video'],
            ['[EZone WebRTC]', 'ice', 'checking'],
            ['[EZone WebRTC]', 'peer', 'connected'],
            ['[EZone WebRTC]', 'media', 'released'],
          ]
        : [],
    );
    log.mockRestore();
  },
);
