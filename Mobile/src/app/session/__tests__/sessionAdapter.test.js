/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import { createFirebaseSessionAdapter } from '../sessionAdapter';
import { SESSION_STATES as S } from '../../navigation/sessionContract';

const response = (status, body) => ({
  status,
  text: async () => JSON.stringify(body),
});
const auth = (uid = 'a', extra = {}) =>
  response(200, {
    localId: uid,
    idToken: 'fixture-id-' + uid,
    refreshToken: 'fixture-refresh-' + uid,
    expiresIn: '3600',
    ...extra,
  });
const renewed = (uid = 'a', extra = {}) =>
  response(200, {
    user_id: uid,
    id_token: 'fixture-renewed-' + uid,
    refresh_token: 'fixture-rotated-' + uid,
    expires_in: '3600',
    ...extra,
  });
const me = (uid = 'a') =>
  response(200, {
    success: true,
    userId: uid,
    email: 'private@example.invalid',
  });
const input = {
  email: 'fixture@example.invalid',
  password: 'fixture-password',
};
function deferred() {
  let resolve;
  const promise = new Promise(r => {
    resolve = r;
  });
  return { promise, resolve };
}
const adapters = [];
function harness({ initial = null, fetchImpl = jest.fn(), ...options } = {}) {
  let stored = initial;
  const storage = {
    readToken: jest.fn(async () => stored),
    saveToken: jest.fn(async value => {
      stored = value;
    }),
    clearToken: jest.fn(async () => {
      stored = null;
    }),
  };
  const invalidation = jest.fn();
  const adapter = createFirebaseSessionAdapter({
    baseUrl: 'http://127.0.0.1:5999/api',
    apiKey: 'fixture-api-key',
    fetchImpl,
    storage,
    onAccountInvalidated: invalidation,
    ...options,
  });
  adapters.push(adapter);
  return { adapter, storage, fetchImpl, invalidation, stored: () => stored };
}
const queue = (...responses) => {
  const fetchImpl = jest.fn();
  responses.forEach(r => fetchImpl.mockResolvedValueOnce(r));
  return fetchImpl;
};
beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
});
afterEach(() => {
  adapters.splice(0).forEach(a => a.dispose());
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('explicit ban keeps social access denied and exposes only fenced account support, never secrets', async () => {
  const h = harness({ fetchImpl: queue(auth(), response(403, {code:'account_banned'}), response(200,{accountAppealStatus:'Pending',privateEvidence:'never expose'}), response(200,{status:'Pending'})) });
  expect(await h.adapter.signIn(input)).toMatchObject({status:S.ACCOUNT_INELIGIBLE,reason:'account_banned'});
  const status=await h.adapter.getAccountSupportStatus();
  expect(status).toMatchObject({accepted:true,accountAppealStatus:'Pending'});
  expect(JSON.stringify(status)).not.toMatch(/privateEvidence|fixture-id|refresh|Bearer/);
  expect(await h.adapter.submitAccountAppeal('Please review my case')).toMatchObject({accepted:true,accountAppealStatus:'Pending'});
  expect(h.fetchImpl.mock.calls.slice(2).map(([url])=>url)).toEqual([
    'http://127.0.0.1:5999/api/firebase-moderation/status',
    'http://127.0.0.1:5999/api/firebase-moderation/account-appeals',
  ]);
  expect(h.adapter.getNavigationSession().status).toBe(S.ACCOUNT_INELIGIBLE);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test('late ban support result is rejected after logout and generic 403 never enables support', async () => {
  const pending=deferred();
  const h=harness({fetchImpl:queue(auth(),response(403,{code:'account_banned'}))});
  await h.adapter.signIn(input);h.fetchImpl.mockReturnValueOnce(pending.promise);
  const operation=h.adapter.getAccountSupportStatus();
  await h.adapter.signOut();pending.resolve(response(200,{accountAppealStatus:'Pending'}));
  expect(await operation).toMatchObject({accepted:false});
  expect(h.adapter.getNavigationSession().status).toBe(S.SIGNED_OUT);
  const other=harness({fetchImpl:queue(auth(),response(403,{message:'unspecified'}))});await other.adapter.signIn(input);
  expect(await other.adapter.getAccountSupportStatus()).toMatchObject({accepted:false});
  expect(other.fetchImpl).toHaveBeenCalledTimes(2);
});

test('push registration and revocation send only the authorized installation JSON', async () => {
  let push;
  const h = harness({
    fetchImpl: queue(auth(), me(), response(204), response(204)),
    installPrivateChatPorts: ports => { push = ports.authorizedPushRequest; },
  });
  await h.adapter.signIn(input);
  const pushPath = '/firebase-chat-push';
  const installation = { token: 'fixture-fcm-token', binding: 'fixture-binding' };
  const body = { ...installation, language: 'vi', uid: 'another-user' };
  await expect(push({ method: 'PUT', path: pushPath, body })).resolves.toMatchObject({ status: 204 });
  await expect(push({ method: 'DELETE', path: pushPath, body })).resolves.toMatchObject({ status: 204 });
  const [, , put, remove] = h.fetchImpl.mock.calls.map(([, options]) => options);
  expect(put.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer fixture-id-a' });
  expect(JSON.parse(put.body)).toEqual({ ...installation, language: 'vi' });
  expect(JSON.parse(remove.body)).toEqual(installation);
  await h.adapter.signOut();
  await expect(push({ method: 'PUT', path, body })).rejects.toThrow();
  expect(h.fetchImpl).toHaveBeenCalledTimes(4);
});

test.each(['outside_demo', 'eiu_required'])('authoritative access code %s remains distinct from invalid credentials', async code => {
  const h = harness({ fetchImpl: queue(auth(), response(403, { code })) });
  expect(await h.adapter.signIn(input)).toMatchObject({ status: S.ACCOUNT_INELIGIBLE, reason: code });
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test('creation is inert; eligible /me AND completed persistence are required before authenticated publication', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  expect(h.fetchImpl).not.toHaveBeenCalled();
  expect(h.storage.readToken).not.toHaveBeenCalled();
  const save = deferred(),
    saving = deferred(),
    seen = [];
  h.storage.saveToken.mockImplementation(async () => {
    saving.resolve();
    await save.promise;
  });
  h.adapter.subscribe(s => seen.push(s));
  const signingIn = h.adapter.signIn(input);
  await saving.promise;
  expect(h.adapter.getNavigationSession().status).not.toBe(S.AUTHENTICATED);
  expect(seen.some(s => s.status === S.AUTHENTICATED)).toBe(false);
  save.resolve();
  expect(await signingIn).toMatchObject({
    accepted: true,
    status: S.AUTHENTICATED,
  });
  expect(h.storage.saveToken).toHaveBeenCalledWith('fixture-refresh-a');
  expect(h.fetchImpl.mock.calls[1][1].headers.Authorization).toBe(
    'Bearer fixture-id-a',
  );
  expect(JSON.stringify([seen, h.adapter.getSnapshot()])).not.toMatch(
    /fixture-|private@|password|userId/,
  );
});

test.each([403, 404])(
  'backend %s never authorizes or guesses verification and never persists a newly denied sign-in',
  async status => {
    const h = harness({
      fetchImpl: queue(
        auth(),
        response(status, { message: 'Profile or access unavailable' }),
      ),
    });
    const out = await h.adapter.signIn(input);
    expect(out.status).toBe(S.ACCOUNT_INELIGIBLE);
    expect(out.reason).toBe(
      status === 403 ? 'access_denied_unspecified' : 'profile_missing',
    );
    expect(h.storage.saveToken).not.toHaveBeenCalled();
  },
);

test('Firebase credential rejection makes no backend request', async () => {
  const h = harness({
    fetchImpl: queue(
      response(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } }),
    ),
  });
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.SIGNED_OUT,
    reason: 'auth_sign_in_rejected',
  });
  expect(h.fetchImpl).toHaveBeenCalledTimes(1);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test.each([
  { localId: undefined },
  { idToken: '' },
  { refreshToken: '' },
  { expiresIn: '' },
  { expiresIn: 'NaN' },
  { expiresIn: '-1' },
  { expiresIn: 'Infinity' },
  { expiresIn: true },
  { expiresIn: [3600] },
  { expiresIn: {} },
  { expiresIn: 0.5 },
])('malformed Auth success %p cannot authorize or reach /me', async extra => {
  const h = harness({ fetchImpl: queue(auth('a', extra)) });
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'invalid_auth_response',
  });
  expect(h.fetchImpl).toHaveBeenCalledTimes(1);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test.each([{}, { success: true }, { success: true, userId: 'b' }])(
  'malformed/mismatched /me %p cannot authorize',
  async body => {
    const h = harness({ fetchImpl: queue(auth(), response(200, body)) });
    expect((await h.adapter.signIn(input)).status).toBe(S.RESTORE_UNAVAILABLE);
    expect(h.storage.saveToken).not.toHaveBeenCalled();
  },
);

test('missing stored credential restores signed-out without network', async () => {
  const h = harness();
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.SIGNED_OUT,
    reason: 'no_credentials',
  });
  expect(h.fetchImpl).not.toHaveBeenCalled();
});

test('restoration uses securetoken wire fields, rotates persistence and checks /me', async () => {
  const h = harness({
    initial: 'fixture-stored',
    fetchImpl: queue(renewed(), me()),
  });
  expect((await h.adapter.restoreSession()).status).toBe(S.AUTHENTICATED);
  expect(h.fetchImpl.mock.calls[0][0]).toBe(
    'https://securetoken.googleapis.com/v1/token?key=fixture-api-key',
  );
  expect(h.fetchImpl.mock.calls[0][1].body).toBe(
    'grant_type=refresh_token&refresh_token=fixture-stored',
  );
  expect(h.stored()).toBe('fixture-rotated-a');
  expect(h.storage.clearToken).not.toHaveBeenCalled();
});

test('offline restoration retains recoverable credentials and can retry', async () => {
  const fetchImpl = queue();
  fetchImpl.mockRejectedValueOnce(new Error('private outage details'));
  fetchImpl.mockResolvedValueOnce(renewed()).mockResolvedValueOnce(me());
  const h = harness({ initial: 'fixture-stored', fetchImpl });
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'network',
  });
  expect(h.stored()).toBe('fixture-stored');
  expect(h.storage.clearToken).not.toHaveBeenCalled();
  expect((await h.adapter.restoreSession()).status).toBe(S.AUTHENTICATED);
});

