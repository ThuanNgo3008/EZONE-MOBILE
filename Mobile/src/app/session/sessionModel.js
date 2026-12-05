import { SESSION_STATES as S } from '../navigation/sessionContract';
import { SESSION_OPERATIONS as O } from './adapterContract';
import {
  resolveSessionResponse,
  resolveRegistrationResponse,
  resolveProvisionalResponse,
  resolveVerificationResponse,
} from './responses';
// In-memory type fence, NOT cryptographic trust. JSON snapshots cannot restore
// authenticated state. Every process starts with createSessionState and real checks.
const MODEL = Symbol('EZoneSessionModel');
const seal = fields => Object.freeze({ ...fields, [MODEL]: true });
const assertModel = state => {
  if (state?.[MODEL] !== true)
    throw new TypeError(
      'Use a fresh session model, not persisted or route state',
    );
};
const id = value => typeof value === 'string' && !!value.trim();
const key = generation => 'session-scope-' + generation;
export function createSessionState() {
  return seal({
    status: S.BOOTSTRAPPING,
    generation: 0,
    sequence: 0,
    pending: null,
    subject: null,
    accountKey: null,
    reason: null,
    registration: null,
    credentialPolicy: 'unknown',
  });
}
const identityOperation = operation =>
  [O.SIGN_IN, O.REGISTER].includes(operation);
/** Pure scheduling metadata only. started=false tells the future owner to join
 * its existing promise, not perform a second renewal. No Promise or I/O lives here.
 */
export function startSessionOperation(
  state,
  operation,
  { registrationVerification = false } = {},
) {
  assertModel(state);
  if (!Object.values(O).includes(operation))
    throw new TypeError('Unknown session operation');
  if (
    registrationVerification &&
    (operation !== O.SIGN_IN || !state.registration)
  )
    throw new TypeError('A current registration receipt is required');
  if (!identityOperation(operation) && state.pending) {
    if (state.pending.operation === operation)
      return Object.freeze({
        state,
        ticket: state.pending,
        started: false,
        effects: null,
      });
    throw new Error('Another session operation must settle first');
  }
  if (
    [O.REFRESH, O.VERIFY, O.ELIGIBILITY].includes(operation) &&
    (!id(state.subject) ||
      state.credentialPolicy === 'discard' ||
      ([O.VERIFY, O.ELIGIBILITY].includes(operation) &&
        state.credentialPolicy !== 'retain'))
  )
    throw new Error('A current account context is required');
  if (operation === O.RESTORE && state.credentialPolicy === 'discard')
    throw new Error('Explicit sign-in is required after sign-out');
  const switching = identityOperation(operation),
    generation = state.generation + (switching ? 1 : 0);
  const ticket = Object.freeze({
    id: state.sequence + 1,
    generation,
    operation,
    expectedSubject: switching ? null : state.subject,
    verificationSubject: registrationVerification
      ? state.registration.subject
      : null,
  });
  const next = seal({
    ...state,
    generation,
    sequence: ticket.id,
    pending: ticket,
    ...(switching
      ? {
          status: S.SIGNED_OUT,
          subject: null,
          accountKey: null,
          reason: null,
          registration: null,
          credentialPolicy: 'none',
        }
      : {}),
  });
  return Object.freeze({
    state: next,
    ticket,
    started: true,
    effects: switching ? effects(next, 'clear') : null,
  });
}
function current(state, ticket) {
  return (
    !!ticket &&
    !!state.pending &&
    ticket.generation === state.generation &&
    ticket.id === state.pending.id &&
    ticket.operation === state.pending.operation
  );
}
function effects(state, type) {
  return Object.freeze({
    credential: Object.freeze({ type, generation: state.generation }),
    clearAccountData: state.status !== S.AUTHENTICATED,
  });
}
/** Results contain only decision metadata. The future owner executes credential
 * effects in one serialized, generation-checked queue; this module never does.
 */
