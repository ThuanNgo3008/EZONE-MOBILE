/** Future session adapter vocabulary, NOT a SessionProvider or access gate.
 * No service result is classified by this module. In particular a token, local
 * sign-in result, navigation parameter or animation cannot select authenticated.
 */
export const SESSION_STATES = Object.freeze({
  BOOTSTRAPPING: 'bootstrapping',
  SIGNED_OUT: 'signedOut',
  VERIFICATION_REQUIRED: 'verificationRequired',
  AUTHENTICATED: 'authenticated',
  RESTORE_UNAVAILABLE: 'restoreUnavailable',
  ACCOUNT_INELIGIBLE: 'accountIneligible',
});
/** @typedef {'bootstrapping'|'signedOut'|'verificationRequired'|'authenticated'|'restoreUnavailable'|'accountIneligible'} SessionStatus
 * A future session owner must establish status using Firebase AND backend profile
 * eligibility, retain credentials for inconclusive outages, and expose reason
 * categories without putting credentials or private data into route params.
 * Chat-only restrictions remain within authenticated; full bans are ineligible.
 * Restriction policy and appeal decisions are future backend work, not inferred
 * here from a generic 403. No reducer, auth mock or fabricated provider is supplied.
 */
