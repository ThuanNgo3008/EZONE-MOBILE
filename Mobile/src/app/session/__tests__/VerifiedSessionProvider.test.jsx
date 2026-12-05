/* eslint-env jest */
import React, { StrictMode } from 'react';
import Renderer, { act } from 'react-test-renderer';
import fs from 'node:fs';
import path from 'node:path';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  VerifiedSessionProvider,
  useVerifiedSession,
  useNavigationSession,
  useSessionActions,
  useSessionNavigation,
} from '../VerifiedSessionProvider';
import { createFirebaseSessionAdapter } from '../sessionAdapter';
import { createNativeFirebaseSessionAdapter } from '../nativeSessionAdapter';
import { LanguageProvider, useTranslation } from '../../../shared/i18n';
import { LANGUAGE_STORAGE_KEY } from '../../../shared/i18n/core';
import { sessionBranch, sessionTreeKey } from '../../navigation/integration';
import { SESSION_STATES as S } from '../../navigation/sessionContract';

jest.mock('react-native', () => ({
  AppState: { currentState: 'active', addEventListener: jest.fn() },
  I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
}));
jest.mock('../nativeSessionAdapter', () => ({
  createNativeFirebaseSessionAdapter: jest.fn(() => {
    throw new Error(
      'Native composition deliberately unavailable in offline tests',
    );
  }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  clear: jest.fn(),
  multiRemove: jest.fn(),
}));

let tree, current, language, navigation, navSession, sessionActions;
const owners = [];
const appStates = [];
const saved = new Map();
function Probe() {
  current = useVerifiedSession();
  navSession = useNavigationSession();
  sessionActions = useSessionActions();
  navigation = useSessionNavigation();
  return null;
}
function LanguageProbe() {
  language = useTranslation();
  return null;
}
function appState(initial = 'active') {
  const listeners = new Set(),
    removed = jest.fn();
  const app = {
    currentState: initial,
    listeners,
    removed,
    addEventListener: jest.fn((name, listener) => {
      expect(name).toBe('change');
      listeners.add(listener);
      return {
        remove: () => {
          listeners.delete(listener);
          removed();
        },
      };
    }),
    emit(next) {
      app.currentState = next;
      [...listeners].forEach(fn => fn(next));
    },
  };
  appStates.push(app);
  return app;
}
function deferred() {
  let resolve, reject;
  const promise = new Promise((a, b) => {
    resolve = a;
    reject = b;
  });
  return { promise, resolve, reject };
}
const response = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});
const auth = (uid = 'a', expiresIn = '3600') =>
  response(200, {
    localId: uid,
    idToken: 'fixture-id-' + uid,
    refreshToken: 'fixture-refresh-' + uid,
    expiresIn,
  });
const renew = (uid = 'a') =>
  response(200, {
    user_id: uid,
    id_token: 'fixture-new-' + uid,
    refresh_token: 'fixture-rotated-' + uid,
    expires_in: '3600',
  });
