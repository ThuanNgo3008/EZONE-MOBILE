import { MatchingError, smartPreferences } from './matchingApi';
const blank = () => ({
  state: 'idle',
  mode: 'Random',
  reservationId: null,
  room: null,
  localReady: false,
  partnerReady: null,
  error: null,
  pending: null,
});
/** One attempt per session owner. Timers observe the backend, never manufacture
 * expiry/success. No process persistence or reservation-status endpoint exists.
 */
export function createMatchingCoordinator({
  api,
  resolveRoom,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  intervalMs = 5000,
  maxObservations = 12,
}) {
  if (
    !Number.isFinite(intervalMs) ||
    intervalMs < 1000 ||
    intervalMs > 30000 ||
    !Number.isInteger(maxObservations) ||
    maxObservations < 1 ||
    maxObservations > 60
  )
    throw new MatchingError('invalid_configuration');
  let alive = true,
    scope = null,
    generation = 0,
    value = blank(),
    timer = null,
    flight = null,
    background = false,
    observations = 0,
    uncertainWrite = false,
    consented = false;
  let preferences = null;
  const listeners = new Set();
  const publish = () =>
    listeners.forEach(fn => {
      try {
        fn();
      } catch {
        /* observer only */
      }
    });
  const stop = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };
  const current = ticket =>
    alive && !!scope && ticket.generation === generation;
  const update = fields => {
    value = { ...value, ...fields };
    publish();
  };
  function schedule() {
    stop();
    if (
      !alive ||
      !scope ||
      background ||
      value.error ||
      !['searching', 'waiting'].includes(value.state)
    )
      return;
    if (observations >= maxObservations) {
      update({ state: 'uncertain', error: 'observation_limit' });
      return;
    }
    timer = setTimer(() => {
      timer = null;
      methods.observe().catch(() => {});
    }, intervalMs);
  }
  async function match(ticket, roomId) {
    update({ state: 'resolving', pending: 'room' });
    const room = await resolveRoom(roomId);
    if (!current(ticket)) return;
    if (
      room?.roomId !== roomId ||
      room.status !== 'Active' ||
      !['User1', 'User2'].includes(room.myRole)
    )
      throw new MatchingError('room_unavailable');
    stop();
    uncertainWrite = false;
    update({
      state: 'matched',
      room: Object.freeze({ ...room }),
      localReady: true,
      partnerReady: true,
      error: null,
    });
  }
  function operation(name, work) {
    if (!alive || !scope)
      return Promise.reject(new MatchingError('session_unavailable'));
    if (flight) return flight.promise;
    stop();
    const ticket = { generation, controller: new AbortController(), name };
    flight = ticket;
    ticket.promise = Promise.resolve()
      .then(() => (current(ticket) ? work(ticket) : null))
      .then(() => ({ accepted: current(ticket) }))
      .catch(problem => {
        if (!current(ticket)) return { accepted: false };
        const code =
          problem instanceof MatchingError
            ? problem.code
            : 'network_unavailable';
        if (
          ['unauthorized', 'forbidden', 'session_unavailable'].includes(code)
        ) {
          generation++;
          scope = null;
          stop();
          value = { ...blank(), state: 'failed', error: code };
          publish();
        } else {
          if (
            [
              'network_unavailable',
              'timeout',
              'invalid_response',
              'service_unavailable',
              'firestore_quota',
            ].includes(code)
          )
            uncertainWrite = true;
          update({ state: 'uncertain', error: code });
        }
        throw new MatchingError(code);
      })
      .finally(() => {
        if (flight === ticket) flight = null;
        if (current(ticket)) {
          update({ pending: null });
          if (!flight) schedule();
        }
      });
    update({ pending: name, error: null });
    return ticket.promise;
  }
  const applyQueue = result => {
    if (value.reservationId) {
      if (
        result.status === 'Reserved' &&
        result.reservationId === value.reservationId
      ) {
        if (value.state === 'uncertain' || result.ownAnimal || result.partnerAnimal)
          update({
            state: 'reserved',
            ownAnimal: result.ownAnimal ?? value.ownAnimal,
            partnerAnimal: result.partnerAnimal ?? value.partnerAnimal,
          });
        return;
      }
      update({ state: 'uncertain', error: 'reservation_changed' });
      return;
    }
    if (result.status === 'Reserved')
      update({
        state: 'reserved', reservationId: result.reservationId,
        ownAnimal: result.ownAnimal ?? value.ownAnimal,
        partnerAnimal: result.partnerAnimal,
      });
    else if (result.status === 'Waiting')
      update({ state: 'searching', ownAnimal: result.ownAnimal ?? value.ownAnimal });
    else
      update({
        state: uncertainWrite ? 'uncertain' : 'idle',
        error: 'not_searching',
      });
  };
  const methods = {
    setSession(session) {
      const next =
        session?.status === 'authenticated' && !session.cleanupRequired
          ? session.accountKey
          : null;
      if (next === scope) return;
      methods.invalidate();
      scope = typeof next === 'string' && next ? next : null;
      publish();
    },
    invalidate() {
      generation++;
      scope = null;
      stop();
      flight?.controller.abort();
      flight = null;
      value = blank();
      preferences = null;
      uncertainWrite = false;
      consented = false;
      observations = 0;
      publish();
    },
    start(input = null) {
      if (flight?.name === 'find') return flight.promise;
      if (flight) return Promise.reject(new MatchingError('operation_pending'));
      if (
        !['idle', 'cancelled', 'expired'].includes(value.state) ||
        uncertainWrite
      )
        return Promise.reject(new MatchingError('attempt_active'));
      generation++;
      observations = 0;
      consented = false;
      value = blank();
      preferences = input ? smartPreferences(input) : null;
      value.mode = preferences ? 'Smart' : 'Random';
      return operation('find', async ticket => {
        const result = preferences ? await api.find(ticket.controller.signal, preferences) : await api.find(ticket.controller.signal);
        if (current(ticket)) applyQueue(result);
      });
    },
    startSmart(input) { return methods.start(smartPreferences(input)); },
    restart() { return methods.start(preferences); },
    observe() {
      if (flight) return flight.promise;
      if (!scope)
        return Promise.reject(new MatchingError('session_unavailable'));
      if (consented && value.reservationId)
        return methods.ready(value.reservationId);
      if (value.reservationId && value.state !== 'uncertain')
        return Promise.reject(new MatchingError('status_unavailable'));
      if (!['searching', 'uncertain'].includes(value.state))
        return Promise.resolve({ accepted: false });
      observations++;
      return operation('heartbeat', async ticket => {
        const result = value.mode === 'Smart' ? await api.heartbeat(ticket.controller.signal, 'Smart') : await api.heartbeat(ticket.controller.signal);
        if (current(ticket)) applyQueue(result);
      });
    },
    ready(id) {
      if (!id || id !== value.reservationId)
        return Promise.reject(new MatchingError('stale_reservation'));
      if (flight) return flight.promise;
      if (!['reserved', 'waiting', 'uncertain'].includes(value.state))
        return Promise.resolve({ accepted: false });
      consented = true;
      observations++; // Explicit Ready consent permits idempotent re-submission ONLY for this same ID.
      return operation('ready', async ticket => {
        const result = await api.ready(id, ticket.controller.signal);
        if (!current(ticket) || value.reservationId !== id) return;
        if (result.status === 'Matched') await match(ticket, result.roomId);
        else if (result.status === 'Waiting') {
          uncertainWrite = false;
          update({ state: 'waiting', localReady: true, partnerReady: null });
        } else update({ state: 'expired' });
      });
    },
    cancel() {
      if (!alive || !scope)
        return Promise.reject(new MatchingError('session_unavailable'));
      if (flight?.name === 'cancel') return flight.promise;
      const cancelGeneration = generation;
      stop();
      // Serialize behind in-flight writes: cancel has NO reservationId parameter.
      // A timeout cannot prove the server stopped a write; retain that ambiguity.
      const pending = flight?.promise;
      const request = async () => {
        if (!alive || !scope || generation !== cancelGeneration)
          return { accepted: false };
        if (value.state === 'matched') return { accepted: true };
        return operation('cancel', async ticket => {
          const result = value.mode === 'Smart' ? await api.cancel(ticket.controller.signal, 'Smart') : await api.cancel(ticket.controller.signal);
          if (!current(ticket)) return;
          if (
            result.status === 'Matched' ||
            (result.status === 'NotSearching' &&
              consented &&
              value.reservationId)
          ) {
            if (consented && value.reservationId) {
              const recovered = await api.ready(
                value.reservationId,
                ticket.controller.signal,
              );
              if (current(ticket) && recovered.status === 'Matched')
                return match(ticket, recovered.roomId);
            }
            update({ state: 'uncertain', error: 'matched_room_unresolved' });
          } else if (uncertainWrite)
            update({ state: 'uncertain', error: 'write_outcome_unknown' });
          else
            update({
              state:
                result.status === 'Expired'
                  ? 'expired'
                  : result.status === 'Cancelled'
                  ? 'cancelled'
                  : !value.reservationId
                  ? 'idle'
                  : 'uncertain',
              error:
                result.status === 'NotSearching' && value.reservationId
                  ? 'outcome_unknown'
                  : null,
            });
        });
      };
      if (pending) return pending.catch(() => {}).then(request);
      return request();
    },
    async requestExit() {
      const exitGeneration = generation;
      await methods.cancel();
      return (
        !!scope &&
        generation === exitGeneration &&
        ['cancelled', 'expired', 'idle'].includes(value.state)
      );
    },
    completeHandoff(roomId) {
      if (value.state === 'matched' && value.room?.roomId === roomId) {
        stop();
        value = blank();
        preferences = null;
        consented = false;
        publish();
        return true;
      }
      return false;
    },
    setForeground(foreground) {
      background = !foreground;
      stop();
      if (foreground) schedule();
    },
    retry() {
      observations = 0;
      return methods.observe();
    },
    getSnapshot() {
      return Object.freeze({
        ...value,
        attemptId: generation, // local stale-callback fence, never a backend identifier
      canRetry: value.state === 'uncertain' || !value.reservationId || consented,
      canCancel: !uncertainWrite || !!value.reservationId,
      });
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    dispose() {
      methods.invalidate();
      alive = false;
      listeners.clear();
    },
  };
  return Object.freeze(methods);
}
