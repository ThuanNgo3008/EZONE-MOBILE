import { createCallSession } from '../callSession';
import { deferred } from './fixtures';
import { integrationHarness, ticks } from './integrationFixtures';

const dto = { roomId: 'room-a', kind: 'video', callId: 'a'.repeat(32) };

test('the existing session socket owns call events and clears them on logout', async () => {
  const h = harness();
  const app = integrationHarness({
    callingMedia: h.media,
    configureConnection: socket => socket.invoke.mockImplementation(h.invoke),
  });
  try {
    await app.signIn();
    await app.connection.start();
    await ticks();
    expect(app.connections).toHaveLength(1);
    const socket = app.connections[0];
    expect(app.connection.calling.getSnapshot().available).toBe(true);
    socket.emit('CallSignal', { ...dto, event: 'incoming' });
    expect(app.connection.calling.getSnapshot().phase).toBe('incoming');
    await app.session.signOut();
    socket.emit('CallSignal', { ...dto, event: 'incoming' });
    expect(app.connection.calling.getSnapshot()).toMatchObject({
      phase: 'idle',
      available: false,
    });
    expect(h.media.open).not.toHaveBeenCalled();
  } finally {
    await app.dispose();
  }
});

function harness(options = {}) {
  const active = {
    localStream: {},
    close: jest.fn(),
    setMicEnabled: jest.fn(),
    setCameraEnabled: jest.fn(),
    switchCamera: jest.fn(),
    createOffer: jest.fn(async () => 'v=0 offer'),
    createAnswer: jest.fn(async () => 'v=0 answer'),
    setRemoteDescription: jest.fn(async () => {}),
    addIceCandidate: jest.fn(async () => {}),
  };
  let events;
  const media = {
    requestPermissions: jest.fn(async () => true),
    open: jest.fn(async (_, next) => {
      events = next;
      return active;
    }),
  };
  const invoke = jest.fn(async method =>
    method === 'ListenForCalls' ? true : { ...dto, event: 'outgoing' },
  );
  const setTimer = jest.fn(() => 1),
    clearTimer = jest.fn();
  const session = createCallSession({ media, setTimer, clearTimer, ...options });
  return {
    session,
    media,
    invoke,
    active,
    setTimer,
    clearTimer,
    events: () => events,
    receive: (event, payload) => session.receive({ ...dto, event, payload }),
  };
}

test('calling quota failure is reported without opening a media peer', async () => {
  const h = harness();
  h.invoke.mockImplementation(async method => {
    if (method === 'ListenForCalls') return true;
    throw new Error('HubException: firestore_quota');
  });
  await h.session.attach(h.invoke);
  expect(await h.session.start('room-a', 'video')).toBe(false);
  expect(h.session.getSnapshot()).toMatchObject({ phase: 'ended', reason: 'firestore_quota' });
  expect(h.media.open).not.toHaveBeenCalled();
});

test('a background call invitation is not shown or accepted as a live call', async () => {
  const h = harness();
  h.media.isForeground = () => false;
  await h.session.attach(h.invoke);

  h.receive('incoming');

  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'idle',
    available: true,
  });
  expect(h.media.requestPermissions).not.toHaveBeenCalled();
  expect(h.media.open).not.toHaveBeenCalled();
  expect(h.invoke.mock.calls.some(([, , action]) => action === 'accept')).toBe(false);
});

test('a notification resumes only a server-confirmed unexpired invitation without accepting or opening media', async () => {
  const h = harness();
  h.invoke.mockImplementation(async method => {
    if (method === 'ListenForCalls') return true;
    if (method === 'ResumeCall') return { ...dto, event: 'incoming' };
    return undefined;
  });
  await h.session.attach(h.invoke);

  await expect(h.session.resume(dto.callId)).resolves.toBe(true);

  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'incoming', roomId: dto.roomId, kind: dto.kind, callId: dto.callId,
  });
  expect(h.invoke).toHaveBeenCalledWith('ResumeCall', dto.callId);
  expect(h.invoke.mock.calls.some(([, , action]) => action === 'accept')).toBe(false);
  expect(h.media.requestPermissions).not.toHaveBeenCalled();
  expect(h.media.open).not.toHaveBeenCalled();
});