const me = (uid = 'a') => response(200, { success: true, userId: uid });
const login = {
  email: 'fixture@example.invalid',
  password: 'fixture-password',
};
function queue(...responses) {
  const fetchImpl = jest.fn();
  responses.forEach(r => fetchImpl.mockResolvedValueOnce(r));
  return fetchImpl;
}
function realPorts({ initial = null, fetchImpl = jest.fn() } = {}) {
  let token = initial;
  const storage = {
    readToken: jest.fn(async () => token),
    saveToken: jest.fn(async t => {
      token = t;
    }),
    clearToken: jest.fn(async () => {
      token = null;
    }),
  };
  const adapters = [];
  const createAdapter = jest.fn(options => {
    const raw = createFirebaseSessionAdapter({
      baseUrl: 'http://127.0.0.1:5999/api',
      apiKey: 'fixture-api-key',
      fetchImpl,
      storage,
      ...options,
    });
    const adapter = Object.fromEntries(
      Object.entries(raw).map(([k, fn]) => [k, jest.fn(fn)]),
    );
    adapters.push(adapter);
    owners.push(adapter);
    return adapter;
  });
  return { createAdapter, adapters, storage, fetchImpl, token: () => token };
}
// This fake is a trusted adapter-port fixture for React wiring tests, not a
// Firebase account, security validator or alternative production session model.
function fakeFactory(initial = { status: S.SIGNED_OUT, accountKey: null }) {
  const adapters = [];
  const createAdapter = jest.fn(options => {
    let snapshot = { pending: false, cleanupRequired: false, ...initial };
    const listeners = new Set();
    const adapter = {
      emit(next) {
        snapshot = { ...snapshot, ...next };
        [...listeners].forEach(fn => fn(snapshot));
      },
      restoreSession: jest.fn(async () => ({
        accepted: true,
        status: snapshot.status,
        reason: null,
      })),
      signIn: jest.fn(),
      register: jest.fn(),
      refreshSession: jest.fn(),
      refreshVerificationStatus: jest.fn(),
      resolveEligibility: jest.fn(),
      signOut: jest.fn(async () => {
        const oldKey = snapshot.accountKey;
        adapter.emit({ status: S.SIGNED_OUT, accountKey: null });
        options.onAccountInvalidated({ accountKey: oldKey });
        return {
          accepted: true,
          status: S.SIGNED_OUT,
          reason: 'signed_out',
          cleanupComplete: true,
        };
      }),
      getSnapshot: jest.fn(() => snapshot),
      subscribe: jest.fn(fn => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      }),
      dispose: jest.fn(() => {
        listeners.clear();
        options.onAccountInvalidated({ accountKey: snapshot.accountKey });
      }),
      listeners,
      options,
    };
    adapters.push(adapter);
    owners.push(adapter);
    return adapter;
  });
  return { createAdapter, adapters };
}
async function mount(ports, props = {}, wrapper = children => children) {
  const app = props.appState || appState();
  await act(async () => {
    tree = Renderer.create(
      wrapper(
        <VerifiedSessionProvider
          createAdapter={ports.createAdapter}
          appState={app}
          {...props}
        >
          <Probe />
        </VerifiedSessionProvider>,
      ),
    );
  });
  return app;
}
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  // Keep React's microtasks native while controlling request/expiry timers.
  jest.useFakeTimers({ doNotFake: ['queueMicrotask'] });
  jest.setSystemTime(1000000);
  jest.clearAllMocks();
  saved.clear();
  AsyncStorage.getItem.mockImplementation(async k => saved.get(k) ?? null);
  AsyncStorage.setItem.mockImplementation(async (k, v) => {
    saved.set(k, v);
  });
});
afterEach(async () => {
  if (tree) {
    await act(async () => tree.unmount());
    tree = null;
  }
  owners.splice(0).forEach(a => {
    if (!a.dispose.mock.calls.length) a.dispose();
  });
  appStates.splice(0).forEach(app => expect(app.listeners.size).toBe(0));
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('initial bootstrap waits for actual restoration and exposes only bounded pending metadata', async () => {
  const gate = deferred(),
    started = deferred();
  const ports = realPorts({
    initial: 'fixture-stored',
    fetchImpl: jest.fn(() => {
      started.resolve();
      return gate.promise;
    }),
  });
  await mount(ports);
  await started.promise;
  expect(current.session.status).toBe(S.BOOTSTRAPPING);
  expect(current).toMatchObject({
    isRestoring: true,
    hasRestored: false,
    isPending: true,
  });
  expect(current.pendingOperations).toEqual(['restoreSession']);
  expect(ports.adapters[0].restoreSession).toHaveBeenCalledTimes(1);
  await act(async () => {
    gate.resolve(response(503, {}));
  });
  expect(current).toMatchObject({ isRestoring: false, hasRestored: true });
});

test('successful restoration is model-authorized and compatible with navigation hooks', async () => {
  const ports = realPorts({
    initial: 'fixture-stored',
    fetchImpl: queue(renew(), me()),
  });
  await mount(ports);
  expect(current.session.status).toBe(S.AUTHENTICATED);
  expect(navSession).toBe(current.session);
  expect(sessionActions).toBe(current.actions);
  expect(sessionBranch(navigation.session)).toBe(S.AUTHENTICATED);
  expect(navigation.sessionActions).toEqual({
    retry: current.actions.retry,
    signOut: current.actions.signOut,
  });
  expect(current).toMatchObject({
    hasRestored: true,
    isRestoring: false,
    isPending: false,
    error: null,
  });
  expect(ports.token()).toBe('fixture-rotated-a');
});

test('no saved credentials produces signed-out without a request', async () => {
  const ports = realPorts();
  await mount(ports);
  expect(current.session.status).toBe(S.SIGNED_OUT);
  expect(current.hasRestored).toBe(true);
  expect(ports.fetchImpl).not.toHaveBeenCalled();
});

test('valid eligible sign-in uses the real adapter; no Auth-only route grant', async () => {
  const gate = deferred(),
    started = deferred(),
    fetchImpl = queue(auth());
  fetchImpl.mockImplementationOnce(() => {
    started.resolve();
    return gate.promise;
  });
  const ports = realPorts({ fetchImpl });
  await mount(ports);
  let pending;
  await act(async () => {
    pending = current.actions.signIn(login);
  });
  await started.promise;
  expect(current.session.status).not.toBe(S.AUTHENTICATED);
  expect(current.isPending).toBe(true);
  await act(async () => {
    gate.resolve(me());
    await pending;
  });
  expect(current.session.status).toBe(S.AUTHENTICATED);
  expect(current.isPending).toBe(false);
});

test.each([403, 404])(
  'backend %s denies access without guessing verification',
  async status => {
    const ports = realPorts({
      fetchImpl: queue(auth(), response(status, { message: 'Unavailable' })),
    });
    await mount(ports);
    await act(async () => {
      await current.actions.signIn(login);
    });
    expect(current.session.status).toBe(S.ACCOUNT_INELIGIBLE);
    expect(current.error.category).toBe(
      status === 403 ? 'access_denied_unspecified' : 'profile_missing',
    );
  },
);

test('registration-bound verification remains restricted until renewal and eligible /me', async () => {
  const ports = realPorts({
    fetchImpl: queue(
      response(200, {
        userId: 'a',
        emailVerificationRequired: true,
        verificationEmailSent: false,
      }),
      auth(),
      response(200, { users: [{ localId: 'a', emailVerified: true }] }),
      renew(),
      me(),
    ),
  });
  await mount(ports);
  let receipt;
  await act(async () => {
    receipt = await current.actions.register({ ...login, fullname: 'Fixture' });
  });
  expect(receipt.verificationEmailSent).toBe(false);
  expect(current.session.status).toBe(S.SIGNED_OUT);
  await act(async () => {
    await current.actions.signIn(login, { registrationVerification: true });
  });
  expect(current.session.status).toBe(S.VERIFICATION_REQUIRED);
  expect(ports.token()).toBeNull();
  await act(async () => {
    await current.actions.refreshVerificationStatus();
  });
  expect(current.session.status).toBe(S.AUTHENTICATED);
});

test('temporary outage retains credentials, exposes a recoverable category and never retries in a loop', async () => {
  const fetchImpl = jest
    .fn()
    .mockRejectedValue(new Error('private network details'));
  const ports = realPorts({ initial: 'fixture-stored', fetchImpl });
  await mount(ports);
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(current.error).toEqual({ category: 'network', recoverable: true });
  await act(async () => {
    jest.advanceTimersByTime(600000);
  });
  expect(fetchImpl).toHaveBeenCalledTimes(1);
  expect(ports.token()).toBe('fixture-stored');
  expect(ports.storage.clearToken).not.toHaveBeenCalled();
});

test('background-to-foreground revalidation renews once and duplicate active events do nothing', async () => {
  const ports = realPorts({
    initial: 'fixture-stored',
    fetchImpl: queue(renew(), me(), renew(), me()),
  });
  const app = await mount(ports);
  const key = sessionTreeKey(current.session);
  await act(async () => {
    app.emit('background');
    app.emit('active');
    app.emit('active');
  });
  expect(ports.adapters[0].refreshSession).toHaveBeenCalledTimes(1);
  expect(ports.fetchImpl).toHaveBeenCalledTimes(4);
  expect(sessionTreeKey(current.session)).toBe(key);
});

test('foreground does not sign back in after logout or when no credential exists', async () => {
  const ports = realPorts();
  const app = await mount(ports);
  await act(async () => {
    await current.actions.signOut();
    app.emit('background');
    app.emit('active');
  });
  expect(ports.adapters[0].refreshSession).not.toHaveBeenCalled();
  expect(ports.fetchImpl).not.toHaveBeenCalled();
});

test('foreground during restoration does not schedule another operation', async () => {
  const gate = deferred(),
    ports = fakeFactory();
  ports.createAdapter.mockImplementationOnce(options => {
    const adapter = fakeFactory().createAdapter(options);
    adapter.restoreSession.mockReturnValue(gate.promise);
    ports.adapters.push(adapter);
    return adapter;
  });
  const app = await mount(ports);
  await act(async () => {
    app.emit('background');
    app.emit('active');
  });
  expect(ports.adapters[0].restoreSession).toHaveBeenCalledTimes(1);
  expect(ports.adapters[0].refreshSession).not.toHaveBeenCalled();
  await act(async () => {
    gate.resolve({ accepted: true, status: S.SIGNED_OUT, reason: null });
  });
});

test('refresh callers join one promise and foreground does not add a duplicate', async () => {
  const gate = deferred(),
    started = deferred(),
    fetchImpl = queue(renew(), me());
  const ports = realPorts({ initial: 'fixture-stored', fetchImpl }),
    app = await mount(ports);
  fetchImpl
    .mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    })
    .mockResolvedValueOnce(me());
  let a, b;
  await act(async () => {
    a = current.actions.refreshSession();
    b = current.actions.refreshSession();
  });
  expect(a).toBe(b);
  await started.promise;
  await act(async () => {
    app.emit('inactive');
    app.emit('active');
  });
  expect(ports.adapters[0].refreshSession).toHaveBeenCalledTimes(1);
  await act(async () => {
    gate.resolve(renew());
    await a;
  });
  expect(ports.fetchImpl).toHaveBeenCalledTimes(4);
  expect(current.isPending).toBe(false);
});

