import { canRequestRevealPolicy, projectRevealProfile, revealOptionalFields } from './revealPolicy';
import { anonymousAnimal as anonymousName } from '../../../shared/artwork/animalNames';

/** Unmounted API; sending requires a separate private opt-in capability.
 * authorizedRequest is a PRIVATE session-owned read port:
 * ({method, path, signal}) => Promise<{status, body}>. path is relative to /api.
 * The port, not callers/screens, owns token renewal and Authorization headers.
 * No default fetch, credentials, configuration or native imports are permitted here.
 */
export class ChatDataError extends Error {
  constructor(code) {
    super('Chat request unavailable');
    this.name = 'ChatDataError';
    this.code = code;
  }
}
const fail = code => {
  throw new ChatDataError(code);
};
const object = value =>
  value && typeof value === 'object' && !Array.isArray(value);
export const validRole = role => role === 'User1' || role === 'User2';
export const validIdempotencyKey = value =>
  typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
export const validRoomId = id =>
  typeof id === 'string' &&
  !!id.trim() &&
  !id.includes('/') &&
  id !== '.' &&
  id !== '..';
const optionalTime = value =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))
    ? value
    : undefined;
const conversationCode = value =>
  typeof value === 'string' && /^[A-HJKMNP-Z2-9]{2,13}$/.test(value);
