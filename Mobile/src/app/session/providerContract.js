import { SESSION_STATES as S } from '../navigation/sessionContract';
import { sessionBranch } from '../navigation/integration';
import { safeRegistrationFields } from './responses';

// Deliberately whitelist adapter categories, never raw exception/server messages.
const REASONS = new Set([
  'network',
  'timeout',
  'cancelled',
  'transport_failure',
  'service_unavailable',
  'firestore_quota',
  'rate_limited',
  'invalid_session_response',
  'principal_mismatch',
  'credentials_rejected',
  'access_denied_unspecified',
  'account_banned',
  'profile_missing',
  'outside_demo',
  'eiu_required',
  'registration_requires_verification',
  'registration_rejected',
  'registration_unconfirmed',
  'auth_sign_in_rejected',
  'eligibility_check_required',
  'invalid_auth_response',
  'provisional_identity_unconfirmed',
  'verification_required',
  'eligibility_recheck_required',
  'verification_unresolved',
  'verification_status_unavailable',
  'verification_email_sent',
  'verification_throttled',
  'verification_send_failed',
  'verification_endpoint_unavailable',
  'invalid_verification_response',
  'no_credentials',
  'signed_out',
  'access_expired',
  'cleanup_failed',
  'storage_read_failed',
  'storage_write_failed',
  'session_unavailable',
  'invalid_operation_result',
  'operation_pending',
  'sign_in_required',
  'disposed',
  'provider_unmounted',
  'provider_initializing',
  'adapter_unavailable',
  'adapter_failure',
  'eligible',
]);
const INFORMATIONAL = new Set([
  'eligible',
  'signed_out',
  'no_credentials',
  'registration_requires_verification',
  'verification_required',
  'eligibility_check_required',
  'eligibility_recheck_required',
]);
const RECOVERABLE = new Set([
  'network',
  'timeout',
  'cancelled',
  'transport_failure',
  'service_unavailable',
  'firestore_quota',
  'rate_limited',
  'access_expired',
  'storage_read_failed',
  'verification_unresolved',
  'invalid_session_response',
  'credentials_rejected',
]);
export function safeReason(value) {
  return value == null ? null : REASONS.has(value) ? value : 'adapter_failure';
}
export function safeSnapshot(raw) {
  const source = raw || {};
  const status = sessionBranch(source);
  return Object.freeze({
    session: Object.freeze({
      status,
      accountKey:
        typeof source.accountKey === 'string' && source.accountKey.trim()
          ? source.accountKey
          : null,
    }),
    reason: safeReason(source.reason),
    pending: source.pending === true,
    cleanupRequired: source.cleanupRequired === true,
  });
}
export function safeReceipt(raw) {
  const valid =
    raw &&
    typeof raw.accepted === 'boolean' &&
    Object.values(S).includes(raw.status);
  if (!valid) return null;
  return Object.freeze({
    accepted: raw.accepted,
    ...(['Pending','Approved','Denied'].includes(raw.accountAppealStatus) ? { accountAppealStatus: raw.accountAppealStatus } : {}),
    status: raw.status,
    reason: safeReason(raw.reason),
    ...(Array.isArray(raw.registrationFields) ? {
      registrationFields: Object.freeze(safeRegistrationFields(raw.registrationFields)),
    } : {}),
    ...(Number.isFinite(raw.retryAt) && raw.retryAt > 0 ? { retryAt: raw.retryAt } : {}),
    ...(typeof raw.cleanupComplete === 'boolean'
      ? { cleanupComplete: raw.cleanupComplete }
      : {}),
    ...(typeof raw.verificationEmailSent === 'boolean'
      ? { verificationEmailSent: raw.verificationEmailSent }
      : {}),
  });
}
export const unavailableReceipt = reason =>
  Object.freeze({ accepted: false, status: S.SIGNED_OUT, reason });
export function sessionError(snapshot) {
  if (!snapshot.reason || INFORMATIONAL.has(snapshot.reason)) return null;
  return Object.freeze({
    category: snapshot.reason,
    recoverable:
      snapshot.session.status === S.RESTORE_UNAVAILABLE &&
      !snapshot.cleanupRequired &&
      RECOVERABLE.has(snapshot.reason),
  });
}