test('authorization failure during foreground check removes protected navigation', async () => {
  const ports = realPorts({
    initial: 'fixture-stored',
    fetchImpl: queue(renew(), me(), renew(), response(403, {})),
  });
  const app = await mount(ports);
  const key = sessionTreeKey(current.session);
  await act(async () => {
    app.emit('background');
    app.emit('active');
  });
  expect(current.session.status).toBe(S.ACCOUNT_INELIGIBLE);
  expect(sessionTreeKey(current.session)).not.toBe(key);
});

test('access expiry propagates without polling or deleting recovery credentials', async () => {
  const ports = realPorts({ fetchImpl: queue(auth('a', '2'), me()) });
  await mount(ports);
  await act(async () => {
    await current.actions.signIn(login);
  });
  await act(async () => {
    jest.advanceTimersByTime(2000);
  });
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(current.reason).toBe('access_expired');
  expect(ports.token()).toBe('fixture-refresh-a');
  expect(ports.fetchImpl).toHaveBeenCalledTimes(2);
});

test('foreground observes expiry after suspended JS and cannot retain expired authenticated state', async () => {
  const gate = deferred(),
    ports = realPorts({ fetchImpl: queue(auth('a', '2'), me()) });
  const app = await mount(ports);
  await act(async () => {
    await current.actions.signIn(login);
    app.emit('background');
  });
  ports.fetchImpl.mockReturnValueOnce(gate.promise).mockResolvedValueOnce(me());
  await act(async () => {
    jest.setSystemTime(Date.now() + 3000);
    app.emit('active');
  });
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  await act(async () => {
    gate.resolve(renew());
  });
  expect(current.session.status).toBe(S.AUTHENTICATED);
});

