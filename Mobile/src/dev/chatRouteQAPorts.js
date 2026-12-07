import { createSessionChatIntegration } from '../features/chat/data/sessionChatIntegration';
import { createSessionMatchingIntegration } from '../features/matching/data/sessionMatchingIntegration';
export const chatQAInput = account => ({
  email: `chat-${account}@example.invalid`,
  password: 'offline-chat-fixture',
});
export const CHAT_QA_APP_STATE = Object.freeze({
  currentState: 'active',
  addEventListener: () => ({ remove() {} }),
});
const reply = (status, body) => ({
  status,
  text: async () => JSON.stringify(body || {}),
});

/** No fetch fallback, native credentials, configuration or automatic sign-in. */
export function createChatRouteQAPorts({
  onAccountInvalidated,
  withMatching = false,
  withSending = false,
  withMutations = false,
  requestOverride,
} = {}) {
  if (!__DEV__) throw new Error('Development Chat QA unavailable');
  let saved = null;
  const connections = new Set();
  const sentMessages = new Map();
  const closedFixtureRooms = new Set();
  let reportSerial = 0;
  const queues = new Map(),
    reservations = new Map(),
    matchedRooms = new Map(),
    counters = new Map();
  let activeAccount = null,
    roomAccess = 'active';
  const tokenAccount = token =>
    /^offline-chat-(?:id|refresh)-([ab])$/.exec(token)?.[1];
  const room = (account, index) => ({
    roomId: `offline-${account}-room-${index}`,
    status: index === 3 ? 'Closed' : 'Active',
    myRole: index === 3 ? 'User1' : 'User2',
    partnerNickname: index === 3 ? 'Anonymous Panda' : 'Anonymous Fox',
    createdAt: '2026-11-01T09:00:00Z',
    lastActivityAt: '2026-11-01T09:01:00Z',
  });
  const availableRooms = account =>
    [
      ...[1, 2, 3].map(index => room(account, index)),
      ...[...matchedRooms.values()]
        .filter(value => value.account === account)
        .map(value => value.room),
    ].map(value =>
      closedFixtureRooms.has(value.roomId)
        ? { ...value, status: 'Closed' }
        : value,
    );
  const fetchImpl = async (url, options) => {
    if (!__DEV__) throw new Error('Development Chat QA unavailable');
    const target = new URL(url);
    const overridden = await requestOverride?.(url, options);
    if (overridden !== undefined) return overridden;
    if (
      target.origin === 'https://identitytoolkit.googleapis.com' &&
      target.pathname === '/v1/accounts:signInWithPassword' &&
      target.search === '?key=offline-chat-key'
    ) {
      const input = JSON.parse(options.body);
      const account = ['a', 'b'].find(
        id =>
          input.email === chatQAInput(id).email &&
          input.password === chatQAInput(id).password,
      );
      if (account) activeAccount = account;
      return account
        ? reply(200, {
            localId: account,
            idToken: `offline-chat-id-${account}`,
            refreshToken: `offline-chat-refresh-${account}`,
            expiresIn: '3600',
          })
        : reply(400, {});
    }
    if (
      target.origin === 'https://securetoken.googleapis.com' &&
      target.pathname === '/v1/token' &&
      target.search === '?key=offline-chat-key'
    ) {
      const encoded = /refresh_token=([^&]+)/.exec(options.body)?.[1];
      const account = tokenAccount(decodeURIComponent(encoded || ''));
      return account
        ? reply(200, {
            user_id: account,
            id_token: `offline-chat-id-${account}`,
            refresh_token: `offline-chat-refresh-${account}`,
            expires_in: '3600',
          })
        : reply(400, {});
    }
    if (target.origin !== 'http://127.0.0.1:5999')
      throw new Error('Unexpected offline Chat request');
    const account = tokenAccount(
      options.headers?.Authorization?.replace(/^Bearer /, ''),
    );
    if (!account) return reply(401);
    const mutation =
      /^\/api\/firebase-chat-rooms\/([^/]+)\/(reports|unmatch)$/.exec(
        target.pathname,
      );
    if (withMutations && options.method === 'POST' && mutation) {
      const id = decodeURIComponent(mutation[1]),
        action = mutation[2];
      const selected = availableRooms(account).find(
        value => value.roomId === id,
      );
      if (!selected || (matchedRooms.has(id) && roomAccess === 'denied'))
        return reply(403);
      const closed =
        selected.status === 'Closed' ||
        (matchedRooms.has(id) && roomAccess === 'closed');
      if (action === 'reports') {
        if (closed) return reply(409);
        const input = JSON.parse(options.body);
        if (
          !['User', 'Message'].includes(input.reportType) ||
          typeof input.reason !== 'string' ||
          !input.reason.trim() ||
          input.reason.length > 100 ||
          (input.description?.length || 0) > 1000
        )
          return reply(400);
        if (
          input.reportType === 'Message' &&
          input.reportedMessageId !== `${id}-message-1`
        )
          return reply(400);
        closedFixtureRooms.add(id);
        return reply(200, {
          reportId: `offline-report-${++reportSerial}`,
          roomStatus: 'Closed',
          message: 'Report submitted successfully.',
        });
      }
      closedFixtureRooms.add(id);
      return reply(200, {
        status: 'Closed',
        unmatched: !closed,
        message: closed
          ? 'Connection was already closed.'
          : 'Connection ended successfully.',
      });
    }
    if (
      withSending &&
      options.method === 'POST' &&
      target.pathname === '/api/firebase-chat-messages'
    ) {
      const input = JSON.parse(options.body);
      const selected = availableRooms(account).find(
        value => value.roomId === input.roomId,
      );
      if (!selected) return reply(403);
      if (matchedRooms.has(input.roomId) && roomAccess === 'denied')
        return reply(403);
      if (
        selected.status !== 'Active' ||
        (matchedRooms.has(input.roomId) && roomAccess === 'closed')
      )
        return reply(409);
      if (
        typeof input.content !== 'string' ||
        !input.content.trim() ||
        input.content.length > 2000 ||
        typeof input.idempotencyKey !== 'string' ||
        !/^[a-f0-9]{32}$/.test(input.idempotencyKey)
      )
        return reply(400);
      const messages = sentMessages.get(input.roomId) || [];
      const existing = messages.find(message => message.messageId === input.idempotencyKey);
      if (existing) {
        if (existing.senderRole !== selected.myRole || existing.content !== input.content.trim())
          return reply(409, { code: 'idempotency_conflict' });
        return reply(200, existing);
      }
      const message = {
        messageId: input.idempotencyKey,
        senderRole: selected.myRole,
        content: input.content.trim(),
        createdAt: '2026-11-01T09:02:00Z',
      };
      sentMessages.set(input.roomId, [
        ...messages,
        message,
      ]);
      return reply(200, message);
    }
    if (withMatching && options.method === 'POST') {
      const path = target.pathname,
        queue = queues.get(account);
      if (path === '/api/firebase-random-match/find') {
        if (!queue) {
          const serial = (counters.get(account) || 0) + 1;
          counters.set(account, serial);
          queues.set(account, { status: 'Waiting', serial });
        }
        const current = queues.get(account);
        return reply(200, {
          status: current.status === 'PendingReady' ? 'Reserved' : 'Waiting',
          reservationId: current.reservationId || null,
        });
      }
      if (path === '/api/firebase-random-match/heartbeat') {
        if (!queue)
          return reply(200, { status: 'NotSearching', reservationId: null });
        if (queue.status === 'Waiting') {
          Object.assign(queue, {
            status: 'PendingReady',
            reservationId: `offline-${account}-reservation-${queue.serial}`,
            expiresAt: Date.now() + 30000,
            localReady: false,
            partnerReady: false,
            account,
          });
          reservations.set(queue.reservationId, queue);
        }
        return reply(200, {
          status: 'Reserved',
          reservationId: queue.reservationId,
        });
      }
      if (path === '/api/firebase-random-match/cancel') {
        if (!queue) return reply(200, { status: 'NotSearching' });
        queue.status =
          queue.status === 'PendingReady' && Date.now() >= queue.expiresAt
            ? 'Expired'
            : 'Cancelled';
        queues.delete(account);
        return reply(200, { status: queue.status });
      }
      const ready = /^\/api\/firebase-match-reservations\/([^/]+)\/ready$/.exec(
        path,
      );
      if (ready) {
        const reservation = reservations.get(decodeURIComponent(ready[1]));
        if (!reservation)
          return reply(409, { error: 'Reservation not found.' });
        if (reservation.account !== account) return reply(403);
        if (reservation.status === 'Matched')
          return reply(200, { status: 'Matched', roomId: reservation.roomId });
        if (reservation.status !== 'PendingReady')
          return reply(409, { error: 'Reservation is no longer available.' });
        if (Date.now() >= reservation.expiresAt) {
          reservation.status = 'Expired';
          queues.delete(account);
          return reply(200, { status: 'Expired', roomId: null });
        }
        reservation.localReady = true;
        if (reservation.partnerReady) finish(reservation);
        return reply(200, {
          status: reservation.status === 'Matched' ? 'Matched' : 'Waiting',
          roomId: reservation.roomId || null,
        });
      }
      throw new Error('Unexpected offline matching operation');
    }
    if (options.method !== 'GET')
      throw new Error('Offline mutation unavailable');
    if (target.pathname === '/api/firebase-session/me')
      return reply(200, { success: true, userId: account });
    const rooms = availableRooms(account);
    if (target.pathname === '/api/firebase-chat-rooms')
      return reply(200, { rooms, nextCursor: null });
    const messageRoute = /^\/api\/firebase-chat-messages\/([^/]+)(?:\/([^/]+))?$/.exec(target.pathname);
    if (messageRoute) {
      const id = decodeURIComponent(messageRoute[1]);
      const selected = rooms.find(value => value.roomId === id);
      if (!selected) return reply(404);
      if (matchedRooms.has(id) && roomAccess === 'denied') return reply(403);
      if (matchedRooms.has(id) && roomAccess === 'closed') selected.status = 'Closed';
      if (messageRoute[2]) {
        const messageId = decodeURIComponent(messageRoute[2]);
        const message = (sentMessages.get(id) || []).find(value => value.messageId === messageId);
        return message ? reply(200, message) : reply(404);
      }
      return reply(200, {
        messages: [
          ...(sentMessages.get(id) || []).slice().reverse(),
          {
            messageId: `${id}-message-1`,
            senderRole: selected.myRole === 'User1' ? 'User2' : 'User1',
            content:
              account === 'a'
                ? 'Xin chào! Bạn thích đọc sách không?'
                : 'Hello! What do you enjoy reading?',
            createdAt: '2026-11-01T09:01:00Z',
          },
        ],
        nextCursor: null,
        hasMore: false,
      });
    }
    const id = decodeURIComponent(target.pathname.split('/').pop());
    const selected = rooms.find(value => value.roomId === id);
    if (!selected) return reply(404);
    if (matchedRooms.has(id) && roomAccess === 'denied') return reply(403);
    if (matchedRooms.has(id) && roomAccess === 'closed')
      selected.status = 'Closed';
    if (target.pathname.startsWith('/api/firebase-chat-rooms/'))
      return reply(200, selected);
    throw new Error('Unexpected offline Chat path');
  };
  const createConnection = ({ accessTokenFactory }) => {
    const events = new Map();
    const c = {
      on(name, handler) {
        events.set(name, handler);
      },
      off(name) {
        events.delete(name);
      },
      onclose() {},
      onreconnecting() {},
      onreconnected() {},
      async start() {
        if (!__DEV__) throw new Error('QA unavailable');
        await accessTokenFactory();
        connections.add(c);
      },
      async stop() {
        connections.delete(c);
        events.clear();
      },
      async invoke(method, id) {
        if (!__DEV__ || !['JoinRoom', 'LeaveRoom'].includes(method))
          throw new Error('Offline Chat operation disabled');
        const account = tokenAccount(await accessTokenFactory());
        if (!account) throw new Error('Offline session unavailable');
        if (method === 'JoinRoom') {
          if (
            ![1, 2].some(index => room(account, index).roomId === id) &&
            !(
              matchedRooms.get(id)?.account === account &&
              matchedRooms.get(id).room.status === 'Active' &&
              roomAccess === 'active'
            )
          )
            throw new Error('Offline room unavailable');
          events.get('JoinedRoom')?.(id);
        }
      },
    };
    return c;
  };
  function finish(reservation) {
    reservation.status = 'Matched';
    reservation.roomId = `offline-${reservation.account}-matched-room-${reservation.serial}`;
    matchedRooms.set(reservation.roomId, {
      account: reservation.account,
      room: { ...room(reservation.account, 1), roomId: reservation.roomId },
    });
    queues.delete(reservation.account);
  }
  const chatOptions = {
    enableSending: withSending,
    enableRoomMutations: withMutations,
    sessionOptions: {
      baseUrl: 'http://127.0.0.1:5999/api',
      apiKey: 'offline-chat-key',
      fetchImpl,
      onAccountInvalidated,
      storage: {
        readToken: async () => saved,
        saveToken: async token => {
          saved = token;
        },
        clearToken: async () => {
          saved = null;
        },
      },
    },
    createConnection,
  };
  const integration = withMatching
    ? createSessionMatchingIntegration({ chatOptions })
    : createSessionChatIntegration(chatOptions);
  return {
    integration,
    activeConnectionCount: () => connections.size,
    ...(withMatching
      ? {
          confirmPartner() {
            const current = queues.get(activeAccount);
            if (
              current?.status === 'PendingReady' &&
              Date.now() < current.expiresAt
            ) {
              current.partnerReady = true;
              if (current.localReady) finish(current);
            }
          },
          expireReservation() {
            const current = queues.get(activeAccount);
            if (current?.status === 'PendingReady')
              current.expiresAt = Date.now() - 1;
          },
          rejectPartner() {
            const current = queues.get(activeAccount);
            if (current?.status === 'PendingReady') {
              current.status = 'Cancelled';
              queues.delete(activeAccount);
            }
          },
          setRoomAccess(value) {
            if (!['active', 'closed', 'denied'].includes(value))
              throw new Error('Unknown fixture');
            roomAccess = value;
          },
        }
      : {}),
  };
}
