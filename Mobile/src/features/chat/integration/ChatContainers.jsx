import { useSecureSharing } from './useSecureSharing';
import { useRoomTyping } from './useRoomTyping';
import React, { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import List from '../screens/ChatRoomListScreen';
import Chat from '../screens/AnonymousChatScreen';
import Details from '../screens/ChatRoomDetailsScreen';
import History from '../screens/ChatHistoryScreen';
import Report from '../screens/ReportUserScreen';
import Unmatch from '../screens/UnmatchConfirmationScreen';
import Reveal from '../screens/AffinityIdentityRevealScreen';
import Revealed from '../screens/RevealedChatScreen';
import { revealAccess } from './revealAccess';
import { useTranslation } from '../../../shared/i18n';
import { revealedAccess, roomScope } from '../components/presentationAccess';
import { validRoomId } from '../data/chatApi';
import { useChatUI } from './ChatUIProvider';
import { moderationNotice } from './moderationNotice';

function errorText(code, t) {
  if (['forbidden', 'not_found'].includes(code))
    return t('chat.accessUnavailable');
  if (['unauthorized', 'session_unavailable'].includes(code))
    return t('chat.sessionUnavailable');
  if (code === 'not_closed') return t('history.unavailable');
  if (code === 'firestore_quota') return t('chat.firestoreQuota');
  return code ? t('chat.error') : false;
}
const foreground = () => !AppState?.currentState || AppState.currentState === 'active';
export const shouldPollIdentityReveal = (status, connectionState) =>
  status !== 'Revealed' && connectionState !== 'connected';
export const IDENTITY_REVEAL_FALLBACK_INTERVAL_MS = 30000;
function relativeMessageTime(value, now, language) {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return undefined;

  const elapsed = Math.max(0, now - timestamp);
  const english = language === 'en';

  if (elapsed < 60000)
    return english ? 'Just now' : 'Vừa xong';

  if (elapsed < 3600000) {
    const minutes = Math.floor(elapsed / 60000);
    return english ? `${minutes}m` : `${minutes} phút`;
  }

  if (elapsed < 86400000) {
    const hours = Math.floor(elapsed / 3600000);
    return english ? `${hours}h` : `${hours} giờ`;
  }

  const days = Math.floor(elapsed / 86400000);
  if (days === 1) return english ? '1d' : '1 ngày';

  return english ? `${days}d` : `${days} ngày`;
}
export function ChatRoomListContainer({ onOpenRoom, safeAreaEdges, focused = true }) {
  const {
    integration,
    scope,
    data,
    transport,
    isCurrent,
  } = useChatUI();
  const { t, language } = useTranslation();
  const { store } = integration;

  const inboxRevision = transport?.inboxRevision ?? 0;
  const inboxRefresh = useRef({ timer: null, nextAt: 0 });
  const revealRefresh = useRef({ wasFocused: false, lastStartedAt: 0, flight: null });

  useEffect(() => {
    const state = revealRefresh.current;
    const refresh = () => {
      if (!focused || !scope || data.moderation?.chatRestricted === true ||
          !store.refreshRevealedProfiles || !foreground()) return;
      if (!store.getSnapshot().list.loaded) return;
      if (state.flight) return;
      // Coalesce the navigation-focus and AppState-active signals that can be
      // emitted together when the app returns from background.
      if (Date.now() - state.lastStartedAt < 1500) return;
      state.lastStartedAt = Date.now();
      state.flight = store.refreshRevealedProfiles()
        .catch(() => ({ accepted: false }))
        .finally(() => { state.flight = null; });
    };
    if (focused && !state.wasFocused) refresh();
    state.wasFocused = focused;
    if (!focused || !scope) return undefined;
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') refresh();
    });
    return () => subscription?.remove?.();
  }, [data.moderation?.chatRestricted, focused, scope, store]);

  const [clockNow, setClockNow] = useState(Date.now());

  useEffect(() => {
    if (!scope || !focused) return;

    setClockNow(Date.now());

    const timer = setInterval(() => {
      setClockNow(Date.now());
    }, 60000);

    return () => clearInterval(timer);
  }, [scope, focused]);

  const summariesByRoomId = scope
    ? Object.fromEntries(
      data.list.rooms.map(room => [
        room.roomId,
        {
          lastMessageText:
            room.lastMessageRecalled === true
              ? language === 'en'
                ? 'Message recalled'
                : 'Tin nhắn đã thu hồi'
              : room.lastMessageText,

          lastMessageTimeLabel: room.lastMessageAt
            ? relativeMessageTime(
              room.lastMessageAt,
              clockNow,
              language,
            )
            : undefined,

          unreadCount:
            Number.isSafeInteger(room.unreadCount) &&
              room.unreadCount >= 0
              ? room.unreadCount
              : undefined,
        },
      ]),
    )
    : {};
  const canShowReveals = !!scope && data.moderation?.chatRestricted !== true;
  const candidates = canShowReveals && focused && store.loadReveal
    ? data.list.rooms.filter(room => room.status === 'Active' && room.revealAvailable)
    : [];
  const candidateKey = JSON.stringify(candidates.map(room => room.roomId));
  useEffect(() => {
    let active = true;
    // Read only rooms advertised by the current page. Bound the authorization
    // work and discard the queue when the list or account goes out of scope.
    const pending = JSON.parse(candidateKey);
    const next = async () => {
      while (active && foreground() && pending.length && integration.session.getSnapshot().accountKey === scope) {
        const id = pending.shift();
        if (store.getSnapshot().reveals[id]?.value) continue;
        try { await store.loadReveal(id); }
        catch (error) { if (error.code === 'firestore_quota') active = false; }
      }
    };
    next();
    next();
    return () => { active = false; };
  }, [candidateKey, integration, scope, store]);
  useEffect(() => {
    if (
      scope &&
      focused &&
      !store.getSnapshot().list.loaded &&
      !store.getSnapshot().list.loading
    )
      store.loadRooms().catch(() => { });
  }, [store, scope, focused]);
  // Refresh conversation summaries while the list is visible.
  // Never subscribe to every chat room or fetch message histories.
  // Refresh on inbox notifications or when returning
  // to the Conversations screen.
  useEffect(() => {
    const batch = inboxRefresh.current;
    return () => {
      if (batch.timer !== null) clearTimeout(batch.timer);
      batch.timer = null;
      batch.nextAt = 0;
    };
  }, [scope, focused, store]);
  useEffect(() => {
    if (!scope || !focused) return;

    if (
      integration.session.getSnapshot().accountKey !== scope
    ) {
      return;
    }

    // Initial loading is handled by the existing effect.
    if (!store.getSnapshot().list.loaded) return;

    const batch = inboxRefresh.current;
    if (batch.timer !== null) return;
    const refresh = () => {
      batch.timer = null;
      if (!foreground() || integration.session.getSnapshot().accountKey !== scope) return;
      if (store.getSnapshot().list.loading) {
        // Let the current response finish before refreshing for this event.
        batch.timer = setTimeout(refresh, 1000);
        return;
      }
      batch.nextAt = Date.now() + 2000;
      store.refreshInbox().catch(() => {});
    };
    batch.timer = setTimeout(refresh, Math.max(400, batch.nextAt - Date.now()));
  }, [scope, focused, inboxRevision, integration, store]);
  return (
    <List
      key={scope || 'unavailable'}
      safeAreaEdges={safeAreaEdges}
      rooms={scope ? data.list.rooms : []}
      summariesByRoomId={summariesByRoomId}
      reveals={canShowReveals ? data.reveals : undefined}
      privateLabelsByRoomId={scope ? data.privateLabelsByRoomId : {}}
      filter={data.filter}
      onFilterChange={filter => {
        if (isCurrent()) store.setFilter(filter);
      }}
      nextCursor={scope ? data.list.nextCursor : null}
      paginationHint={
        scope && data.list.nextCursor ? t('chat.loadedRoomsOnly') : undefined
      }
      loading={!!scope && data.list.loading}
      error={errorText(
        !scope
          ? 'session_unavailable'
          : !data.list.loaded || data.list.error === 'firestore_quota'
            ? data.list.error
            : null,
        t,
      )}
      onRetry={() => {
        if (isCurrent()) return store.refreshInbox().catch(() => { });
      }}
      onLoadMore={cursor => {
        if (!isCurrent() || cursor !== store.getSnapshot().list.nextCursor)
          return Promise.resolve({ accepted: false });
        return store.loadNextRooms(); // Existing row footer owns page error/retry UX.
      }}
      onOpenRoom={roomId => {
        const selected = store
          .getSnapshot()
          .list.rooms.find(room => room.roomId === roomId);
        if (isCurrent() && roomScope(selected, roomId)) onOpenRoom?.(roomId);
      }}
    />
  );
}

