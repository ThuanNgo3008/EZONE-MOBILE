import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import { createNativeFirebaseSessionAdapter } from './nativeSessionAdapter';
import { SESSION_STATES as S } from '../navigation/sessionContract';
import {
  safeSnapshot,
  safeReceipt,
  unavailableReceipt,
  sessionError,
} from './providerContract';

const Context = createContext(null);
const METHODS = [
  'restoreSession',
  'signIn',
  'register',
  'refreshSession',
  'refreshVerificationStatus',
  'resolveEligibility',
  'signOut',
];
const IDENTITY = new Set(['signIn', 'register', 'signOut']);
const OPTIONAL_METHODS = ['submitAccountAppeal', 'getAccountSupportStatus', 'sendVerificationEmail'];
const blank = () => safeSnapshot({ status: S.BOOTSTRAPPING });

function buildView(owner) {
  let snapshot = owner.snapshot;
  if (owner.failure)
    snapshot = safeSnapshot({
      status: S.RESTORE_UNAVAILABLE,
      accountKey: snapshot.session.accountKey,
      reason: owner.failure,
      cleanupRequired: owner.cleanupFailed || snapshot.cleanupRequired,
    });
  const pendingOperations = Object.freeze([
    ...new Set([...owner.requests].map(r => r.name)),
  ]);
  return Object.freeze({
    session: snapshot.session,
    reason: snapshot.reason,
    cleanupRequired: snapshot.cleanupRequired,
    error: sessionError(snapshot),
    isBootstrapping: snapshot.session.status === S.BOOTSTRAPPING,
    isRestoring:
      !owner.hasRestored || pendingOperations.includes('restoreSession'),
    hasRestored: owner.hasRestored,
    isPending:
      snapshot.pending || pendingOperations.length > 0 || !owner.hasRestored,
    pendingOperations,
  });
}

function invoke(owner, name, args = []) {
  if (!owner?.alive)
    return Promise.resolve(unavailableReceipt('provider_unmounted'));
  if (!owner.adapter)
    return Promise.resolve(unavailableReceipt('adapter_unavailable'));
  if (typeof owner.adapter[name] !== 'function') return Promise.resolve(unavailableReceipt('adapter_unavailable'));
  const identity = IDENTITY.has(name);
  if (!identity && owner.flights.has(name))
    return owner.flights.get(name).promise;
  if (identity) {
    owner.epoch += 1;
    owner.requests.clear();
    owner.flights.clear();
    // Explicit account intent supersedes initial restoration; no automatic retry.
    owner.hasRestored = true;
  }
  const request = { name, epoch: owner.epoch };
  owner.requests.add(request);
  let rawPromise;
  try {
    // Call synchronously: the actual adapter revokes access on logout/account
    // switching before any credential promise finishes.
    rawPromise = owner.adapter[name](...args);
  } catch {
    rawPromise = Promise.reject(new Error('Adapter action failed'));
  }
  request.promise = Promise.resolve(rawPromise)
    .then(
      raw => {
        if (!owner.alive) return unavailableReceipt('provider_unmounted');
        if (request.epoch !== owner.epoch)
          return unavailableReceipt('session_unavailable');
        const receipt = safeReceipt(raw);
        if (!receipt) {
          owner.fail('adapter_failure');
          return unavailableReceipt('adapter_failure');
        }
        if (receipt.accepted) owner.failure = null;
        // A receipt NEVER supplies navigation state. Only read the adapter's model.
        return receipt;
      },
      () => {
        if (!owner.alive) return unavailableReceipt('provider_unmounted');
        if (request.epoch !== owner.epoch)
          return unavailableReceipt('session_unavailable');
        owner.fail('adapter_failure');
        return unavailableReceipt('adapter_failure');
      },
    )
    .finally(() => {
      if (!owner.alive) return;
      owner.requests.delete(request);
      if (owner.flights.get(name) === request) owner.flights.delete(name);
      if (name === 'restoreSession' && request.epoch === owner.epoch)
        owner.hasRestored = true;
      owner.publish();
    });
  owner.flights.set(name, request);
  owner.publish();
  return request.promise;
}

/** UNMOUNTED. Composition ports are trusted app-level dependencies, never route
 * inputs. Their identity is fixed for one ownership; remount to replace ports.
 * No session/initialUser/token prop can grant access.
 */