test('logout revokes access immediately while physical deletion remains pending', async () => {
  const gate = deferred(),
    ports = realPorts({ fetchImpl: queue(auth(), me()) });
  await mount(ports);
  await act(async () => {
    await current.actions.signIn(login);
  });
  ports.storage.clearToken.mockReturnValueOnce(gate.promise);
  let pending;
  await act(async () => {
    pending = current.actions.signOut();
  });
  expect(current.session.status).toBe(S.SIGNED_OUT);
  expect(current.pendingOperations).toContain('signOut');
  await act(async () => {
    gate.resolve();
    await pending;
  });
  expect(current.isPending).toBe(false);
});

test.each(['restoreSession', 'refreshSession'])(
  'logout invalidates a pending %s response',
  async operation => {
    const gate = deferred(),
      started = deferred();
    const fetchImpl =
      operation === 'refreshSession' ? queue(renew(), me()) : jest.fn();
    const ports = realPorts({ initial: 'fixture-stored', fetchImpl });
    if (operation === 'restoreSession')
      fetchImpl.mockImplementationOnce(() => {
        started.resolve();
        return gate.promise;
      });
    await mount(ports);
    let pending;
    if (operation === 'refreshSession') {
      fetchImpl.mockImplementationOnce(() => {
        started.resolve();
        return gate.promise;
      });
      await act(async () => {
        pending = current.actions.refreshSession();
      });
    }
    await started.promise;
    await act(async () => {
      await current.actions.signOut();
      gate.resolve(renew());
      if (pending) await pending;
    });
    expect(current.session.status).toBe(S.SIGNED_OUT);
    expect(ports.token()).toBeNull();
    expect(current.isRestoring).toBe(false);
  },
);

