/** Synthetic preview data only. No UIDs, real rooms or production timestamps. */
export const chatRooms = Object.freeze(
  [
    {
      roomId: 'preview-room-a',
      status: 'Active',
      myRole: 'User1',
      partnerNickname: 'Anonymous Panda',
      matchMode: 'Random',
    },
    {
      roomId: 'preview-room-b',
      status: 'Active',
      myRole: 'User2',
      partnerNickname: 'Anonymous Fox',
      matchMode: 'Random',
    },
    {
      roomId: 'preview-room-c',
      status: 'Closed',
      myRole: 'User1',
      partnerNickname: 'Anonymous Panda',
      matchMode: 'Random',
    },
    {
      roomId: 'preview-room-d',
      status: 'Active',
      myRole: 'User2',
      partnerNickname: 'Anonymous Fox',
      matchMode: 'Random',
    },
  ].map(Object.freeze),
);
// Deliberately assigned fixture labels, never calculated from row/filter/page positions.
export const conversationNumbersByRoomId = Object.freeze({
  'preview-room-a': '01',
  'preview-room-b': '02',
  'preview-room-c': '03',
  'preview-room-d': '04',
  'preview-room-e': '05',
  'preview-room-f': '06',
  'preview-room-g': '07',
});
export function chatMessages(roomId, { long = false, older = false } = {}) {
  const body = [
    'Một buổi chiều yên tĩnh sau giờ học.',
    'A short walk sounds good.',
    'Bạn thường đọc sách gì?',
    'Mostly stories and a little science.',
  ];
  const messages = Array.from({ length: long ? 24 : 8 }, (_, index) => ({
    messageId: `${roomId}-message-${index}`,
    senderRole: index % 2 ? 'User1' : 'User2',
    content:
      long && index === 4
        ? 'Mình thích những cuộc trò chuyện nhẹ nhàng và tôn trọng sự riêng tư. '.repeat(
            18,
          )
        : body[index % body.length],
    createdAt: `2026-11-15T14:${String(index).padStart(2, '0')}:00Z`,
  }));
  return older
    ? [
        {
          messageId: `${roomId}-older-1`,
          senderRole: 'User2',
          content: 'A quieter beginning.',
          createdAt: '2026-11-15T13:59:00Z',
        },
        ...messages,
      ]
    : messages;
}