export function VerifiedSessionProvider({
  children,
  createAdapter = createNativeFirebaseSessionAdapter,
  appState = AppState,
  onAccountInvalidated = () => {},
}) {
  const parent = useContext(Context);
  if (parent) throw new Error('Use one VerifiedSessionProvider');
  const config = useRef({ createAdapter, appState, onAccountInvalidated });
  const ownerRef = useRef(null);
  const [view, setView] = useState(() =>
    buildView({ snapshot: blank(), requests: new Set(), hasRestored: false }),
  );
  const actions = useMemo(() => {
    const result = {};
    for (const name of [...METHODS, ...OPTIONAL_METHODS])
      result[name] = (...args) => invoke(ownerRef.current, name, args);
    result.retry = result.refreshSession;
    return Object.freeze(result);
  }, []);

  useEffect(() => {
    const ports = config.current;
    const owner = {
      alive: true,
      epoch: 0,
      adapter: null,
      snapshot: blank(),
      requests: new Set(),
      flights: new Map(),
      hasRestored: false,
      failure: null,
      cleanupFailed: false,
    };
    ownerRef.current = owner;
    const invalidate = scope => {
      try {
        const result = ports.onAccountInvalidated(
          Object.freeze({ accountKey: scope?.accountKey ?? null }),
        );
        if (result?.then) {
          Promise.resolve(result).catch(() => {});
          throw new Error('Account invalidation must be synchronous');
        }
        owner.cleanupFailed = false;
      } catch {
        owner.cleanupFailed = true;
        throw new Error('Account cleanup failed');
      }
    };
    owner.fail = reason => {
      if (!owner.failure) {
        owner.failure = reason; // set before a potentially reentrant cleanup hook
        try {
          invalidate(owner.snapshot.session);
        } catch {
          /* normalized cleanupRequired below */
        }
      }
    };
    owner.publish = () => {
      if (!owner.alive || ownerRef.current !== owner) return;
      try {
        if (owner.adapter)
          owner.snapshot = safeSnapshot(owner.adapter.getSnapshot());
      } catch {
        owner.fail('adapter_failure');
      }
      setView(buildView(owner));
    };
    let unsubscribe;
    let appSubscription;
    try {
      const adapter = ports.createAdapter({ onAccountInvalidated: invalidate });
      owner.adapter = adapter;
      if (
        ![...METHODS, 'getSnapshot', 'subscribe', 'dispose'].every(
          name => typeof adapter?.[name] === 'function',
        )
      )
        throw new Error('Invalid adapter interface');
      unsubscribe = adapter.subscribe(owner.publish);
      let previous = ports.appState.currentState;
      appSubscription = ports.appState.addEventListener('change', next => {
        if (!owner.alive) return;
        const foreground = next === 'active' && previous !== 'active';
        previous = next;
        if (!foreground) return;
        owner.publish(); // also observes expiry after JS suspension
        // An existing restoration/sign-in/refresh already rechecks eligibility.
        // Do not queue background retries, or sign back in after explicit logout.
        if (
          owner.requests.size ||
          owner.snapshot.pending ||
          !owner.hasRestored ||
          owner.failure
        )
          return;
        if (
          [
            S.AUTHENTICATED,
            S.VERIFICATION_REQUIRED,
            S.RESTORE_UNAVAILABLE,
            S.ACCOUNT_INELIGIBLE,
          ].includes(owner.snapshot.session.status)
        )
          invoke(owner, 'refreshSession');
      });
      invoke(owner, 'restoreSession'); // exactly once per committed effect ownership
    } catch {
      owner.fail('adapter_unavailable');
      owner.hasRestored = true;
      // A partially initialized owner has no reliable lifecycle boundary. Do not
      // allow later actions to authorize it after clearing a local error overlay.
      try {
        appSubscription?.remove();
      } catch {
        /* still detach the adapter */
      }
      try {
        if (typeof unsubscribe === 'function') unsubscribe();
      } catch {
        /* still dispose */
      }
      try {
        owner.adapter?.dispose();
      } catch {
        /* initialization remains unavailable */
      }
      appSubscription = null;
      unsubscribe = null;
      owner.adapter = null;
      owner.publish();
    }
    return () => {
      owner.alive = false;
      if (ownerRef.current === owner) ownerRef.current = null;
      try {
        appSubscription?.remove();
      } catch {
        /* no post-unmount state update */
      }
      try {
        if (typeof unsubscribe === 'function') unsubscribe();
      } catch {
        /* still dispose */
      }
      try {
        owner.adapter?.dispose();
      } catch {
        /* local ownership is already revoked */
      }
      owner.requests.clear();
      owner.flights.clear();
    };
  }, []);

  const value = useMemo(
    () => Object.freeze({ ...view, actions }),
    [view, actions],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useVerifiedSession() {
  const value = useContext(Context);
  if (!value)
    throw new Error('useVerifiedSession requires VerifiedSessionProvider');
  return value;
}
export function useNavigationSession() {
  return useVerifiedSession().session;
}
export function useSessionActions() {
  return useVerifiedSession().actions;
}
export function useSessionNavigation() {
  const { session, actions } = useVerifiedSession();
  return useMemo(
    () =>
      Object.freeze({
        session,
        sessionActions: Object.freeze({
          retry: actions.retry,
          signOut: actions.signOut,
        }),
      }),
    [session, actions],
  );
}