test('account switching rejects late responses and preserves the newer account scope', async () => {
  const gate = deferred(),
    started = deferred(),
    fetchImpl = jest
      .fn()
      .mockImplementationOnce(() => {
        started.resolve();
        return gate.promise;
      })
      .mockResolvedValueOnce(auth('b'))
      .mockResolvedValueOnce(me('b'));
  const ports = realPorts({ fetchImpl });
  await mount(ports);
  let a, b;
  await act(async () => {
    a = current.actions.signIn(login);
  });
  await started.promise;
  await act(async () => {
    b = await current.actions.signIn({ ...login, email: 'b@example.invalid' });
  });
  const key = current.session.accountKey;
  await act(async () => {
    gate.resolve(auth('a'));
    expect((await a).accepted).toBe(false);
  });
  expect(b.status).toBe(S.AUTHENTICATED);
  expect(current.session.accountKey).toBe(key);
  expect(ports.token()).toBe('fixture-refresh-b');
});

test('unmount removes subscription/AppState listener and makes pending completions and old actions inert', async () => {
  const gate = deferred(),
    ports = fakeFactory();
  const app = await mount(ports),
    adapter = ports.adapters[0];
  adapter.refreshSession.mockReturnValueOnce(gate.promise);
  let pending;
  const actions = current.actions;
  await act(async () => {
    pending = actions.refreshSession();
  });
  const staleListener = [...adapter.listeners][0];
  act(() => {
    tree.unmount();
    tree = null;
  });
  expect(app.listeners.size).toBe(0);
  expect(adapter.listeners.size).toBe(0);
  expect(adapter.dispose).toHaveBeenCalledTimes(1);
  const reads = adapter.getSnapshot.mock.calls.length;
  await act(async () => {
    gate.resolve({ accepted: true, status: S.AUTHENTICATED });
    staleListener();
  });
  expect((await pending).accepted).toBe(false);
  expect(await actions.signIn(login)).toMatchObject({
    accepted: false,
    reason: 'provider_unmounted',
  });
  expect(adapter.getSnapshot).toHaveBeenCalledTimes(reads);
  expect(adapter.signIn).not.toHaveBeenCalled();
});

