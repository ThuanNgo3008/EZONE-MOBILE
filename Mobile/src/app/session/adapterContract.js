/** Local operation names shared by the pure model and the unmounted adapter. */
export const SESSION_OPERATIONS = Object.freeze({
  RESTORE: 'restoreSession',
  SIGN_IN: 'signIn',
  REGISTER: 'register',
  REFRESH: 'refreshSession',
  VERIFY: 'refreshVerificationStatus',
  ELIGIBILITY: 'resolveEligibility',
});
/**
 * @typedef {Object} SessionReceipt
 * @property {boolean} accepted False for obsolete operation completions.
 * @property {string} status One of existing SESSION_STATES.
 * @property {string|null} reason Local normalized category, not raw server text.
 * @property {boolean=} verificationEmailSent Legacy registration field. Delivery is confirmed separately.
 * @property {number=} retryAt Local earliest resend time in milliseconds.
 * @property {boolean=} cleanupComplete Local sign-out storage cleanup outcome.
 *
 * @typedef {Object} FirebaseSessionAdapter
 * @property {function(): Promise<SessionReceipt>} restoreSession Read the dedicated Keychain service,
 * renew privately, then resolve current /firebase-session/me eligibility.
 * @property {function({email:string,password:string}, {registrationVerification?:boolean}=): Promise<SessionReceipt>} signIn
 * Authenticate with Firebase; /me must succeed before eligible app publication. A
 * current registration receipt permits only restricted provisional verification.
 * @property {function(Object): Promise<SessionReceipt>} register POST the full RegisterDto;
 * registration is not sign-in and supplies no session token.
 * @property {function(): Promise<SessionReceipt>} refreshSession Single-flight renewal + /me;
 * never authorize from renewal/token success alone.
 * @property {function(string): Promise<SessionReceipt>} sendVerificationEmail Request Firebase delivery
 * for the current restricted identity. Callers supply neither an address nor a token.
 * @property {function(): Promise<SessionReceipt>} refreshVerificationStatus Reload the Firebase account,
 * renew claims and recheck /me before granting application access.
 * @property {function(): Promise<SessionReceipt>} signOut Invalidate generation immediately,
 * stop owned connections, clear private caches and serialize credential deletion.
 * @property {function(): Promise<SessionReceipt>} resolveEligibility Real /me request; normalize
 * through resolveSessionResponse with the expected Firebase principal.
 *
 * Implemented by createFirebaseSessionAdapter; createNativeFirebaseSessionAdapter
 * explicitly composes existing configuration and dedicated Keychain storage.
 * getNavigationSession returns only {status, accountKey}; getSnapshot adds safe
 * reason/pending/cleanupRequired metadata. subscribe returns an unsubscribe;
 * dispose aborts requests/timers without deleting persisted credentials.
 * No React provider or application startup integration is mounted. Tokens/passwords stay in private ports,
 * never model state, route params, error strings or navigation snapshots.
 */
