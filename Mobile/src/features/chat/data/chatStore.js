/* global globalThis */
import { ChatDataError, validRoomId } from './chatApi';

const empty = () => ({
  items: [],
  nextCursor: null,
  loaded: false,
  loading: false,
  error: null,
});
const merge = (before, after, key) => {
  const values = new Map(before.map(item => [item[key], item]));
  for (const item of after) {
    const old = values.get(item[key]);
    // A stale page or send receipt must never restore recalled text or older revisions.
    if (
      !old ||
      key !== 'messageId' ||
      ((item.version || 0) >= (old.version || 0) &&
        (!old.recalled || item.recalled))
    )
      values.set(item[key], item);
  }
  return [...values.values()];
};
let messageIdSequence = 0;
const createMessageId = () => {
  const bytes = new Uint8Array(16);
  try {
    const random = globalThis.crypto?.getRandomValues;
    if (typeof random === 'function') random.call(globalThis.crypto, bytes);
    else throw new Error('random source unavailable');
  } catch {
    for (let i = 0; i < bytes.length; i += 1)
      bytes[i] = Math.floor(Math.random() * 256);
    const sequence = (++messageIdSequence).toString(16).padStart(8, '0').slice(-8);
    for (let i = 0; i < sequence.length; i += 1)
      bytes[i] = (parseInt(sequence[i], 16) + bytes[i]) % 256;
  }
  return Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('');
};
let mutationSequence = 0;
const freeze = value => {
  if (Array.isArray(value)) return Object.freeze(value.map(freeze));
  if (value && typeof value === 'object')
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map(([key, item]) => [key, freeze(item)]),
      ),
    );
  return value;
};
/** No persistence, timers, auto-fetch or session authority. Writes are opt-in. A trusted
 * composition must forward EVERY session transition and synchronous account
 * invalidation; a route/accountKey alone must never be used to activate this store.
 */
