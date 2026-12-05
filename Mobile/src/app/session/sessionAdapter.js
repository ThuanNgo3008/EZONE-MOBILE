import { SESSION_STATES as S } from '../navigation/sessionContract';
import { SESSION_OPERATIONS as O } from './adapterContract';
import {
  createSessionState,
  startSessionOperation,
  settleSessionOperation,
  signOutSession,
  navigationSession,
  markAccessExpired,
} from './sessionModel';
import { createCredentialManager } from './credentialManager';
import { createPrivateChatPorts } from './privateChatPorts';
import { registrationErrorFields } from './responses';
import { requestFirebasePasswordSignIn } from './firebaseAuthTransport';
import { requestFirebaseSessionMe } from './meTransport';
import {
  requestFirebaseRenewal,
  requestRegistration,
  requestFirebaseVerification,
  requestFirebaseAccountLookup,
} from './sessionTransport';

const nonblank = value => typeof value === 'string' && !!value.trim();
function authCandidate(response, renewed, requestedAt) {
  const b = response?.body;
  if (response?.status !== 200 || response.transportError || !b) return null;
  const subject = renewed ? b.user_id : b.localId;
  const idToken = renewed ? b.id_token : b.idToken;
  const refreshToken = renewed ? b.refresh_token : b.refreshToken;
  const lifetime = renewed ? b.expires_in : b.expiresIn;
  const seconds = Number(lifetime);
  if (
    ![subject, idToken, refreshToken].every(nonblank) ||
    !['string', 'number'].includes(typeof lifetime) ||
    !Number.isSafeInteger(seconds) ||
    seconds <= 0 ||
    seconds > 86400
  )
    return null;
  return {
    subject,
    idToken,
    refreshToken,
    expiresAt: requestedAt + seconds * 1000,
  };
}
const failure = category => ({ type: 'localFailure', category });
function backendStatus(response) {
  // These statuses carry a decision without a JSON body. A malformed error page
  // must not erase an observed 401 or turn a 503 into a guessed account status.
  const bodyIndependent =
    [401, 403, 429].includes(response.status) ||
    (response.status >= 500 && response.status <= 599);
  return bodyIndependent &&
    ['invalid_json', 'body_unreadable'].includes(response.transportError)
    ? { status: response.status, body: null }
    : response;
}
const transportFailure = response => ({
  type: 'transportFailure',
  category:
    response.transportError === 'timeout'
      ? 'timeout'
      : response.transportError === 'aborted'
      ? 'cancelled'
      : response.transportError === 'network_unavailable'
      ? 'network'
      : 'transport_failure',
});

/** Explicit factory only. No request, timer or Keychain read runs on import or creation.
 * storage is the dedicated credential port, never global AsyncStorage.
 * onAccountInvalidated must synchronously invalidate the supplied OLD accountKey.
 */
