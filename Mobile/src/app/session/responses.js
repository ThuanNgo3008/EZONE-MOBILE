import { SESSION_STATES as S } from '../navigation/sessionContract';
const id = value => typeof value === 'string' && !!value.trim();
const registrationFields = ['fullname', 'email', 'majorCode', 'cohort', 'birthYear', 'interests', 'password'];
export const safeRegistrationFields = fields => registrationFields.filter(field => fields?.includes?.(field));
export function registrationErrorFields(response) {
  const errors = response?.body?.errors;
  if (response?.status !== 400 || !errors || typeof errors !== 'object' || Array.isArray(errors)) return [];
  const keys = Object.keys(errors).map(key => key.replace(/^\$\./, '').toLowerCase());
  return registrationFields.filter(field => keys.includes(field.toLowerCase()));
}
const result = (status, reason, extra = {}) =>
  Object.freeze({ status, reason, ...extra });
const unavailable = reason =>
  result(S.RESTORE_UNAVAILABLE, reason, { credentialEffect: 'retain' });
/** Input is a projected REAL /firebase-session/me response in the future adapter.
 * This pure parser does not send/verify HTTP or Firebase tokens. expectedSubject
 * comes from that operation's Firebase sign-in/renewal response, not route params.
 * renewed=true means a renewal really succeeded and this /me check still failed.
 */
export function resolveSessionResponse(
  response,
  expectedSubject,
  { renewed = false } = {},
) {
  const { status, body } = response || {};
  const context = id(expectedSubject) ? { subject: expectedSubject } : {};
  if (status === 200) {
    if (!id(expectedSubject) || body?.success !== true || !id(body.userId))
      return unavailable('invalid_session_response');
    if (body.userId !== expectedSubject)
      return unavailable('principal_mismatch');
    return result(S.AUTHENTICATED, 'eligible', {
      subject: body.userId,
      credentialEffect: 'accept',
    });
  }
  if (status === 401)
    return result(
      renewed ? S.SIGNED_OUT : S.RESTORE_UNAVAILABLE,
      'credentials_rejected',
      {
        ...context,
        credentialEffect: renewed ? 'clear' : 'retain',
        nextAction: renewed ? 'signIn' : 'refreshSession',
      },
    );
  if (status === 403 && body?.code === 'email_verification_required' && id(expectedSubject) && body.userId === expectedSubject)
    return result(S.VERIFICATION_REQUIRED, 'verification_required', { subject: expectedSubject, credentialEffect: 'retain' });
  if (status === 403 && ['outside_demo', 'eiu_required'].includes(body?.code))
    return result(S.ACCOUNT_INELIGIBLE, body.code, { ...context, credentialEffect: 'retain' });
  if (status === 403)
    return result(S.ACCOUNT_INELIGIBLE, body?.code === 'account_banned' ? 'account_banned' : 'access_denied_unspecified', {
      ...context,
      credentialEffect: 'retain',
    });
  if (status === 404 && typeof body?.message === 'string')
    return result(S.ACCOUNT_INELIGIBLE, 'profile_missing', {
      ...context,
      credentialEffect: 'retain',
    });
  if (status === 503 && body?.code === 'firestore_quota')
    return unavailable('firestore_quota');
  if (Number.isInteger(status) && status >= 500 && status <= 599)
    return unavailable('service_unavailable');
  if (status === 429) return unavailable('rate_limited');
  return unavailable('invalid_session_response');
}
/** The current register endpoint returns these actual fields, including on
 * verification-email delivery failure. This is a receipt, not an Auth session.
 */
export function resolveRegistrationResponse(response) {
  const { status, body } = response || {};
  if (
    status === 200 &&
    id(body?.userId) &&
    body.emailVerificationRequired === true &&
    typeof body.verificationEmailSent === 'boolean'
  )
    return Object.freeze({
      subject: body.userId,
      verificationEmailSent: body.verificationEmailSent,
    });
  return null;
}
/** Only current-registration onboarding can use this restricted transition.
 * authResponse is secret-free metadata projected from successful Firebase
 * signInWithPassword (localId). Tokens remain private to the future adapter.
 * Returning-user 403 classification is deliberately NOT inferred here.
 */
export function resolveProvisionalResponse(authResponse, registrationSubject) {
  if (
    authResponse?.status === 200 &&
    id(registrationSubject) &&
    authResponse.body?.localId === registrationSubject
  )
    return result(S.VERIFICATION_REQUIRED, 'verification_required', {
      subject: registrationSubject,
      credentialEffect: 'accept_provisional',
    });
  return unavailable('provisional_identity_unconfirmed');
}
export function resolveVerificationResponse(response, expectedSubject) {
  if (
    response?.status === 200 &&
    response.body?.success === true &&
    id(expectedSubject)
  )
    return result(S.VERIFICATION_REQUIRED, 'eligibility_recheck_required', {
      subject: expectedSubject,
      credentialEffect: 'retain',
      nextAction: 'refreshSession',
    });
  if (response?.status === 401)
    return result(S.RESTORE_UNAVAILABLE, 'credentials_rejected', {
      credentialEffect: 'retain',
      nextAction: 'refreshSession',
    });
  if (response?.status === 400)
    return result(S.RESTORE_UNAVAILABLE, 'verification_unresolved', {
      credentialEffect: 'retain',
    });
  if (response?.status === 403)
    return result(S.ACCOUNT_INELIGIBLE, 'access_denied_unspecified', {
      credentialEffect: 'retain',
    });
  if (response?.status === 404)
    return result(S.RESTORE_UNAVAILABLE, 'verification_endpoint_unavailable', {
      credentialEffect: 'retain',
    });
  return unavailable(
    response?.status >= 500
      ? 'service_unavailable'
      : 'invalid_verification_response',
  );
}
