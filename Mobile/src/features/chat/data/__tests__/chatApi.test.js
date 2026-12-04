import { createChatApi, isOwnMessage } from '../chatApi';
import { roomDto, detailDto, messageDto, ok } from './fixtures';

function setup(body) {
  const request = jest.fn().mockResolvedValue(ok(body));
  return { request, api: createChatApi({ authorizedRequest: request }) };
}

test('partner restriction response retains only the neutral boolean and rejects inferred flags', async () => {
  const {api,request}=setup({partnerTemporarilyUnableToSend:true,reason:'private',confirmedCount:5,scores:{toxicity:.99},reporterId:'secret'});
  expect(await api.getRoomAvailability('room-a')).toEqual({partnerTemporarilyUnableToSend:true});
  expect(request.mock.calls[0][0].path).toBe('/firebase-moderation/rooms/room-a/availability');
  request.mockResolvedValueOnce(ok({pendingReview:true}));
  await expect(api.getRoomAvailability('room-a')).rejects.toMatchObject({code:'invalid_response'});
});
test('actual room-list envelope and GET query; no token or UID input', async () => {
  const { api, request } = setup({
    rooms: [roomDto()],
    nextCursor: 'opaque_-cursor',
  });
  const result = await api.listRooms({
    pageSize: 50,
    cursor: 'opaque_-cursor',
  });
  expect(result).toEqual({ rooms: [{ ...roomDto(), lastMessageAt: undefined,
    lastMessageText: undefined, lastMessageRecalled: false, lastMessageSenderRole: undefined }], nextCursor: 'opaque_-cursor' });
  expect(request).toHaveBeenCalledWith({
    method: 'GET',
    path: '/firebase-chat-rooms?pageSize=50&cursor=opaque_-cursor',
    signal: undefined,
  });
});
test('detail uses encoded room identity and allowlists anonymous presentation', async () => {
  const { api, request } = setup({
    ...detailDto('space room'),
    partnerNickname: 'Private imported name',
    user1Id: 'secret',
    isRevealed: true,
  });
  const result = await api.getRoom('space room');
  expect(request.mock.calls[0][0].path).toBe(
    '/firebase-chat-rooms/space%20room',
  );
  expect(result).toEqual({
    roomId: 'space room',
    myNickname: 'Anonymous Fox',
    status: 'Active',
    myRole: 'User1',
    partnerNickname: undefined,
    createdAt: undefined,
    lastActivityAt: undefined,
    lastMessageAt: undefined,
    lastMessageText: undefined,
    lastMessageRecalled: false,
    lastMessageSenderRole: undefined,
  });
  expect(JSON.stringify(result)).not.toMatch(
    /secret|Private|isRevealed|affinityScore|temporaryEndsAt/,
  );
});
test('history preserves real message IDs, roles, text and opaque cursor', async () => {
  const { api, request } = setup({
    messages: [messageDto()],
    nextCursor: 'message-a',
    hasMore: true,
  });
  expect(await api.getMessages('room-a', { cursor: 'older message' })).toEqual({
    messages: [messageDto()],
    nextCursor: 'message-a',
  });
  expect(request.mock.calls[0][0].path).toBe(
    '/firebase-chat-messages/room-a?pageSize=20&cursor=older%20message',
  );
});
test.each([0, 51, 1.5, '20'])(
  'rejects invalid page size %s before I/O',
  async pageSize => {
    const { api, request } = setup({});
    await expect(api.listRooms({ pageSize })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    expect(request).not.toHaveBeenCalled();
  },
);
test.each(['', '.', '..', 'other/room', null])(
  'rejects invalid room identity %s',
  async id => {
    const { api, request } = setup({});
    await expect(api.getRoom(id)).rejects.toMatchObject({
      code: 'invalid_request',
    });
    expect(request).not.toHaveBeenCalled();
  },
);
test.each([
  [400, 'invalid_request'],
  [401, 'unauthorized'],
  [403, 'forbidden'],
  [404, 'not_found'],
  [500, 'service_unavailable'],
  [503, 'service_unavailable'],
])('normalizes HTTP %s without server details', async (status, code) => {
  const api = createChatApi({
    authorizedRequest: async () => ({
      status,
      body: { message: 'sensitive body' },
    }),
  });
  await expect(api.getRoom('room-a')).rejects.toMatchObject({
    code,
    message: 'Chat request unavailable',
  });
});
test('network exception never leaks request or response details', async () => {
  const api = createChatApi({
    authorizedRequest: async () => {
      throw new Error('Bearer secret content');
    },
  });
  await expect(api.listRooms()).rejects.toMatchObject({
    code: 'network_unavailable',
    message: 'Chat request unavailable',
  });
});
test('aborted transport is categorized safely', async () => {
  const controller = new AbortController();
  controller.abort();
  const api = createChatApi({
    authorizedRequest: async () => {
      throw new Error('private');
    },
  });
  await expect(
    api.listRooms({ signal: controller.signal }),
  ).rejects.toMatchObject({ code: 'aborted' });
});
test.each([
  null,
  {},
  { rooms: [], nextCursor: '' },
  { rooms: [], nextCursor: 'a'.repeat(2049) },
  { rooms: [roomDto('bad/path')], nextCursor: null },
  { rooms: [{ ...roomDto(), myRole: 'UID' }], nextCursor: null },
])('rejects malformed room envelope %#', async body => {
  await expect(setup(body).api.listRooms()).rejects.toMatchObject({
    code: 'invalid_response',
  });
});
test('rejects detail for a different room', async () => {
  await expect(
    setup(detailDto('room-b')).api.getRoom('room-a'),
  ).rejects.toMatchObject({ code: 'invalid_response' });
});
test.each([
  { messages: [messageDto()], nextCursor: null, hasMore: true },
  {
    messages: [{ ...messageDto(), messageId: undefined }],
    nextCursor: null,
    hasMore: false,
  },
  {
    messages: [{ ...messageDto(), senderRole: 'name' }],
    nextCursor: null,
    hasMore: false,
  },
])('rejects unsafe message DTO %#', async body => {
  await expect(setup(body).api.getMessages('room-a')).rejects.toMatchObject({
    code: 'invalid_response',
  });
});
test('absent or invalid optional metadata is not invented', async () => {
  const dto = { ...roomDto(), createdAt: undefined, lastActivityAt: 'invalid' };
  const result = await setup({
    rooms: [dto],
    nextCursor: null,
  }).api.listRooms();
  expect(result.rooms[0].createdAt).toBeUndefined();
  expect(result.rooms[0].lastActivityAt).toBeUndefined();
  expect(result.rooms[0]).not.toHaveProperty('unreadCount');
});
test.each(['User1', 'User2'])(
  'ownership is exclusively the matching role: %s',
  role => {
    expect(isOwnMessage({ senderRole: role }, { myRole: role })).toBe(true);
    expect(
      isOwnMessage(
        { senderRole: role },
        { myRole: role === 'User1' ? 'User2' : 'User1' },
      ),
    ).toBe(false);
    expect(isOwnMessage({ senderRole: 'UID' }, { myRole: 'UID' })).toBe(false);
    expect(
      isOwnMessage(
        { senderRole: undefined, senderId: 'same' },
        { myRole: undefined, userId: 'same' },
      ),
    ).toBe(false);
  },
);