test('a stale or forged notification handle does not create an incoming call', async () => {
  const h = harness();
  h.invoke.mockImplementation(async method => method === 'ListenForCalls' ? true : undefined);
  await h.session.attach(h.invoke);

  await expect(h.session.resume('not-a-call-id')).resolves.toBe(false);
  await expect(h.session.resume(dto.callId)).resolves.toBe(false);
  expect(h.session.getSnapshot().phase).toBe('idle');
  expect(h.media.open).not.toHaveBeenCalled();
});

test('voice only displays recovery after a connected call and releases tracks on expiry', async () => {
  const setRecoveryTimer = jest.fn(() => 11);
  const clearRecoveryTimer = jest.fn();
  const h = harness({ setRecoveryTimer, clearRecoveryTimer });
  const voice = { ...dto, kind: 'voice' };
  h.invoke.mockImplementation(async method =>
    method === 'ListenForCalls' ? true : { ...voice, event: 'outgoing' },
  );
  const receive = (event, payload) =>
    h.session.receive({ ...voice, event, payload });
  await h.session.attach(h.invoke);
  await h.session.start(voice.roomId, voice.kind);
  receive('accepted');
  receive('answer', 'v=0 answer');
  await ticks();
  h.events().onRemoteStream({});
  h.events().onConnectionState('connected');
  await ticks();
  receive('connected');
  await ticks();
  const { connectedAt } = h.session.getSnapshot();
  expect(connectedAt).toEqual(expect.any(Number));

  h.events().onConnectionState('disconnected');
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'reconnecting',
    connectedAt,
  });
  h.events().onConnectionState('connected');
  expect(clearRecoveryTimer).toHaveBeenCalledWith(11);
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'connected',
    connectedAt,
  });

  h.events().onConnectionState('disconnected');
  const [expire, delay] = setRecoveryTimer.mock.calls[1];
  expect(delay).toBe(6500);
  expire();
  expect(h.active.close).toHaveBeenCalledTimes(1);
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'ended',
    reason: 'disconnected',
    remoteStream: null,
  });
});

test('only a current permission request can suspend foreground cleanup', async () => {
  const h = harness();
  const permission = deferred();
  h.media.permissionPromptActive = () => true;
  h.media.isForeground = () => false;
  h.media.requestPermissions.mockReturnValueOnce(permission.promise);
  await h.session.attach(h.invoke);
  h.receive('incoming');
  expect(h.session.getSnapshot().phase).toBe('idle');
  h.media.isForeground = () => true;
  h.receive('incoming');
  expect(h.session.isAwaitingPermission()).toBe(false);
  const accepting = h.session.accept();
  expect(h.session.isAwaitingPermission()).toBe(true);
  h.session.detach();
  expect(h.session.isAwaitingPermission()).toBe(false);
  permission.resolve(true);
  await accepting;
  expect(h.invoke).not.toHaveBeenCalledWith(
    'UpdateCall',
    dto.callId,
    'accept',
    null,
  );
  expect(h.media.open).not.toHaveBeenCalled();
});

test('speaker selection changes only on Android acknowledgement and ignores late results after hang-up', async () => {
  const h = harness();
  const late = deferred();
  h.active.setSpeaker = jest.fn().mockResolvedValueOnce(false).mockReturnValueOnce(late.promise);
  await h.session.attach(h.invoke);
  await h.session.start(dto.roomId, dto.kind);
  h.receive('accepted');
  await ticks();
  await h.session.toggleSpeaker();
  expect(h.session.getSnapshot()).toMatchObject({ speaker: false, speakerError: true });
  const choosing = h.session.toggleSpeaker();
  await h.session.toggleSpeaker();
  expect(h.active.setSpeaker).toHaveBeenCalledTimes(2);
  h.session.end();
  late.resolve(true);
  await choosing;
  expect(h.session.getSnapshot()).toMatchObject({ phase: 'ended', speaker: false });
});