test.each([429, 500, 503])(
  'renewal HTTP %s is recoverable and cannot delete storage',
  async status => {
    const h = harness({
      initial: 'fixture-stored',
      fetchImpl: queue(
        response(status, { error: { message: 'INVALID_REFRESH_TOKEN' } }),
      ),
    });
    expect((await h.adapter.restoreSession()).status).toBe(
      S.RESTORE_UNAVAILABLE,
    );
    expect(h.storage.clearToken).not.toHaveBeenCalled();
    expect(h.stored()).toBe('fixture-stored');
  },
);

test('backend outage after restoration preserves rotated recovery token without granting access', async () => {
  const h = harness({
    initial: 'fixture-stored',
    fetchImpl: queue(renewed(), response(503, {}), renewed(), me()),
  });
  expect((await h.adapter.restoreSession()).status).toBe(S.RESTORE_UNAVAILABLE);
  expect(h.stored()).toBe('fixture-rotated-a');
  expect(h.storage.clearToken).not.toHaveBeenCalled();
  expect((await h.adapter.refreshSession()).status).toBe(S.AUTHENTICATED);
});

test.each([
  'TOKEN_EXPIRED',
  'INVALID_REFRESH_TOKEN',
  'USER_DISABLED',
  'USER_NOT_FOUND',
])(
  'confirmed renewal rejection %s clears credentials and requires explicit sign-in',
  async code => {
    const h = harness({
      initial: 'fixture-stored',
      fetchImpl: queue(response(400, { error: { message: code } })),
    });
    expect(await h.adapter.restoreSession()).toMatchObject({
      status: S.SIGNED_OUT,
      reason: 'credentials_rejected',
      cleanupComplete: true,
    });
    expect(h.stored()).toBeNull();
    expect((await h.adapter.restoreSession()).accepted).toBe(false);
    expect(h.fetchImpl).toHaveBeenCalledTimes(1);
  },
);

