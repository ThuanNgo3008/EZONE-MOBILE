/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import ChatReview from '../ChatReview';
import { chatRooms, chatMessages } from '../chatFixtures';
jest.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: v => v },
}));
jest.mock('../../shared/ui', () => ({ AppText: 'Text' }));
jest.mock('../../shared/i18n', () => ({
  useTranslation: () => ({
    language: 'vi',
    t: (key, values) =>
      key === 'chat.conversationLabel'
        ? 'Cuộc trò chuyện ' + values.number
        : key,
  }),
}));
jest.mock('../../features/chat/screens/ChatRoomListScreen', () => 'List');
jest.mock('../../features/chat/screens/AnonymousChatScreen', () => 'Chat');
jest.mock('../../features/chat/screens/ChatRoomDetailsScreen', () => 'Details');
jest.mock('../../features/chat/screens/ChatHistoryScreen', () => 'History');
let tree;
const tap = label =>
  act(() =>
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityLabel === label)
      .props.onPress(),
  );
const render = kind =>
  act(() => {
    tree = Renderer.create(<ChatReview kind={kind} />);
  });
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) act(() => tree.unmount());
});
test('fixtures have two Active rooms, Closed history, roles and stable IDs, without UIDs', () => {
  expect(chatRooms.filter(r => r.status === 'Active')).toHaveLength(3);
  expect(
    chatRooms.filter(
      r => r.status === 'Active' && r.partnerNickname === 'Anonymous Fox',
    ),
  ).toHaveLength(2);
  expect(chatRooms.some(r => r.status === 'Closed')).toBe(true);
  const rows = chatMessages('preview-room-a', { long: true });
  expect(new Set(rows.map(m => m.messageId)).size).toBe(rows.length);
  expect(
    rows.every(
      m =>
        ['User1', 'User2'].includes(m.senderRole) &&
        !Object.hasOwn(m, 'senderId'),
    ),
  ).toBe(true);
});
test.each(['loading', 'empty', 'error', 'long', 'disconnected', 'closed'])(
  'chat fixture %s forwards only local presentation data',
  mode => {
    render('chat');
    tap('Chat fixture: ' + mode);
    const props = tree.root.findByType('Chat').props;
    if (mode === 'closed') expect(props.room.status).toBe('Closed');
    if (mode === 'disconnected')
      expect(props.connectionStatus).toBe('disconnected');
    if (mode === 'loading') expect(props.loading).toBe(true);
    if (mode === 'error') expect(props.error).toBe(true);
    if (mode === 'empty') expect(props.messages).toHaveLength(0);
    if (mode === 'long') expect(props.messages.length).toBeGreaterThan(8);
  },
);
test('send records intent only and preserves fixture messages and room status', () => {
  render('chat');
  const before = tree.root.findByType('Chat').props.messages;
  act(() => tree.root.findByType('Chat').props.onSend('Do not deliver'));
  expect(tree.root.findByType('Chat').props.messages).toEqual(before);
  expect(tree.root.findByType('Chat').props.room.status).toBe('Active');
});
test('Report and Unmatch callbacks do not mutate room status', () => {
  render('details');
  act(() => tree.root.findByType('Details').props.onReport());
  act(() => tree.root.findByType('Details').props.onUnmatchConfirmation());
  expect(tree.root.findByType('Details').props.room.status).toBe('Active');
});
test('History starts with a Closed room and pagination never claims server exhaustion', () => {
  render('history');
  const before = tree.root.findByType('History').props;
  expect(before.roomId).toBe(before.room.roomId);
  expect(before.room.status).toBe('Closed');
  act(() => before.onLoadOlder());
  const after = tree.root.findByType('History').props;
  expect(after.messages.length).toBeGreaterThan(before.messages.length);
  expect(after.nextCursor).toBeTruthy();
});
test('List opens Closed room as history and preserves the selected ID', () => {
  render('list');
  act(() => tree.root.findByType('List').props.onOpenRoom('preview-room-c'));
  expect(tree.root.findByType('History').props.roomId).toBe('preview-room-c');
});
test('changing rooms changes role without substituting Firebase identity', () => {
  render('chat');
  tap('Fixture room B');
  expect(tree.root.findByType('Chat').props.room.myRole).toBe('User2');
});

test('List appends disposable fixture pages, retains rooms and ends with a null cursor', () => {
  render('list');
  const initial = tree.root.findByType('List').props;
  act(() => initial.onLoadMore(initial.nextCursor));
  const second = tree.root.findByType('List').props;
  expect(second.rooms.slice(0, initial.rooms.length)).toEqual(initial.rooms);
  expect(second.rooms.length).toBeGreaterThan(initial.rooms.length);
  act(() => second.onLoadMore(second.nextCursor));
  const last = tree.root.findByType('List').props;
  expect(last.nextCursor).toBeNull();
  expect(new Set(last.rooms.map(r => r.roomId)).size).toBe(last.rooms.length);
  act(() => last.onOpenRoom('preview-room-e'));
  expect(tree.root.findByType('History').props.roomId).toBe('preview-room-e');
});

test('the two Fox fixtures keep distinct room-keyed labels across appended pages and route separately', () => {
  render('list');
  const initial = tree.root.findByType('List').props;
  const foxes = initial.rooms.filter(
    r => r.status === 'Active' && r.partnerNickname === 'Anonymous Fox',
  );
  expect(foxes.map(r => r.roomId)).toEqual([
    'preview-room-b',
    'preview-room-d',
  ]);
  expect(foxes.map(r => initial.privateLabelsByRoomId[r.roomId])).toEqual([
    'Cuộc trò chuyện 02',
    'Cuộc trò chuyện 04',
  ]);
  act(() => initial.onLoadMore(initial.nextCursor));
  const after = tree.root.findByType('List').props;
  expect(after.privateLabelsByRoomId['preview-room-b']).toBe(
    'Cuộc trò chuyện 02',
  );
  expect(after.privateLabelsByRoomId['preview-room-d']).toBe(
    'Cuộc trò chuyện 04',
  );
  act(() => after.onOpenRoom('preview-room-d'));
  expect(tree.root.findByType('Chat').props.room.roomId).toBe('preview-room-d');
  expect(tree.root.findByType('Chat').props.room.partnerNickname).toBe(
    'Anonymous Fox',
  );
});