const nicknameValue = value => typeof value === 'string' && value.length <= 48 &&
  // eslint-disable-next-line no-control-regex -- Reject nonprinting control characters received from HTTP.
  !/[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(value);
function room(dto) {
  if (
    !object(dto) ||
    !validRoomId(dto.roomId) ||
    typeof dto.status !== 'string' ||
    !dto.status ||
    !validRole(dto.myRole)
  )
    fail('invalid_response');
  // Allowlist prevents imported nicknames, UIDs and reserved future fields leaking
  // into the anonymous presentation. Historical statuses remain read-only.
  return {
    roomId: dto.roomId,
    status: dto.status,
    myRole: dto.myRole,
    partnerNickname: anonymousName(dto.partnerNickname),
    ...(conversationCode(dto.conversationCode) ? { conversationCode: dto.conversationCode } : {}),
    ...(dto.privateNickname === null || nicknameValue(dto.privateNickname)
      ? { privateNickname: dto.privateNickname } : {}),
    ...(dto.revealAvailable === true ? { revealAvailable: true } : {}),
    ...(typeof dto.sharingEnabled === 'boolean' ? { sharingEnabled: dto.sharingEnabled } : {}),
    ...(anonymousName(dto.myNickname)
      ? { myNickname: anonymousName(dto.myNickname) }
      : {}),
    createdAt: optionalTime(dto.createdAt),
    lastActivityAt: optionalTime(dto.lastActivityAt),

    // Timestamp of the latest persisted message.
    lastMessageAt: optionalTime(dto.lastMessageAt),

    // Authorized conversation preview.
    lastMessageText:
      dto.lastMessageRecalled !== true &&
        typeof dto.lastMessageText === 'string'
        ? dto.lastMessageText
        : undefined,

    lastMessageRecalled: dto.lastMessageRecalled === true,

    lastMessageSenderRole:
      validRole(dto.lastMessageSenderRole)
        ? dto.lastMessageSenderRole
        : undefined,

    // Unread count for the authenticated member only.
    ...(Number.isSafeInteger(dto.unreadCount) &&
      dto.unreadCount >= 0
      ? { unreadCount: dto.unreadCount }
      : {}),
  };
}
export function parseChatMessage(dto) {
  if (
    !object(dto) ||
    !validRoomId(dto.messageId) ||
    !validRole(dto.senderRole) ||
    typeof dto.content !== 'string' ||
    (dto.version !== undefined &&
      (!Number.isSafeInteger(dto.version) || dto.version < 0))
  )
    fail('invalid_response');
  return {
    messageId: dto.messageId,
    ...(dto.kind !== undefined
      ? {
        kind: ['Text', 'Image', 'Video', 'Location', 'LiveLocation'].includes(
          dto.kind,
        )
          ? dto.kind
          : 'Text',
      }
      : {}),
    senderRole: dto.senderRole,
    content: dto.recalled === true ? '' : dto.content,
    ...(dto.version !== undefined
      ? {
        version: dto.version,
        recalled: dto.recalled === true,
        editedAt: optionalTime(dto.editedAt),
        recalledAt: optionalTime(dto.recalledAt),
      }
      : {}),
    createdAt: optionalTime(dto.createdAt),
  };
}
function cursor(value) {
  if (
    value !== null &&
    (typeof value !== 'string' || !value.length || value.length > 2048)
  )
    fail('invalid_response');
  return value;
}
function query(pageSize, position) {
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 50)
    fail('invalid_request');
  if (
    position !== null &&
    (typeof position !== 'string' || !position.length || position.length > 2048)
  )
    fail('invalid_request');
  return (
    `?pageSize=${pageSize}` +
    (position === null ? '' : `&cursor=${encodeURIComponent(position)}`)
  );
}
export function createChatApi({
  authorizedRequest,
  authorizedNicknameRequest,
  authorizedSendRequest,
  authorizedReadReceiptRequest,
  authorizedModerationRequest,
  authorizedRoomMutation,
  authorizedRevealRequest,
  authorizedMessageMutation,
  authorizedSharingRequest,
  authorizedSharingTransfer,
}) {
  function sharingFailure(status, code, fallback) {
    if (status === 503 && code === 'firestore_quota') return 'firestore_quota';
    if ([409, 503].includes(status) && code === 'sharing_unavailable') return 'sharing_service_unavailable';
    if (status === 409 && [
      'sharing_disabled', 'sharing_quota', 'sharing_expired', 'sharing_not_active',
    ].includes(code)) return code;
    return {
      400: 'invalid_sharing_request', 401: 'unauthorized', 403: 'forbidden',
      404: 'sharing_item_unavailable', 423: 'chat_restricted',
    }[status] || fallback;
  }
  if (typeof authorizedRequest !== 'function') fail('invalid_configuration');
  async function get(path, signal) {
    let response;
    try {
      response = await authorizedRequest({ method: 'GET', path, signal });
    } catch (error) {
      fail(
        signal?.aborted
          ? 'aborted'
          : ['session_unavailable', 'timeout', 'aborted'].includes(error?.code)
            ? error.code
            : 'network_unavailable',
      );
    }
    if (!object(response) || !Number.isInteger(response.status))
      fail('invalid_response');
    if (response.status !== 200) {
      if (response.status === 503 && response.body?.code === 'firestore_quota')
        fail('firestore_quota');
      if (response.status === 403 && response.body?.code === 'account_banned')
        fail('account_banned');
      const codes = {
        400: 'invalid_request',
        401: 'unauthorized',
        403: 'forbidden',
        404: 'not_found',
      };
      fail(
        codes[response.status] ||
        (response.status >= 500 ? 'service_unavailable' : 'request_failed'),
      );
    }
    if (!object(response.body)) fail('invalid_response');
    return response.body;
  }
  async function mutateRoom(roomId, action, body, signal) {
    if (typeof authorizedRoomMutation !== 'function')
      fail('mutations_disabled');
    if (!validRoomId(roomId)) fail('invalid_request');
    if (
      action === 'reports' &&
      (!object(body) ||
        !['User', 'Message'].includes(body.reportType) ||
        typeof body.reason !== 'string' ||
        !body.reason.trim() ||
        body.reason.length > 100 ||
        (body.description !== undefined &&
          (typeof body.description !== 'string' ||
            body.description.length > 1000)) ||
        (body.reportType === 'Message' &&
          !validRoomId(body.reportedMessageId)) ||
        (body.reportType === 'User' && body.reportedMessageId !== undefined))
    )
      fail('invalid_request');
    const selected = room(
      await get(`/firebase-chat-rooms/${encodeURIComponent(roomId)}`, signal),
    );
    if (selected.roomId !== roomId) fail('invalid_response');
    if (
      selected.status !== 'Active' &&
      !(action === 'unmatch' && selected.status === 'Closed')
    )
      fail('not_active');
    if (signal?.aborted) fail('aborted');
    let response;
    try {
      response = await authorizedRoomMutation({
        method: 'POST',
        path: `/firebase-chat-rooms/${encodeURIComponent(roomId)}/${action}`,
        body,
        signal,
      });
    } catch {
      fail('mutation_uncertain');
    }
    const codes = {
      400: 'invalid_request',
      401: 'unauthorized',
      403: 'forbidden',
      409: 'conflict',
    };
    if (codes[response?.status]) {
      const error = new ChatDataError(codes[response.status]);
      error.mutationOutcome = 'rejected';
      throw error;
    }
    if (
      response?.status !== 200 ||
      !object(response.body) ||
      (action === 'reports'
        ? response.body.roomStatus !== 'Closed' ||
        !validRoomId(response.body.reportId)
        : response.body.status !== 'Closed' ||
        typeof response.body.unmatched !== 'boolean')
    )
      fail('mutation_uncertain');
    // Closure is authoritative; no closure time or report review decision is invented.
    return { room: { ...selected, status: 'Closed' } };
  }
  async function reveal(roomId, action = 'read', body, { signal } = {}) {
    if (typeof authorizedRevealRequest !== 'function') fail('reveal_disabled');
    if (!validRoomId(roomId) || !['read', 'consent', 'cancel'].includes(action))
      fail('invalid_request');
    let response;
    try {
      response = await authorizedRevealRequest({
        method: action === 'read' ? 'GET' : 'POST',
        path: `/firebase-chat-rooms/${encodeURIComponent(roomId)}/reveal${action === 'read' ? '' : '/' + action
          }`,
        body,
        signal,
      });
    } catch {
      fail(
        signal?.aborted
          ? 'aborted'
          : action === 'read'
            ? 'service_unavailable'
            : 'reveal_uncertain',
      );
    }
    if (action === 'read' && response?.status === 503 && response.body?.code === 'firestore_quota')
      fail('firestore_quota');
    if (response?.status !== 200)
      fail(
        response?.body?.code === 'account_banned'
          ? 'account_banned'
          : {
            400: 'invalid_request',
            401: 'unauthorized',
            403: 'forbidden',
            404: 'not_found',
            409: 'reveal_conflict',
            423: 'chat_restricted',
          }[response?.status] ||
          (action === 'read' ? 'service_unavailable' : 'reveal_uncertain'),
      );
    const dto = response.body;
    if (
      !object(dto) ||
      dto.roomId !== roomId ||
      !['Anonymous', 'Pending', 'Revealed'].includes(dto.status) ||
      !Number.isSafeInteger(dto.epoch) ||
      dto.epoch < 0 ||
      !Number.isSafeInteger(dto.revision) ||
      dto.revision < 0 ||
      typeof dto.ownConsented !== 'boolean' ||
      typeof dto.partnerConsented !== 'boolean' ||
      (dto.policyVersion !== 'room-display-name-v1' && !canRequestRevealPolicy(dto.policyVersion)) ||
      (dto.status === 'Revealed' &&
        (!dto.ownConsented ||
          !dto.partnerConsented ||
          typeof dto.partnerProfile?.displayName !== 'string' ||
          !dto.partnerProfile.displayName.trim()))
    )
      fail('invalid_response');
    const optionalFields = revealOptionalFields(dto.policyVersion);
    const mutualReveal = dto.status === 'Revealed' && dto.ownConsented && dto.partnerConsented;
    const disclosedFields = Array.isArray(dto.disclosedFields) ? dto.disclosedFields : [];
    const partnerProfile = mutualReveal
      ? projectRevealProfile(dto.partnerProfile, dto.policyVersion, disclosedFields, true)
      : null;
    return {
      roomId,
      status: dto.status,
      epoch: dto.epoch,
      revision: dto.revision,
      ownConsented: dto.ownConsented,
      partnerConsented: dto.partnerConsented,
      policyVersion: dto.policyVersion,
      ...(typeof dto.nameVersion === 'string' &&
        /^[A-F0-9]{64}$/.test(dto.nameVersion)
        ? { nameVersion: dto.nameVersion }
        : {}),
      disclosedFields: partnerProfile ? Object.keys(partnerProfile) : ['displayName'],
      ...(object(dto.ownProfile) && (mutualReveal || optionalFields.length > 0)
        ? { ownProfile: projectRevealProfile(
          dto.ownProfile,
          dto.policyVersion,
          mutualReveal ? [...optionalFields, 'profilePhoto'] : optionalFields,
          mutualReveal,
        ) }
        : {}),
      ownDisplayName:
        typeof dto.ownDisplayName === 'string' ? dto.ownDisplayName : undefined,
      partnerProfile,
    };
  }
  return Object.freeze({
    ...(typeof authorizedNicknameRequest === 'function' ? {
      async saveNickname(roomId, nickname, { signal } = {}) {
        if (!validRoomId(roomId) || !nicknameValue(nickname)) fail('invalid_request');
        const { status, body } = await authorizedNicknameRequest({
          method: 'PUT',
          path: `/firebase-chat-rooms/${encodeURIComponent(roomId)}/nickname`,
          body: { nickname },
          signal,
        });
        if (status !== 200) fail(status === 503 && body?.code === 'firestore_quota'
          ? 'firestore_quota' : status === 401 ? 'unauthorized'
            : status === 403 && body?.code === 'account_banned' ? 'account_banned' : 'nickname_unavailable');
        if (!conversationCode(body?.conversationCode) ||
            !(body.privateNickname === null || nicknameValue(body.privateNickname))) fail('invalid_response');
        return { conversationCode: body.conversationCode, privateNickname: body.privateNickname };
      },
    } : {}),
    async sharing(roomId, path, body, { signal } = {}) {
      if (
        !validRoomId(roomId) ||
        typeof authorizedSharingRequest !== 'function' ||
        !/^(uploads(?:\/[a-f0-9]{64}\/cancel)?|location|operations\/[A-Za-z0-9-]{8,80}|[a-f0-9]{64}(?:\/(?:update|stop))?)$/.test(
          path,
        )
      )
        fail('invalid_request');
      const result = await authorizedSharingRequest({
        method: body === undefined ? 'GET' : 'POST',
        path: `/firebase-chat-rooms/${encodeURIComponent(
          roomId,
        )}/sharing/${path}`,
        body,
        signal,
      });
      if (result.status !== 200)
        fail(sharingFailure(result.status, result.body?.code,
          result.status === 409 ? 'sharing_unavailable' : 'sharing_uncertain'));
      const value = result.body;
      if (!object(value)) fail('invalid_response');
      if (path.startsWith('operations/')) {
        if (value.status === 'Committed' && /^[a-f0-9]{64}$/.test(value.messageId))
          return { status: value.status, messageId: value.messageId };
        if (['Missing', 'Pending', 'Uploading', 'Failed', 'Cancelled', 'Expired', 'Cleaning'].includes(value.status))
          return { status: value.status };
        fail('invalid_response');
      }
      if (value.uploadId)
        return {
          uploadId: value.uploadId,
          expiresAt: optionalTime(value.expiresAt),
        };
      if (value.cancelled) return { cancelled: true };
      if (!/^[a-f0-9]{64}$/.test(value.messageId)) fail('invalid_response');
      if (!value.kind)
        return { messageId: value.messageId, version: value.version };
      if (['Image', 'Video'].includes(value.kind))
        return {
          messageId: value.messageId,
          kind: value.kind,
          version: value.version,
          mime: value.mime,
          bytes: value.bytes,
          width: value.width,
          height: value.height,
          duration: value.duration,
        };
      if (!['Location', 'LiveLocation'].includes(value.kind))
        fail('invalid_response');
      if (
        value.active &&
        (![value.latitude, value.longitude, value.accuracy].every(
          Number.isFinite,
        ) ||
          Math.abs(value.latitude) > 90 ||
          Math.abs(value.longitude) > 180)
      )
        fail('invalid_response');
      return {
        messageId: value.messageId,
        kind: value.kind,
        version: value.version,
        active: value.active === true,
        expiresAt: optionalTime(value.expiresAt),
        latitude: value.active ? value.latitude : null,
        longitude: value.active ? value.longitude : null,
        accuracy: value.active ? value.accuracy : null,
      };
    },
    async sharingTransfer(roomId, id, options) {
      if (typeof authorizedSharingTransfer !== 'function')
        fail('sharing_unavailable');
      const result = await authorizedSharingTransfer({
        roomId,
        id,
        ...options,
      });
      if (result?.status !== 200) {
        let code;
        try { code = JSON.parse(result?.text)?.code; } catch { /* Unstructured errors are ambiguous. */ }
        fail(sharingFailure(result?.status, code,
          options.upload ? 'sharing_uncertain' : 'sharing_unavailable'));
      }
      if (options.upload) {
        let body;
        try {
          body = JSON.parse(result.text);
        } catch {
          fail('sharing_uncertain');
        }
        if (body.messageId !== id) fail('invalid_response');
        return { messageId: id };
      }
      if (typeof result.uri !== 'string' || !result.uri.startsWith('file://'))
        fail('invalid_response');
      return { uri: result.uri };
    },

    async markRead(roomId, observedLastMessageId, { signal } = {}) {
      if (typeof authorizedReadReceiptRequest !== 'function')
        fail('read_receipt_unavailable');

      if (!validRoomId(roomId) || !validRoomId(observedLastMessageId))
        fail('invalid_request');

      let response;

      try {
        response = await authorizedReadReceiptRequest({
          method: 'POST',
          path: `/firebase-chat-messages/${encodeURIComponent(roomId)}/read`,
          body: { observedLastMessageId },
          signal,
        });
      } catch (error) {
        fail(
          signal?.aborted
            ? 'aborted'
            : error?.code === 'session_unavailable'
              ? 'session_unavailable'
              : 'network_unavailable'
        );
      }

      if (response?.status !== 200) {
        if (response?.status === 503 && response.body?.code === 'firestore_quota')
          fail('firestore_quota');
        const codes = {
          400: 'invalid_request',
          401: 'unauthorized',
          403: 'forbidden',
          404: 'not_found',
        };

        fail(
          codes[response?.status] ||
          (response?.status >= 500
            ? 'service_unavailable'
            : 'request_failed')
        );
      }

      if (typeof response.body?.markedRead !== 'boolean')
        fail('invalid_response');

      return response.body.markedRead;
    },
    async getMessage(roomId, messageId, { signal } = {}) {
      if (!validRoomId(roomId) || !validRoomId(messageId))
        fail('invalid_request');
      const message = parseChatMessage(
        await get(
          `/firebase-chat-messages/${encodeURIComponent(
            roomId,
          )}/${encodeURIComponent(messageId)}`,
          signal,
        ),
      );
      if (message.messageId !== messageId) fail('invalid_response');
      return message;
    },
    async mutateMessage(roomId, messageId, action, body, { signal } = {}) {
      if (typeof authorizedMessageMutation !== 'function')
        fail('mutations_disabled');
      if (
        !validRoomId(roomId) ||
        !validRoomId(messageId) ||
        !['edit', 'recall'].includes(action) ||
        !Number.isSafeInteger(body?.expectedVersion) ||
        body.expectedVersion < 0 ||
        !/^[A-Za-z0-9-]{8,80}$/.test(body?.operationId) ||
        (action === 'edit' &&
          (typeof body.content !== 'string' ||
            !body.content.trim() ||
            body.content.trim().length > 2000))
      )
        fail('invalid_request');
      let response;
      try {
        response = await authorizedMessageMutation({
          method: 'POST',
          path: `/firebase-chat-messages/${encodeURIComponent(
            roomId,
          )}/${encodeURIComponent(messageId)}/${action}`,
          body,
          signal,
        });
      } catch {
        fail('message_mutation_uncertain');
      }
      if (response.status !== 200) {
        const codes = {
          400: 'invalid_request',
          401: 'unauthorized',
          403: 'forbidden',
          404: 'not_found',
          409: response.body?.code || 'message_version_conflict',
          423: 'chat_restricted',
          422: response.body?.code || 'moderation_review',
        };
        fail(codes[response.status] || 'message_mutation_uncertain');
      }
      const message = parseChatMessage(response.body);
      if (
        message.messageId !== messageId ||
        !Number.isSafeInteger(message.version)
      )
        fail('message_mutation_uncertain');
      return message;
    },
    reveal,
    unmatchRoom: (roomId, { signal } = {}) =>
      mutateRoom(roomId, 'unmatch', undefined, signal),
    reportRoom: (roomId, body, { signal } = {}) =>
      mutateRoom(roomId, 'reports', body, signal),
    async sendMessage(roomId, content, { signal, idempotencyKey } = {}) {
      if (typeof authorizedSendRequest !== 'function') fail('sending_disabled');
      if (
        !validRoomId(roomId) ||
        !validIdempotencyKey(idempotencyKey) ||
        typeof content !== 'string' ||
        !content.trim() ||
        content.length > 2000
      )
        fail('invalid_request');
      // A fresh authorized detail read is required; a cached list is not evidence.
      const selected = room(
        await get(`/firebase-chat-rooms/${encodeURIComponent(roomId)}`, signal),
      );
      if (selected.roomId !== roomId) fail('invalid_response');
      if (selected.status !== 'Active') fail('not_active');
      if (signal?.aborted) fail('aborted');
      let response;
      try {
        response = await authorizedSendRequest({
          method: 'POST',
          path: '/firebase-chat-messages',
          body: { roomId, content, idempotencyKey },
          signal,
        });
      } catch {
        // Dispatch may already have persisted. Never replay this non-idempotent write.
        fail('send_uncertain');
      }
      const moderationCodes = [
        'moderation_review',
        'moderation_blocked',
        'chat_restricted',
        'moderation_unavailable',
        'moderation_length',
      ];
      if (
        response?.status === 403 &&
        response.body?.code === 'account_banned'
      ) {
        const error = new ChatDataError('account_banned');
        error.sendOutcome = 'rejected';
        throw error;
      }
      if (
        [422, 423, 503].includes(response?.status) &&
        response.body?.rejected === true &&
        moderationCodes.includes(response.body.code)
      ) {
        const error = new ChatDataError(response.body.code);
        error.sendOutcome = 'rejected';
        if (
          typeof response.body.caseId === 'string' &&
          /^[a-f0-9]{64}$/.test(response.body.caseId)
        )
          error.caseId = response.body.caseId;
        throw error;
      }
      // A key collision is not proof that this draft was rejected: retain the
      // uncertain lock and require an exact-message reconciliation.
      if (response?.status === 409 && response.body?.code === 'idempotency_conflict')
        fail('send_reconciliation_conflict');
      const rejected = {
        400: 'invalid_request',
        401: 'unauthorized',
        403: 'forbidden',
        409: 'not_active',
      };
      if (rejected[response?.status]) {
        const error = new ChatDataError(rejected[response.status]);
        error.sendOutcome = 'rejected';
        throw error;
      }
      // Controller can return 404 AFTER persistence when its second room read fails.
      if (response?.status !== 200) fail('send_uncertain');
      try {
        const message = parseChatMessage(response.body);
        if (
          message.messageId !== idempotencyKey ||
          !message.createdAt ||
          message.senderRole !== selected.myRole ||
          message.content !== content.trim()
        )
          fail('invalid_response');
        return message;
      } catch {
        fail('send_uncertain');
      }
    },
    async submitModerationAppeal(caseId, reason, { signal } = {}) {
      if (
        typeof authorizedModerationRequest !== 'function' ||
        !/^[a-f0-9]{64}$/.test(caseId) ||
        typeof reason !== 'string' ||
        !reason.trim() ||
        reason.length > 1000
      )
        fail('invalid_request');
      const response = await authorizedModerationRequest({
        method: 'POST',
        path: `/firebase-moderation/cases/${caseId}/appeals`,
        body: { reason },
        signal,
      });
      if (
        response?.status !== 200 ||
        !['Pending', 'Approved', 'Denied'].includes(response.body?.status)
      )
        fail('request_failed');
      return { appealStatus: response.body.status };
    },
    async getRoomAvailability(roomId, { signal } = {}) {
      if (!validRoomId(roomId)) fail('invalid_request');
      const dto = await get(
        `/firebase-moderation/rooms/${encodeURIComponent(roomId)}/availability`,
        signal,
      );
      if (typeof dto.partnerTemporarilyUnableToSend !== 'boolean')
        fail('invalid_response');
      return {
        partnerTemporarilyUnableToSend: dto.partnerTemporarilyUnableToSend,
      };
    },
    async getModerationStatus({ signal } = {}) {
      const dto = await get('/firebase-moderation/status', signal);
      if (
        !Number.isSafeInteger(dto.confirmedCount) ||
        dto.confirmedCount < 0 ||
        typeof dto.chatRestricted !== 'boolean' ||
        dto.restrictionScope !== 'ChatOnly' ||
        (dto.restrictedUntil !== null &&
          !Number.isFinite(Date.parse(dto.restrictedUntil)))
      )
        fail('invalid_response');
      return {
        confirmedCount: dto.confirmedCount,
        chatRestricted: dto.chatRestricted,
        restrictedUntil: dto.restrictedUntil,
        latestCaseId:
          typeof dto.latestCaseId === 'string' &&
            /^[a-f0-9]{64}$/.test(dto.latestCaseId)
            ? dto.latestCaseId
            : null,
        caseStatus: ['PendingReview', 'Confirmed', 'Dismissed'].includes(
          dto.caseStatus,
        )
          ? dto.caseStatus
          : null,
        appealStatus: ['Pending', 'Approved', 'Denied'].includes(
          dto.appealStatus,
        )
          ? dto.appealStatus
          : null,
        policyCategory: [
          'CommunityGuidelines',
          'Harassment',
          'Threat',
          'Hate',
          'Privacy',
          'Scam',
          'SexualContent',
          'Other',
        ].includes(dto.policyCategory)
          ? dto.policyCategory
          : 'CommunityGuidelines',
        accountBanned: dto.accountBanned === true,
      };
    },
    async listRooms({ pageSize = 20, cursor: position = null, signal } = {}) {
      const dto = await get(
        '/firebase-chat-rooms' + query(pageSize, position),
        signal,
      );
      if (!Array.isArray(dto.rooms)) fail('invalid_response');
      return { rooms: dto.rooms.map(room), nextCursor: cursor(dto.nextCursor) };
    },
    async listMyAppeals({ signal } = {}) {
      const dto = await get('/firebase-moderation/appeals', signal);
      if (!Array.isArray(dto.appeals)) fail('invalid_response');
      return dto.appeals.map(item => {
        if (!validRoomId(item?.reference) || !['Chat', 'Account'].includes(item.kind) ||
          !['Pending', 'Approved', 'Denied'].includes(item.status) || !optionalTime(item.submittedAt))
          fail('invalid_response');
        return { reference: item.reference, kind: item.kind, status: item.status, submittedAt: item.submittedAt };
      });
    },
    async listMyReports({ pageSize = 20, cursor: position = null, signal } = {}) {
      const dto = await get('/firebase-chat-rooms/reports/mine' + query(pageSize, position), signal);
      if (!Array.isArray(dto.reports)) fail('invalid_response');
      return {
        reports: dto.reports.map(report => {
          if (!validRoomId(report?.reportId) || !optionalTime(report.createdAt) ||
            !['Received', 'Reviewed'].includes(report.status))
            fail('invalid_response');
          return {
            reportId: report.reportId,
            createdAt: report.createdAt,
            status: report.status,
            reason: ['harassment', 'harmful', 'privacy', 'scam'].includes(report.reason)
              ? report.reason : 'other',
          };
        }),
        nextCursor: cursor(dto.nextCursor),
      };
    },
    async getRoom(roomId, { signal } = {}) {
      if (!validRoomId(roomId)) fail('invalid_request');
      const result = room(
        await get(`/firebase-chat-rooms/${encodeURIComponent(roomId)}`, signal),
      );
      if (result.roomId !== roomId) fail('invalid_response');
      return result;
    },
    async getMessages(
      roomId,
      { pageSize = 20, cursor: position = null, signal } = {},
    ) {
      if (!validRoomId(roomId)) fail('invalid_request');
      const dto = await get(
        `/firebase-chat-messages/${encodeURIComponent(roomId)}` +
        query(pageSize, position),
        signal,
      );
      if (!Array.isArray(dto.messages)) fail('invalid_response');
      const nextCursor = cursor(dto.nextCursor);
      if (dto.hasMore !== (nextCursor !== null)) fail('invalid_response');
      return { messages: dto.messages.map(parseChatMessage), nextCursor };
    },
  });
}
export function isOwnMessage(messageValue, roomValue) {
  return (
    validRole(roomValue?.myRole) &&
    validRole(messageValue?.senderRole) &&
    messageValue.senderRole === roomValue.myRole
  );
}