test('unknown provider/configuration error does not pretend credentials are revoked', async () => {
  const h = harness({
    initial: 'fixture-stored',
    fetchImpl: queue(response(400, { error: { message: 'API_KEY_INVALID' } })),
  });
  expect((await h.adapter.restoreSession()).status).toBe(S.RESTORE_UNAVAILABLE);
  expect(h.stored()).toBe('fixture-stored');
});

test('initial /me 401 renews once; repeated /me 401 clears instead of looping', async () => {
  const h = harness({
    fetchImpl: queue(auth(), response(401, {}), renewed(), response(401, {})),
  });
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.SIGNED_OUT,
    reason: 'credentials_rejected',
    cleanupComplete: true,
  });
  expect(h.fetchImpl).toHaveBeenCalledTimes(4);
  expect(h.stored()).toBeNull();
});

test('a first /me 401 followed by successful renewal and eligibility can recover', async () => {
  const h = harness({
    fetchImpl: queue(auth(), response(401, {}), renewed(), me()),
  });
  expect((await h.adapter.signIn(input)).status).toBe(S.AUTHENTICATED);
  expect(h.fetchImpl).toHaveBeenCalledTimes(4);
});

test('refresh is single-flight and preserves navigation account identity', async () => {
  const gate = deferred(),
    started = deferred();
  const fetchImpl = queue(auth(), me());
  const h = harness({ fetchImpl });
  await h.adapter.signIn(input);
  const before = h.adapter.getNavigationSession();
  fetchImpl.mockImplementationOnce(() => {
    started.resolve();
    return gate.promise;
  });
  fetchImpl.mockResolvedValueOnce(me());
  const a = h.adapter.refreshSession(),
    b = h.adapter.refreshSession();
  expect(a).toBe(b);
  await started.promise;
  gate.resolve(renewed());
  expect((await a).status).toBe(S.AUTHENTICATED);
  expect(h.adapter.getNavigationSession()).toEqual(before);
  expect(fetchImpl).toHaveBeenCalledTimes(4);
});