test('Keychain cleanup failure remains signed-out and is exposed without claiming deletion success', async () => {
  const ports = realPorts({ fetchImpl: queue(auth(), me()) });
  await mount(ports);
  await act(async () => {
    await current.actions.signIn(login);
  });
  ports.storage.clearToken.mockRejectedValueOnce(
    new Error('private Keychain message'),
  );
  let result;
  await act(async () => {
    result = await current.actions.signOut();
  });
  expect(result).toMatchObject({
    status: S.SIGNED_OUT,
    cleanupComplete: false,
  });
  expect(current).toMatchObject({
    cleanupRequired: true,
    reason: 'cleanup_failed',
  });
  expect(current.error.recoverable).toBe(false);
  expect(JSON.stringify(current)).not.toContain('private Keychain');
});

test('account cleanup boundary receives only old opaque keys and does not perform chat/database operations', async () => {
  const cleanup = jest.fn(),
    ports = realPorts({ fetchImpl: queue(auth(), me()) });
  await mount(ports, { onAccountInvalidated: cleanup });
  await act(async () => {
    await current.actions.signIn(login);
  });
  const key = current.session.accountKey;
  await act(async () => {
    await current.actions.signOut();
  });
  expect(cleanup).toHaveBeenLastCalledWith({ accountKey: key });
  cleanup.mock.calls.forEach(([scope]) =>
    expect(Object.keys(scope)).toEqual(['accountKey']),
  );
  expect(ports.fetchImpl).toHaveBeenCalledTimes(2);
});

test.each(['throw', 'promise'])(
  'a cleanup hook returning %s fails closed and can recover through explicit cleanup',
  async mode => {
    const cleanup = jest.fn().mockImplementationOnce(() => {
      if (mode === 'throw') throw new Error('private failure');
      return Promise.resolve();
    });
    const ports = realPorts();
    await mount(ports, { onAccountInvalidated: cleanup });
    await act(async () => {
      await current.actions.signIn(login);
    });
    expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
    expect(current.cleanupRequired).toBe(true);
    expect(ports.fetchImpl).not.toHaveBeenCalled();
    await act(async () => {
      await current.actions.signOut();
    });
    expect(current.session.status).toBe(S.SIGNED_OUT);
    expect(current.cleanupRequired).toBe(false);
  },
);

test('Context and action receipts project fields instead of spreading secret-bearing fake port data', async () => {
  const ports = fakeFactory({
    status: S.AUTHENTICATED,
    accountKey: 'scope-fixture',
    reason: 'eligible',
    idToken: 'secret-id',
    refreshToken: 'secret-refresh',
    password: 'secret-password',
    userId: 'secret-uid',
    rooms: ['secret-room'],
  });
  await mount(ports);
  ports.adapters[0].refreshSession.mockResolvedValue({
    accepted: true,
    status: S.AUTHENTICATED,
    reason: 'eligible',
    token: 'secret-token',
  });
  let receipt;
  await act(async () => {
    receipt = await current.actions.refreshSession();
  });
  expect(JSON.stringify([current, navigation, receipt])).not.toMatch(/secret-/);
  expect(Object.keys(current.session).sort()).toEqual(['accountKey', 'status']);
});

test('a receipt cannot independently authenticate Context when the adapter snapshot is signed-out', async () => {
  const ports = fakeFactory();
  await mount(ports);
  ports.adapters[0].signIn.mockResolvedValue({
    accepted: true,
    status: S.AUTHENTICATED,
    reason: 'eligible',
  });
  await act(async () => {
    await current.actions.signIn(login);
  });
  expect(current.session.status).toBe(S.SIGNED_OUT);
});

