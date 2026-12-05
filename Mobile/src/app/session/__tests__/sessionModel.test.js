/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import { SESSION_STATES as S } from '../../navigation/sessionContract';
import { sessionBranch, sessionTreeKey } from '../../navigation/integration';
import {
  SESSION_OPERATIONS as O,
  createSessionState,
  startSessionOperation as start,
  settleSessionOperation as settle,
  signOutSession,
  markAccessExpired,
  navigationSession,
  resolveSessionResponse,
  resolveRegistrationResponse,
  resolveProvisionalResponse,
  resolveVerificationResponse,
} from '..';

// Projected, synthetic HTTP metadata only: no JWTs, Firebase users or credentials.
const A = 'offline-account-a',
  B = 'offline-account-b';
const me = (uid = A, extra = {}) => ({
  status: 200,
  body: {
    success: true,
    userId: uid,
    fullname: 'Private fixture',
    email: 'private@example.invalid',
    ...extra,
  },
});
const observed = (uid = A, extra = {}) => ({
  type: 'sessionResponse',
  response: me(uid),
  expectedSubject: uid,
  ...extra,
});
function eligible(uid = A) {
  const op = start(createSessionState(), O.SIGN_IN);
  return settle(op.state, op.ticket, observed(uid)).state;
}
function registration(sent = true) {
  const op = start(createSessionState(), O.REGISTER);
  return settle(op.state, op.ticket, {
    type: 'registrationResponse',
    response: {
      status: 200,
      body: {
        userId: A,
        emailVerificationRequired: true,
        verificationEmailSent: sent,
      },
    },
  });
}

test('an explicit demo registration denial keeps the form on the signed-out branch', () => {
  const op = start(createSessionState(), O.REGISTER);
  const out = settle(op.state, op.ticket, {
    type: 'registrationResponse',
    response: { status: 403, body: { code: 'registration_not_allowed' } },
  });
  expect(out.state.status).toBe(S.SIGNED_OUT);
  expect(out.state.reason).toBe('registration_not_allowed');
  expect(out.state.registration).toBeNull();
});
function provisional() {
  const op = start(registration().state, O.SIGN_IN, {
    registrationVerification: true,
  });
  return settle(op.state, op.ticket, {
    type: 'provisionalResponse',
    response: { status: 200, body: { localId: A } },
  }).state;
}
const originalFetch = global.fetch;
beforeAll(() => {
  global.fetch = jest.fn(() => {
    throw new Error('Network forbidden');
  });
});
afterEach(() => expect(global.fetch).not.toHaveBeenCalled());
afterAll(() => {
  global.fetch = originalFetch;
});