test('refresh cannot change the Firebase principal', async () => {
  const h = harness({ fetchImpl: queue(auth(), me(), renewed('b')) });
  await h.adapter.signIn(input);
  expect(await h.adapter.refreshSession()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'principal_mismatch',
  });
  expect(h.stored()).toBe('fixture-refresh-a');
  expect(h.fetchImpl).toHaveBeenCalledTimes(3);
});

test('logout aborts late backend results even when fetch ignores AbortSignal', async () => {
  const gate = deferred(),
    started = deferred();
  const fetchImpl = queue(auth());
  fetchImpl.mockImplementationOnce(() => {
    started.resolve();
    return gate.promise;
  });
  const h = harness({ fetchImpl }),
    pending = h.adapter.signIn(input);
  await started.promise;
  const logout = h.adapter.signOut();
  expect(h.adapter.getNavigationSession().status).toBe(S.SIGNED_OUT);
  expect((await pending).accepted).toBe(false);
  expect((await logout).cleanupComplete).toBe(true);
  gate.resolve(me());
  await Promise.resolve();
  expect(h.adapter.getNavigationSession().status).toBe(S.SIGNED_OUT);
  expect(h.stored()).toBeNull();
});

test('an earlier Auth request cannot overwrite a newer account or persist stale credentials', async () => {
  const gate = deferred(),
    started = deferred();
  const fetchImpl = jest
    .fn()
    .mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    })
    .mockResolvedValueOnce(auth('b'))
    .mockResolvedValueOnce(me('b'));
  const h = harness({ fetchImpl }),
    a = h.adapter.signIn(input);
  await started.promise;
  const b = await h.adapter.signIn({ ...input, email: 'b@example.invalid' });
  const keyB = h.adapter.getNavigationSession().accountKey;
  gate.resolve(auth('a'));
  expect((await a).accepted).toBe(false);
  expect(b.status).toBe(S.AUTHENTICATED);
  expect(h.stored()).toBe('fixture-refresh-b');
  expect(h.adapter.getNavigationSession().accountKey).toBe(keyB);
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test('an in-flight native save completes before logout clear and never publishes access', async () => {
  const gate = deferred(),
    started = deferred();
  const h = harness({ fetchImpl: queue(auth(), me()) });
  const save = h.storage.saveToken.getMockImplementation();
  h.storage.saveToken.mockImplementation(async t => {
    started.resolve();
    await gate.promise;
    await save(t);
  });
  const pending = h.adapter.signIn(input);
  await started.promise;
  const logout = h.adapter.signOut();
  gate.resolve();
  expect((await pending).accepted).toBe(false);
  expect((await logout).cleanupComplete).toBe(true);
  expect(h.stored()).toBeNull();
  expect(h.adapter.getNavigationSession().status).toBe(S.SIGNED_OUT);
});