test('raw tokens, local booleans and missing account keys cannot select protected navigation', async () => {
  const ports = fakeFactory({
    token: 'secret',
    eligible: true,
    status: S.AUTHENTICATED,
  });
  await mount(ports);
  expect(current.session.status).toBe(S.BOOTSTRAPPING);
  expect(sessionBranch(current.session)).toBe(S.BOOTSTRAPPING);
});

test('unexpected action exceptions fail closed with safe categories until an explicit successful retry', async () => {
  const ports = fakeFactory({
    status: S.AUTHENTICATED,
    accountKey: 'scope-fixture',
    reason: 'eligible',
  });
  await mount(ports);
  const adapter = ports.adapters[0];
  adapter.refreshSession.mockRejectedValueOnce(
    new Error('secret server message'),
  );
  let result;
  await act(async () => {
    result = await current.actions.refreshSession();
  });
  expect(result.accepted).toBe(false);
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(current.error.category).toBe('adapter_failure');
  adapter.refreshSession.mockResolvedValueOnce({
    accepted: true,
    status: S.AUTHENTICATED,
    reason: 'eligible',
  });
  await act(async () => {
    await current.actions.retry();
  });
  expect(current.session.status).toBe(S.AUTHENTICATED);
});

test('factory failure is unavailable, sanitized and does not trigger repeated initialization', async () => {
  const ports = {
    createAdapter: jest.fn(() => {
      throw new Error('secret configuration');
    }),
  };
  const app = await mount(ports);
  await act(async () => {
    app.emit('background');
    app.emit('active');
  });
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(current.hasRestored).toBe(true);
  expect(current.error.category).toBe('adapter_unavailable');
  expect(ports.createAdapter).toHaveBeenCalledTimes(1);
  expect(current.error.recoverable).toBe(false);
});

test('failed AppState setup disposes the partial owner and blocks subsequent sign-in', async () => {
  const ports = fakeFactory(),
    app = appState();
  app.addEventListener.mockImplementationOnce(() => {
    throw new Error('private AppState failure');
  });
  await mount(ports, { appState: app });
  const adapter = ports.adapters[0];
  expect(adapter.dispose).toHaveBeenCalledTimes(1);
  expect(adapter.listeners.size).toBe(0);
  expect(adapter.restoreSession).not.toHaveBeenCalled();
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(await current.actions.signIn(login)).toMatchObject({
    accepted: false,
    reason: 'adapter_unavailable',
  });
  expect(adapter.signIn).not.toHaveBeenCalled();
});

test('a throwing snapshot reader cannot leave previously authenticated navigation active', async () => {
  const ports = fakeFactory({
    status: S.AUTHENTICATED,
    accountKey: 'scope-fixture',
    reason: 'eligible',
  });
  await mount(ports);
  const adapter = ports.adapters[0];
  adapter.getSnapshot.mockImplementationOnce(() => {
    throw new Error('secret reader details');
  });
  await act(async () => {
    adapter.emit({ pending: false });
  });
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(current.error.category).toBe('adapter_failure');
});

test('ordinary provider rerenders keep the same ownership and do not restore twice', async () => {
  const ports = fakeFactory(),
    app = appState();
  await mount(ports, { appState: app });
  const actions = current.actions;
  await act(async () => {
    tree.update(
      <VerifiedSessionProvider
        createAdapter={ports.createAdapter}
        appState={app}
      >
        <Probe />
        <React.Fragment>Unrelated presentation update</React.Fragment>
      </VerifiedSessionProvider>,
    );
  });
  expect(current.actions).toBe(actions);
  expect(ports.createAdapter).toHaveBeenCalledTimes(1);
  expect(ports.adapters[0].restoreSession).toHaveBeenCalledTimes(1);
  expect(app.listeners.size).toBe(1);
});