test('startup is immutable and fail-closed using the existing navigation states', () => {
  const state = createSessionState();
  expect(state.status).toBe(S.BOOTSTRAPPING);
  expect(state.subject).toBeNull();
  expect(state.accountKey).toBeNull();
  expect(state.pending).toBeNull();
  expect(Object.isFrozen(state)).toBe(true);
  expect(sessionBranch(navigationSession(state))).toBe(S.BOOTSTRAPPING);
});
test('matching eligible /me success is required, while identity and unrelated payloads stay out of navigation', () => {
  const state = eligible();
  expect(state.status).toBe(S.AUTHENTICATED);
  expect(state.subject).toBe(A);
  expect(sessionBranch(navigationSession(state))).toBe(S.AUTHENTICATED);
  expect(Object.keys(navigationSession(state)).sort()).toEqual([
    'accountKey',
    'status',
  ]);
  expect(JSON.stringify(navigationSession(state))).not.toContain(A);
  expect(JSON.stringify(state)).not.toMatch(/Private fixture|private@example/);
});
test.each([
  undefined,
  {},
  { token: 'local-token' },
  { status: S.AUTHENTICATED, accountKey: 'local' },
  { emailVerified: true, uid: A },
  { params: { status: S.AUTHENTICATED } },
])('raw input %p never grants protected routing', input => {
  expect(navigationSession(input).status).toBe(S.BOOTSTRAPPING);
  expect(() => start(input, O.RESTORE)).toThrow(TypeError);
});
test('persisted formerly authenticated model data cannot rehydrate access', () => {
  const saved = JSON.parse(JSON.stringify(eligible()));
  expect(navigationSession(saved).status).toBe(S.BOOTSTRAPPING);
  expect(() => start(saved, O.RESTORE)).toThrow(TypeError);
});
test.each([
  { status: 200 },
  { status: 200, body: { success: false, userId: A } },
  { status: 200, body: { success: true, userId: '' } },
  { status: 204 },
  { token: 'local' },
  { status: 200, body: { isActive: true, emailVerified: true } },
])('malformed or unrelated success %p fails closed', response => {
  expect(resolveSessionResponse(response, A).status).toBe(
    S.RESTORE_UNAVAILABLE,
  );
});
test('successful response must match the independently expected operation principal', () => {
  expect(resolveSessionResponse(me(), undefined).status).toBe(
    S.RESTORE_UNAVAILABLE,
  );
  expect(resolveSessionResponse(me(B), A).reason).toBe('principal_mismatch');
});
test('no stored credential selects signedOut without an automatic credential deletion', () => {
  const op = start(createSessionState(), O.RESTORE),
    out = settle(op.state, op.ticket, { type: 'noCredentials' });
  expect(out.state.status).toBe(S.SIGNED_OUT);
  expect(out.effects.credential.type).toBe('none');
  expect(out.state.accountKey).toBeNull();
});
test.each([
  'Email is not verified or account is disabled.',
  'Account is inactive, banned or deleted.',
  'Different wording',
])(
  '403 with %s remains unspecified, never inferred as email verification',
  message => {
    const out = resolveSessionResponse({ status: 403, body: { message } }, A);
    expect(out.status).toBe(S.ACCOUNT_INELIGIBLE);
    expect(out.reason).toBe('access_denied_unspecified');
    expect(out.credentialEffect).toBe('retain');
  },
);
test('404 has the missing-profile distinction and retains recoverable credentials', () => {
  const out = resolveSessionResponse(
    { status: 404, body: { message: 'User profile not found.' } },
    A,
  );
  expect(out.status).toBe(S.ACCOUNT_INELIGIBLE);
  expect(out.reason).toBe('profile_missing');
  expect(out.credentialEffect).toBe('retain');
});
test('an initial 401 requests coordinated renewal without asserting revocation or erasing refresh credentials', () => {
  const op = start(eligible(), O.REFRESH),
    out = settle(
      op.state,
      op.ticket,
      observed(A, { response: { status: 401 } }),
    );
  expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(out.state.reason).toBe('credentials_rejected');
  expect(out.effects.credential.type).toBe('retain');
  expect(out.nextAction).toBe(O.REFRESH);
});
test('revoked/disabled/deleted example: 401 after renewal invalidates access without pretending to know the precise cause', () => {
  const old = eligible(),
    op = start(old, O.REFRESH),
    out = settle(
      op.state,
      op.ticket,
      observed(A, { response: { status: 401 }, renewed: true }),
    );
  expect(out.state.status).toBe(S.SIGNED_OUT);
  expect(out.state.reason).toBe('credentials_rejected');
  expect(out.state.generation).toBe(old.generation + 1);
  expect(out.state.subject).toBeNull();
  expect(out.effects.credential).toEqual({
    type: 'clear',
    generation: out.state.generation,
  });
});
test.each([500, 502, 503, 504])(
  'HTTP %s denies access and preserves credentials without leaking server details',
  status => {
    const op = start(eligible(), O.REFRESH),
      out = settle(
        op.state,
        op.ticket,
        observed(A, {
          response: { status, body: { message: 'private-server-secret' } },
        }),
      );
    expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
    expect(out.effects.credential.type).toBe('retain');
    expect(out.state.credentialPolicy).toBe('retain');
    expect(JSON.stringify(out)).not.toContain('private-server-secret');
  },
);
test.each(['network', 'timeout', 'cancelled'])(
  '%s preserves credentials and removes access',
  category => {
    const op = start(eligible(), O.REFRESH),
      out = settle(op.state, op.ticket, {
        type: 'transportFailure',
        category,
        error: new Error('private-secret'),
      });
    expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
    expect(out.effects.credential.type).toBe('retain');
    expect(JSON.stringify(out)).not.toContain('private-secret');
  },
);
test('rate limiting is not misclassified as a ban', () => {
  expect(resolveSessionResponse({ status: 429 }, A)).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'rate_limited',
  });
});
test('verified Firebase facts do not bypass an ineligible backend profile', () => {
  const op = start(createSessionState(), O.SIGN_IN),
    out = settle(op.state, op.ticket, {
      ...observed(A, { response: { status: 403 } }),
      firebaseUser: { emailVerified: true, disabled: false },
      isAuthenticated: true,
    });
  expect(out.state.status).toBe(S.ACCOUNT_INELIGIBLE);
});
test.each([true, false])(
  'registration with delivery=%s creates an onboarding receipt, not a session',
  sent => {
    const out = registration(sent);
    expect(out.state.status).toBe(S.SIGNED_OUT);
    expect(out.state.registration).toEqual({
      subject: A,
      verificationEmailSent: sent,
    });
    expect(out.effects.credential.type).toBe('none');
    expect(out.nextAction).toBe('provisionalSignIn');
    expect(navigationSession(out.state).accountKey).toBeNull();
  },
);
test.each([
  { status: 200, body: { userId: A } },
  {
    status: 400,
    body: {
      userId: A,
      emailVerificationRequired: true,
      verificationEmailSent: true,
    },
  },
  {
    status: 200,
    body: {
      userId: A,
      emailVerificationRequired: false,
      verificationEmailSent: true,
    },
  },
])('registration does not fabricate success for %p', response => {
  expect(resolveRegistrationResponse(response)).toBeNull();
});
test('unverified onboarding requires a current registration receipt and the same successful Firebase principal', () => {
  const state = provisional();
  expect(state.status).toBe(S.VERIFICATION_REQUIRED);
  expect(sessionBranch(navigationSession(state))).toBe(S.VERIFICATION_REQUIRED);
  expect(() =>
    start(createSessionState(), O.SIGN_IN, { registrationVerification: true }),
  ).toThrow();
  expect(
    resolveProvisionalResponse({ status: 200, body: { localId: B } }, A).status,
  ).toBe(S.RESTORE_UNAVAILABLE);
});
test('provisional Auth metadata without a registration receipt cannot create a session', () => {
  const op = start(createSessionState(), O.SIGN_IN),
    out = settle(op.state, op.ticket, {
      type: 'provisionalResponse',
      response: { status: 200, body: { localId: A } },
    });
  expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
});
test('verification-sync success alone is insufficient; renewed /me success is still required', () => {
  const op = start(provisional(), O.VERIFY),
    out = settle(op.state, op.ticket, {
      type: 'verificationResponse',
      response: { status: 200, body: { success: true } },
    });
  expect(out.state.status).toBe(S.VERIFICATION_REQUIRED);
  expect(out.nextAction).toBe(O.REFRESH);
  const refresh = start(out.state, O.REFRESH);
  expect(settle(refresh.state, refresh.ticket, observed()).state.status).toBe(
    S.AUTHENTICATED,
  );
});
test('sync 400 cannot distinguish an unverified user from unavailable account/profile', () => {
  expect(
    resolveVerificationResponse({ status: 400, body: { success: false } }, A),
  ).toMatchObject({
    status: S.RESTORE_UNAVAILABLE,
    reason: 'verification_unresolved',
  });
});
test('repeated verification checks preserve the current account scope', () => {
  let state = provisional();
  const key = state.accountKey;
  for (let i = 0; i < 2; i++) {
    const op = start(state, O.VERIFY);
    state = settle(op.state, op.ticket, {
      type: 'verificationResponse',
      response: { status: 200, body: { success: true } },
    }).state;
    expect(state.accountKey).toBe(key);
  }
});
test('refresh scheduling is single-flight and unrelated operations cannot silently replace it', () => {
  const first = start(eligible(), O.REFRESH),
    second = start(first.state, O.REFRESH);
  expect(second.started).toBe(false);
  expect(second.ticket).toBe(first.ticket);
  expect(second.state).toBe(first.state);
  expect(() => start(first.state, O.VERIFY)).toThrow();
});
test('duplicate refresh completion cannot apply or clear twice', () => {
  const op = start(eligible(), O.REFRESH),
    first = settle(op.state, op.ticket, observed());
  const duplicate = settle(
    first.state,
    op.ticket,
    observed(A, { response: { status: 401 }, renewed: true }),
  );
  expect(duplicate.accepted).toBe(false);
  expect(duplicate.state).toBe(first.state);
  expect(duplicate.effects).toBeNull();
});
test('expiry only removes access; an already pending renewal can recover after /me success', () => {
  const old = eligible(),
    op = start(old, O.REFRESH),
    expired = markAccessExpired(op.state);
  expect(expired.status).toBe(S.RESTORE_UNAVAILABLE);
  const out = settle(expired, op.ticket, observed());
  expect(out.state.status).toBe(S.AUTHENTICATED);
  expect(out.state.accountKey).toBe(old.accountKey);
});
test('logout wins against pending refresh, clears private model scope and blocks background restart', () => {
  const op = start(eligible(), O.REFRESH),
    logout = signOutSession(op.state),
    late = settle(logout.state, op.ticket, observed());
  expect(late.accepted).toBe(false);
  expect(late.effects).toBeNull();
  expect(late.state.status).toBe(S.SIGNED_OUT);
  expect(JSON.stringify(logout.state)).not.toContain(A);
  expect(logout.effects.clearAccountData).toBe(true);
  expect(() => start(logout.state, O.RESTORE)).toThrow();
  expect(() => start(logout.state, O.REFRESH)).toThrow();
});
test('old refresh failure cannot delete or downgrade a newly signed-in account', () => {
  const old = start(eligible(A), O.REFRESH),
    switching = start(old.state, O.SIGN_IN),
    current = settle(switching.state, switching.ticket, observed(B));
  const late = settle(
    current.state,
    old.ticket,
    observed(A, { response: { status: 401 }, renewed: true }),
  );
  expect(late.accepted).toBe(false);
  expect(late.effects).toBeNull();
  expect(late.state.subject).toBe(B);
  expect(late.state.status).toBe(S.AUTHENTICATED);
});
test('account switching immediately removes old identity; unexpected profile/room payloads never enter state', () => {
  const old = eligible(A),
    op = start(old, O.SIGN_IN);
  expect(op.state.status).toBe(S.SIGNED_OUT);
  expect(JSON.stringify(op.state)).not.toContain(A);
  expect(op.effects.clearAccountData).toBe(true);
  expect(op.effects.credential.type).toBe('clear');
  const out = settle(
    op.state,
    op.ticket,
    observed(B, {
      response: me(B, {
        room: { roomId: 'private-room' },
        profile: { email: 'private-profile' },
      }),
    }),
  );
  expect(JSON.stringify(out.state)).not.toMatch(/private-room|private-profile/);
  expect(out.state.accountKey).not.toBe(old.accountKey);
});
test('latest sign-in intent wins when earlier sign-in completes late', () => {
  const first = start(createSessionState(), O.SIGN_IN),
    second = start(first.state, O.SIGN_IN),
    current = settle(second.state, second.ticket, observed(B));
  expect(settle(current.state, first.ticket, observed(A))).toMatchObject({
    accepted: false,
    effects: null,
    state: { subject: B },
  });
});
test('renewal cannot change principal even through tampered ticket metadata', () => {
  const op = start(eligible(A), O.REFRESH),
    out = settle(op.state, { ...op.ticket, expectedSubject: B }, observed(B));
  expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(out.state.reason).toBe('principal_mismatch');
  expect(out.state.subject).toBe(A);
  expect(JSON.stringify(out.state)).not.toContain(B);
});
test('late registration cannot expose the old account after a new sign-in', () => {
  const old = start(createSessionState(), O.REGISTER),
    next = start(old.state, O.SIGN_IN),
    current = settle(next.state, next.ticket, observed(B));
  const out = settle(current.state, old.ticket, {
    type: 'registrationResponse',
    response: {
      status: 200,
      body: {
        userId: A,
        emailVerificationRequired: true,
        verificationEmailSent: true,
      },
    },
  });
  expect(out.accepted).toBe(false);
  expect(JSON.stringify(out.state)).not.toContain(A);
});
test('registration-bound sign-in cannot authorize an unrelated principal', () => {
  const op = start(registration().state, O.SIGN_IN, {
      registrationVerification: true,
    }),
    out = settle(op.state, op.ticket, observed(B));
  expect(out.state.reason).toBe('principal_mismatch');
  expect(out.state.status).not.toBe(S.AUTHENTICATED);
});
test('an artificial authenticated operation outcome is not a recognized response', () => {
  const op = start(createSessionState(), O.RESTORE),
    out = settle(op.state, op.ticket, {
      status: S.AUTHENTICATED,
      subject: A,
      token: 'local',
      eligible: true,
    });
  expect(out.state.status).toBe(S.RESTORE_UNAVAILABLE);
  expect(out.state.reason).toBe('invalid_operation_result');
});
test('refresh preserves navigation identity and language is not a session operation', () => {
  const old = eligible(),
    key = sessionTreeKey(navigationSession(old)),
    op = start(old, O.REFRESH),
    out = settle(op.state, op.ticket, observed());
  expect(sessionTreeKey(navigationSession(out.state))).toBe(key);
  expect(() => start(old, 'setLanguage')).toThrow(TypeError);
});
test('pure contract modules remain independent of the separately composed I/O adapter', () => {
  const dir = path.resolve(__dirname, '..');
  for (const name of [
    'adapterContract.js',
    'responses.js',
    'sessionModel.js',
    'index.js',
  ]) {
    const src = fs.readFileSync(path.join(dir, name), 'utf8');
    expect(src).not.toMatch(
      /from ['"](?:react|react-native|firebase|@react-navigation)|services\/|fetch\(|Keychain\.|AsyncStorage\./,
    );
  }
});

test('pending sign-in/registration does not remount signed-out forms or clear language preference state', () => {
  const read = start(createSessionState(), O.RESTORE),
    signedOut = settle(read.state, read.ticket, {
      type: 'noCredentials',
    }).state;
  const key = sessionTreeKey(navigationSession(signedOut));
  for (const operation of [O.SIGN_IN, O.REGISTER]) {
    const op = start(signedOut, operation);
    expect(op.state.status).toBe(S.SIGNED_OUT);
    expect(sessionTreeKey(navigationSession(op.state))).toBe(key);
    expect(op.state.pending.operation).toBe(operation);
  }
});
test('a definite registration validation rejection remains signed-out and does not claim account creation', () => {
  const op = start(createSessionState(), O.REGISTER),
    out = settle(op.state, op.ticket, {
      type: 'registrationResponse',
      response: { status: 400, body: { error: 'unmapped error' } },
    });
  expect(out.state.status).toBe(S.SIGNED_OUT);
  expect(out.state.reason).toBe('registration_rejected');
  expect(out.state.registration).toBeNull();
  expect(out.effects.credential.type).toBe('none');
});

test('an unexpected empty or HTML 404 is not silently asserted to be a missing profile', () => {
  for (const body of [undefined, '<html>route missing</html>'])
    expect(resolveSessionResponse({ status: 404, body }, A)).toMatchObject({
      status: S.RESTORE_UNAVAILABLE,
      reason: 'invalid_session_response',
    });
});
test('background renewal retains only previously checked access until explicit expiry/failure, without changing the route key', () => {
  const previous = eligible(),
    op = start(previous, O.REFRESH);
  expect(op.state.status).toBe(S.AUTHENTICATED);
  expect(navigationSession(op.state)).toEqual(navigationSession(previous));
  expect(markAccessExpired(op.state).status).toBe(S.RESTORE_UNAVAILABLE);
});

test('Firebase sign-in success alone stays bootstrapping until a separate current /me check succeeds', () => {
  const first = start(createSessionState(), O.SIGN_IN),
    auth = settle(first.state, first.ticket, {
      type: 'authSignInResponse',
      response: {
        status: 200,
        body: { localId: A, emailVerified: true, isActive: true },
      },
    });
  expect(auth.state.status).toBe(S.BOOTSTRAPPING);
  expect(auth.nextAction).toBe(O.ELIGIBILITY);
  expect(auth.effects.credential.type).toBe('retain_candidate');
  const check = start(auth.state, O.ELIGIBILITY),
    out = settle(check.state, check.ticket, observed());
  expect(out.state.status).toBe(S.AUTHENTICATED);
});
test.each([400, 401])(
  'Firebase Auth HTTP %s rejection remains signed-out without inventing a precise provider error',
  status => {
    const op = start(createSessionState(), O.SIGN_IN),
      out = settle(op.state, op.ticket, {
        type: 'authSignInResponse',
        response: {
          status,
          body: { error: { message: 'private provider details' } },
        },
      });
    expect(out.state.status).toBe(S.SIGNED_OUT);
    expect(out.state.reason).toBe('auth_sign_in_rejected');
    expect(out.effects.credential.type).toBe('none');
    expect(JSON.stringify(out)).not.toContain('private provider details');
  },
);