test('a newer account save runs after an older in-flight clear, and cannot be erased by it', async () => {
  const h = harness({ fetchImpl: queue(auth(), me(), auth('b'), me('b')) });
  await h.adapter.signIn(input);
  const gate = deferred(),
    started = deferred(),
    clear = h.storage.clearToken.getMockImplementation();
  h.storage.clearToken.mockImplementationOnce(async () => {
    started.resolve();
    await gate.promise;
    await clear();
  });
  const logout = h.adapter.signOut();
  await started.promise;
  const signingB = h.adapter.signIn({ ...input, email: 'b@example.invalid' });
  gate.resolve();
  expect((await logout).accepted).toBe(false);
  expect((await signingB).status).toBe(S.AUTHENTICATED);
  expect(h.stored()).toBe('fixture-refresh-b');
});

test('a failed logout deletion is surfaced and cannot trigger automatic restoration', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  await h.adapter.signIn(input);
  h.storage.clearToken.mockRejectedValueOnce(
    new Error('private Keychain secret'),
  );
  expect(await h.adapter.signOut()).toMatchObject({
    status: S.SIGNED_OUT,
    reason: 'cleanup_failed',
    cleanupComplete: false,
  });
  expect(h.adapter.getSnapshot().cleanupRequired).toBe(true);
  expect((await h.adapter.restoreSession()).accepted).toBe(false);
  expect(JSON.stringify(h.adapter.getSnapshot())).not.toContain(
    'private Keychain',
  );
  expect((await h.adapter.signOut()).cleanupComplete).toBe(true);
  expect(h.stored()).toBeNull();
});

test('failed account-switch cleanup prevents even the Firebase request', async () => {
  const h = harness();
  h.storage.clearToken.mockResolvedValueOnce(false);
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'cleanup_failed',
  });
  expect(h.fetchImpl).not.toHaveBeenCalled();
});

test('storage read failure preserves credentials and reports a safe failure', async () => {
  const h = harness({ initial: 'fixture-stored' });
  h.storage.readToken.mockRejectedValueOnce(new Error('private details'));
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'storage_read_failed',
  });
  expect(h.storage.clearToken).not.toHaveBeenCalled();
  expect(h.fetchImpl).not.toHaveBeenCalled();
});

test('malformed stored credentials never leave the device or trigger a request', async () => {
  const h = harness({ initial: { token: 'unexpected object' } });
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'storage_read_failed',
  });
  expect(h.fetchImpl).not.toHaveBeenCalled();
  expect(h.storage.clearToken).not.toHaveBeenCalled();
});

test('an observer logging out during successful publication makes that completion obsolete', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  let logout;
  h.adapter.subscribe(snapshot => {
    if (snapshot.status === S.AUTHENTICATED) logout = h.adapter.signOut();
  });
  expect((await h.adapter.signIn(input)).accepted).toBe(false);
  await logout;
  expect(h.adapter.getNavigationSession().status).toBe(S.SIGNED_OUT);
  expect(h.stored()).toBeNull();
});

test('a broken observer cannot disclose errors or change credential acceptance', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  h.adapter.subscribe(() => {
    throw new Error('private observer details');
  });
  expect((await h.adapter.signIn(input)).status).toBe(S.AUTHENTICATED);
});

test('failed save cannot publish authenticated state and attempts removal of a partial write', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  h.storage.saveToken.mockRejectedValueOnce(
    new Error('private native failure'),
  );
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'storage_write_failed',
  });
  expect(h.storage.clearToken).toHaveBeenCalledTimes(2);
  expect(h.stored()).toBeNull();
});

test('save failure followed by cleanup failure is explicitly recoverable only through explicit cleanup/sign-in', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  h.storage.clearToken
    .mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('private failure'));
  h.storage.saveToken.mockRejectedValueOnce(new Error('write failure'));
  expect(await h.adapter.signIn(input)).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'cleanup_failed',
  });
  expect((await h.adapter.restoreSession()).accepted).toBe(false);
});

