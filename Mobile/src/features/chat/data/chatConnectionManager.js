import { ChatDataError, parseChatMessage, validRoomId } from './chatApi';
import { createCallSession } from './callSession';

export const CHAT_RECOVERY_DELAYS_MS = Object.freeze([
  1000, 2000, 4000, 8000, 16000, 30000,
]);

/** One session-owned connection; no mount, polling, custom reconnect loop or send.
 * SignalR owns its short reconnect policy; this manager resumes after exhaustion
 * with one foreground, active-room retry at capped exponential intervals. Events
 * can ONLY request authorized REST reconciliation, never mutate room state.
 */
export function createChatConnectionManager({
  onIncomingMessage,
  store,
  createConnection,
  createAccessTokenFactory,
  callingMedia,
  operationTimeoutMs = 10000,
  recoveryDelaysMs = CHAT_RECOVERY_DELAYS_MS,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let alive = true,
    accountKey = null,
    generation = 0,
    owner = null;
  let state = 'disconnected',
    error = null,
    cleanupError = null;
  let rooms = new Map();
  let inboxRevision = 0;
  let cleanup = Promise.resolve();
  let foreground = true;
  let recoveryTimer = null;
  let recoveryAttempts = 0;
  let recoveryFlight = null;
  const retired = new Set();
  const roomClosures = new Set();
  const listeners = new Set();
  if (
    !Number.isFinite(operationTimeoutMs) ||
    operationTimeoutMs < 1 ||
    operationTimeoutMs > 120000
  )
    throw new ChatDataError('invalid_configuration');
  const publish = () =>
    listeners.forEach(listener => {
      try {
        listener();
      } catch {
        /* isolated observer */
      }
    });
  const calling = callingMedia
    ? createCallSession({ media: callingMedia, onChange: publish })
    : null;
  let callingForeground = true;
  if (
    !Array.isArray(recoveryDelaysMs) ||
    recoveryDelaysMs.length === 0 ||
    recoveryDelaysMs.some(delay => !Number.isFinite(delay) || delay < 0 || delay > 120000)
  )
    throw new ChatDataError('invalid_configuration');
  const current = ctx =>
    alive && owner === ctx && ctx.generation === generation && !!accountKey;
  const clearTyping = record => {
    if (record.typingTimer == null) return false;
    clearTimer(record.typingTimer);
    record.typingTimer = null;
    return true;
  };
  const hasRecoveryDemand = () =>
    alive && !!accountKey && foreground &&
    [...rooms.values()].some(record => record.refs > 0 && !record.blocked);
  const canScheduleRecovery = () =>
    hasRecoveryDemand() && !['connecting', 'reconnecting'].includes(state);
  const clearRecovery = resetAttempts => {
    if (recoveryTimer != null) clearTimer(recoveryTimer);
    recoveryTimer = null;
    if (resetAttempts) recoveryAttempts = 0;
  };
  const scheduleRecovery = () => {
    if (recoveryTimer != null || recoveryFlight || !canScheduleRecovery()) return;
    const delay = recoveryDelaysMs[
      Math.min(recoveryAttempts, recoveryDelaysMs.length - 1)
    ];
    recoveryAttempts += 1;
    recoveryTimer = setTimer(() => {
      recoveryTimer = null;
      if (!hasRecoveryDemand()) return;
      const ctx = owner;
      recoveryFlight = Promise.resolve()
        .then(() => {
          if (!hasRecoveryDemand()) return;
          if (ctx && current(ctx) && state === 'connected') {
            return (async () => {
              await recover(ctx);
              if (current(ctx) && state === 'connected' && ctx.dirty)
                await reconcile(ctx);
            })();
          }
          return methods.start();
        })
        .catch(() => { })
        .finally(() => {
          recoveryFlight = null;
          if (canScheduleRecovery() && (
            state !== 'connected' || [...rooms.values()].some(record =>
              record.refs && !record.blocked && (!record.joined || !!record.error),
            )
          )) scheduleRecovery();
          publish();
        });
    }, delay);
  };
  const bounded = async work => {
    let timer;
    try {
      return await Promise.race([
        Promise.resolve().then(work),
        new Promise((_, reject) => {
          timer = setTimer(
            () => reject(new ChatDataError('transport_timeout')),
            operationTimeoutMs,
          );
        }),
      ]);
    } finally {
      clearTimer(timer);
    }
  };
  function clean() {
    cleanup = cleanup.then(async () => {
      let failed = false;
      for (const ctx of [...retired]) {
        try {
          await bounded(() => ctx.connection.stop());
          retired.delete(ctx);
        } catch {
          failed = true;
        }
      }
      cleanupError = failed ? 'connection_cleanup_failed' : null;
      publish();
      return Object.freeze({ cleanupComplete: !failed && retired.size === 0 });
    });
    return cleanup;
  }
  function retire(ctx, preserveCallFailure = false) {
    if (!ctx?.connection) return;
    if (ctx.callSignal) {
      ctx.connection.off('CallSignal', ctx.callSignal);
      calling.detach(preserveCallFailure);
    }
    if (ctx.sharing) ctx.connection.off('SharingChanged', ctx.sharing);
    ctx.connection.off('ReceiveMessage', ctx.receive);
    if (ctx.inboxChanged) ctx.connection.off('InboxChanged', ctx.inboxChanged);
    if (ctx.reveal) ctx.connection.off('IdentityRevealChanged', ctx.reveal);
    if (ctx.typing) ctx.connection.off('RoomTypingChanged', ctx.typing);
    for (const record of rooms.values()) clearTyping(record);
    if (ctx.messageChanged)
      ctx.connection.off('MessageChanged', ctx.messageChanged);
    ctx.connection.off('JoinedRoom', ctx.joined);
    retired.add(ctx);
  }
  function invalidate() {
    clearRecovery(true);
    generation += 1;
    retire(owner);
    owner = null;
    rooms = new Map();
    state = 'disconnected';
    error = null;
    publish();
    // Synchronous invalidation fence; async stop failures remain observable.
    return clean();
  }
  async function invoke(ctx, method, roomId) {
    try {
      return await bounded(() => ctx.connection.invoke(method, roomId));
    } catch (problem) {
      if (
        problem instanceof ChatDataError &&
        problem.code === 'transport_timeout' &&
        current(ctx)
      ) {
        // A timed-out invocation may still execute remotely. Retire the socket
        // instead of allowing a late JoinRoom to defeat a local LeaveRoom.
        generation += 1;
        retire(ctx);
        owner = null;
        state = 'failed';
        error = 'transport_timeout';
        for (const record of rooms.values()) {
          record.joined = false;
          record.job = null;
          if (!record.blocked) record.status = 'pending';
        }
        clean();
        publish();
      }
      throw problem;
    }
  }
  function classify(record, problem) {
    const code =
      problem instanceof ChatDataError
        ? problem.code
        : 'room_subscription_failed';
    record.error = code;
    if (['forbidden', 'not_found'].includes(code)) {
      record.status = 'unavailable';
      record.blocked = true;
    } else record.status = 'failed';
    if (['unauthorized', 'session_unavailable'].includes(code)) {
      store.invalidateAccount();
      accountKey = null;
      invalidate();
    }
  }
  function join(ctx, roomId, record) {
    if (record.job) return record.job;
    if (record.joined) return Promise.resolve();
    const cycle = ctx.cycle;
    const valid = () =>
      current(ctx) &&
      cycle === ctx.cycle &&
      rooms.get(roomId) === record &&
      !record.blocked &&
      record.refs > 0;
    let job;
    record.recovering = true;
    job = (async () => {
      try {
        const receipt = await store.loadRoom(roomId);
        if (!valid() || !receipt.accepted) return;
        const selected = store.getSnapshot().rooms[roomId]?.room;
        if (selected?.status !== 'Active') {
          record.status =
            selected?.status === 'Closed' ? 'closed' : 'unavailable';
          record.blocked = true;
          record.joined = false;
          return;
        }
        await invoke(ctx, 'JoinRoom', roomId);
        if (!valid()) return;
        record.joined = true;
        record.status = 'joined';
        record.error = null;
        // The server has no replay guarantee. Reconcile the recent window once.
        const reconciled = await store.reconcileMessages(roomId);
        if (valid() && store.refreshLoadedMessages)
          await store.refreshLoadedMessages(roomId);
        if (valid() && store.loadReveal)
          await store.loadReveal(roomId).catch(() => { });
        if (!valid() || !reconciled.accepted) return;
        if (store.getSnapshot().rooms[roomId]?.room?.status !== 'Active') {
          record.joined = false;
          record.status = 'closed';
          record.blocked = true;
          await invoke(ctx, 'LeaveRoom', roomId);
        }
        record.historyGapPossible = true;
      } catch (problem) {
        if (!valid()) return;
        record.joined = false;
        // Hub errors have no structured status. Consult the actual HTTP contract
        // once, rather than parse exception strings as account/room authority.
        let observed = problem;
        if (!(problem instanceof ChatDataError)) {
          try {
            await store.loadRoom(roomId);
            if (!valid()) return;
            if (store.getSnapshot().rooms[roomId]?.room?.status === 'Closed') {
              record.status = 'closed';
              record.blocked = true;
              return;
            }
          } catch (httpProblem) {
            observed = httpProblem;
          }
        }
        if (valid()) classify(record, observed);
      } finally {
        if (record.job === job) {
          record.job = null;
          record.recovering = false;
        }
        if (record.refs && !record.blocked && record.error) scheduleRecovery();
        publish();
      }
    })();
    record.job = job;
    return job;
  }
  async function recover(ctx) {
    // Sequential joins bound startup/reconnect Auth/Firestore amplification.
    for (const [roomId, record] of rooms) {
      if (!current(ctx) || state !== 'connected') break;
      if (!record.refs || record.blocked) continue;
      if (record.joined && record.error) {
        try {
          const result = await store.reconcileMessages(roomId);
          if (!current(ctx) || rooms.get(roomId) !== record || !record.refs) break;
          if (!result?.accepted) continue;
          record.error = null;
          record.status = 'joined';
          record.historyGapPossible = true;
        } catch (problem) {
          if (!current(ctx) || rooms.get(roomId) !== record || !record.refs) break;
          if (['forbidden', 'not_found'].includes(problem?.code)) {
            record.joined = false;
            try {
              await invoke(ctx, 'LeaveRoom', roomId);
            } catch {
              /* Every server operation continues to revalidate authorization. */
            }
          }
          classify(record, problem);
        }
      } else {
        await join(ctx, roomId, record);
      }
    }
    const needsRecovery = [...rooms.values()].some(record =>
      record.refs && !record.blocked && (!record.joined || !!record.error),
    );
    if (needsRecovery) scheduleRecovery();
    else clearRecovery(true);
    publish();
  }
  function reconcile(ctx, requestedRoomId) {
    if (!current(ctx) || state !== 'connected') return Promise.resolve();
    ctx.dirty = true;
    if (validRoomId(requestedRoomId)) {
      if (!ctx.reconcileAll) ctx.dirtyRooms.add(requestedRoomId);
    } else {
      ctx.reconcileAll = true;
      ctx.dirtyRooms.clear();
    }
    if (ctx.reconciling) return ctx.reconciling;
    // At most two coalesced passes. A continuous stream cannot create an
    // unbounded auto-fetch loop. Further work stays explicitly marked pending.
    ctx.reconciling = Promise.resolve()
      .then(async () => {
        for (let pass = 0; pass < 2 && ctx.dirty && current(ctx); pass += 1) {
          const allRooms = ctx.reconcileAll;
          const targetRooms = allRooms
            ? [...rooms.entries()]
            : [...ctx.dirtyRooms]
                .map(roomId => [roomId, rooms.get(roomId)])
                .filter(([, record]) => !!record);
          ctx.dirty = false;
          ctx.reconcileAll = false;
          ctx.dirtyRooms.clear();
          const cycle = ctx.cycle;
          for (const [roomId, record] of targetRooms) {
            if (!current(ctx) || cycle !== ctx.cycle || state !== 'connected')
              return;
            if (record.job) {
              ctx.dirty = true;
              if (allRooms) ctx.reconcileAll = true;
              else ctx.dirtyRooms.add(roomId);
              continue;
            }
            if (!record.joined || record.blocked) continue;
            try {
              const result = await store.reconcileMessages(roomId);
              if (
                !current(ctx) ||
                cycle !== ctx.cycle ||
                rooms.get(roomId) !== record ||
                !record.refs ||
                !result.accepted
              )
                continue;
              record.error = null;
              record.status = 'joined';
              record.historyGapPossible = true;
              if (
                store.getSnapshot().rooms[roomId]?.room?.status === 'Closed'
              ) {
                record.joined = false;
                record.status = 'closed';
                record.blocked = true;
                await invoke(ctx, 'LeaveRoom', roomId);
              }
            } catch (problem) {
              if (
                !current(ctx) ||
                cycle !== ctx.cycle ||
                rooms.get(roomId) !== record ||
                !record.refs
              )
                continue;
              if (['forbidden', 'not_found'].includes(problem.code)) {
                record.joined = false;
                try {
                  await invoke(ctx, 'LeaveRoom', roomId);
                } catch {
                  /* local event processing is already denied; server independently revalidates */
                }
              }
              classify(record, problem);
            }
          }
        }
      })
      .finally(() => {
        ctx.reconciling = null;
        if (ctx.dirty || [...rooms.values()].some(record =>
          record.refs && !record.blocked && !!record.error,
        )) scheduleRecovery();
        publish();
      });
    return ctx.reconciling;
  }
  const methods = {
    setTyping(roomId, active, expectedAccount = accountKey) {
      const record = rooms.get(roomId),
        ctx = owner;
      if (
        expectedAccount !== accountKey ||
        !ctx ||
        !current(ctx) ||
        state !== 'connected' ||
        !record?.joined ||
        record.blocked ||
        typeof active !== 'boolean'
      )
        return Promise.resolve();
      return bounded(() => {
        if (
          current(ctx) &&
          state === 'connected' &&
          rooms.get(roomId) === record &&
          record.joined
        ) {
          record.localTyping = active;
          return ctx.connection.invoke('SetTyping', roomId, active);
        }
      }).catch(() => { });
    },
    ...(calling
      ? {
        calling,
        async resumeIncomingCall(callId) {
          if (!callingForeground) return false;
          const connected = await methods.start();
          if (!connected?.accepted || !callingForeground) return false;
          return calling.resume(callId);
        },
        setCallingForeground(active) {
          if (callingForeground === active) return;
          callingForeground = active;
          if (active) owner?.attachCalling?.();
          else calling.detach();
        },
      }
      : {}),
    closeRoom(roomId) {
      if (calling?.getSnapshot().roomId === roomId) calling.end();
      const record = rooms.get(roomId),
        ctx = owner;
      if (!record) return Promise.resolve();
      clearTyping(record);
      record.blocked = true;
      record.joined = false;
      record.status = 'closed';
      const cycle = ctx?.cycle;
      // Leave must follow a possibly in-flight Join; other rooms stay subscribed.
      const work = Promise.resolve(record.job)
        .then(async () => {
          if (ctx && current(ctx) && ctx.cycle === cycle)
            await invoke(ctx, 'LeaveRoom', roomId);
        })
        .catch(() => {
          if (ctx && current(ctx)) {
            record.error = 'room_leave_failed';
            publish();
          }
        })
        .finally(() => {
          roomClosures.delete(work);
        });
      roomClosures.add(work);
      publish();
      return work;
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
        invalidate();
        accountKey = next;
      }
    },
    setForeground(active) {
      foreground = active === true;
      if (!foreground) clearRecovery(false);
      else if (state !== 'connected') scheduleRecovery();
    },
    invalidateAccount() {
      accountKey = null;
      invalidate();
    },
    start() {
      if (!alive || !accountKey)
        return Promise.reject(new ChatDataError('session_unavailable'));
      if (owner?.starting) return owner.starting;
      if (owner && state === 'connected')
        return Promise.resolve({ accepted: true });
      if (owner) return Promise.reject(new ChatDataError('connection_busy'));
      clearRecovery(false);
      const ctx = {
        generation,
        cycle: 0,
        connection: null,
        dirty: false,
        reconcileAll: false,
        dirtyRooms: new Set(),
        reconciling: null,
      };
      owner = ctx;
      state = 'connecting';
      error = null;
      ctx.starting = (async () => {
        try {
          await cleanup;
          if (!current(ctx)) return { accepted: false };
          if (retired.size)
            throw new ChatDataError('connection_cleanup_failed');
          const accessToken = createAccessTokenFactory();
          ctx.connection = createConnection({
            accessTokenFactory: async () => {
              if (!current(ctx)) throw new ChatDataError('session_unavailable');
              const value = await accessToken();
              if (!current(ctx)) throw new ChatDataError('session_unavailable');
              return value;
            },
          });
          ctx.receive = dto => {
            if (!current(ctx) || state !== 'connected') return;
            try {
              parseChatMessage(dto);
              if (
                typeof dto.createdAt !== 'string' ||
                !Number.isFinite(Date.parse(dto.createdAt))
              )
                return;
            } catch {
              return;
            }
            // New roomId is a hint, not authority. Keep authorized REST recovery;
            // legacy events without roomId retain the safe broad reconciliation.
            if (
              Object.hasOwn(dto, 'roomId') &&
              (!validRoomId(dto.roomId) ||
                !rooms.get(dto.roomId)?.refs ||
                rooms.get(dto.roomId)?.blocked)
            )
              return;
            const record = rooms.get(dto.roomId);
            const room = store.getSnapshot().rooms[dto.roomId]?.room;
            if (
              record &&
              room &&
              dto.senderRole !== room.myRole &&
              clearTyping(record)
            )
              publish();
            reconcile(ctx, validRoomId(dto.roomId) ? dto.roomId : undefined)
              .catch(() => { });
          };
          ctx.typing = dto => {
            if (
              !current(ctx) ||
              state !== 'connected' ||
              !validRoomId(dto?.roomId) ||
              typeof dto.active !== 'boolean'
            )
              return;
            const record = rooms.get(dto.roomId);
            const room = store.getSnapshot().rooms[dto.roomId]?.room;
            if (
              !record?.joined ||
              record.blocked ||
              room?.status !== 'Active' ||
              !['User1', 'User2'].includes(dto.senderRole) ||
              dto.senderRole === room.myRole
            )
              return;
            const wasTyping = clearTyping(record);
            if (dto.active) {
              record.typingTimer = setTimer(() => {
                record.typingTimer = null;
                publish();
              }, 3600);
            }
            if (wasTyping !== dto.active) publish();
          };
          ctx.joined = () => {
            /* JoinedRoom alone never grants room authority. */
          };
          if (store.loadReveal)
            ctx.reveal = dto => {
              if (
                !current(ctx) ||
                state !== 'connected' ||
                !validRoomId(dto?.roomId) ||
                !Number.isSafeInteger(dto.revision) ||
                !Number.isSafeInteger(dto.epoch) ||
                !rooms.get(dto.roomId)?.refs ||
                rooms.get(dto.roomId)?.blocked
              )
                return;
              const value = store.getSnapshot().reveals?.[dto.roomId]?.value;
              if (value && dto.revision <= value.revision) return;
              // Notification carries no identity and never grants access; reconcile via the same private HTTP owner.
              if (store.loadReveal)
                (async () => {
                  await store.loadReveal(dto.roomId);
                  if (
                    current(ctx) &&
                    rooms.get(dto.roomId)?.refs &&
                    (store.getSnapshot().reveals?.[dto.roomId]?.value
                      ?.revision ?? -1) < dto.revision
                  )
                    await store.loadReveal(dto.roomId);
                })().catch(() => { });
            };
          if (ctx.reveal)
            ctx.connection.on('IdentityRevealChanged', ctx.reveal);
          if (store.refreshMessage) {
            const versions = new Map();
            ctx.messageChanged = dto => {
              if (
                !current(ctx) ||
                state !== 'connected' ||
                !validRoomId(dto?.roomId) ||
                !validRoomId(dto?.messageId) ||
                !Number.isSafeInteger(dto.version) ||
                dto.version < 1 ||
                !rooms.get(dto.roomId)?.refs ||
                rooms.get(dto.roomId)?.blocked
              )
                return;
              const cached = store
                .getSnapshot()
                .transcripts[dto.roomId]?.messages.find(
                  x => x.messageId === dto.messageId,
                );
              if (!cached || (cached.version || 0) >= dto.version) return;
              const key = dto.roomId + ':' + dto.messageId;
              if ((versions.get(key) || 0) >= dto.version) return;
              // REST authorizes and projects the current version; no event can directly mutate text.
              (async () => {
                await store.refreshMessage(dto.roomId, dto.messageId);
                if (!current(ctx)) return;
                const value = store
                  .getSnapshot()
                  .transcripts[dto.roomId]?.messages.find(
                    x => x.messageId === dto.messageId,
                  );
                if ((value?.version || 0) < dto.version)
                  await store.refreshMessage(dto.roomId, dto.messageId);
                if (current(ctx)) {
                  const actual = store
                    .getSnapshot()
                    .transcripts[dto.roomId]?.messages.find(
                      x => x.messageId === dto.messageId,
                    );
                  versions.set(key, actual?.version || 0);
                }
              })().catch(() => { });
            };
            ctx.connection.on('MessageChanged', ctx.messageChanged);
          }
          if (store.sharingRequest && store.refreshMessage) {
            const sharingVersions = new Map();
            const sharingFlights = new Map();
            ctx.sharing = dto => {
              if (
                current(ctx) &&
                state === 'connected' &&
                validRoomId(dto?.roomId) &&
                validRoomId(dto?.messageId) &&
                rooms.get(dto.roomId)?.refs &&
                !rooms.get(dto.roomId)?.blocked
              ) {
                const key = `${dto.roomId}:${dto.messageId}`;
                const version = Number.isSafeInteger(dto.version) && dto.version >= 0
                  ? dto.version : 0;
                if ((sharingVersions.get(key) ?? -1) >= version) return;
                sharingVersions.set(key, version);
                while (sharingVersions.size > 256)
                  sharingVersions.delete(sharingVersions.keys().next().value);
                if (sharingFlights.has(key)) return;
                // The event is only an invalidation hint. Read this message
                // through the authorized REST endpoint instead of reloading a
                // whole transcript page for every location version.
                const refresh = (async () => {
                  for (let attempt = 0; attempt < 2 && current(ctx); attempt += 1) {
                    const receipt = await store.refreshMessage(
                      dto.roomId, dto.messageId, { appendIfMissing: true },
                    );
                    if (!receipt?.accepted) break;
                    const wanted = sharingVersions.get(key);
                    const latest = store.getSnapshot().transcripts[dto.roomId]?.messages
                      ?.find(message => message.messageId === dto.messageId);
                    if (latest && latest.version >= wanted) return;
                  }
                  sharingVersions.delete(key);
                })().catch(() => sharingVersions.delete(key)).finally(() => {
                  sharingFlights.delete(key);
                });
                sharingFlights.set(key, refresh);
              }
            };
            ctx.connection.on('SharingChanged', ctx.sharing);
          }
          // Account-scoped inbox notification.
          // This is only a change signal, never message authority.
          const recentInboxAlerts = new Set();
          ctx.inboxChanged = event => {
            if (!current(ctx) || state !== 'connected') return;

            inboxRevision += 1;
            publish();
            const id = event?.newMessageId;
            if (typeof id !== 'string' || !id || recentInboxAlerts.has(id)) return;
            if (recentInboxAlerts.size >= 100) {
              recentInboxAlerts.delete(recentInboxAlerts.values().next().value);
            }
            recentInboxAlerts.add(id);
            onIncomingMessage?.();
          };

          ctx.connection.on('InboxChanged', ctx.inboxChanged);

          ctx.connection.on('ReceiveMessage', ctx.receive);
          ctx.connection.on('RoomTypingChanged', ctx.typing);
          ctx.connection.on('JoinedRoom', ctx.joined);
          const attachCalling = () => {
            if (
              !calling ||
              !callingForeground ||
              !current(ctx) ||
              state !== 'connected'
            )
              return;
            const cycle = ctx.cycle;
            calling
              .attach((method, ...args) =>
                bounded(() => {
                  if (
                    !current(ctx) ||
                    ctx.cycle !== cycle ||
                    state !== 'connected'
                  )
                    throw new ChatDataError('session_unavailable');
                  return ctx.connection.invoke(method, ...args);
                }),
              )
              .catch(() => { });
          };
          if (calling) {
            ctx.attachCalling = attachCalling;
            ctx.callSignal = signal => {
              if (callingForeground && current(ctx) && state === 'connected')
                calling.receive(signal);
            };
            ctx.connection.on('CallSignal', ctx.callSignal);
          }
          ctx.connection.onreconnecting(() => {
            if (!current(ctx)) return;
            ctx.cycle += 1;
            state = 'reconnecting';
            clearRecovery(false);
            calling?.detach(true);
            for (const record of rooms.values()) {
              clearTyping(record);
              record.joined = false;
              record.job = null;
              if (!record.blocked) record.status = 'pending';
            }
            publish();
          });
          ctx.connection.onreconnected(() => {
            if (!current(ctx)) return;
            state = 'connected';
            clearRecovery(false);
            attachCalling();
            error = null;

            // Messages may have arrived while SignalR was disconnected.
            // Request an authoritative inbox refresh in the next layer.
            inboxRevision += 1;
            ctx.recovery = recover(ctx);
            ctx.recovery.catch(() => { });
            publish();
          });
          ctx.connection.onclose(problem => {
            if (!current(ctx)) return;
            ctx.cycle += 1;
            state = problem ? 'failed' : 'disconnected';
            error = problem ? 'connection_closed' : null;
            for (const record of rooms.values()) record.joined = false;
            // Bounded automatic reconnect has ended. Explicit start may retry.
            retire(ctx, true);
            owner = null;
            clean();
            scheduleRecovery();
            publish();
          });
          const starting = Promise.resolve().then(() => ctx.connection.start());
          starting.then(
            () => {
              if (!current(ctx)) {
                retired.add(ctx);
                clean();
              }
            },
            () => { },
          );
          await bounded(() => starting);
          if (!current(ctx)) return { accepted: false };
          state = 'connected';
          clearRecovery(false);
          attachCalling();
          await recover(ctx);
          return { accepted: current(ctx) };
        } catch (problem) {
          if (!current(ctx)) return { accepted: false };
          const failureCode = problem instanceof ChatDataError ? problem.code : null;
          if (['unauthorized', 'session_unavailable'].includes(failureCode)) {
            accountKey = null;
            store.invalidateAccount();
            invalidate();
            return { accepted: false };
          }
          state = 'failed';
          error = 'connection_start_failed';
          if (ctx.connection) retire(ctx);
          owner = null;
          clean();
          scheduleRecovery();
          return { accepted: false };
        } finally {
          ctx.starting = null;
          publish();
        }
      })();
      publish();
      return ctx.starting;
    },
    watchRoom(roomId) {
      if (!alive || !accountKey) throw new ChatDataError('session_unavailable');
      if (!validRoomId(roomId)) throw new ChatDataError('invalid_request');
      let record = rooms.get(roomId);
      if (!record) {
        record = {
          refs: 0,
          joined: false,
          status: 'pending',
          recovering: false,
          error: null,
          blocked: false,
          historyGapPossible: false,
          job: null,
        };
        rooms.set(roomId, record);
      }
      record.refs += 1;
      const ctx = owner;
      const ready =
        ctx && state === 'connected' && !record.blocked
          ? join(ctx, roomId, record)
          : Promise.resolve();
      let released = false;
      publish();
      return Object.freeze({
        ready,
        release() {
          if (released) return;
          released = true;
          if (rooms.get(roomId) !== record) return;
          record.refs -= 1;
          if (record.refs) return;
          clearTyping(record);
          if (
            record.localTyping &&
            record.joined &&
            owner?.connection &&
            state === 'connected'
          )
            owner.connection.invoke('SetTyping', roomId, false).catch(() => { });
          rooms.delete(roomId);
          const wasJoined = record.joined;
          record.joined = false;
          // Ordered behind a pending join, so late JoinRoom cannot undo LeaveRoom.
          const active = owner;
          const cycle = active?.cycle;
          if (
            active?.connection &&
            current(active) &&
            (wasJoined || record.job)
          ) {
            Promise.resolve(record.job)
              .then(async () => {
                if (
                  current(active) &&
                  active.cycle === cycle &&
                  !rooms.has(roomId)
                )
                  await invoke(active, 'LeaveRoom', roomId);
              })
              .catch(() => {
                if (!current(active)) return;
                error = 'room_leave_failed';
                publish();
              });
          }
          publish();
          if (!hasRecoveryDemand()) clearRecovery(true);
        },
      });
    },
    async retryRoom(roomId) {
      const record = rooms.get(roomId);
      if (record?.status === 'closed') return;
      if (!record || !owner || state !== 'connected') return;
      record.blocked = false;
      record.error = null;
      if (record.joined) {
        const result = await store.reconcileMessages(roomId);
        if (result?.accepted && rooms.get(roomId) === record && record.refs) {
          record.status = 'joined';
          record.error = null;
          record.historyGapPossible = true;
        }
      } else {
        await join(owner, roomId, record);
      }
      if (record.refs && !record.blocked && record.error) scheduleRecovery();
      publish();
    },
    reconcile() {
      return owner ? reconcile(owner) : Promise.resolve();
    },
    async flush() {
      const ctx = owner;
      await ctx?.starting;
      await ctx?.recovery;
      await ctx?.reconciling;
      await recoveryFlight;
      await cleanup;
      await Promise.all([...roomClosures]);
    },
    stop() {
      return invalidate();
    },
    retryCleanup() {
      return clean();
    },
    getSnapshot() {
      return Object.freeze({
        state,
        error,
        cleanupError,
        inboxRevision,
        reconciliationPending: !!owner?.dirty,
        rooms: Object.freeze(
          Object.fromEntries(
            [...rooms].map(([id, r]) => [
              id,
              Object.freeze({
                status: r.status,
                error: r.error,
                subscriptions: r.refs,
                recovering: r.recovering,
                ...(r.typingTimer != null ? { partnerTyping: true } : {}),
                historyGapPossible: r.historyGapPossible,
              }),
            ]),
          ),
        ),
      });
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async dispose() {
      accountKey = null;
      clearRecovery(true);
      const done = invalidate();
      alive = false;
      listeners.clear();
      return done;
    },
  };
  return Object.freeze(methods);
}