export function settleSessionOperation(state, ticket, observation) {
  assertModel(state);
  if (!current(state, ticket))
    return Object.freeze({
      state,
      accepted: false,
      effects: null,
      nextAction: null,
    });
  const activeTicket = state.pending;
  let decision;
  if (observation?.type === 'localFailure') {
    decision = {
      status: S.RESTORE_UNAVAILABLE,
      reason: [
        'storage_read_failed',
        'storage_write_failed',
        'cleanup_failed',
        'invalid_auth_response',
        'access_expired',
        'principal_mismatch',
        'session_unavailable',
      ].includes(observation.category)
        ? observation.category
        : 'session_unavailable',
      credentialEffect: 'retain',
    };
  } else if (
    [O.RESTORE, O.REFRESH, O.ELIGIBILITY].includes(activeTicket.operation) &&
    observation?.type === 'renewalRejected' &&
    [400, 401].includes(observation.status) &&
    [
      'TOKEN_EXPIRED',
      'INVALID_REFRESH_TOKEN',
      'USER_DISABLED',
      'USER_NOT_FOUND',
    ].includes(observation.code)
  ) {
    decision = {
      status: S.SIGNED_OUT,
      reason: 'credentials_rejected',
      credentialEffect: 'clear',
    };
  } else if (observation?.type === 'transportFailure') {
    const reason = ['network', 'timeout', 'cancelled'].includes(
      observation.category,
    )
      ? observation.category
      : 'transport_failure';
    decision = {
      status: S.RESTORE_UNAVAILABLE,
      reason,
      credentialEffect: 'retain',
    };
  } else if (
    activeTicket.operation === O.REGISTER &&
    observation?.type === 'registrationResponse'
  ) {
    const receipt = resolveRegistrationResponse(observation.response);
    if (receipt) {
      const next = seal({
        ...state,
        status: S.SIGNED_OUT,
        pending: null,
        subject: null,
        accountKey: null,
        reason: 'registration_requires_verification',
        registration: receipt,
        credentialPolicy: 'none',
      });
      return Object.freeze({
        state: next,
        accepted: true,
        effects: effects(next, 'none'),
        nextAction: 'provisionalSignIn',
      });
    }
      const duplicate = observation.response?.status === 409 &&
        observation.response.body?.code === 'email_already_registered';
      const notAllowed = observation.response?.status === 403 &&
        observation.response.body?.code === 'registration_not_allowed';
      const rejected = duplicate || notAllowed || observation.response?.status === 400 ||
        observation.response?.status === 429;
      decision = {
        status: rejected ? S.SIGNED_OUT : S.RESTORE_UNAVAILABLE,
        reason: duplicate ? 'email_already_registered'
          : notAllowed ? 'registration_not_allowed'
          : rejected ? 'registration_rejected' : 'registration_unconfirmed',
        credentialEffect: rejected ? 'none' : 'retain',
      };
  } else if (
    activeTicket.operation === O.SIGN_IN &&
    observation?.type === 'authSignInResponse'
  ) {
    const response = observation.response;
    if ([400, 401].includes(response?.status))
      decision = {
        status: S.SIGNED_OUT,
        reason: 'auth_sign_in_rejected',
        credentialEffect: 'none',
      };
    else if (response?.status === 200 && id(response.body?.localId))
      decision = activeTicket.verificationSubject
        ? resolveProvisionalResponse(response, activeTicket.verificationSubject)
        : {
            status: S.BOOTSTRAPPING,
            reason: 'eligibility_check_required',
            subject: response.body.localId,
            credentialEffect: 'retain_candidate',
            nextAction: O.ELIGIBILITY,
          };
    else
      decision = {
        status: S.RESTORE_UNAVAILABLE,
        reason:
          response?.status >= 500
            ? 'service_unavailable'
            : 'invalid_auth_response',
        credentialEffect: 'retain',
      };
  } else if (
    activeTicket.operation === O.SIGN_IN &&
    activeTicket.verificationSubject &&
    observation?.type === 'provisionalResponse'
  ) {
    decision = resolveProvisionalResponse(
      observation.response,
      activeTicket.verificationSubject,
    );
  } else if (
    activeTicket.operation === O.VERIFY &&
    observation?.type === 'verificationPending' &&
    state.status === S.VERIFICATION_REQUIRED
  ) {
    decision = {
      status: S.VERIFICATION_REQUIRED,
      reason: observation.recheck ? 'eligibility_recheck_required'
        : observation.unavailable ? 'verification_status_unavailable' : 'verification_unresolved',
      credentialEffect: 'retain',
    };
  } else if (
    activeTicket.operation === O.VERIFY &&
    observation?.type === 'verificationResponse'
  ) {
    decision = resolveVerificationResponse(
      observation.response,
      activeTicket.expectedSubject,
    );
  } else if (
    [O.RESTORE, O.SIGN_IN, O.REFRESH, O.ELIGIBILITY].includes(
      activeTicket.operation,
    ) &&
    observation?.type === 'sessionResponse'
  ) {
    const expectedScope =
      activeTicket.expectedSubject || activeTicket.verificationSubject;
    const expected = expectedScope || observation.expectedSubject;
    // An established account's renewal cannot replace it with another principal.
    decision =
      expectedScope && observation.expectedSubject !== expectedScope
        ? {
            status: S.RESTORE_UNAVAILABLE,
            reason: 'principal_mismatch',
            credentialEffect: 'retain',
          }
        : resolveSessionResponse(observation.response, expected, {
            renewed: observation.renewed === true,
          });
  } else if (
    [O.RESTORE, O.REFRESH].includes(activeTicket.operation) &&
    observation?.type === 'noCredentials'
  ) {
    decision = {
      status: S.SIGNED_OUT,
      reason: 'no_credentials',
      credentialEffect: 'none',
    };
  } else {
    decision = {
      status: S.RESTORE_UNAVAILABLE,
      reason: 'invalid_operation_result',
      credentialEffect: 'retain',
    };
  }
  const clearing = decision.credentialEffect === 'clear',
    signedOut = decision.status === S.SIGNED_OUT;
  const next = seal({
    ...state,
    status: decision.status,
    generation: state.generation + (clearing ? 1 : 0),
    pending: null,
    subject: signedOut ? null : decision.subject || state.subject,
    accountKey: [S.AUTHENTICATED, S.VERIFICATION_REQUIRED].includes(
      decision.status,
    )
      ? state.accountKey || key(state.generation)
      : signedOut
      ? null
      : state.accountKey,
    reason: decision.reason,
    registration: null,
    credentialPolicy: clearing
      ? 'discard'
      : decision.credentialEffect === 'none'
      ? 'none'
      : ['accept', 'accept_provisional', 'retain_candidate'].includes(
          decision.credentialEffect,
        )
      ? 'retain'
      : state.credentialPolicy,
  });
  return Object.freeze({
    state: next,
    accepted: true,
    effects: effects(next, decision.credentialEffect),
    nextAction: decision.nextAction || null,
  });
}
/** Immediately revokes local access and invalidates outstanding work. The
 * credential clear below is an instruction, never a Keychain call.
 */
export function signOutSession(state) {
  assertModel(state);
  const next = seal({
    ...createSessionState(),
    generation: state.generation + 1,
    sequence: state.sequence,
    status: S.SIGNED_OUT,
    reason: 'signed_out',
    credentialPolicy: 'discard',
  });
  return Object.freeze({ state: next, effects: effects(next, 'clear') });
}
/** A trusted token-expiry scheduler can only REMOVE access, never grant it. */
export function markAccessExpired(state) {
  assertModel(state);
  return state.status === S.AUTHENTICATED
    ? seal({
        ...state,
        status: S.RESTORE_UNAVAILABLE,
        reason: 'access_expired',
      })
    : state;
}
/** The only public navigation projection. No subject, registration receipt,
 * messages, profiles, tokens, pending tickets or HTTP error data escape.
 */
export function navigationSession(state) {
  if (state?.[MODEL] !== true)
    return Object.freeze({ status: S.BOOTSTRAPPING, accountKey: null });
  return Object.freeze({ status: state.status, accountKey: state.accountKey });
}