test('expiry removes access and invalidates account-scoped resources without deleting recovery storage', async () => {
  const h = harness({ fetchImpl: queue(auth('a', { expiresIn: '2' }), me()) });
  await h.adapter.signIn(input);
  const calls = h.invalidation.mock.calls.length;
  jest.advanceTimersByTime(2000);
  expect(h.adapter.getSnapshot()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'access_expired',
  });
  expect(h.invalidation).toHaveBeenCalledTimes(calls + 1);
  expect(h.stored()).toBe('fixture-refresh-a');
});

test('deadline is checked after a slow /me response instead of granting already expired access', async () => {
  const gate = deferred(),
    started = deferred(),
    fetchImpl = queue(auth('a', { expiresIn: '1' }));
  fetchImpl.mockImplementationOnce(() => {
    started.resolve();
    return gate.promise;
  });
  const h = harness({ fetchImpl }),
    pending = h.adapter.signIn(input);
  await started.promise;
  jest.advanceTimersByTime(1100);
  gate.resolve(me());
  expect(await pending).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'access_expired',
  });
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test('request timeout is bounded even when fetch never settles', async () => {
  const started = deferred();
  const h = harness({
    fetchImpl: jest.fn(() => {
      started.resolve();
      return new Promise(() => {});
    }),
    requestTimeoutMs: 100,
  });
  const pending = h.adapter.signIn(input);
  await started.promise;
  jest.advanceTimersByTime(100);
  expect(await pending).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'timeout',
  });
});

test('only a current registration receipt permits restricted, memory-only verification', async () => {
  const h = harness({
    fetchImpl: queue(
      response(200, {
        userId: 'a',
        emailVerificationRequired: true,
        verificationEmailSent: false,
      }),
      auth(),
      response(200, { users: [{ localId: 'a', emailVerified: true }] }),
      renewed(),
      me(),
    ),
  });
  expect(
    await h.adapter.register({
      ...input,
      fullname: 'Fixture',
      interests: ['one', 'two', 'three'],
    }),
  ).toMatchObject({ status: S.SIGNED_OUT, verificationEmailSent: false });
  expect(
    await h.adapter.signIn(input, { registrationVerification: true }),
  ).toMatchObject({ status: S.VERIFICATION_REQUIRED });
  expect(h.storage.saveToken).not.toHaveBeenCalled();
  expect((await h.adapter.refreshVerificationStatus()).status).toBe(
    S.AUTHENTICATED,
  );
  expect(h.stored()).toBe('fixture-rotated-a');
  expect(h.fetchImpl.mock.calls[2][0]).toMatch(
    /accounts:lookup\?key=/,
  );
});

test('registration-bound verification cannot switch to another Firebase account', async () => {
  const h = harness({
    fetchImpl: queue(
      response(200, {
        userId: 'a',
        emailVerificationRequired: true,
        verificationEmailSent: true,
      }),
      auth('b'),
    ),
  });
  await h.adapter.register(input);
  expect(
    (await h.adapter.signIn(input, { registrationVerification: true })).status,
  ).toBe(S.RESTORE_UNAVAILABLE);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
  expect(h.fetchImpl).toHaveBeenCalledTimes(2);
});

test('no receipt means no provisional flow or Firebase request', async () => {
  const h = harness();
  expect(
    (await h.adapter.signIn(input, { registrationVerification: true }))
      .accepted,
  ).toBe(false);
  expect(h.fetchImpl).not.toHaveBeenCalled();
});

test('Firebase lookup false or unavailable stays in verification', async () => {
  const h = harness({
    fetchImpl: queue(
      auth(),
      response(403, { code: 'email_verification_required', userId: 'a' }),
      response(200, { users: [{ localId: 'a', emailVerified: false }] }),
      response(503, {}),
    ),
  });
  await h.adapter.signIn(input);
  expect(await h.adapter.refreshVerificationStatus()).toMatchObject({
    status: S.VERIFICATION_REQUIRED,
    reason: 'verification_unresolved',
  });
  expect(await h.adapter.refreshVerificationStatus()).toMatchObject({
    status: S.VERIFICATION_REQUIRED,
    reason: 'verification_status_unavailable',
  });
  expect(h.fetchImpl).toHaveBeenCalledTimes(4);
});

