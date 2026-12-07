import { canRequestRevealPolicy, nameRevealPolicy, revealOptionalFields, visualRevealPolicy } from '../../features/chat/data/revealPolicy';

/** Private composition capability, never part of the provider/adapter public view.
 * Token access is confined to this port and SignalR's accessTokenFactory.
 */
const unavailable = code =>
  Object.assign(new Error('Session request unavailable'), { code });
export function createPrivateChatPorts({
  capture,
  current,
  token,
  request,
  baseUrl,
  onAccountBanned = () => { },
  sharingTransfer,
}) {
  const readToken = async (...args) => {
    try {
      return await token(...args);
    } catch {
      throw unavailable('session_unavailable');
    }
  };
  const assert = (lease, signal) => {
    if (!lease || !current(lease) || signal?.aborted)
      throw unavailable('session_unavailable');
  };
  let firestorePausedUntil = 0;
  const pauseFirestore = (status, body) => {
    if (status !== 503 || body?.code !== 'firestore_quota') return;
    const wait = body.retryAfterSeconds;
    const seconds = Number.isInteger(wait) ? Math.max(1, Math.min(120, wait)) : 120;
    firestorePausedUntil = Math.max(firestorePausedUntil, Date.now() + seconds * 1000);
  };
  async function authorizedRequest(
    { method, path, signal, body } = {},
    matching = false,
  ) {
    const sharing = matching === 'sharing';
    const profile = matching === 'profile';
    const nickname = matching === 'nickname';
    const push = matching === 'push';
    const changingMessage = matching === 'messageMutation';
    const revealing = matching === 'reveal';
    const sending = matching === 'send';
    const readReceipt = matching === 'readReceipt';
    const mutation = matching === 'roomMutation';
    const appealing = matching === 'appeal';
    const reporting =
      mutation && typeof path === 'string' && path.endsWith('/reports');
    const smart = matching === true && path === '/firebase-smart-match/find';
    const allowed = push
      ? path === '/firebase-chat-push' && ['PUT', 'DELETE'].includes(method) &&
        typeof body?.token === 'string' && typeof body?.binding === 'string' &&
        (method === 'DELETE' || ['vi', 'en'].includes(body.language))
      : profile
      ? path === '/firebase-profile' && ['GET', 'PATCH'].includes(method)
      : nickname
      ? method === 'PUT' && typeof path === 'string' &&
        /^\/firebase-chat-rooms\/[^/?#]+\/nickname$/.test(path) &&
        typeof body?.nickname === 'string' && body.nickname.length <= 48
      : sharing
        ? typeof path === 'string' &&
        /^\/firebase-chat-rooms\/[^/?#]+\/sharing\/(?:uploads(?:\/[a-f0-9]{64}\/cancel)?|location|operations\/[\w-]{8,80}|[a-f0-9]{64}(?:\/(?:update|stop))?)$/.test(
          path,
        ) &&
        ['GET', 'POST'].includes(method)
        : changingMessage
          ? method === 'POST' &&
          typeof path === 'string' &&
          /^\/firebase-chat-messages\/[^/?#]+\/[^/?#]+\/(?:edit|recall)$/.test(
            path,
          ) &&
          Number.isSafeInteger(body?.expectedVersion) &&
          body.expectedVersion >= 0 &&
          /^[A-Za-z0-9-]{8,80}$/.test(body?.operationId)
          : revealing
            ? typeof path === 'string' &&
            /^\/firebase-chat-rooms\/[^/?#]+\/reveal(?:\/(?:consent|cancel))?$/.test(
              path,
            ) &&
            ((method === 'GET' && path.endsWith('/reveal')) ||
              (method === 'POST' &&
                !path.endsWith('/reveal') &&
                Number.isSafeInteger(body?.epoch) &&
                body.epoch >= 0 &&
                canRequestRevealPolicy(body.policyVersion) &&
                (path.endsWith('/cancel') ||
                  (/^[A-F0-9]{64}$/.test(body.nameVersion) &&
                    (body.policyVersion === nameRevealPolicy ||
                      (Array.isArray(body.fields) && body.fields.includes('displayName') &&
                        new Set(body.fields).size === body.fields.length && body.fields.every(field =>
                          field === 'displayName' || revealOptionalFields(body.policyVersion).includes(field))))))))
            : appealing
              ? method === 'POST' &&
              /^\/firebase-moderation\/cases\/[a-f0-9]{64}\/appeals$/.test(path) &&
              typeof body?.reason === 'string' &&
              !!body.reason.trim() &&
              body.reason.length <= 1000
              : mutation
                ? method === 'POST' &&
                typeof path === 'string' &&
                /^\/firebase-chat-rooms\/[^/?#]+\/(?:reports|unmatch)$/.test(path) &&
                (!reporting ||
                  (typeof body?.reportType === 'string' &&
                    typeof body?.reason === 'string'))
                : sending
                  ? method === 'POST' &&
                  path === '/firebase-chat-messages' &&
                  typeof body?.roomId === 'string' &&
                  typeof body?.content === 'string' &&
                  /^[a-f0-9]{32}$/.test(body?.idempotencyKey)
                  : readReceipt
                    ? method === 'POST' &&
                    typeof path === 'string' &&
                    /^\/firebase-chat-messages\/[^/?#]+\/read$/.test(path) &&
                    typeof body?.observedLastMessageId === 'string' &&
                    !!body.observedLastMessageId.trim() &&
                    !body.observedLastMessageId.includes('/') &&
                    body.observedLastMessageId !== '.' &&
                    body.observedLastMessageId !== '..'
                    : matching
                      ? method === 'POST' &&
                      typeof path === 'string' &&
                      /^\/(?:firebase-(?:random|smart)-match\/(?:find|heartbeat|cancel)|firebase-match-reservations\/[^/?#]+\/ready)$/.test(
                        path,
                      )
                      : method === 'GET' &&
                      typeof path === 'string' &&
                      /^(?:\/firebase-moderation\/(?:status|appeals|rooms\/[^/?#]+\/availability)|\/firebase-chat-(?:rooms(?:\/reports\/mine|\/[^/?#]+)?|messages\/[^/?#]+(?:\/[^/?#]+)?)(?:\?[^#]*)?)$/.test(
                        path,
                      );
    if (!allowed) throw unavailable('invalid_request');
    if (
      smart &&
      (typeof body?.purpose !== 'string' ||
        !body.purpose.trim() ||
        body.purpose.length > 160 ||
        !Array.isArray(body.interests) ||
        body.interests.length < 1 ||
        body.interests.length > 10 ||
        body.interests.some(
          x => typeof x !== 'string' || !x.trim() || x.length > 60,
        ))
    )
      throw unavailable('invalid_request');
    const lease = capture();
    assert(lease, signal);
    if (!(push && method === 'DELETE') && Date.now() < firestorePausedUntil)
      return { status: 503, body: { code: 'firestore_quota', notDispatched: true } };
    let idToken = await readToken(lease, false);
    assert(lease, signal);
    const execute = () =>
      request(
        lease,
        async ({ fetchImpl }) => {
          let response;
          try {
            response = await fetchImpl(baseUrl.replace(/\/+$/, '') + path, {
              method,
              headers: {
                Authorization: 'Bearer ' + idToken,
                ...(revealing && method === 'GET'
                  ? { 'X-EZone-Reveal-Policy': visualRevealPolicy }
                  : {}),
              },
              ...(push || (profile && method === 'PATCH') ||
                (sharing && method === 'POST') ||
                changingMessage ||
                sending ||
                readReceipt ||
                reporting ||
                smart ||
                appealing ||
                (revealing && method === 'POST')
                ? {
                  headers: {
                    Authorization: 'Bearer ' + idToken,
                    'Content-Type': 'application/json',
                  },
                  body: JSON.stringify(
                    push
                      ? { token: body.token, binding: body.binding, ...(method === 'PUT' ? { language: body.language } : {}) }
                      : profile
                      ? Object.fromEntries(
                        [
                          'fullname',
                          'majorCode',
                          'cohort',
                          'birthYear',
                          'interests',
                          'anonymousAnimal',
                          'profilePhoto',
                        ]
                          .filter(k => body?.[k] !== undefined)
                          .map(k => [k, body[k]]),
                      )
                      : sharing
                        ? Object.fromEntries(
                          [
                            'kind',
                            'mime',
                            'bytes',
                            'operationId',
                            'latitude',
                            'longitude',
                            'accuracy',
                            'minutes',
                            'expectedVersion',
                          ]
                            .filter(k => body?.[k] !== undefined)
                            .map(k => [k, body[k]]),
                        )
                        : changingMessage
                          ? {
                            expectedVersion: body.expectedVersion,
                            operationId: body.operationId,
                            ...(path.endsWith('/edit')
                              ? { content: body.content }
                              : {}),
                          }
                          : revealing
                            ? {
                              epoch: body.epoch,
                              policyVersion: body.policyVersion,
                              ...(path.endsWith('/consent')
                                ? {
                                  nameVersion: body.nameVersion,
                                  ...(revealOptionalFields(body.policyVersion).length > 0
                                    ? { fields: [...body.fields] }
                                    : {}),
                                }
                                : {}),
                            }
                            : appealing
                              ? { reason: body.reason }
                              : smart
                                ? {
                                  purpose: body.purpose,
                                  interests: [...body.interests],
                                }
                                : sending
                                  ? {
                                    roomId: body.roomId,
                                    content: body.content,
                                    idempotencyKey: body.idempotencyKey,
                                  }
                                  : readReceipt
                                    ? {
                                      observedLastMessageId: body.observedLastMessageId,
                                    }
                                    : {
                                      reportType: body.reportType,
                                      reason: body.reason,
                                      ...(body.description !== undefined
                                        ? { description: body.description }
                                        : {}),
                                      ...(body.reportedMessageId !== undefined
                                        ? { reportedMessageId: body.reportedMessageId }
                                        : {}),
                                    },
                  ),
                }
                : {}),
            });
          } catch {
            return {
              status: null,
              body: null,
              transportError: 'network_unavailable',
            };
          }
          try {
            const text = await response.text();
            try {
              return {
                status: response.status,
                body: text ? JSON.parse(text) : null,
              };
            } catch {
              return {
                status: response.status,
                body: null,
                transportError: 'invalid_json',
              };
            }
          } catch {
            return {
              status: response.status,
              body: null,
              transportError: 'body_unreadable',
            };
          }
        },
        {},
        signal,
      );
    let response = await execute();
    assert(lease, signal);
    // Matching POSTs can mutate state. Never automatically replay them, including
    // on a 401. Renewal before dispatch still uses the existing single flight.
    if (!matching && response.status === 401) {
      idToken = await readToken(lease, true, idToken);
      assert(lease, signal);
      response = await execute();
      assert(lease, signal);
    }
    if (!Number.isInteger(response.status))
      throw unavailable(
        response.transportError === 'timeout'
          ? 'timeout'
          : 'network_unavailable',
      );
    if (response.status === 403 && response.body?.code === 'account_banned')
      onAccountBanned(lease);
    pauseFirestore(response.status, response.body);
    return { status: response.status, body: response.body };
  }
  return Object.freeze({
    authorizedSharingRequest: input => authorizedRequest(input, 'sharing'),
    async authorizedSharingTransfer({
      roomId,
      id,
      upload,
      uri,
      onProgress,
      signal,
    }) {
      if (
        typeof sharingTransfer !== 'function' ||
        typeof roomId !== 'string' ||
        !roomId ||
        roomId.includes('/') ||
        !/^[a-f0-9]{64}$/.test(id)
      )
        throw unavailable('invalid_request');
      const lease = capture();
      assert(lease, signal);
      if (Date.now() < firestorePausedUntil)
        return { status: 503, text: '{"code":"firestore_quota"}' };
      const secret = await readToken(lease, false);
      assert(lease, signal);
      const path = `/firebase-chat-rooms/${encodeURIComponent(
        roomId,
      )}/sharing/${upload ? 'uploads/' + id : id + '/content'}`;
      const result = await request(
        lease,
        ({ signal: ownedSignal }) =>
          sharingTransfer({
            url: baseUrl.replace(/\/+$/, '') + path,
            token: secret,
            uri,
            upload,
            onProgress,
            signal: ownedSignal || signal,
          }),
        { sharingTransfer: true },
        signal,
      );
      try {
        assert(lease, signal);
      } catch (error) {
        if (result?.uri) sharingTransfer.release?.(result.uri);
        throw error;
      }
      if (result?.status === 503) {
        try { pauseFirestore(result.status, JSON.parse(result.text)); }
        catch { /* Preserve the original transfer error. */ }
      }
      return result;
    },
    authorizedMessageMutation: input =>
      authorizedRequest(input, 'messageMutation'),
    authorizedProfileRequest: input => authorizedRequest(input, 'profile'),
    authorizedNicknameRequest: input => authorizedRequest(input, 'nickname'),
    authorizedPushRequest: input => authorizedRequest(input, 'push'),
    authorizedRevealRequest: input => authorizedRequest(input, 'reveal'),
    authorizedModerationRequest: input => authorizedRequest(input, 'appeal'),
    authorizedRoomMutation: input => authorizedRequest(input, 'roomMutation'),
    authorizedSendRequest: input => authorizedRequest(input, 'send'),
    authorizedReadReceiptRequest: input => authorizedRequest(input, 'readReceipt'),
    authorizedMatchingRequest: input => authorizedRequest(input, true),
    // Bind to one account generation at connection creation, NOT each reconnect.
    createAccessTokenFactory() {
      const lease = capture();
      return async () => {
        assert(lease);
        const value = await readToken(lease, false);
        assert(lease);
        return value;
      };
    },
    authorizedRequest,
  });
}
