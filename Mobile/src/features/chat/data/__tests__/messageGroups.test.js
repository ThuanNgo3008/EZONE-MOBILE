import { groupChatMessages, messageDayLabel } from '../../components/messageGroups';

const at = (id, senderRole, hour, minute, day = 4) => ({
  messageId: id, senderRole, createdAt: new Date(2026, 11, day, hour, minute).toISOString(),
});

it('labels sender bursts and separates a pause without repeating the same time', () => {
  const messages = [at('a', 'User1', 14, 0), at('b', 'User2', 14, 1),
    at('c', 'User1', 14, 1), at('d', 'User1', 14, 2), at('e', 'User1', 14, 40)];
  const rows = groupChatMessages(messages);
  expect(rows.map(row => row.showTime)).toEqual([true, true, false, true, false]);
  expect(rows.map(row => row.separator)).toEqual([undefined, undefined, undefined, undefined, 'time']);
});

it('recomputes local day separators and sender boundaries after merging a late or overlapping page', () => {
  const older = at('a', 'User2', 23, 59, 3);
  const newer = at('c', 'User1', 0, 5);
  const late = at('b', 'User1', 0, 1);
  const edited = { ...older, editedAt: newer.createdAt };
  const rows = groupChatMessages([newer, older, late, edited]);
  expect(rows.map(row => row.message.messageId)).toEqual(['a', 'b', 'c']);
  expect(rows[0].message.createdAt).toBe(older.createdAt);
  expect(rows[1]).toMatchObject({ separator: 'day', showTime: false });
  expect(rows[2]).toMatchObject({ showTime: true });
  expect(messageDayLabel(older.createdAt, 'vi', key => key, new Date(2026, 11, 4, 0, 5))).toBe('chat.yesterday');
});

it('does not invent display times for missing server timestamps', () => {
  const message = { messageId: 'unknown', senderRole: 'User2' };
  expect(groupChatMessages([message])).toEqual([{ message }]);
});