test('a pending account can restore and request Firebase mail without sending an email address', async () => {
  const pending = response(403, { code: 'email_verification_required', userId: 'a' });
  const first = harness({ fetchImpl: queue(auth(), pending) });
  expect((await first.adapter.signIn(input)).status).toBe(S.VERIFICATION_REQUIRED);
  expect(first.stored()).toBe('fixture-refresh-a');
  first.adapter.dispose();
  const restored = harness({
    initial: first.stored(),
    fetchImpl: queue(renewed(), pending, response(400, {}), response(200, { email: input.email })),
  });
  expect((await restored.adapter.restoreSession()).status).toBe(S.VERIFICATION_REQUIRED);
  expect((await restored.adapter.sendVerificationEmail('vi')).reason).toBe('verification_send_failed');
  const work = restored.adapter.sendVerificationEmail('vi');
  expect(restored.adapter.sendVerificationEmail('vi')).toBe(work);
  expect((await work).reason).toBe('verification_email_sent');
  const [url, options] = restored.fetchImpl.mock.calls[3];
  expect(url).toMatch(/accounts:sendOobCode\?key=/);
  expect(JSON.parse(options.body)).toEqual({ requestType: 'VERIFY_EMAIL', idToken: 'fixture-renewed-a' });
  expect(options.headers['X-Firebase-Locale']).toBe('vi');
  expect((await restored.adapter.sendVerificationEmail('en')).reason).toBe('verification_throttled');
  expect(restored.fetchImpl).toHaveBeenCalledTimes(4);
});
test('disposal invalidates pending requests, removes timers/subscriptions and preserves persisted credentials', async () => {
  const h = harness({ fetchImpl: queue(auth(), me()) });
  const listener = jest.fn();
  const unsubscribe = h.adapter.subscribe(listener);
  await h.adapter.signIn(input);
  unsubscribe();
  h.adapter.dispose();
  expect(h.stored()).toBe('fixture-refresh-a');
  expect(h.adapter.getSnapshot().status).toBe(S.SIGNED_OUT);
  expect((await h.adapter.refreshSession()).accepted).toBe(false);
  expect(jest.getTimerCount()).toBe(0);
});

test('renewal of a still-unverified provisional account remains memory-only', async () => {
  const h = harness({
    fetchImpl: queue(
      response(200, {
        userId: 'a',
        emailVerificationRequired: true,
        verificationEmailSent: true,
      }),
      auth(),
      renewed(),
      response(403, { message: 'Unverified or inactive' }),
    ),
  });
  await h.adapter.register(input);
  await h.adapter.signIn(input, { registrationVerification: true });
  expect((await h.adapter.refreshSession()).status).toBe(S.ACCOUNT_INELIGIBLE);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
  expect(h.stored()).toBeNull();
});

test('logout while refresh is pending cannot restore access or rotated storage', async () => {
  const gate = deferred(),
    started = deferred();
  const fetchImpl = queue(auth(), me());
  const h = harness({ fetchImpl });
  await h.adapter.signIn(input);
  fetchImpl.mockImplementationOnce(() => {
    started.resolve();
    return gate.promise;
  });
  const pending = h.adapter.refreshSession();
  await started.promise;
  await h.adapter.signOut();
  gate.resolve(renewed());
  expect((await pending).accepted).toBe(false);
  expect(h.adapter.getSnapshot().status).toBe(S.SIGNED_OUT);
  expect(h.stored()).toBeNull();
  expect(fetchImpl).toHaveBeenCalledTimes(3);
});

test('an older renewal cannot replace a newly signed-in account', async () => {
  const gate = deferred(),
    started = deferred(),
    fetchImpl = queue(auth(), me());
  const h = harness({ fetchImpl });
  await h.adapter.signIn(input);
  fetchImpl
    .mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    })
    .mockResolvedValueOnce(auth('b'))
    .mockResolvedValueOnce(me('b'));
  const refreshing = h.adapter.refreshSession();
  await started.promise;
  expect(
    (await h.adapter.signIn({ ...input, email: 'b@example.invalid' })).status,
  ).toBe(S.AUTHENTICATED);
  const keyB = h.adapter.getNavigationSession().accountKey;
  gate.resolve(renewed('a'));
  expect((await refreshing).accepted).toBe(false);
  expect(h.stored()).toBe('fixture-refresh-b');
  expect(h.adapter.getNavigationSession().accountKey).toBe(keyB);
});