test('outgoing capture waits for remote acceptance and reports connection only after WebRTC callback', async () => {
  const h = harness();
  await h.session.attach(h.invoke);
  await h.session.start(dto.roomId, dto.kind);
  expect(h.media.open).not.toHaveBeenCalled();
  h.receive('accepted');
  await ticks();
  expect(h.invoke).toHaveBeenCalledWith(
    'UpdateCall',
    dto.callId,
    'offer',
    'v=0 offer',
  );
  h.receive('ice', JSON.stringify({ candidate: 'candidate:fixture' }));
  h.receive('answer', 'v=0 answer');
  await ticks();
  expect(h.active.setRemoteDescription).toHaveBeenCalledWith(
    'answer',
    'v=0 answer',
  );
  expect(h.active.addIceCandidate).toHaveBeenCalledTimes(1);
  h.receive('connected');
  await ticks();
  expect(h.session.getSnapshot().phase).toBe('connecting');
  h.events().onConnectionState('connected');
  await ticks();
  expect(h.invoke).not.toHaveBeenCalledWith(
    'UpdateCall',
    dto.callId,
    'connected',
    null,
  );
  h.events().onRemoteStream({});
  await ticks();
  expect(h.invoke).toHaveBeenCalledWith(
    'UpdateCall',
    dto.callId,
    'connected',
    null,
  );
  h.receive('connected');
  await ticks();
  expect(h.session.getSnapshot().phase).toBe('connected');
  h.session.toggleMute();
  h.session.toggleCamera();
  await h.session.switchCamera();
  expect(h.active.setMicEnabled).toHaveBeenCalledWith(false);
  expect(h.active.setCameraEnabled).toHaveBeenCalledWith(false);
  expect(h.active.switchCamera).toHaveBeenCalledTimes(1);
  h.receive('timeout');
  expect(h.active.close).toHaveBeenCalledTimes(1);
  expect(h.clearTimer).toHaveBeenCalledWith(1);
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'ended',
    reason: 'timeout',
    localStream: null,
  });
});

test('an incoming invite never captures media when declined or permission is denied', async () => {
  const h = harness();
  await h.session.attach(h.invoke);
  h.receive('incoming');
  await h.session.reject();
  expect(h.invoke).toHaveBeenCalledWith(
    'UpdateCall',
    dto.callId,
    'reject',
    null,
  );
  expect(h.media.requestPermissions).not.toHaveBeenCalled();
  expect(h.media.open).not.toHaveBeenCalled();
  const second = { ...dto, callId: 'b'.repeat(32) };
  h.session.receive({ ...second, event: 'incoming' });
  h.media.requestPermissions.mockResolvedValueOnce(false);
  await h.session.accept();
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'ended',
    reason: 'permission',
  });
  expect(h.invoke).not.toHaveBeenCalledWith(
    'UpdateCall',
    second.callId,
    'accept',
    null,
  );
});

test('a peer opened after logout is closed immediately and cannot emit ICE or become connected', async () => {
  const h = harness();
  const opening = deferred();
  h.media.open.mockReturnValueOnce(opening.promise);
  await h.session.attach(h.invoke);
  await h.session.start(dto.roomId, dto.kind);
  h.receive('accepted');
  await ticks();
  h.session.detach();
  opening.resolve(h.active);
  await ticks();
  expect(h.active.close).toHaveBeenCalledTimes(1);
  expect(h.session.getSnapshot()).toMatchObject({
    phase: 'idle',
    available: false,
  });
  expect(h.invoke.mock.calls.some(([, , kind]) => kind === 'offer')).toBe(
    false,
  );
});
