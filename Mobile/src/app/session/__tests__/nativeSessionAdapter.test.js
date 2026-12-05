/* eslint-env jest */
import { createNativeFirebaseSessionAdapter } from '../nativeSessionAdapter';
import {
  getFirebaseRefreshToken,
  saveFirebaseSession,
  clearFirebaseSession,
} from '../../../services/firebaseStorage';

jest.mock('../../../constants/config', () => ({
  API_BASE_URL: 'http://127.0.0.1:5999/api',
  FIREBASE_API_KEY: 'fixture-api-key',
}));
jest.mock('../../../services/firebaseStorage', () => ({
  getFirebaseRefreshToken: jest.fn(),
  saveFirebaseSession: jest.fn(),
  clearFirebaseSession: jest.fn(),
}));
const wire = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});
const originalFetch = global.fetch;
let adapter, stored;
beforeEach(() => {
  jest.useFakeTimers();
  stored = null;
  jest.clearAllMocks();
  getFirebaseRefreshToken.mockImplementation(async () => stored);
  saveFirebaseSession.mockImplementation(async t => {
    stored = t;
  });
  clearFirebaseSession.mockImplementation(async () => {
    stored = null;
  });
  global.fetch = jest
    .fn()
    .mockResolvedValueOnce(
      wire(200, {
        localId: 'fixture',
        idToken: 'fixture-id',
        refreshToken: 'fixture-refresh',
        expiresIn: '3600',
      }),
    )
    .mockResolvedValueOnce(wire(200, { success: true, userId: 'fixture' }));
  adapter = createNativeFirebaseSessionAdapter();
});
afterEach(() => {
  adapter.dispose();
  global.fetch = originalFetch;
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});
const signIn = () =>
  adapter.signIn({
    email: 'fixture@example.invalid',
    password: 'fixture-password',
  });

test('native composition remains inert until explicitly called and uses only the dedicated storage functions', async () => {
  expect(global.fetch).not.toHaveBeenCalled();
  expect(getFirebaseRefreshToken).not.toHaveBeenCalled();
  expect((await signIn()).status).toBe('authenticated');
  expect(stored).toBe('fixture-refresh');
  expect(saveFirebaseSession).toHaveBeenCalledWith('fixture-refresh');
  expect((await adapter.signOut()).cleanupComplete).toBe(true);
  expect(stored).toBeNull();
});
test('a silently unsuccessful native save is detected by read-back before publishing access', async () => {
  saveFirebaseSession.mockResolvedValue(undefined);
  expect(await signIn()).toMatchObject({
    status: 'restoreUnavailable',
    reason: 'storage_write_failed',
  });
});
test('a silently unsuccessful native delete is detected and blocks new sign-in', async () => {
  stored = 'fixture-existing';
  clearFirebaseSession.mockResolvedValue(undefined);
  expect(await signIn()).toMatchObject({
    status: 'restoreUnavailable',
    reason: 'cleanup_failed',
  });
  expect(global.fetch).not.toHaveBeenCalled();
  expect(stored).toBe('fixture-existing');
});

test('owner replacement retains the native queue across an in-flight deletion', async () => {
  let finishClear, signalClear;
  const clearStarted = new Promise(resolve => {
    signalClear = resolve;
  });
  const gate = new Promise(resolve => {
    finishClear = resolve;
  });
  clearFirebaseSession.mockImplementationOnce(async () => {
    signalClear();
    await gate;
    stored = null;
  });
  const oldSignIn = signIn();
  await clearStarted;
  const oldOwner = adapter;
  adapter = createNativeFirebaseSessionAdapter();
  const newSignIn = signIn();
  expect(global.fetch).not.toHaveBeenCalled();
  finishClear();
  expect((await oldSignIn).accepted).toBe(false);
  expect((await newSignIn).status).toBe('authenticated');
  expect(oldOwner.getSnapshot().status).toBe('signedOut');
  expect(stored).toBe('fixture-refresh');
});