export function createFirebaseSessionAdapter({
  baseUrl,
  apiKey,
  fetchImpl,
  storage,
  credentialManager,
  onAccountInvalidated = () => {},
  now = Date.now,
  requestTimeoutMs = 15000,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  installPrivateChatPorts,
  sharingTransfer,
  installPrivateMatchingPort,
}) {
  if (
    !nonblank(baseUrl) ||
    !nonblank(apiKey) ||
    typeof fetchImpl !== 'function' ||
    typeof onAccountInvalidated !== 'function' ||
    typeof now !== 'function' ||
    !Number.isFinite(requestTimeoutMs) ||
    requestTimeoutMs <= 0 ||
    requestTimeoutMs > 120000 ||
    (installPrivateChatPorts !== undefined &&
      typeof installPrivateChatPorts !== 'function') ||
    (installPrivateMatchingPort !== undefined &&
      typeof installPrivateMatchingPort !== 'function')
  ) {
    throw new Error('Invalid session adapter configuration');
  }
  const credentials = credentialManager || createCredentialManager(storage);
  let state = createSessionState();
  let candidate = null;
  let running = null;
  let expiryTimer = null;
  let disposed = false;
  let restoreBlocked = false;
  let cleanupProblem = false;
  let verificationFlight;
  let resendAt = 0;
  const listeners = new Set();
  const requests = new Set();
  const current = ctx =>
    !disposed &&
    ctx.generation === state.generation &&
    ctx.storageGeneration === credentials.getGeneration();
  function expireIfNeeded() {
    if (
      candidate &&
      now() >= candidate.expiresAt &&
      state.status === S.AUTHENTICATED
    ) {
      const oldKey = state.accountKey;
      state = markAccessExpired(state);
      if (!invalidateAccount(oldKey)) {
        cleanupProblem = true;
        restoreBlocked = true;
      }
    }
  }
  function getNavigationSession() {
    expireIfNeeded();
    return navigationSession(state);
  }
  function getSnapshot() {
    return Object.freeze({
      ...getNavigationSession(),
      reason: cleanupProblem ? 'cleanup_failed' : state.reason,
      pending: !!state.pending,
      cleanupRequired: cleanupProblem,
    });
  }
  function notify() {
    const value = getSnapshot();
    // Observer failures must not transform an accepted credential operation.
    for (const listener of listeners) {
      try {
        listener(value);
      } catch {
        /* isolated observer */
      }
    }
  }
  function stopTimer() {
    if (expiryTimer !== null) clearTimer(expiryTimer);
    expiryTimer = null;
  }
  function armExpiry() {
    stopTimer();
    if (!candidate || state.status !== S.AUTHENTICATED) return;
    expiryTimer = setTimer(() => {
      expiryTimer = null;
      expireIfNeeded();
      notify();
      // A clock adjustment may have fired the timer before the deadline.
      if (state.status === S.AUTHENTICATED) armExpiry();
    }, Math.max(1, candidate.expiresAt - now()));
    expiryTimer?.unref?.();
  }
  function abortRequests() {
    for (const controller of requests) controller.abort();
    requests.clear();
  }
  function invalidateAccount(accountKey) {
    try {
      const result = onAccountInvalidated(Object.freeze({ accountKey }));
      if (result?.then) {
        Promise.resolve(result).catch(() => {});
        return false; // asynchronous, unscoped cleanup is not this hook's contract
      }
      return true;
    } catch {
      return false;
    }
  }
  const receipt = (accepted = true, extra = {}) =>
    Object.freeze({
      accepted,
      status: getSnapshot().status,
      reason: getSnapshot().reason,
      ...extra,
    });

  async function request(ctx, transport, input, externalSignal) {
    if (!current(ctx)) return { transportError: 'aborted' };
    const controller = new AbortController();
    const externalAbort = () => controller.abort();
    if (externalSignal?.aborted) return { transportError: 'aborted' };
    externalSignal?.addEventListener('abort', externalAbort, { once: true });
    requests.add(controller);
    let timer;
    let onAbort;
    const aborted = new Promise(resolve => {
      onAbort = () => resolve({ transportError: 'aborted' });
      controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    const timeout = new Promise(resolve => {
      timer = setTimer(() => {
        resolve({ transportError: 'timeout' });
        controller.abort();
      }, input?.sharingTransfer === true ? 90000 : requestTimeoutMs);
    });
    try {
      return await Promise.race([
        timeout,
        aborted,
        transport({
          ...input,
          signal: controller.signal,
          fetchImpl: (url, options) =>
            fetchImpl(url, { ...options, signal: controller.signal }),
        }),
      ]);
    } catch {
      return { transportError: 'invalid_request' };
    } finally {
      clearTimer(timer);
      controller.signal.removeEventListener('abort', onAbort);
      requests.delete(controller);
      externalSignal?.removeEventListener('abort', externalAbort);
    }
  }
  function phase(ctx, operation) {
    if (!current(ctx)) return false;
    const begun = startSessionOperation(state, operation);
    state = begun.state;
    ctx.ticket = begun.ticket;
    notify();
    return current(ctx);
  }

  async function finish(
    ctx,
    observation,
    nextCandidate = null,
    persistRenewal = false,
  ) {
    if (!current(ctx)) return receipt(false);
    let result = settleSessionOperation(state, ctx.ticket, observation);
    if (!result.accepted) return receipt(false);
    if (result.effects.credential.type === 'clear') {
      const oldKey = state.accountKey;
      state = result.state; // revoke local access BEFORE awaiting storage
      candidate = null;
      stopTimer();
      restoreBlocked = true;
      ctx.generation = state.generation;
      const clear = credentials.invalidateAndClear();
      ctx.storageGeneration = credentials.getGeneration();
      const invalidated = invalidateAccount(oldKey);
      notify();
      let cleared = false;
      try {
        cleared = await clear;
      } catch {
        /* surfaced below, no raw error */
      }
      if (!current(ctx)) return receipt(false);
      cleanupProblem = !cleared || !invalidated;
      notify();
      return receipt(current(ctx), { cleanupComplete: !cleanupProblem });
    }
    const eligible = result.state.status === S.AUTHENTICATED;
    if (eligible && (!nextCandidate || now() >= nextCandidate.expiresAt)) {
      result = settleSessionOperation(
        state,
        ctx.ticket,
        failure('access_expired'),
      );
    } else if (nextCandidate && (eligible || persistRenewal ||
      (result.state.status === S.VERIFICATION_REQUIRED && !nextCandidate.provisional))) {
      try {
        const saved = await credentials.saveIfCurrent(
          nextCandidate.refreshToken,
          ctx.storageGeneration,
        );
        if (!saved || !current(ctx)) return receipt(false);
      } catch {
        if (!current(ctx)) return receipt(false);
        // A native write may have partially succeeded. Remove it before recovery.
        const clear = credentials.invalidateAndClear();
        ctx.storageGeneration = credentials.getGeneration();
        candidate = null;
        restoreBlocked = true;
        let cleared = false;
        try {
          cleared = await clear;
        } catch {
          /* report normalized cleanup failure */
        }
        if (!current(ctx)) return receipt(false);
        cleanupProblem = !cleared;
        result = settleSessionOperation(
          state,
          ctx.ticket,
          failure(cleared ? 'storage_write_failed' : 'cleanup_failed'),
        );
      }
    }
    if (!current(ctx)) return receipt(false);
    // Logout/account switch can occur while the native write is in progress.
    const oldKey = state.accountKey;
    const losingAccess =
      state.status === S.AUTHENTICATED &&
      result.state.status !== S.AUTHENTICATED;
    state = result.state;
    if (state.status === S.SIGNED_OUT) candidate = null;
    if (losingAccess && !invalidateAccount(oldKey)) {
      cleanupProblem = true;
      restoreBlocked = true;
    }
    if (nextCandidate && !restoreBlocked) {
      candidate = {
        ...nextCandidate,
        provisional: eligible ? false : nextCandidate.provisional,
      };
    }
    expireIfNeeded();
    armExpiry();
    notify();
    return receipt(current(ctx));
  }

  async function check(ctx, nextCandidate, renewed = false) {
    const response = backendStatus(
      await request(ctx, requestFirebaseSessionMe, {
        baseUrl,
        idToken: nextCandidate.idToken,
      }),
    );
    if (!current(ctx)) return receipt(false);
    const outcome = await finish(
      ctx,
      response.transportError
        ? transportFailure(response)
        : {
            type: 'sessionResponse',
            response,
            expectedSubject: nextCandidate.subject,
            renewed,
          },
      nextCandidate,
      renewed && !nextCandidate.provisional,
    );
    if (
      outcome.accepted &&
      current(ctx) &&
      response.status === 401 &&
      !response.transportError &&
      !renewed
    ) {
      if (!phase(ctx, O.REFRESH)) return receipt(false);
      return renew(ctx, nextCandidate.refreshToken, nextCandidate.subject);
    }
    return outcome;
  }
  async function renew(ctx, refreshToken, expectedSubject = null) {
    const requestedAt = now();
    const response = await request(ctx, requestFirebaseRenewal, {
      apiKey,
      refreshToken,
    });
    if (!current(ctx)) return receipt(false);
    const nextCandidate = authCandidate(response, true, requestedAt);
    if (!nextCandidate) {
      if (response.transportError)
        return finish(ctx, transportFailure(response));
      const code = response.body?.error?.message;
      if (
        [400, 401].includes(response.status) &&
        [
          'TOKEN_EXPIRED',
          'INVALID_REFRESH_TOKEN',
          'USER_DISABLED',
          'USER_NOT_FOUND',
        ].includes(code)
      ) {
        return finish(ctx, {
          type: 'renewalRejected',
          status: response.status,
          code,
        });
      }
      // Provider configuration/malformed requests are not evidence of revocation.
      if (response.status >= 500 || response.status === 429)
        return finish(ctx, {
          type: 'sessionResponse',
          response,
          expectedSubject,
        });
      return finish(ctx, failure('invalid_auth_response'));
    }
    if (expectedSubject && nextCandidate.subject !== expectedSubject)
      return finish(ctx, failure('principal_mismatch'));
    nextCandidate.provisional = candidate?.provisional === true;
    return check(ctx, nextCandidate, true);
  }

  function coordinate(operation, work, options) {
    if (disposed)
      return Promise.resolve(receipt(false, { reason: 'disposed' }));
    const identity = [O.SIGN_IN, O.REGISTER].includes(operation);
    if (!identity && running && current(running)) {
      if (running.operation === operation) return running.promise;
      return Promise.resolve(receipt(false, { reason: 'operation_pending' }));
    }
    if (!identity && restoreBlocked)
      return Promise.resolve(
        receipt(false, {
          reason: cleanupProblem ? 'cleanup_failed' : 'sign_in_required',
        }),
      );
    let begun;
    try {
      begun = startSessionOperation(state, operation, options);
    } catch {
      return Promise.resolve(receipt(false, { reason: 'session_unavailable' }));
    }
    const oldKey = state.accountKey;
    state = begun.state;
    let clearing = Promise.resolve(true);
    let invalidated = true;
    if (identity) {
      abortRequests();
      stopTimer();
      verificationFlight = null;
      resendAt = 0;
      candidate = null;
      restoreBlocked = true;
      clearing = credentials.invalidateAndClear();
      invalidated = invalidateAccount(oldKey);
    }
    const ctx = {
      operation,
      generation: state.generation,
      storageGeneration: credentials.getGeneration(),
      ticket: begun.ticket,
    };
    // Install the promise before observers can issue another same-flight request.
    ctx.promise = Promise.resolve()
      .then(async () => {
        let cleared = false;
        try {
          cleared = await clearing;
        } catch {
          /* normalized below */
        }
        if (!current(ctx)) return receipt(false);
        if (identity) {
          cleanupProblem = !cleared || !invalidated;
          if (cleanupProblem) return finish(ctx, failure('cleanup_failed'));
          restoreBlocked = false;
        }
        try {
          return await work(ctx);
        } catch {
          return current(ctx)
            ? finish(ctx, failure('session_unavailable'))
            : receipt(false);
        }
      })
      .finally(() => {
        if (running === ctx) running = null;
      });
    running = ctx;
    notify();
    return ctx.promise;
  }

  function signIn(input, options) {
    return coordinate(
      O.SIGN_IN,
      async ctx => {
        const requestedAt = now();
        const response = await request(ctx, requestFirebasePasswordSignIn, {
          apiKey,
          email: input?.email,
          password: input?.password,
        });
        if (!current(ctx)) return receipt(false);
        const nextCandidate = authCandidate(response, false, requestedAt);
        if (response.status === 200 && !nextCandidate)
          return finish(ctx, failure('invalid_auth_response'));
        const result = await finish(
          ctx,
          response.transportError
            ? transportFailure(response)
            : {
                type: 'authSignInResponse',
                response: {
                  status: response.status,
                  body: { localId: nextCandidate?.subject },
                },
              },
        );
        if (!result.accepted || !current(ctx) || !nextCandidate) return result;
        if (state.status === S.VERIFICATION_REQUIRED) {
          // Restricted credentials stay memory-only. They are never restored as eligible.
          candidate = { ...nextCandidate, provisional: true };
          return result;
        }
        if (state.status !== S.BOOTSTRAPPING || !phase(ctx, O.ELIGIBILITY))
          return result;
        candidate = nextCandidate;
        return check(ctx, nextCandidate);
      },
      options,
    );
  }
  function restoreSession() {
    return coordinate(O.RESTORE, async ctx => {
      let token;
      try {
        token = await credentials.readIfCurrent(ctx.storageGeneration);
      } catch {
        return finish(ctx, failure('storage_read_failed'));
      }
      if (!current(ctx)) return receipt(false);
      if (!token) return finish(ctx, { type: 'noCredentials' });
      return renew(ctx, token, state.subject || candidate?.subject);
    });
  }
  function refreshSession() {
    if (!candidate || !state.subject) return restoreSession();
    return coordinate(O.REFRESH, ctx =>
      renew(ctx, candidate.refreshToken, candidate.subject),
    );
  }
  function resolveEligibility() {
    if (!candidate || now() >= candidate.expiresAt) return refreshSession();
    return coordinate(O.ELIGIBILITY, ctx => check(ctx, candidate));
  }
  function register(input) {
    return coordinate(O.REGISTER, async ctx => {
      const response = await request(ctx, requestRegistration, {
        baseUrl,
        input,
      });
      const out = await finish(
        ctx,
        response.transportError
          ? transportFailure(response)
          : { type: 'registrationResponse', response },
      );
      const fields = out.reason === 'registration_rejected' ? registrationErrorFields(response) : [];
      return out.accepted && state.registration
        ? receipt(true, {
            verificationEmailSent: state.registration.verificationEmailSent,
          })
        : fields.length ? receipt(false, { registrationFields: fields }) : out;
    });
  }
  function refreshVerificationStatus() {
    if (!candidate || state.status !== S.VERIFICATION_REQUIRED)
      return Promise.resolve(receipt(false, { reason: 'session_unavailable' }));
    return coordinate(O.VERIFY, async ctx => {
      const { idToken, subject, refreshToken, expiresAt } = candidate;
      const renewForEligibility = async () => {
        const outcome = await finish(ctx, { type: 'verificationPending', recheck: true });
        if (!outcome.accepted || !phase(ctx, O.REFRESH)) return receipt(false);
        return renew(ctx, refreshToken, subject);
      };
      if (now() >= expiresAt) {
        return renewForEligibility();
      }
      const response = await request(ctx, requestFirebaseAccountLookup, { apiKey, idToken });
      if (!current(ctx)) return receipt(false);
      const user = response.body?.users?.[0];
      const expired = ['INVALID_ID_TOKEN', 'TOKEN_EXPIRED'].includes(response.body?.error?.message);
      const valid = response.status === 200 && Array.isArray(response.body?.users) &&
        response.body.users.length === 1 &&
        user?.localId === subject && typeof user.emailVerified === 'boolean' && user.disabled !== true;
      if (expired || (valid && user.emailVerified)) {
        return renewForEligibility();
      }
      return finish(ctx, { type: 'verificationPending', unavailable: !valid });
    });
  }
  function sendVerificationEmail(language) {
    if (disposed || restoreBlocked || !candidate || state.status !== S.VERIFICATION_REQUIRED)
      return Promise.resolve(receipt(false, { reason: 'session_unavailable' }));
    if (verificationFlight) return verificationFlight;
    if (resendAt > now()) return Promise.resolve(receipt(false, {
      reason: 'verification_throttled', retryAt: resendAt,
    }));
    const ctx = { generation: state.generation, storageGeneration: credentials.getGeneration() };
    const flight = Promise.resolve().then(async () => {
      if (!current(ctx)) return receipt(false);
      if (now() >= candidate.expiresAt) await refreshSession();
      if (!current(ctx) || !candidate || state.status !== S.VERIFICATION_REQUIRED)
        return receipt(false);
      const response = await request(ctx, requestFirebaseVerification, {
        apiKey, idToken: candidate.idToken, language,
      });
      if (!current(ctx) || state.status !== S.VERIFICATION_REQUIRED) return receipt(false);
      const sent = response.status === 200 && nonblank(response.body?.email);
      const limited = response.status === 429 ||
        /^TOO_MANY_ATTEMPTS_TRY_LATER\b/.test(response.body?.error?.message || '');
      if (sent || limited || response.transportError || response.status >= 500)
        resendAt = now() + 60_000;
      return receipt(sent, {
        reason: sent ? 'verification_email_sent' :
          limited ? 'verification_throttled' : 'verification_send_failed',
        retryAt: resendAt,
      });
    }).finally(() => {
      if (verificationFlight === flight) verificationFlight = null;
    });
    verificationFlight = flight;
    return flight;
  }
  async function signOut() {
    if (disposed) return receipt(false, { reason: 'disposed' });
    const oldKey = state.accountKey;
    state = signOutSession(state).state;
    candidate = null;
    verificationFlight = null;
    resendAt = 0;
    restoreBlocked = true;
    stopTimer();
    abortRequests();
    const clearing = credentials.invalidateAndClear();
    const ctx = {
      generation: state.generation,
      storageGeneration: credentials.getGeneration(),
    };
    const invalidated = invalidateAccount(oldKey);
    notify();
    let cleared = false;
    try {
      cleared = await clearing;
    } catch {
      /* never leak native errors */
    }
    if (!current(ctx)) return receipt(false);
    cleanupProblem = !cleared || !invalidated;
    notify();
    return receipt(current(ctx), { cleanupComplete: !cleanupProblem });
  }
  function dispose() {
    if (disposed) return;
    const oldKey = state.accountKey;
    state = signOutSession(state).state;
    disposed = true;
    candidate = null;
    credentials.invalidate();
    stopTimer();
    abortRequests();
    invalidateAccount(oldKey);
    listeners.clear();
    // Disposal preserves persisted credentials; explicit signOut deletes them.
  }
  async function accountSupport(reason) {
    if (disposed || state.status !== S.ACCOUNT_INELIGIBLE || state.reason !== 'account_banned' || !candidate || cleanupProblem || restoreBlocked)
      return receipt(false);
    const ctx={generation:state.generation,storageGeneration:credentials.getGeneration()};
    if(candidate.expiresAt-now()<=30000){await refreshSession();if(!current(ctx)||state.reason!=='account_banned')return receipt(false);}
    const post=typeof reason==='string';
    if(post&&(!reason.trim()||reason.length>1000))return receipt(false);
    const value=await request(ctx,async({fetchImpl:network})=>{
      const response=await network(baseUrl.replace(/\/+$/,'')+'/firebase-moderation/'+(post?'account-appeals':'status'),{
        method:post?'POST':'GET',headers:{Authorization:'Bearer '+candidate.idToken,...(post?{'Content-Type':'application/json'}:{})},
        ...(post?{body:JSON.stringify({reason:reason.trim()})}:{})});
      return {status:response.status,body:JSON.parse(await response.text())};
    },{});
    if(!current(ctx)||state.reason!=='account_banned')return receipt(false);
    if(value.status!==200)return receipt(false);
    const status=post?value.body?.status:value.body?.accountAppealStatus;
    return Object.freeze({...receipt(true),...(['Pending','Approved','Denied'].includes(status)?{accountAppealStatus:status}:{})});
  }
  if (installPrivateChatPorts || installPrivateMatchingPort) {
    const capture = () =>
      !disposed &&
      !restoreBlocked &&
      !cleanupProblem &&
      state.status === S.AUTHENTICATED &&
      candidate &&
      !candidate.provisional
        ? {
            generation: state.generation,
            storageGeneration: credentials.getGeneration(),
            accountKey: state.accountKey,
            subject: candidate.subject,
          }
        : null;
    const valid = lease =>
      !!lease &&
      current(lease) &&
      !restoreBlocked &&
      !cleanupProblem &&
      state.status === S.AUTHENTICATED &&
      state.accountKey === lease.accountKey &&
      candidate?.subject === lease.subject;
    const privatePorts = createPrivateChatPorts({
      sharingTransfer,
      onAccountBanned(lease) { if(valid(lease)) Promise.resolve().then(()=>{if(valid(lease))return refreshSession();}).catch(()=>{}); },
      capture,
      current: valid,
      request,
      baseUrl,
      async token(lease, force, rejectedToken) {
        if (!valid(lease)) throw new Error('Session unavailable');
        if (
          (force && candidate.idToken === rejectedToken) ||
          candidate.expiresAt - now() <= 30000
        ) {
          const outcome = await refreshSession();
          if (!outcome.accepted || !valid(lease))
            throw new Error('Session unavailable');
        }
        if (!valid(lease) || now() >= candidate.expiresAt)
          throw new Error('Session unavailable');
        return candidate.idToken;
      },
    });
    installPrivateChatPorts?.(privatePorts);
    installPrivateMatchingPort?.(privatePorts.authorizedMatchingRequest);
  }
  return Object.freeze({
    signIn,
    submitAccountAppeal: reason => accountSupport(reason),
    getAccountSupportStatus: () => accountSupport(),
    register,
    restoreSession,
    refreshSession,
    refreshVerificationStatus,
    sendVerificationEmail,
    resolveEligibility,
    signOut,
    getNavigationSession,
    getSnapshot,
    dispose,
    subscribe(listener) {
      if (disposed || typeof listener !== 'function')
        throw new Error('Invalid session subscription');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  });
}