export function createChatStore({
  api,
  pageSize = 20,
  onAccessSuspended = () => { },
  enableSending = false,
  enableRoomMutations = false,
  enableModeration = false,
  enableReveal = false,
  enableMessageMutations = false,
  enableSharing = false,
  onAccountBanned = () => { },
  onRoomClosed = () => { },
  createClientMessageId = createMessageId,
}) {
  let alive = true;
  let accountKey = null;
  let generation = 0;
  let filter = 'All';
  let list = empty();
  let rooms = new Map();
  let transcripts = new Map();
  let latestPageMessageIds = new Map();
  let labels = new Map();
  let roomVersions = new Map();
  let sends = new Map();
  let confirmations = new Map();
  let mutations = new Map();
  let closedRooms = new Map();
  let moderation = { loading: false, loaded: false, error: null };
  let availability = new Map();
  let reveals = new Map();
  let drafts = new Map();
  let acknowledgedReads = new Map();
  let nextModerationCheck = 0;
  let moderationBackoff = 0;
  const observeRoom = value =>
    closedRooms.has(value.roomId) ? { ...value, status: 'Closed' } : value;
  const applyReadReceipt = (roomId, messageId) => {
    acknowledgedReads.set(roomId, messageId);
    // The backend response is authoritative for this observed message. Keep the
    // in-memory inbox projection in sync so its badge does not wait for another
    // list request (or remain stale if that request is unavailable).
    list.items = list.items.map(room =>
      room.roomId === roomId ? { ...room, unreadCount: 0 } : room,
    );
  };
  const flights = new Map();
  const listeners = new Set();
  const publish = () =>
    listeners.forEach(listener => {
      try {
        listener();
      } catch {
        /* An observer must not change an accepted response. */
      }
    });
  const cancel = key => {
    if (key.startsWith('send:') && flights.has(key)) {
      const resource = sends.get(key.slice(5));
      if (resource) {
        resource.loading = false;
        resource.outcome = 'uncertain';
        resource.error = 'send_uncertain';
      }
    }
    flights.get(key)?.controller.abort();
    flights.delete(key);
  };
  const clear = () => {
    generation += 1;
    flights.forEach(flight => flight.controller.abort());
    flights.clear();
    list = empty();
    rooms = new Map();
    transcripts = new Map();
    latestPageMessageIds = new Map();
    labels = new Map();
    roomVersions = new Map();
    sends = new Map();
    confirmations = new Map();
    mutations = new Map();
    closedRooms = new Map();
    moderation = { loading: false, loaded: false, error: null };
    availability = new Map();
    reveals = new Map();
    drafts = new Map();
    acknowledgedReads = new Map();
    nextModerationCheck = 0;
    moderationBackoff = 0;
  };
  function execute(
    key,
    resource,
    task,
    accept,
    { replace = false, roomId, mode, returnValue = false, errorField = 'error' } = {},
  ) {
    if (!alive || !accountKey)
      return Promise.reject(new ChatDataError('session_unavailable'));
    if (flights.has(key) && !replace) return flights.get(key).promise;
    cancel(key);
    const flight = { controller: new AbortController(), generation, mode };
    const current = () =>
      alive && generation === flight.generation && flights.get(key) === flight;
    resource.loading = true;
    resource[errorField] = null;
    flights.set(key, flight);
    // Defer transport invocation so the flight is registered before it settles.
    flight.promise = Promise.resolve()
      .then(() => {
        if (!current()) throw new ChatDataError('aborted');
        return task(flight.controller.signal);
      })
      .then(result => {
        if (!current()) return { accepted: false };
        accept(result);
        return returnValue
          ? { accepted: true, value: result }
          : { accepted: true };
      })
      .catch(error => {
        if (!current()) return { accepted: false };
        const code =
          error instanceof ChatDataError ? error.code : 'request_failed';
        if (code === 'account_banned') {
          clear();
          accountKey = null;
          list.error = code;
          onAccountBanned();
        } else if (code === 'unauthorized') {
          // A 401 does not infer verification or mutate session credentials. Hide
          // ALL cached account data until the real session owner revalidates.
          clear();
          accountKey = null;
          list.error = code;
          onAccessSuspended();
        } else if (
          key.startsWith('reveal:') ||
          key.startsWith('sharing:') ||
          key.startsWith('transfer:')
        ) {
          resource.value = null;
        } else if (roomId && ['forbidden', 'not_found'].includes(code)) {
          rooms.delete(roomId);
          reveals.delete(roomId);
          drafts.delete(roomId);
          transcripts.delete(roomId);
          acknowledgedReads.delete(roomId);
          list.items = list.items.filter(item => item.roomId !== roomId);
          labels.delete(roomId);
          confirmations.delete(roomId);
          if (key !== `send:${roomId}`) cancel(`send:${roomId}`);
          cancel(`room:${roomId}`);
          cancel(`messages:${roomId}`);
          // A page started before access was denied must not reintroduce it.
          cancel('list');
          list.loading = false;
        } else if (code === 'forbidden' && key === 'list') {
          clear();
          accountKey = null;
          list.error = code;
          onAccessSuspended();
        }
        resource[errorField] = code;
        throw new ChatDataError(code);
      })
      .finally(() => {
        if (current()) {
          resource.loading = false;
          flights.delete(key);
        }
        publish();
      });
    publish();
    return flight.promise;
  }
  const roomResource = roomId => {
    if (!validRoomId(roomId)) throw new ChatDataError('invalid_request');
    if (!rooms.has(roomId))
      rooms.set(roomId, { room: null, loading: false, error: null });
    return rooms.get(roomId);
  };
  const methods = {
    sharingRequest(roomId, path, body) {
      const key = `sharing:${roomId}:${body === undefined ? 'read' : 'write'
        }:${path}`;
      if (body !== undefined && flights.has(key))
        return Promise.resolve({ accepted: false, outcome: 'busy' });
      return execute(
        key,
        {},
        signal => api.sharing(roomId, path, body, { signal }),
        () => { },
        { roomId, returnValue: true },
      );
    },
    sharingTransfer(roomId, id, options) {
      const key = 'transfer:' + roomId + ':' + id;
      // Each downloaded private file has one owner and one cleanup path.
      if (flights.has(key))
        return Promise.resolve({ accepted: false, outcome: 'busy' });
      return execute(
        key,
        {},
        signal => api.sharingTransfer(roomId, id, { ...options, signal }),
        () => { },
        { roomId, returnValue: true },
      );
    },
    cancelSharingTransfers(roomId) {
      for (const key of [...flights.keys()])
        if (key.startsWith('transfer:' + roomId + ':')) cancel(key);
    },
    refreshMessage(roomId, messageId, { appendIfMissing = false } = {}) {
      if (!validRoomId(roomId) || !validRoomId(messageId))
        return Promise.reject(new ChatDataError('invalid_request'));
      const resource = {};
      return execute(
        `message-read:${roomId}:${messageId}`,
        resource,
        async signal => {
          try {
            return await api.getMessage(roomId, messageId, { signal });
          } catch (error) {
            if (error.code !== 'not_found') throw error;
            // An individual message can disappear while the room is still authorized.
            // A missing or forbidden room still invalidates the transcript.
            await api.getRoom(roomId, { signal });
            return null;
          }
        },
        message => {
          const transcript = transcripts.get(roomId);
          if (!message) {
            if (transcript) transcript.items = transcript.items.filter(item => item.messageId !== messageId);
            confirmations.set(roomId, (confirmations.get(roomId) || []).filter(item => item.messageId !== messageId));
            return;
          }
          // Notifications never append unseen history or create a room authority.
          const alreadyLoaded = transcript?.items.some(x => x.messageId === messageId);
          if (alreadyLoaded)
            transcript.items = merge(transcript.items, [message], 'messageId');
          else if (appendIfMissing && transcript?.loaded) {
            // A room-scoped sharing event may announce a newly committed media
            // or location row. Fetch the authoritative message first; never
            // trust the event payload as message content or room authority.
            transcript.items = merge(transcript.items, [message], 'messageId')
              .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
          }
          if (transcript?.items.some(x => x.messageId === messageId))
            confirmations.set(
              roomId,
              merge(confirmations.get(roomId) || [], [message], 'messageId'),
            );
        },
        { roomId },
      );
    },
    async refreshLoadedMessages(roomId) {
      const selectedGeneration = generation;
      const latestPage = latestPageMessageIds.get(roomId) || new Set();
      const ids = (transcripts.get(roomId)?.items || [])
        .map(x => x.messageId)
        .filter(id => !latestPage.has(id));
      // The latest authorized page was just reconciled, so only older explicitly
      // loaded messages need individual refresh for missed edit/recall events.
      for (
        let i = 0;
        i < ids.length && selectedGeneration === generation;
        i += 8
      )
        await Promise.all(
          ids.slice(i, i + 8).map(id => methods.refreshMessage(roomId, id)),
        );
    },
    mutateMessage(roomId, messageId, action, content, expectedVersion) {
      if (
        !alive ||
        !accountKey ||
        !validRoomId(roomId) ||
        !validRoomId(messageId)
      )
        return Promise.resolve({ accepted: false });
      const room = rooms.get(roomId)?.room;
      const message = transcripts
        .get(roomId)
        ?.items.find(x => x.messageId === messageId);
      if (
        room?.status !== 'Active' ||
        !message ||
        message.senderRole !== room.myRole ||
        message.recalled ||
        (message.version || 0) !== expectedVersion ||
        !['edit', 'recall'].includes(action)
      )
        return Promise.resolve({ accepted: false });
      const resource = {};
      const mutationGeneration = generation;
      const operationId = `message-${Date.now().toString(
        36,
      )}-${++mutationSequence}`;
      return execute(
        `message-write:${roomId}:${messageId}`,
        resource,
        signal =>
          api.mutateMessage(
            roomId,
            messageId,
            action,
            {
              expectedVersion,
              operationId,
              ...(action === 'edit' ? { content } : {}),
            },
            { signal },
          ),
        result => {
          const transcript = transcripts.get(roomId);
          if (transcript)
            transcript.items = merge(transcript.items, [result], 'messageId');
          confirmations.set(
            roomId,
            merge(confirmations.get(roomId) || [], [result], 'messageId'),
          );
        },
        { roomId },
      ).catch(async error => {
        if (accountKey && generation === mutationGeneration)
          await methods.refreshMessage(roomId, messageId).catch(() => { });
        throw error;
      });
    },
    setDraft(roomId, value, expected) {
      if (
        !alive ||
        !accountKey ||
        !validRoomId(roomId) ||
        typeof value !== 'string' ||
        value.length > 2000
      )
        return;
      if (expected !== undefined && (drafts.get(roomId) || '') !== expected)
        return;
      drafts.set(roomId, value);
      publish();
    },
    loadReveal(roomId) {
      if (!validRoomId(roomId))
        return Promise.reject(new ChatDataError('invalid_request'));
      if (!reveals.has(roomId))
        reveals.set(roomId, { value: null, loading: false, error: null });
      const resource = reveals.get(roomId);
      return execute(
        'reveal:' + roomId,
        resource,
        signal => api.reveal(roomId, 'read', undefined, { signal }),
        value => {
          resource.value = value;
        },
        { roomId },
      ).catch(error => {
        resource.value = null;
        publish();
        throw error;
      });
    },
    async refreshRevealedProfiles() {
      if (!alive || !accountKey)
        return { accepted: false, refreshed: 0 };
      const owner = generation;
      const ids = list.items
        .filter(room => room.status === 'Active' && room.revealAvailable === true)
        .filter(room => reveals.get(room.roomId)?.value?.status === 'Revealed')
        .map(room => room.roomId);
      let refreshed = 0;
      for (const roomId of ids) {
        if (!alive || generation !== owner || !accountKey)
          return { accepted: false, refreshed };
        try {
          const result = await methods.loadReveal(roomId);
          if (result.accepted) refreshed += 1;
        } catch {
          // Keep this sequential and continue; each room tracks its own error.
        }
      }
      return { accepted: alive && generation === owner, refreshed };
    },
    changeReveal(roomId, action, nameVersion, expectedEpoch, fields) {
      if (!['consent', 'cancel'].includes(action) || !accountKey)
        return Promise.resolve({ accepted: false });
      const resource = reveals.get(roomId),
        value = resource?.value;
      if (
        !value ||
        resource.mutating ||
        (action === 'consent' &&
          (!nameVersion || nameVersion !== value.nameVersion)) ||
        (expectedEpoch !== undefined && expectedEpoch !== value.epoch)
      )
        return Promise.resolve({ accepted: false });
      if (resource.loading) {
        const lease = generation,
          epoch = expectedEpoch ?? value.epoch;
        return flights
          .get('reveal:' + roomId)
          .promise.then(() =>
            lease === generation &&
              reveals.get(roomId) === resource &&
              resource.value?.epoch === epoch
              ? methods.changeReveal(roomId, action, nameVersion, epoch, fields)
              : { accepted: false },
          );
      }
      resource.mutating = true;
      return execute(
        'reveal:' + roomId,
        resource,
        signal =>
          api.reveal(
            roomId,
            action,
            {
              epoch: value.epoch,
              policyVersion: value.policyVersion,
              ...(action === 'consent' ? { nameVersion, ...(fields ? { fields } : {}) } : {}),
            },
            { signal },
          ),
        result => {
          resource.value = result;
        },
        { roomId },
      )
        .catch(error => {
          resource.value = null;
          publish();
          throw error;
        })
        .finally(() => {
          resource.mutating = false;
          publish();
        });
    },
    loadRoomAvailability(roomId) {
      if (!validRoomId(roomId))
        return Promise.reject(new ChatDataError('invalid_request'));
      if (!availability.has(roomId))
        availability.set(roomId, { loading: false, error: null });
      const resource = availability.get(roomId);
      return execute(
        'availability:' + roomId,
        resource,
        signal => api.getRoomAvailability(roomId, { signal }),
        result => Object.assign(resource, result),
        { roomId },
      );
    },
    async submitAppeal(reason) {
      const id = moderation.latestCaseId;
      const owner = generation;
      const pending = flights.get('moderation');
      if (pending?.mode === 'status') await pending.promise;
      if (
        !id ||
        owner !== generation ||
        id !== moderation.latestCaseId ||
        moderation.appealStatus ||
        moderation.caseStatus === 'Dismissed' ||
        flights.has('moderation')
      )
        return { accepted: false };
      return execute(
        'moderation',
        moderation,
        signal => api.submitModerationAppeal(id, reason, { signal }),
        result => {
          Object.assign(moderation, result);
        },
        { mode: 'appeal' },
      );
    },
    loadModeration({ automatic = false } = {}) {
      if (flights.get('moderation')?.mode === 'appeal')
        return Promise.resolve({ accepted: false, outcome: 'busy' });
      if (automatic && Date.now() < nextModerationCheck)
        return Promise.resolve({ accepted: false });
      const owner = generation;
      return execute(
        'moderation',
        moderation,
        signal => api.getModerationStatus({ signal }),
        result => {
          Object.assign(moderation, result, { loaded: true });
          moderationBackoff = 0;
          nextModerationCheck = Date.now() + 60000;
          if (result.accountBanned) onAccountBanned();
        },
        { mode: 'status' },
      ).catch(error => {
        if (owner === generation) {
          moderationBackoff = error.code === 'firestore_quota'
            ? 120000
            : Math.min(120000, Math.max(30000, moderationBackoff * 2));
          nextModerationCheck = Date.now() + moderationBackoff;
        }
        throw error;
      });
    },
    mutateRoom(roomId, action, body) {
      if (
        !alive ||
        !accountKey ||
        !validRoomId(roomId) ||
        !['report', 'unmatch'].includes(action)
      )
        return Promise.resolve({ accepted: false, outcome: 'not_submitted' });
      if (mutations.get(roomId)?.loading)
        return Promise.resolve({ accepted: false, outcome: 'busy' });
      if (['confirmed', 'uncertain'].includes(mutations.get(roomId)?.outcome))
        return Promise.resolve({
          accepted: false,
          outcome: mutations.get(roomId).outcome,
        });
      if (sends.get(roomId)?.loading)
        return Promise.resolve({ accepted: false, outcome: 'busy' });
      if (action === 'report' && body?.reportType === 'Message') {
        const evidence = transcripts
          .get(roomId)
          ?.items.find(message => message.messageId === body.reportedMessageId);
        const selected = rooms.get(roomId)?.room;
        if (!evidence || !selected || evidence.senderRole === selected.myRole)
          return Promise.resolve({ accepted: false, outcome: 'not_submitted' });
      }
      const resource = {
        loading: false,
        error: null,
        action,
        outcome: 'sending',
      };
      mutations.set(roomId, resource);
      const owner = generation;
      return execute(
        `mutation:${roomId}`,
        resource,
        async signal => {
          try {
            return action === 'unmatch'
              ? await api.unmatchRoom(roomId, { signal })
              : await api.reportRoom(roomId, body, { signal });
          } catch (error) {
            if (generation === owner)
              resource.outcome =
                error.code === 'mutation_uncertain'
                  ? 'uncertain'
                  : error.mutationOutcome || 'not_submitted';
            throw error;
          }
        },
        result => {
          resource.outcome = 'confirmed';
          closedRooms.set(roomId, result.room);
          cancel('list');
          list.loading = false;
          cancel(`room:${roomId}`);
          cancel(`messages:${roomId}`);
          cancel(`send:${roomId}`);
          if (transcripts.has(roomId)) transcripts.get(roomId).loading = false;
          rooms.set(roomId, { room: result.room, loading: false, error: null });
          list.items = list.items.map(observeRoom);
          Promise.resolve(onRoomClosed(roomId)).catch(() => { });
        },
        { roomId },
      )
        .then(receipt =>
          receipt.accepted
            ? { accepted: true, outcome: 'confirmed' }
            : { accepted: false },
        )
        .catch(() =>
          generation === owner
            ? { accepted: false, outcome: resource.outcome }
            : { accepted: false },
        );
    },
    sendMessage(roomId, content) {
      if (!alive || !accountKey || !validRoomId(roomId))
        return Promise.resolve({ accepted: false, outcome: 'not_submitted' });
      if (
        closedRooms.has(roomId) ||
        mutations.get(roomId)?.loading ||
        mutations.get(roomId)?.outcome === 'uncertain'
      )
        return Promise.resolve({ accepted: false, outcome: 'not_submitted' });
      const key = `send:${roomId}`;
      if (flights.has(key)) return flights.get(key).promise;
      const canonicalContent = typeof content === 'string' ? content.trim() : '';
      const existing = sends.get(roomId);
      const retry = existing?.outcome === 'uncertain' &&
        existing.retryAuthorized === true && existing.content === canonicalContent;
      if (existing?.outcome === 'uncertain' && !retry)
        return Promise.resolve({ accepted: false, outcome: 'uncertain' });
      const generated = createClientMessageId();
      const idempotencyKey = /^[a-f0-9]{32}$/.test(generated) ? generated : createMessageId();
      const resource = retry ? existing : {
        loading: false,
        reconciling: false,
        error: null,
        outcome: 'sending',
        content: canonicalContent,
        idempotencyKey,
      };
      resource.retryAuthorized = false;
      resource.reconciling = false;
      resource.error = null;
      resource.outcome = 'sending';
      sends.set(roomId, resource);
      const owner = generation;
      const operation = execute(
        key,
        resource,
        async signal => {
          try {
            return await api.sendMessage(roomId, canonicalContent, {
              signal,
              idempotencyKey: resource.idempotencyKey,
            });
          } catch (error) {
            if (generation === owner && sends.get(roomId) === resource) {
              if (error.caseId) resource.caseId = error.caseId;
              resource.outcome =
                resource.outcome === 'uncertain' ||
                  error.code === 'send_uncertain' ||
                  error.code === 'send_reconciliation_conflict'
                  ? 'uncertain'
                  : error.sendOutcome || 'not_submitted';
              resource.error = resource.outcome === 'uncertain'
                ? error.code || 'send_uncertain' : error.code || null;
            }
            throw error;
          }
        },
        message => {
          resource.outcome = 'confirmed';
          resource.error = null;
          resource.messageId = message.messageId;
          confirmations.set(
            roomId,
            merge(confirmations.get(roomId) || [], [message], 'messageId'),
          );
          if (!transcripts.has(roomId)) transcripts.set(roomId, empty());
          const transcript = transcripts.get(roomId);
          transcript.items = merge(
            transcript.items,
            [message],
            'messageId',
          ).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        },
        { roomId },
      );
      const receipt = operation
        .then(result =>
          result.accepted
            ? { accepted: true, outcome: resource.outcome }
            : { accepted: false },
        )
        .catch(() =>
          generation === owner
            ? { accepted: false, outcome: resource.outcome }
            : { accepted: false },
        );
      if (flights.has(key)) flights.get(key).promise = receipt;
      return receipt;
    },
    reconcileSend(roomId) {
      if (!alive || !accountKey || !validRoomId(roomId))
        return Promise.resolve({ accepted: false, outcome: 'not_submitted' });
      const pending = sends.get(roomId);
      if (pending?.outcome !== 'uncertain' || !pending.idempotencyKey || !pending.content)
        return Promise.resolve({ accepted: false, outcome: pending?.outcome || 'not_submitted' });
      const key = `send-reconcile:${roomId}`;
      if (flights.has(key)) return flights.get(key).promise;
      const recovery = { loading: false, error: null };
      pending.reconciling = true;
      publish();
      const owner = generation;
      const checked = execute(
        key,
        recovery,
        async signal => {
          let message;
          try {
            message = await api.getMessage(roomId, pending.idempotencyKey, { signal });
          } catch (error) {
            if (error.code !== 'not_found') throw error;
            const selected = observeRoom(await api.getRoom(roomId, { signal }));
            if (selected.status !== 'Active') throw new ChatDataError('not_active');
            return { message: null, missing: true, room: selected };
          }
          let selected = rooms.get(roomId)?.room;
          if (!selected) selected = observeRoom(await api.getRoom(roomId, { signal }));
          return { message, missing: false, room: selected };
        },
        result => {
          if (sends.get(roomId) !== pending) throw new ChatDataError('aborted');
          if (result.room) {
            const resource = roomResource(roomId);
            resource.room = result.room;
            resource.loading = false;
            resource.error = null;
          }
          if (result.missing) return;
          const selected = result.room || rooms.get(roomId)?.room;
          if (!selected || result.message.messageId !== pending.idempotencyKey ||
              result.message.senderRole !== selected.myRole || !result.message.createdAt)
            throw new ChatDataError('send_reconciliation_conflict');
          pending.outcome = 'confirmed';
          pending.error = null;
          pending.messageId = result.message.messageId;
          pending.retryAuthorized = false;
          confirmations.set(roomId, merge(confirmations.get(roomId) || [], [result.message], 'messageId'));
          if (!transcripts.has(roomId)) transcripts.set(roomId, empty());
          const transcript = transcripts.get(roomId);
          transcript.items = merge(transcript.items, [result.message], 'messageId')
            .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        },
        { roomId, returnValue: true },
      );
      return checked.then(async receipt => {
        if (!receipt.accepted || owner !== generation || sends.get(roomId) !== pending)
          return { accepted: false, outcome: pending.outcome };
        let result;
        if (!receipt.value.missing) result = { accepted: true, outcome: 'confirmed' };
        else {
          pending.retryAuthorized = true;
          result = await methods.sendMessage(roomId, pending.content);
        }
        return result.accepted && result.outcome === 'confirmed'
          ? { ...result, clearDraft: drafts.get(roomId)?.trim() === pending.content }
          : result;
      }).catch(error => {
        if (owner === generation && sends.get(roomId) === pending)
          pending.error = error?.code || recovery.error || 'send_uncertain';
        return { accepted: false, outcome: pending.outcome || 'uncertain' };
      }).finally(() => {
        if (owner === generation && sends.get(roomId) === pending) {
          pending.reconciling = false;
          publish();
        }
      });
    },
    setSession(session) {
      if (!alive) return;
      const next =
        session?.status === 'authenticated' &&
          typeof session.accountKey === 'string' &&
          session.accountKey.trim()
          ? session.accountKey
          : null;
      if (next !== accountKey) {
        clear();
        accountKey = next;
        filter = 'All';
        publish();
      }
    },
    invalidateAccount() {
      clear();
      accountKey = null;
      publish();
    },
    setFilter(value) {
      if (!['All', 'Active', 'Closed'].includes(value))
        throw new ChatDataError('invalid_request');
      if (value !== filter) {
        cancel('list');
        list.loading = false;
        list.error = null;
        filter = value;
        publish();
      }
    },
    markRead(roomId, observedLastMessageId) {
      if (!alive || !accountKey) {
        return Promise.reject(
          new ChatDataError('session_unavailable')
        );
      }

      if (
        !validRoomId(roomId) ||
        !validRoomId(observedLastMessageId)
      ) {
        return Promise.reject(
          new ChatDataError('invalid_request')
        );
      }

      if (acknowledgedReads.get(roomId) === observedLastMessageId)
        return Promise.resolve({ accepted: true, value: true });
      return execute(
        `read:${roomId}:${observedLastMessageId}`,
        {},
        signal =>
          api.markRead(roomId, observedLastMessageId, { signal }),
        marked => {
          if (marked) applyReadReceipt(roomId, observedLastMessageId);
        },
        { roomId, returnValue: true },
      );
    },
    setPrivateLabel(roomId, value) {
      if (!alive || !accountKey || !validRoomId(roomId))
        throw new ChatDataError('session_unavailable');
      if (typeof value === 'string' && value.trim()) labels.set(roomId, value);
      else labels.delete(roomId);
      publish();
    },
    ...(api.saveNickname ? {
      saveNickname(roomId, nickname) {
        const resource = rooms.get(roomId);
        if (!['Active', 'Closed'].includes(resource?.room?.status))
          return Promise.resolve({ accepted: false });
        return execute(
          `nickname:${roomId}`, {},
          signal => api.saveNickname(roomId, nickname, { signal }),
          label => {
            // Ignore any response that read the label before this write committed.
            cancel('list');
            list.loading = false;
            cancel(`room:${roomId}`);
            resource.loading = false;
            resource.room = { ...resource.room, ...label };
            list.items = list.items.map(item => item.roomId === roomId ? { ...item, ...label } : item);
          },
          { roomId },
        );
      },
    } : {}),
    async listMyReports(options) {
      if (!alive || !accountKey) throw new ChatDataError('session_unavailable');
      const owner = generation;
      const page = await api.listMyReports(options);
      if (!alive || owner !== generation)
        throw new ChatDataError('session_unavailable');
      return page;
    },
    async listMyAppeals(options) {
      if (!alive || !accountKey) throw new ChatDataError('session_unavailable');
      const owner = generation;
      const page = await api.listMyAppeals(options);
      if (!alive || owner !== generation)
        throw new ChatDataError('session_unavailable');
      return page;
    },
    loadRooms() {
      return execute(
        'list',
        list,
        signal => api.listRooms({ pageSize, signal }),
        result => {
          list.items = merge([], result.rooms.map(observeRoom), 'roomId');
          list.nextCursor = result.nextCursor;
          list.loaded = true;
        },
        { replace: true },
      );
    },
    refreshInbox() {
      if (!alive || !accountKey) {
        return Promise.reject(
          new ChatDataError('session_unavailable'),
        );
      }

      // Reuse an existing list request.
      if (flights.has('list')) {
        return flights.get('list').promise;
      }

      if (!list.loaded) {
        return methods.loadRooms();
      }

      return execute(
        'list',
        list,
        signal => api.listRooms({ pageSize, signal }),
        result => {
          const freshRooms = result.rooms.map(observeRoom);

          const refreshedIds = new Set(
            freshRooms.map(room => room.roomId),
          );

          // Keep rooms from previously loaded pages.
          const previousRooms = list.items.filter(
            room => !refreshedIds.has(room.roomId),
          );

          // Fresh rooms take priority and appear first.
          list.items = [...freshRooms, ...previousRooms];

          // Preserve the old pagination cursor when older
          // loaded rooms remain in the list.
          if (previousRooms.length === 0) {
            list.nextCursor = result.nextCursor;
          }

          list.loaded = true;
        },
      );
    },
    includeMatchedRoom(roomId) {
      const owner = generation;
      const include = () => {
        const verified = rooms.get(roomId)?.room;
        if (
          generation !== owner ||
          !alive ||
          !accountKey ||
          verified?.status !== 'Active' ||
          closedRooms.has(roomId) ||
          list.items.some(room => room.roomId === roomId)
        )
          return;
        list.items = [verified, ...list.items];
        publish();
      };
      // A list request begun before the match can return a page without it.
      flights.get('list')?.promise.then(include, () => { });
      include();
    },
    loadNextRooms() {
      if (flights.has('list')) return flights.get('list').promise;
      if (!list.loaded) return methods.loadRooms();
      if (list.nextCursor === null) return Promise.resolve({ accepted: false });
      const cursor = list.nextCursor;
      return execute(
        'list',
        list,
        signal => api.listRooms({ pageSize, cursor, signal }),
        result => {
          if (result.nextCursor === cursor)
            throw new ChatDataError('invalid_response');
          list.items = merge(
            list.items,
            result.rooms.map(observeRoom),
            'roomId',
          );
          list.nextCursor = result.nextCursor;
        },
      );
    },
    loadRoom(roomId) {
      if (!alive || !accountKey)
        return Promise.reject(new ChatDataError('session_unavailable'));
      const resource = roomResource(roomId);
      if (flights.has(`room:${roomId}`))
        return flights.get(`room:${roomId}`).promise;
      const version = (roomVersions.get(roomId) || 0) + 1;
      roomVersions.set(roomId, version);
      return execute(
        `room:${roomId}`,
        resource,
        signal => api.getRoom(roomId, { signal }),
        result => {
          if (roomVersions.get(roomId) === version) {
            resource.room = observeRoom(result);
            if (result.status === 'Closed' && mutations.has(roomId)) {
              closedRooms.set(roomId, result);
              list.items = list.items.map(observeRoom);
              Promise.resolve(onRoomClosed(roomId)).catch(() => { });
            }
          }
        },
        { roomId },
      );
    },
    loadMessages(
      roomId,
      { older = false, closedOnly = false, reconcile = false } = {},
    ) {
      if (!alive || !accountKey)
        return Promise.reject(new ChatDataError('session_unavailable'));
      if (!validRoomId(roomId))
        return Promise.reject(new ChatDataError('invalid_request'));
      if (!transcripts.has(roomId)) transcripts.set(roomId, empty());
      const resource = transcripts.get(roomId);
      const key = `messages:${roomId}`;
      const mode = `${closedOnly}:${older ? 'older' : reconcile ? 'refresh' : 'initial'}`;
      const pending = flights.get(key);
      if (pending?.mode === mode) return pending.promise;
      const supersedes = closedOnly && pending && !pending.mode.startsWith('true:');
      if (pending && !supersedes) {
        // A background refresh must never cancel pagination or replace its cursor.
        if (reconcile) return pending.promise;
        const owner = generation;
        const next = () => owner === generation && alive
          ? methods.loadMessages(roomId, { older, closedOnly, reconcile })
          : { accepted: false };
        return pending.promise.then(next, next);
      }
      if (older && resource.loaded && resource.nextCursor === null)
        return Promise.resolve({ accepted: false });
      const cursor = older && resource.loaded ? resource.nextCursor : null;
      const version = (roomVersions.get(roomId) || 0) + 1;
      roomVersions.set(roomId, version);
      return execute(
        key,
        resource,
        async signal => {
          // Recheck detail membership/status for every history page; cached list
          // entries and navigation parameters are never authorization evidence.
          const selected = observeRoom(await api.getRoom(roomId, { signal }));
          if (signal.aborted) throw new ChatDataError('aborted');
          if (closedOnly && selected.status !== 'Closed')
            throw new ChatDataError('not_closed');
          const page = await api.getMessages(roomId, {
            pageSize,
            cursor,
            signal,
          });
          return { selected, page };
        },
        ({ selected, page }) => {
          if (cursor !== null && page.nextCursor === cursor)
            throw new ChatDataError('invalid_response');
          if (roomVersions.get(roomId) === version)
            rooms.set(roomId, { room: selected, loading: false, error: null });
          // Backend pages are newest first; transcript renders oldest first.
          resource.items = merge(
            [...page.messages].reverse(),
            merge(
              resource.loaded ? resource.items : [],
              confirmations.get(roomId) || [],
              'messageId',
            ),
            'messageId',
          ).sort((a, b) => {
            const left = Date.parse(a.createdAt),
              right = Date.parse(b.createdAt);
            return Number.isFinite(left) && Number.isFinite(right)
              ? left - right
              : 0;
          });
          if (older || !resource.loaded)
            resource.nextCursor = page.nextCursor;
          if (!older)
            latestPageMessageIds.set(
              roomId,
              new Set(page.messages.map(message => message.messageId)),
            );
          resource.loaded = true;
        },
        { roomId, mode, replace: !!supersedes, errorField: older ? 'olderError' : 'error' },
      );
    },
    loadClosedHistory(roomId, options) {
      return methods.loadMessages(roomId, { ...options, closedOnly: true });
    },
    reconcileMessages(roomId) {
      return methods.loadMessages(roomId, { reconcile: true });
    },
    getSnapshot() {
      return freeze({
        filter,
        list: {
          ...list,
          rooms: list.items.filter(
            item => filter === 'All' || item.status === filter,
          ),
          items: undefined,
        },
        rooms: Object.fromEntries(rooms),
        transcripts: Object.fromEntries(
          [...transcripts].map(([id, resource]) => [
            id,
            { ...resource, items: undefined, messages: resource.items },
          ]),
        ),
        privateLabelsByRoomId: Object.fromEntries(labels),
        sends: Object.fromEntries([...sends].map(([id, value]) => [id, {
          loading: value.loading,
          reconciling: value.reconciling === true,
          error: value.error,
          caseId: value.caseId,
          outcome: value.outcome,
          messageId: value.messageId,
        }])),
        mutations: Object.fromEntries(mutations),
        moderation,
        availability: Object.fromEntries(availability),
        reveals: Object.fromEntries(reveals),
        drafts: Object.fromEntries(drafts),
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      clear();
      accountKey = null;
      alive = false;
      listeners.clear();
    },
  };
  if (!enableSharing) {
    delete methods.sharingRequest;
    delete methods.sharingTransfer;
    delete methods.cancelSharingTransfers;
  }
  if (enableMessageMutations !== true) {
    delete methods.mutateMessage;
    delete methods.refreshMessage;
    delete methods.refreshLoadedMessages;
  }
  if (enableReveal !== true) {
    delete methods.loadReveal;
    delete methods.refreshRevealedProfiles;
    delete methods.changeReveal;
  }
  if (enableSending !== true) delete methods.sendMessage;
  if (enableModeration !== true) delete methods.loadModeration;
  if (enableModeration !== true) delete methods.loadRoomAvailability;
  if (enableModeration !== true) delete methods.submitAppeal;
  if (enableRoomMutations !== true) delete methods.mutateRoom;
  return Object.freeze(methods);
}