test('an obsolete StrictMode owner cannot publish a late restoration over its replacement', async () => {
  const gate = deferred(),
    ports = fakeFactory({
      status: S.AUTHENTICATED,
      accountKey: 'replacement-scope',
      reason: 'eligible',
    });
  const make = ports.createAdapter.getMockImplementation();
  let first = true,
    staleListener;
  ports.createAdapter.mockImplementation(options => {
    const adapter = make(options);
    if (first) {
      first = false;
      adapter.restoreSession.mockReturnValue(gate.promise);
      const subscribe = adapter.subscribe.getMockImplementation();
      adapter.subscribe.mockImplementation(fn => {
        staleListener = fn;
        return subscribe(fn);
      });
    }
    return adapter;
  });
  await mount(ports, {}, children => <StrictMode>{children}</StrictMode>);
  const session = current.session;
  await act(async () => {
    gate.resolve({
      accepted: true,
      status: S.SIGNED_OUT,
      reason: 'no_credentials',
    });
    staleListener();
  });
  expect(current.session).toEqual(session);
  expect(current.session.status).toBe(S.AUTHENTICATED);
  expect(ports.adapters[0].dispose).toHaveBeenCalledTimes(1);
});

test('StrictMode replay uses a fresh owner, disposes the obsolete owner and keeps one active subscription', async () => {
  const ports = fakeFactory();
  const app = await mount(ports, {}, children => (
    <StrictMode>{children}</StrictMode>
  ));
  expect(ports.createAdapter.mock.calls.length).toBeGreaterThanOrEqual(2);
  const latest = ports.adapters[ports.adapters.length - 1];
  ports.adapters.forEach(a =>
    expect(a.restoreSession).toHaveBeenCalledTimes(1),
  );
  ports.adapters
    .slice(0, -1)
    .forEach(a => expect(a.dispose).toHaveBeenCalledTimes(1));
  expect(latest.listeners.size).toBe(1);
  expect(app.listeners.size).toBe(1);
});

test('language switching leaves provider ownership/actions intact and preference survives logout', async () => {
  const ports = realPorts({ fetchImpl: queue(auth(), me()) });
  await mount(ports, {}, children => (
    <LanguageProvider>
      <LanguageProbe />
      {children}
    </LanguageProvider>
  ));
  const actions = current.actions;
  await act(async () => {
    await language.setLanguage('en');
    await current.actions.signIn(login);
  });
  await act(async () => {
    await current.actions.signOut();
  });
  expect(language.language).toBe('en');
  expect(saved.get(LANGUAGE_STORAGE_KEY)).toBe('en');
  expect(current.actions).toBe(actions);
  expect(ports.createAdapter).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.clear).not.toHaveBeenCalled();
  expect(AsyncStorage.multiRemove).not.toHaveBeenCalled();
  expect(
    AsyncStorage.setItem.mock.calls.every(
      ([key]) => key === LANGUAGE_STORAGE_KEY,
    ),
  ).toBe(true);
});

test('hooks reject a consumer rendered without the provider', async () => {
  let caught;
  class Boundary extends React.Component {
    state = { failed: false };
    static getDerivedStateFromError() {
      return { failed: true };
    }
    componentDidCatch(error) {
      caught = error.message;
    }
    render() {
      return this.state.failed ? null : this.props.children;
    }
  }
  await act(async () => {
    tree = Renderer.create(
      <Boundary>
        <Probe />
      </Boundary>,
    );
  });
  expect(caught).toBe('useVerifiedSession requires VerifiedSessionProvider');
});

test('no entry point or navigation container is activated', () => {
  const mobile = path.resolve(__dirname, '../../../..');
  for (const name of ['App.jsx', 'index.js'])
    expect(fs.readFileSync(path.join(mobile, name), 'utf8')).not.toMatch(
      /VerifiedSessionProvider/,
    );
  expect(createNativeFirebaseSessionAdapter).not.toHaveBeenCalled();
  const source = fs.readFileSync(
    path.resolve(__dirname, '../VerifiedSessionProvider.jsx'),
    'utf8',
  );
  expect(source).not.toMatch(
    /NavigationContainer|Keychain|fetch\(|AsyncStorage|services\//,
  );
});