/** Local operation receipts/errors only; all room/message data stays in the one
 * existing store. No HTTP call or connection is created during render.
 */
function useRoom(
  roomId,
  kind,
  isFocused = () => true,
  conversationFocused = true,
) {
  const focusedRoom = useRef(isFocused);
  focusedRoom.current = isFocused;
  const view = useChatUI();
  const { integration, scope, data, transport } = view;
  const { store, connection } = integration;
  const [failure, setFailure] = useState(null);
  const [busy, setBusy] = useState(null);
  const [retrying, setRetrying] = useState(null);
  const live = useRef(null);
  const failedAction = useRef('initial');
  const valid = ticket =>
    !!ticket &&
    ticket.roomId === roomId &&
    ticket.scope === scope &&
    live.current === ticket &&
    view.isCurrent();
  function run(ticket, task, action = 'initial') {
    if (!valid(ticket)) return Promise.resolve({ accepted: false });
    failedAction.current = action;
    setBusy(ticket);
    setFailure(null);
    return Promise.resolve()
      .then(() => (valid(ticket) ? task() : { accepted: false }))
      .catch(problem => {
        if (valid(ticket))
          setFailure({ ticket, code: problem.code || 'request_failed' });
        return { accepted: false };
      })
      .finally(() => {
        if (live.current === ticket) setBusy(null);
      });
  }
  useEffect(() => {
    const ticket = { roomId, scope };
    live.current = ticket;
    failedAction.current = 'initial';
    setFailure(null);
    let watcher;
    let enforcementTimer;
    if (scope && validRoomId(roomId)) {
      store.loadModeration?.({ automatic: true }).catch(() => { });
      if (kind === 'conversation' && store.loadRoomAvailability) {
        const refresh = () => {
          if (valid(ticket) && foreground() && focusedRoom.current()) {
            store.loadRoomAvailability(roomId).catch(() => { });
          }
        };
        refresh();
        enforcementTimer = setInterval(refresh, 60000);
      }
      run(ticket, async () => {
        if (kind === 'details') return store.loadRoom(roomId);
        if (kind === 'evidence') return store.loadMessages(roomId);
        if (kind === 'history') return store.loadClosedHistory(roomId);
        // Keep the existing shared manager and its post-join history recovery.
        watcher = connection.watchRoom(roomId);
        connection.start().catch(() => {});
        watcher.ready.catch(() => {});
        const selected = store.getSnapshot().rooms[roomId]?.room;
        if (selected?.status === 'Closed')
          return store.loadClosedHistory(roomId);
        // The authenticated REST reader and writer do not have to wait for SignalR.
        return store.loadMessages(roomId);
      });
    }
    return () => {
      if (live.current === ticket) live.current = null;
      watcher?.release(); // subscription removal only, never Unmatch
      if (enforcementTimer) clearInterval(enforcementTimer);
    };
    // Language, transport notifications and store publication MUST NOT restart I/O.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integration, scope, roomId, kind]);
  const ticket = live.current;
  const currentTicket = ticket?.roomId === roomId && ticket?.scope === scope;
  const authorized = !!scope && roomScope(data.rooms[roomId]?.room, roomId);
  const selected = authorized ? data.rooms[roomId].room : undefined;
  const transcript = authorized ? data.transcripts[roomId] : null;
  // Only mark messages as read after an authorized transcript
  // is loaded and the conversation is in the foreground.
  const messages = transcript?.messages || [];
  const latestMessage = messages.length
    ? messages[messages.length - 1]
    : null;

  const latestMessageId = latestMessage?.messageId;

  const canMarkRead =
    kind === 'conversation' &&
    conversationFocused === true &&
    !!scope &&
    currentTicket &&
    authorized &&
    selected?.status === 'Active' &&
    transcript?.loaded === true &&
    transcript?.loading === false &&
    validRoomId(latestMessageId);

  useEffect(() => {
    if (!canMarkRead || typeof store.markRead !== 'function') return;
    if (!focusedRoom.current()) return;

    // The focused inbox refreshes after Back. Keep the acknowledgement
    // separate from refreshing the inbox for every displayed message.
    store.markRead(roomId, latestMessageId).catch(() => {});
  }, [canMarkRead, store, roomId, latestMessageId]);
  const code = !scope
    ? 'session_unavailable'
    : !validRoomId(roomId)
      ? 'invalid_request'
      : currentTicket && failure?.ticket === ticket && failedAction.current !== 'older' && !transcript?.loaded
        ? failure.code
        : data.rooms[roomId]?.error ||
        transcript?.error;
  const realtimeInterrupted = kind === 'conversation' &&
    (['failed', 'disconnected', 'reconnecting'].includes(transport.state) ||
      !!transport.rooms[roomId]?.error ||
      !!transport.rooms[roomId]?.recovering);
  const loadOlder = () =>
    run(
      ticket,
      () =>
        kind === 'history'
          ? store.loadClosedHistory(roomId, { older: true })
          : store.loadMessages(roomId, { older: true }),
      'older',
    );
  const retry = () => {
    if (!currentTicket || !valid(ticket)) return;
    if (retrying === ticket) return;
    store.loadModeration?.().catch(() => { });
    if (kind === 'conversation') store.loadRoomAvailability?.(roomId).catch(() => {});
    setRetrying(ticket);
    return run(ticket, async () => {
      if (kind === 'details') return store.loadRoom(roomId);
      if (kind === 'evidence') return store.loadMessages(roomId);
      if (kind === 'history') return store.loadClosedHistory(roomId);
      const history = store.reconcileMessages(roomId);
      const realtime = (async () => {
        if (transport.state !== 'connected') await connection.start();
        if (valid(ticket)) await connection.retryRoom(roomId);
      })();
      const [result] = await Promise.allSettled([history, realtime]);
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    }).finally(() => setRetrying(current => current === ticket ? null : current));
  };
  const scopedAction = callback =>
    callback &&
    ((id = roomId, ...args) => {
      if (
        valid(ticket) &&
        id === roomId &&
        roomScope(store.getSnapshot().rooms[roomId]?.room, roomId)
      )
        return callback(roomId, ...args);
    });
  return {
    scope,
    integration,
    reveal: data.reveals?.[roomId],
    draft: data.drafts?.[roomId] || '',
    setDraft: (value, expected) => {
      if (valid(ticket)) store.setDraft(roomId, value, expected);
    },
    mutationState: data.mutations?.[roomId],
    mutationsEnabled: view.mutationsEnabled,
    mutate:
      view.mutationsEnabled && typeof store.mutateRoom === 'function'
        ? (action, body) =>
          valid(ticket)
            ? store
              .mutateRoom(roomId, action, body)
              .then(receipt =>
                valid(ticket) ? receipt : { accepted: false },
              )
            : Promise.resolve({ accepted: false })
        : undefined,
    sendState: data.sends?.[roomId],
    moderation: data.moderation,
    partnerRestricted:
      data.availability?.[roomId]?.partnerTemporarilyUnableToSend === true,
    send:
      authorized &&
        selected?.status === 'Active' &&
        view.sendingEnabled &&
        typeof store.sendMessage === 'function'
        ? content => {
          if (!valid(ticket)) return Promise.resolve({ accepted: false });
          return store
            .sendMessage(roomId, content)
            .then(receipt => (valid(ticket) ? receipt : { accepted: false }))
            .finally(() => {
              if (valid(ticket)) store.loadModeration?.().catch(() => { });
            });
        }
        : undefined,
    reconcileSend: () => {
      return valid(ticket)
        ? store.reconcileSend(roomId)
        : Promise.resolve({ accepted: false, outcome: 'not_submitted' });
    },
    mutateMessage:
      typeof store.mutateMessage === 'function'
        ? (messageId, action, content, version) => {
          if (!valid(ticket)) return Promise.resolve({ accepted: false });
          return store
            .mutateMessage(roomId, messageId, action, content, version)
            .then(receipt => (valid(ticket) ? receipt : { accepted: false }));
        }
        : undefined,
    room: selected,
    messages: transcript?.messages || [],
    nextCursor: transcript?.nextCursor || null,
    loading:
      !!scope &&
      currentTicket &&
      (busy === ticket ||
        !!data.rooms[roomId]?.loading ||
        !!transcript?.loading),
    code,
    initialLoading: !transcript?.loaded && currentTicket && (busy === ticket || transcript?.loading),
    olderError: transcript?.olderError,
    loadingOlder: busy === ticket && failedAction.current === 'older' && currentTicket,
    realtimeInterrupted,
    retrying: retrying === ticket,
    loadOlder,
    retry,
    scopedAction,
    connectionStatus:
      transport.state === 'failed' ? 'disconnected' : transport.state,
  };
}
function currentSendCode(state) {
  let sendCode = state.sendState?.error;
  if (
    sendCode === 'moderation_review' &&
    state.sendState?.caseId &&
    state.sendState.caseId === state.moderation?.latestCaseId
  ) {
    if (state.moderation.caseStatus === 'Confirmed')
      sendCode = 'moderation_blocked';
    if (state.moderation.caseStatus === 'Dismissed')
      sendCode = 'moderation_dismissed';
  }
  return sendCode;
}
export function AnonymousChatContainer({
  roomId,
  isFocused = () => true,
  conversationFocused = true,
  onBack,
  onOpenDetails,
  onModerationDetails,
  formatMessageTime,
}) {
  const state = useRoom(
    roomId,
    'conversation',
    isFocused,
    conversationFocused,
  );
  const sharing = useSecureSharing(state, roomId, isFocused);
  const { session, store, connection } = state.integration;
  const focused = useRef(isFocused);
  focused.current = isFocused;
  useEffect(() => {
    if (!state.scope || !store.loadReveal) return;
    const refresh = () => {
      if (foreground() && focused.current() && session.getSnapshot().accountKey === state.scope)
        store.loadReveal(roomId).catch(() => { });
    };
    refresh();
  }, [roomId, session, store, state.scope]);
  const access = revealAccess(state.room, state.reveal);
  const calling = connection.calling;
  const canCall =
    revealedAccess(state.room, access) &&
    !state.moderation?.chatRestricted &&
    calling?.getSnapshot().available;
  const startCall = kind => {
    const activeSession = session.getSnapshot();
    if (
      !focused.current() ||
      activeSession.accountKey !== state.scope ||
      activeSession.status !== 'authenticated'
    )
      return;
    const current = store.getSnapshot();
    const room = current.rooms[roomId]?.room;
    if (
      !current.moderation?.chatRestricted &&
      revealedAccess(room, revealAccess(room, current.reveals?.[roomId])) &&
      calling.getSnapshot().available
    )
      return calling.start(roomId, kind);
  };
  const { t, language } = useTranslation();
  const sendCode = currentSendCode(state);
  const transport = connection.getSnapshot();
  const typing = useRoomTyping(
    connection,
    roomId,
    state.scope,
    conversationFocused &&
    !!state.send &&
    !state.moderation?.chatRestricted &&
    state.connectionStatus === 'connected',
  );
  return (
    <Chat
      key={state.scope || 'unavailable'}
      room={state.room}
      access={access}
      conversationFocused={conversationFocused}
      onCall={canCall ? startCall : undefined}
      draftValue={state.draft}
      onDraftChange={(value, expected) => {
        state.setDraft(value, expected);
        if (isFocused() && expected === undefined) typing.input(value);
      }}
      partnerTyping={
        conversationFocused &&
        typing.foreground &&
        transport.state === 'connected' &&
        transport.rooms[roomId]?.partnerTyping === true
      }
      messages={state.messages}
      onOpenAttachments={sharing.open}
      onOpenSharing={sharing.openMessage}
      mediaPreviews={sharing.previews}
      sharingCards={sharing.cards}
      sharingControls={sharing.controls}
      onMutateMessage={
        state.mutateMessage
          ? (...args) =>
            isFocused()
              ? state
                .mutateMessage(...args)
                .then(receipt =>
                  isFocused() ? receipt : { accepted: false },
                )
              : Promise.resolve({ accepted: false })
          : undefined
      }
      nextCursor={state.nextCursor}
      onLoadOlder={state.loadOlder}
      onRetry={state.retry}
      loading={state.initialLoading}
      error={state.code ? state.messages.length && state.code !== 'firestore_quota' ? t('chat.refreshError') : errorText(state.code, t) : false}
      olderError={!!state.olderError}
      loadingOlder={state.loadingOlder}
      realtimeInterrupted={state.realtimeInterrupted}
      retrying={state.retrying}
      authorizedRest={!!state.send}
      onSend={
        state.send &&
        (content => {
          typing.stop();
          return state.send(content);
        })
      }
      sending={state.sendState?.loading}
      sendBlocked={
        state.moderation?.chatRestricted ||
        state.sendState?.outcome === 'uncertain' ||
        state.mutationState?.loading ||
        state.mutationState?.outcome === 'uncertain'
      }
      onReviewSend={
        state.moderation?.chatRestricted ? undefined : state.reconcileSend
      }
      sendReconciliationLoading={state.sendState?.reconciling === true}
      sendError={
        state.sendState?.error === 'chat_restricted' &&
          state.moderation?.chatRestricted
          ? false
          : state.sendState?.outcome === 'uncertain'
            ? t('chat.sendUncertain')
            : sendCode
              ? t(
                [
                  'moderation_review',
                  'moderation_blocked',
                  'moderation_dismissed',
                  'chat_restricted',
                  'moderation_unavailable',
                  'moderation_length',
                ].includes(sendCode)
                  ? `moderation.${sendCode}`
                  : 'chat.sendError',
              )
              : false
      }
      moderationNotice={moderationNotice(state.moderation, t, language)}
      safetyState={
        state.moderation?.chatRestricted
          ? 'restricted'
          : sendCode === 'moderation_review'
            ? 'review'
            : state.moderation?.confirmedCount > 0 ||
              sendCode === 'moderation_blocked'
              ? 'warning'
              : undefined
      }
      reviewHeld={['moderation_review', 'moderation_blocked'].includes(
        sendCode,
      )}
      onModerationDetails={onModerationDetails}
      partnerTemporarilyUnableToSend={state.partnerRestricted}
      connectionStatus={state.connectionStatus}
      onBack={onBack}
      onRoomActions={state.scopedAction(onOpenDetails)}
      formatMessageTime={formatMessageTime}
    />
  );
}
export function ChatRoomDetailsContainer({
  roomId,
  onBack,
  onConversation,
  onHistory,
  onConversations,
  safeAreaEdges,
  onReport,
  onUnmatchConfirmation,
  onReveal,
}) {
  const state = useRoom(roomId, 'details');
  const { t } = useTranslation();
  const { store } = state.integration;
  const active = state.room?.status === 'Active';
  useEffect(() => {
    if (active && state.scope && store.loadReveal)
      store.loadReveal(roomId).catch(() => { });
  }, [active, roomId, state.scope, store]);
  return (
    <Details
      key={`${state.scope || ''}:${roomId}`}
      room={state.room}
      access={revealAccess(state.room, state.reveal)}
      loading={state.loading}
      error={errorText(state.code, t)}
      onRetry={state.retry}
      onBack={onBack}
      onSaveNickname={store.saveNickname && state.scope
        ? state.scopedAction((id, value) => store.saveNickname(id, value)) : undefined}
      onConversation={state.scopedAction(onConversation)}
      onHistory={state.scopedAction(onHistory)}
      onConversations={onConversations}
      onReport={
        state.mutationsEnabled ? state.scopedAction(onReport) : undefined
      }
      onReveal={
        state.integration.store.loadReveal
          ? state.scopedAction(onReveal)
          : undefined
      }
      onUnmatchConfirmation={
        state.mutationsEnabled
          ? state.scopedAction(onUnmatchConfirmation)
          : undefined
      }
      safeAreaEdges={safeAreaEdges}
    />
  );
  // Only explicitly opted-in development containers receive mutation navigation.
}
/** Existing screens, one store/coordinator, no local mutation or token authority. */
export function RoomMutationContainer({
  roomId,
  messageId,
  kind,
  onBack,
  onClosed,
  isFocused = () => true,
}) {
  const state = useRoom(roomId, messageId ? 'evidence' : 'details');
  const { t } = useTranslation();
  const mutation = state.mutationState;
  const blocked = ['uncertain', 'confirmed'].includes(mutation?.outcome);
  const notice =
    mutation?.outcome === 'confirmed'
      ? t('chat.mutationConfirmed')
      : mutation?.outcome === 'uncertain'
        ? t('chat.mutationUncertain')
        : undefined;
  const submit = state.mutate
    ? (id, body) => {
      if (id !== roomId || !isFocused()) return;
      state.mutate(kind, body).then(receipt => {
        if (receipt.accepted && isFocused()) onClosed?.(roomId);
      });
    }
    : undefined;
  const common = {
    roomId,
    room: state.room,
    onBack,
    notice,
    onReview: mutation?.outcome === 'uncertain' ? state.retry : undefined,
    loading: state.loading || mutation?.loading,
    blocked,
    error:
      mutation?.outcome === 'uncertain'
        ? false
        : errorText(state.code || mutation?.error, t),
  };
  const evidence = state.messages.find(
    message => message.messageId === messageId,
  );
  return kind === 'unmatch' ? (
    <Unmatch
      key={state.scope || 'unavailable'}
      {...common}
      onCancel={onBack}
      onConfirm={submit}
    />
  ) : (
    <Report
      key={state.scope || 'unavailable'}
      {...common}
      messageId={messageId}
      evidence={
        evidence
          ? { roomId, messageId, senderRole: evidence.senderRole }
          : undefined
      }
      closureConfirmationRequired
      onSubmit={submit}
    />
  );
}
export function ChatHistoryContainer({
  roomId,
  onBack,
  formatMessageTime,
  safeAreaEdges,
}) {
  const state = useRoom(roomId, 'history');
  const { t } = useTranslation();
  return (
    <History
      roomId={roomId}
      room={state.room?.status === 'Closed' ? state.room : undefined}
      messages={state.room?.status === 'Closed' ? state.messages : []}
      nextCursor={state.nextCursor}
      onLoadOlder={state.loadOlder}
      onRetry={state.retry}
      loading={state.loading}
      error={errorText(state.code, t)}
      onBack={onBack}
      formatMessageTime={formatMessageTime}
      olderError={!!state.olderError}
      loadingOlder={state.loadingOlder}
      safeAreaEdges={safeAreaEdges}
    />
  );
}

/** Existing room/session owner; no identity or authorization is accepted from routes. */
export function IdentityRevealContainer({
  roomId,
  onBack,
  onContinue,
  onEditProfile,
  isFocused = () => true,
}) {
  const state = useRoom(roomId, 'details');
  const session = state.integration.session;
  const focused = useRef(isFocused);
  focused.current = isFocused;
  const { t } = useTranslation();
  const { store, connection } = state.integration;
  useEffect(() => {
    if (!state.scope || !store.loadReveal) return;
    let active = true;
    const refresh = () => {
      if (
        active &&
        foreground() &&
        focused.current() &&
        session.getSnapshot().accountKey === state.scope
      )
        store.loadReveal(roomId).catch(() => { });
    };
    refresh();
    // Realtime RevealChanged is primary. Poll only as a slower fallback.
    const timer = setInterval(() => {
      const value = store.getSnapshot().reveals[roomId]?.value;
      if (shouldPollIdentityReveal(value?.status, connection.getSnapshot().state))
        refresh();
    }, IDENTITY_REVEAL_FALLBACK_INTERVAL_MS);
    const watcher = connection.watchRoom(roomId);
    connection
      .start()
      .then(() => watcher.ready)
      .catch(() => { });
    return () => {
      active = false;
      clearInterval(timer);
      watcher.release();
    };
  }, [store, connection, session, state.scope, roomId]);
  const access = revealAccess(state.room, state.reveal);
  const current = () =>
    isFocused() &&
    state.scope &&
    state.integration.session.getSnapshot().accountKey === state.scope &&
    state.integration.session.getSnapshot().status === 'authenticated';
  const change = (id, action, nameVersion, epoch, fields) => {
    if (current() && id === roomId)
      store.changeReveal?.(id, action, nameVersion, epoch, fields).catch(() => { });
  };
  return (
    <Reveal
      key={state.scope || 'unavailable'}
      roomId={roomId}
      room={state.room}
      access={access}
      onBack={onBack}
      onEditProfile={onEditProfile}
      animate
      busy={state.loading || state.reveal?.mutating}
      error={
        state.code || state.reveal?.error ? t('reveal.requestError') : undefined
      }
      onRefresh={() => {
        if (current()) store.loadReveal?.(roomId).catch(() => { });
      }}
      onConsent={(id, body) =>
        change(id, 'consent', body.nameVersion, body.epoch, body.fields)
      }
      onCancel={id => change(id, 'cancel')}
      onContinue={async id => {
        if (!current() || id !== roomId || !store.loadReveal) return;
        try {
          const receipt = await store.loadReveal(id);
          if (
            current() &&
            receipt.accepted &&
            store.getSnapshot().reveals?.[id]?.value?.status === 'Revealed'
          )
            onContinue?.(id);
        } catch {
          /* Stay anonymous on failure. */
        }
      }}
    />
  );
}
export function RevealedChatContainer({
  roomId,
  onBack,
  onOpenDetails,
  onCall,
  onSharing,
  onModerationDetails,
  isFocused = () => true,
  conversationFocused = true,
}) {
  const state = useRoom(
    roomId,
    'conversation',
    isFocused,
    conversationFocused,
  );
  const sharing = useSecureSharing(state, roomId, isFocused);
  const session = state.integration.session;
  const focused = useRef(isFocused);
  focused.current = isFocused;
  const { t } = useTranslation();
  const store = state.integration.store;
  const connection = state.integration.connection;
  const transport = connection.getSnapshot();
  const typing = useRoomTyping(
    connection,
    roomId,
    state.scope,
    conversationFocused &&
    !!state.send &&
    !state.moderation?.chatRestricted &&
    state.connectionStatus === 'connected',
  );
  useEffect(() => {
    if (!state.scope || !store.loadReveal) return;
    if (foreground() && focused.current() && session.getSnapshot().accountKey === state.scope)
      store.loadReveal(roomId).catch(() => { });
    const appState = AppState.addEventListener('change', next => {
      if (next === 'active' && foreground() && focused.current() &&
          session.getSnapshot().accountKey === state.scope)
        store.loadReveal(roomId).catch(() => { });
    });
    return () => appState?.remove?.();
  }, [store, session, state.scope, roomId, conversationFocused]);
  const sendCode = currentSendCode(state);
  const access = revealAccess(state.room, state.reveal);
  if (access && sharing.open)
    access.capabilities = {
      ...access.capabilities,
      imageSharing: true,
      locationSharing: true,
    };
  const calling = state.integration.connection.calling;
  const canStartCall =
    access?.revealStatus === 'confirmed' &&
    !state.moderation?.chatRestricted &&
    calling?.getSnapshot().available;
  if (canStartCall)
    access.capabilities = {
      ...access.capabilities,
      voiceCall: true,
      videoCall: true,
    };
  return (
    <Revealed
      key={state.scope || 'unavailable'}
      roomId={roomId}
      room={state.room}
      access={access}
      messages={state.messages}
      onOpenAttachments={sharing.open}
      onOpenSharing={sharing.openMessage}
      mediaPreviews={sharing.previews}
      sharingCards={sharing.cards}
      sharingControls={sharing.controls}
      onMutateMessage={
        state.mutateMessage
          ? (...args) =>
            isFocused()
              ? state
                .mutateMessage(...args)
                .then(receipt =>
                  isFocused() ? receipt : { accepted: false },
                )
              : Promise.resolve({ accepted: false })
          : undefined
      }
      nextCursor={state.nextCursor}
      onLoadOlder={state.loadOlder}
      onBack={onBack}
      onCall={
        canStartCall
          ? (id, kind) => {
            if (
              isFocused() &&
              id === roomId &&
              session.getSnapshot().accountKey === state.scope
            )
              return calling.start(id, kind);
          }
          : onCall
      }
      onRoomActions={state.scopedAction(onOpenDetails)}
      conversationFocused={conversationFocused}
      partnerTyping={
        conversationFocused &&
        typing.foreground &&
        transport.state === 'connected' &&
        transport.rooms[roomId]?.partnerTyping === true
      }
      draftValue={state.draft}
      onDraftChange={(value, expected) => {
        state.setDraft(value, expected);
        if (isFocused() && expected === undefined) typing.input(value);
      }}
      onSend={
        state.send
          ? content => {
            typing.stop();
            return isFocused()
              ? state.send(content)
              : Promise.resolve({ accepted: false });
          }
          : undefined
      }
      sending={state.sendState?.loading}
      connectionStatus={state.connectionStatus}
      loading={state.initialLoading}
      onRetry={state.retry}
      olderError={!!state.olderError}
      loadingOlder={state.loadingOlder}
      realtimeInterrupted={state.realtimeInterrupted}
      retrying={state.retrying}
      authorizedRest={!!state.send}
      error={
        state.reveal?.error ? t('reveal.requestError') : state.code
          ? state.messages.length ? t('chat.refreshError') : errorText(state.code, t) : undefined
      }
      sendError={state.sendState?.outcome === 'uncertain' ? t('chat.sendUncertain')
        : sendCode && !['moderation_review', 'moderation_blocked', 'chat_restricted'].includes(sendCode)
          ? t(['moderation_dismissed', 'moderation_unavailable', 'moderation_length'].includes(sendCode)
            ? `moderation.${sendCode}` : 'chat.sendError') : undefined}
      onReviewSend={state.moderation?.chatRestricted ? undefined : state.reconcileSend}
      sendReconciliationLoading={state.sendState?.reconciling === true}
      onRestrictionInfo={onModerationDetails}
      safetyState={
        state.moderation?.chatRestricted
          ? 'restricted'
          : sendCode === 'moderation_review'
            ? 'review'
            : state.moderation?.confirmedCount > 0 ||
              sendCode === 'moderation_blocked'
              ? 'warning'
              : undefined
      }
      sendBlocked={
        state.moderation?.chatRestricted ||
        state.sendState?.outcome === 'uncertain'
      }
    />
  );
}