test('logout disposal aborts an active request and releases its request deadline immediately', async () => {
  const started = deferred();
  const h = harness({
    fetchImpl: jest.fn(() => {
      started.resolve();
      return new Promise(() => {});
    }),
  });
  const pending = h.adapter.signIn(input);
  await started.promise;
  h.adapter.dispose();
  expect((await pending).accepted).toBe(false);
  expect(jest.getTimerCount()).toBe(0);
});

test('invalid backend JSON is recoverable and cannot publish authentication', async () => {
  const h = harness({
    fetchImpl: queue(auth(), {
      status: 200,
      text: async () => '<html>unavailable</html>',
    }),
  });
  expect((await h.adapter.signIn(input)).status).toBe(S.RESTORE_UNAVAILABLE);
  expect(h.storage.saveToken).not.toHaveBeenCalled();
});

test('a 503 HTML error page preserves the outage classification and recovery credential', async () => {
  const h = harness({
    initial: 'fixture-stored',
    fetchImpl: queue(renewed(), {
      status: 503,
      text: async () => '<html>error</html>',
    }),
  });
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'service_unavailable',
  });
  expect(h.storage.clearToken).not.toHaveBeenCalled();
  expect(h.stored()).toBe('fixture-rotated-a');
});

test('a post-renewal 401 with unreadable body still rejects access and clears credentials', async () => {
  const h = harness({
    initial: 'fixture-stored',
    fetchImpl: queue(renewed(), {
      status: 401,
      text: async () => {
        throw new Error('private details');
      },
    }),
  });
  expect(await h.adapter.restoreSession()).toMatchObject({
    status: S.SIGNED_OUT,
    reason: 'credentials_rejected',
    cleanupComplete: true,
  });
  expect(h.stored()).toBeNull();
});

test('backend denial after a previously eligible session invalidates only its opaque account scope', async () => {
  const h = harness({
    fetchImpl: queue(auth(), me(), response(403, { message: 'Denied' })),
  });
  await h.adapter.signIn(input);
  const key = h.adapter.getNavigationSession().accountKey;
  expect((await h.adapter.resolveEligibility()).status).toBe(
    S.ACCOUNT_INELIGIBLE,
  );
  expect(h.invalidation).toHaveBeenLastCalledWith({ accountKey: key });
  expect(h.stored()).toBe('fixture-refresh-a');
});

test('failed account-scoped invalidation fails closed until explicit cleanup succeeds', async () => {
  const invalidation = jest.fn();
  const h = harness({
    fetchImpl: queue(auth(), me(), renewed(), me()),
    onAccountInvalidated: invalidation,
  });
  await h.adapter.signIn(input);
  invalidation.mockImplementationOnce(() => {
    throw new Error('private cleanup detail');
  });
  jest.advanceTimersByTime(3600000);
  expect(h.adapter.getSnapshot()).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'cleanup_failed',
  });
  expect((await h.adapter.refreshSession()).accepted).toBe(false);
  expect((await h.adapter.signOut()).cleanupComplete).toBe(true);
});

test('Auth response latency is deducted from the local lifetime instead of extending it', async () => {
  const gate = deferred(),
    started = deferred();
  const fetchImpl = jest
    .fn()
    .mockImplementationOnce(() => {
      started.resolve();
      return gate.promise;
    })
    .mockResolvedValueOnce(me());
  const h = harness({ fetchImpl }),
    pending = h.adapter.signIn(input);
  await started.promise;
  jest.advanceTimersByTime(1000);
  gate.resolve(auth('a', { expiresIn: '2' }));
  expect((await pending).status).toBe(S.AUTHENTICATED);
  jest.advanceTimersByTime(1000);
  expect(h.adapter.getSnapshot().status).toBe(S.RESTORE_UNAVAILABLE);
});

test('App and navigation are unmounted; language storage and legacy JWT helpers are not imported', () => {
  const mobile = path.resolve(__dirname, '../../../..');
  expect(fs.readFileSync(path.join(mobile, 'App.jsx'), 'utf8')).not.toMatch(
    /sessionAdapter|nativeSessionAdapter/,
  );
  for (const name of [
    'sessionAdapter.js',
    'nativeSessionAdapter.js',
    'sessionTransport.js',
  ]) {
    const source = fs.readFileSync(path.resolve(__dirname, '..', name), 'utf8');
    expect(source).not.toMatch(
      /(?:from|require\()['"\s]*@react-native-async-storage|services\/api|services\/firebaseSession|console\./,
    );
  }
});
