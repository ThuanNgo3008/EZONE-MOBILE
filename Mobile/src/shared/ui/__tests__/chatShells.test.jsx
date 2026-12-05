/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import { LanguageProvider, useTranslation } from '../../i18n';
import { AppButton, AppTextInput } from '..';
import { colors } from '../../theme';
import List from '../../../features/chat/screens/ChatRoomListScreen';
import Chat from '../../../features/chat/screens/AnonymousChatScreen';
import Message from '../../../features/chat/components/ChatMessage';
import Row from '../../../features/chat/components/ChatRoomRow';
import Details from '../../../features/chat/screens/ChatRoomDetailsScreen';
import History from '../../../features/chat/screens/ChatHistoryScreen';
import Transcript from '../../../features/chat/components/ChatTranscript';
import {
  nicknameKey,
  uniqueById,
} from '../../../features/chat/components/presentation';
jest.mock('../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
}));
jest.mock('react-native', () => {
  const ReactNativeMock = require('react');
  return {
    Text: 'Text',
    View: 'View',
    Pressable: 'Pressable',
    TextInput: 'TextInput',
    ScrollView: 'ScrollView',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    ActivityIndicator: 'ActivityIndicator',
    Platform: { OS: 'android' },
    StyleSheet: { create: v => v },
    I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
    AccessibilityInfo: {
      isReduceMotionEnabled: async () => true,
      addEventListener: () => ({ remove() {} }),
    },
    Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } } },
    FlatList: props =>
      ReactNativeMock.createElement(
        'FlatList',
        props,
        props.ListHeaderComponent,
        props.data.map(item =>
          ReactNativeMock.createElement(
            ReactNativeMock.Fragment,
            { key: props.keyExtractor(item) },
            props.renderItem({ item }),
          ),
        ),
        !props.data.length ? props.ListEmptyComponent : null,
        props.ListFooterComponent,
      ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
let tree;
let language;
function Probe() {
  language = useTranslation();
  return null;
}
async function render(Screen, props = {}, options) {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <Probe />
        <Screen {...props} />
      </LanguageProvider>,
      options,
    );
  });
  return tree.root;
}
const button = key =>
  tree.root
    .findAllByType(AppButton)
    .find(n => n.props.title === language.t(key)) ||
  tree.root
    .findAllByType('Pressable')
    .find(n => n.props.accessibilityLabel === language.t(key));
const room = {
  roomId: 'a',
  status: 'Active',
  myRole: 'User1',
  partnerNickname: 'Anonymous Panda',
};
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
});
test('All Active Closed filters preserve multiple independent rooms', async () => {
  const root = await render(List, {
    rooms: [
      room,
      { ...room, roomId: 'b' },
      { ...room, roomId: 'c', status: 'Closed' },
    ],
  });
  expect(root.findAllByType(Row)).toHaveLength(3);
  act(() => button('chat.active').props.onPress());
  expect(root.findAllByType(Row)).toHaveLength(2);
  act(() => button('chat.closed').props.onPress());
  expect(root.findAllByType(Row)[0].props.room.roomId).toBe('c');
});

test('accessible filter buttons retain their selection and room set across language changes', async () => {
  const root = await render(List, {
    rooms: [room, { ...room, roomId: 'closed', status: 'Closed' }],
  });
  act(() => button('chat.active').props.onPress());
  await act(async () => {
    await language.setLanguage('en');
  });
  for (const key of ['chat.all', 'chat.active', 'chat.closed'])
    expect(button(key).props.accessibilityRole).toBe('button');
  expect(button('chat.active').props.accessibilityState.selected).toBe(true);
  expect(root.findAllByType(Row).map(node => node.props.room.roomId)).toEqual([
    'a',
  ]);
  act(() => button('chat.closed').props.onPress());
  expect(root.findAllByType(Row).map(node => node.props.room.roomId)).toEqual([
    'closed',
  ]);
});
test('filtered empty page preserves pagination boundary and original cursor', async () => {
  const more = jest.fn();
  const root = await render(List, {
    rooms: [room],
    nextCursor: 'opaque-cursor',
    onLoadMore: more,
  });
  act(() => button('chat.closed').props.onPress());
  expect(root.findAllByType(Row)).toHaveLength(0);
  expect(button('chat.more')).toBeUndefined();
  await act(async () => root.findByType('FlatList').props.onEndReached());
  expect(more).toHaveBeenCalledWith('opaque-cursor');
});
test('unknown nicknames are generic, never assigned another animal', () => {
  expect(nicknameKey('Anonymous Owl')).toBe('chat.animalOwl');
  expect(nicknameKey('Anonymous Dragon')).toBe('chat.anonymous');
  expect(nicknameKey('Private full name')).toBe('chat.anonymous');
});

test('conversation avatars use the exact identity and no invented last-message summary', async () => {
  const root = await render(List, {
    rooms: [
      room,
      {
        ...room,
        roomId: 'unknown',
        partnerNickname: 'Unapproved identity',
        status: 'Closed',
      },
    ],
  });
  expect(
    root.findAllByType('AnimalArtwork').map(n => n.props.identifier),
  ).toEqual(['Anonymous Panda', 'Unapproved identity']);
  expect(
    root
      .findAllByType('AnimalArtwork')
      .every(n => n.props.size === 46 && n.props.decorative),
  ).toBe(true);
  expect(
    root.findAllByType(Row).every(n => n.props.summary === undefined),
  ).toBe(true);
  expect(
    root
      .findAllByType('Text')
      .some(n => n.props.children === language.t('chat.readOnly')),
  ).toBe(true);
});
test('optional last message slots render verbatim only when supplied', async () => {
  const root = await render(List, {
    rooms: [room],
    summariesByRoomId: {
      a: { lastMessageText: 'User content', lastMessageTimeLabel: '14:02' },
    },
  });
  expect(
    root.findAllByType('Text').some(n => n.props.children === 'User content'),
  ).toBe(true);
  expect(
    root.findAllByType('Text').some(n => n.props.children === '14:02'),
  ).toBe(true);
});
test('room opening forwards only its ID', async () => {
  const open = jest.fn();
  const root = await render(List, { rooms: [room], onOpenRoom: open });
  act(() => root.findByType(Row).findByType('Pressable').props.onPress());
  expect(open).toHaveBeenCalledWith('a');
});
test.each([
  ['User1', 'User1', 'chat.you'],
  ['User2', 'User1', 'chat.partner'],
  ['User2', 'User2', 'chat.you'],
  [undefined, 'User1', 'chat.senderUnknown'],
])(
  'ownership uses sender role %s and room role %s',
  async (senderRole, myRole, key) => {
    const root = await render(Chat, {
      room: { ...room, myRole },
      messages: [{ messageId: 'm', senderRole, content: 'Nội dung' }],
    });
    const row = root.findByType(Message).findAllByType('View')[0];
    expect(row.props.accessibilityLabel).toBe(`${language.t(key)}, Nội dung`);
    const alignedOwn =
      senderRole === myRole && ['User1', 'User2'].includes(myRole);
    expect(
      Object.assign({}, ...row.props.style.filter(Boolean)).alignItems,
    ).toBe(alignedOwn ? 'flex-end' : 'flex-start');
  },
);
test('Closed history never exposes composer or Send', async () => {
  const root = await render(Chat, {
    room: { ...room, status: 'Closed' },
    connectionStatus: 'connected',
    onSend: jest.fn(),
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(button('chat.send')).toBeUndefined();
});
test('disconnection does not close the room and prevents sending', async () => {
  const root = await render(Chat, {
    room,
    connectionStatus: 'disconnected',
    onSend: jest.fn(),
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(1);
  expect(button('chat.send').props.disabled).toBe(true);
  expect(
    root
      .findAllByType('Text')
      .some(n => n.props.children === language.t('chat.disconnected')),
  ).toBe(true);
});
test('send is intent only: preserves draft, adds no message, survives language switching', async () => {
  const send = jest.fn();
  const root = await render(Chat, {
    room,
    connectionStatus: 'connected',
    onSend: send,
  });
  act(() => root.findByType(AppTextInput).props.onChangeText('  Xin chào  '));
  await act(async () => {
    await language.setLanguage('en');
  });
  act(() => button('chat.send').props.onPress());
  expect(send).toHaveBeenCalledWith('Xin chào');
  expect(root.findByType(AppTextInput).props.value).toBe('  Xin chào  ');
  expect(root.findAllByType(Message)).toHaveLength(0);
});
test('invalid role fails closed for composer', async () => {
  const root = await render(Chat, {
    room: { ...room, myRole: 'invalid' },
    onSend: jest.fn(),
    connectionStatus: 'connected',
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
});
test('stable IDs deduplicate updates without inventing IDs', () => {
  expect(
    uniqueById(
      [
        { messageId: 'm', content: 'old' },
        { messageId: 'm', content: 'new' },
        { content: 'missing' },
      ],
      'messageId',
    ),
  ).toEqual([{ messageId: 'm', content: 'new' }]);
});
test('long user messages are untruncated, unchanged and have caller timestamp slots', async () => {
  const content = 'Tiếng Việt '.repeat(250);
  const createdAt = '2026-12-04T07:03:00.000Z';
  const format = jest.fn(() => '14:03');
  const root = await render(Chat, {
    room,
    messages: [
      { messageId: 'long', senderRole: 'User2', content, createdAt },
    ],
    formatMessageTime: format,
  });
  const message = root.findByType(Message);
  const text = message
    .findAllByType('Text')
    .find(n => n.props.children === content);
  expect(text.props.numberOfLines).toBeUndefined();
  expect(format).toHaveBeenCalledWith(createdAt);
  expect(message.props.timeLabel).toBe('14:03');
});
test.each([List, Chat])(
  'loading and error presentation makes no network request',
  async Screen => {
    const network = jest.spyOn(global, 'fetch');
    const root = await render(Screen, { loading: true, error: true });
    expect(root.findAllByType('ActivityIndicator')).toHaveLength(1);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  },
);

test('drafts stay separate when switching between persistent rooms', async () => {
  const root = await render(Chat, { room, connectionStatus: 'connected' });
  act(() => root.findByType(AppTextInput).props.onChangeText('Draft for A'));
  const mountRoom = next => (
    <LanguageProvider>
      <Probe />
      <Chat room={next} connectionStatus="connected" />
    </LanguageProvider>
  );
  act(() => tree.update(mountRoom({ ...room, roomId: 'b' })));
  expect(root.findByType(AppTextInput).props.value).toBe('');
  act(() => root.findByType(AppTextInput).props.onChangeText('Draft for B'));
  act(() => tree.update(mountRoom(room)));
  expect(root.findByType(AppTextInput).props.value).toBe('Draft for A');
});

test('Android chat measures its enclosing header offset without remounting the draft', async () => {
  let top = 96;
  const root = await render(
    Chat,
    { room },
    {
      createNodeMock: () => ({
        measureInWindow: callback => callback(0, top, 390, 700),
      }),
    },
  );
  act(() =>
    root.findByType(AppTextInput).props.onChangeText('Line one\nLine two'),
  );
  const measure = () =>
    root
      .findAllByType('View')
      .find(node => node.props.onLayout)
      .props.onLayout();
  act(measure);
  expect(root.findByType('KeyboardAvoidingView').props.behavior).toBe('height');
  expect(
    root.findByType('KeyboardAvoidingView').props.keyboardVerticalOffset,
  ).toBe(96);
  top = 168;
  act(measure);
  expect(
    root.findByType('KeyboardAvoidingView').props.keyboardVerticalOffset,
  ).toBe(168);
  expect(root.findByType(AppTextInput).props.value).toBe('Line one\nLine two');
  expect(root.findByType(AppTextInput).props.inputStyle.maxHeight).toBe(144);
});
test('language changes keep the current room-list filter', async () => {
  const root = await render(List, {
    rooms: [room, { ...room, roomId: 'closed', status: 'Closed' }],
  });
  act(() => button('chat.closed').props.onPress());
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(button('chat.closed').props.accessibilityState.selected).toBe(true);
  expect(root.findAllByType(Row)).toHaveLength(1);
  expect(root.findByType(Row).props.room.roomId).toBe('closed');
});
test('older history pagination forwards only the opaque cursor', async () => {
  const older = jest.fn();
  await render(Chat, {
    room,
    nextCursor: 'history-cursor',
    onLoadOlder: older,
  });
  act(() => button('chat.more').props.onPress());
  expect(older).toHaveBeenCalledWith('history-cursor');
});

test('Active details omit the redundant return row and retain report and confirmation callbacks', async () => {
  const report = jest.fn(),
    unmatch = jest.fn(),
    conversation = jest.fn();
  await render(Details, {
    room,
    onReport: report,
    onUnmatchConfirmation: unmatch,
    onConversation: conversation,
  });
  expect(report).not.toHaveBeenCalled();
  expect(unmatch).not.toHaveBeenCalled();
  act(() => button('details.report').props.onPress());
  act(() => button('details.unmatch').props.onPress());
  expect(button('details.return')).toBeUndefined();
  expect(report).toHaveBeenCalledWith('a');
  expect(unmatch).toHaveBeenCalledWith('a');
  expect(conversation).not.toHaveBeenCalled();
  expect(room.status).toBe('Active');
  expect(button('details.history')).toBeUndefined();
});
test('Closed details do not expose Active-room actions or reactivate locally', async () => {
  const history = jest.fn();
  await render(Details, {
    room: { ...room, status: 'Closed' },
    onHistory: history,
  });
  expect(button('details.unmatch')).toBeUndefined();
  expect(button('details.report')).toBeUndefined();
  expect(button('details.return')).toBeUndefined();
  act(() => button('details.history').props.onPress());
  expect(history).toHaveBeenCalledWith('a');
});
test('details omit private identity, unsupported score, timers and unknown nicknames', async () => {
  const root = await render(Details, {
    room: {
      ...room,
      partnerNickname: 'Private Person',
      user2Id: 'secret-uid',
      email: 'private@eiu.edu.vn',
      affinityScore: 99,
      temporaryEndsAt: 'timer',
      matchMode: 'Random',
    },
  });
  const copy = root
    .findAllByType('Text')
    .map(n => n.props.children)
    .join(' ');
  expect(copy).not.toContain('Private Person');
  expect(copy).not.toContain('secret-uid');
  expect(copy).not.toContain('private@eiu.edu.vn');
  expect(copy).not.toContain('99');
  expect(copy).not.toContain('timer');
  expect(copy).toContain(language.t('chat.anonymous'));
  expect(copy).toContain(language.t('match.random'));
});
test.each([
  undefined,
  {},
  { ...room, status: 'Temporary' },
  { ...room, myRole: 'invalid' },
])('details with unavailable room %p offer no room mutations', async value => {
  await render(Details, { room: value });
  expect(button('details.unmatch')).toBeUndefined();
  expect(button('details.history')).toBeUndefined();
});
test.each([
  {},
  { roomId: 'a' },
  { roomId: ' ', room: { ...room, status: 'Closed' } },
  { roomId: 'other', room: { ...room, status: 'Closed' } },
  { roomId: 'a', room },
  { roomId: 'a', room: { ...room, status: 'Closed', myRole: 'invalid' } },
])('history with invalid context %p withholds all messages', async context => {
  const root = await render(History, {
    ...context,
    messages: [
      { messageId: 'private', senderRole: 'User2', content: 'must not render' },
    ],
  });
  expect(root.findAllByType(Transcript)).toHaveLength(0);
  expect(root.findAllByType(Message)).toHaveLength(0);
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(button('chat.send')).toBeUndefined();
});
test('Closed history reuses the same transcript, ownership and stable message IDs', async () => {
  const root = await render(History, {
    roomId: 'a',
    room: { ...room, status: 'Closed' },
    messages: [
      { messageId: 'm1', senderRole: 'User1', content: 'Own' },
      { messageId: 'm2', senderRole: 'User2', content: 'Other' },
      { messageId: 'm1', senderRole: 'User1', content: 'Own updated' },
    ],
  });
  expect(root.findAllByType(Transcript)).toHaveLength(1);
  expect(
    root.findAllByType(Message).map(n => n.props.message.messageId),
  ).toEqual(['m1', 'm2']);
  expect(
    root.findAllByType(Message)[0].findAllByType('View')[0].props
      .accessibilityLabel,
  ).toBe(`${language.t('chat.you')}, Own updated`);
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(button('chat.send')).toBeUndefined();
});

test('message copy has no repeated visible role label and timestamp is outside its bubble', async () => {
  const root = await render(Message, {
    myRole: 'User1',
    message: { messageId: 'm', senderRole: 'User1', content: 'Xin chào' },
    timeLabel: '14:02',
  });
  const views = root.findAllByType('View');
  expect(views[1].findAllByType('Text').map(n => n.props.children)).toEqual([
    'Xin chào',
  ]);
  expect(views[0].findAllByType('Text').map(n => n.props.children)).toEqual([
    'Xin chào',
    '14:02',
  ]);
  expect(views[0].props.accessibilityLabel).toBe(
    `${language.t('chat.you')}, Xin chào, 14:02`,
  );
  expect(views[1].props.style[1].borderBottomRightRadius).toBe(3);
});

test('compact header and composer retain full accessible labels and callback-only controls', async () => {
  const back = jest.fn(),
    options = jest.fn();
  const root = await render(Chat, {
    room,
    onBack: back,
    onRoomActions: options,
    onSend: jest.fn(),
    connectionStatus: 'connected',
  });
  const backButton = button('chat.back');
  const moreButton = button('chat.actions');
  expect(backButton.props.accessibilityLabel).toBe(language.t('chat.back'));
  expect(moreButton.props.style.width).toBe(48);
  act(() => backButton.props.onPress());
  act(() => moreButton.props.onPress());
  expect(back).toHaveBeenCalledTimes(1);
  expect(options).toHaveBeenCalledWith('a');
  const input = root.findByType(AppTextInput);
  expect(input.props.label).toBeUndefined();
  expect(input.props.accessibilityLabel).toBe(language.t('chat.message'));
  expect(input.props.multiline).toBe(true);
  expect(button('chat.send').props.style.width).toBe(48);
});
test('History pagination keeps the opaque cursor and announces remaining pages', async () => {
  const older = jest.fn();
  const root = await render(History, {
    roomId: 'a',
    room: { ...room, status: 'Closed' },
    nextCursor: 'older-cursor',
    onLoadOlder: older,
  });
  expect(
    root
      .findAllByType('Text')
      .some(n => n.props.children === language.t('history.more')),
  ).toBe(true);
  act(() => button('chat.more').props.onPress());
  expect(older).toHaveBeenCalledWith('older-cursor');
});
test.each([undefined, 'invalid-date'])('unusable timestamp %s is not passed to the formatter', async createdAt => {
  const format = jest.fn(() => 'invented time');
  const root = await render(History, {
    roomId: 'a',
    room: { ...room, status: 'Closed' },
    messages: [{ messageId: 'm', senderRole: 'User1', content: 'Hello', createdAt }],
    formatMessageTime: format,
  });
  expect(format).not.toHaveBeenCalled();
  expect(root.findByType(Message).props.timeLabel).toBeUndefined();
});
test.each([Details, History])(
  'new screen supports bilingual loading/error recovery without requests',
  async Screen => {
    const network = jest.spyOn(global, 'fetch');
    const retry = jest.fn();
    const root = await render(Screen, { error: true, onRetry: retry });
    expect(
      root
        .findAllByType('Text')
        .some(n => n.props.children === language.t('chat.error')),
    ).toBe(true);
    await act(async () => {
      await language.setLanguage('en');
    });
    expect(
      root
        .findAllByType('Text')
        .some(n => n.props.children === language.t('chat.error')),
    ).toBe(true);
    act(() => button('chat.retry').props.onPress());
    expect(retry).toHaveBeenCalledTimes(1);
    expect(network).not.toHaveBeenCalled();
    network.mockRestore();
  },
);

test.each(['Anonymous Fox', 'Anonymous Panda', 'Unsupported animal'])(
  'details and history pass %s to the shared artwork without substituting species',
  async identifier => {
    await render(Details, { room: { ...room, partnerNickname: identifier } });
    expect(tree.root.findByType('AnimalArtwork').props).toMatchObject({
      identifier,
      size: 98,
      decorative: true,
    });
    act(() => tree.unmount());
    tree = null;
    await render(History, {
      roomId: room.roomId,
      room: { ...room, status: 'Closed', partnerNickname: identifier },
    });
    expect(tree.root.findByType('AnimalArtwork').props).toMatchObject({
      identifier,
      size: 44,
      decorative: true,
    });
  },
);

test('details actions stay disabled while loading and Back remains caller-owned', async () => {
  const report = jest.fn(),
    back = jest.fn();
  await render(Details, {
    room,
    loading: true,
    onReport: report,
    onBack: back,
  });
  expect(button('details.report').props.disabled).toBe(true);
  act(() => button('details.report').props.onPress());
  expect(report).not.toHaveBeenCalled();
  const backButton = button('chat.back');
  expect(backButton.props.style({ pressed: false })[0].width).toBe(48);
  act(() => backButton.props.onPress());
  expect(back).toHaveBeenCalledTimes(1);
});

test('history keeps its page hint in the scrolling transcript and a single read-only notice outside it', async () => {
  const root = await render(History, {
    roomId: 'a',
    room: { ...room, status: 'Closed' },
    nextCursor: 'opaque',
  });
  const transcript = root.findByType(Transcript);
  expect(
    transcript.findByType('FlatList').props.ListHeaderComponent,
  ).toBeTruthy();
  expect(transcript.findAllByType('Text').map(n => n.props.children)).toContain(
    language.t('history.more'),
  );
  const notices = root
    .findAllByType('Text')
    .filter(n => n.props.children === language.t('chat.readOnly'));
  expect(notices).toHaveLength(1);
  expect(
    transcript.findAllByType('Text').map(n => n.props.children),
  ).not.toContain(language.t('chat.readOnly'));
  expect(root.findAllByType('TextInput')).toHaveLength(0);
});

test('history localizes its header without translating or dropping the supplied transcript', async () => {
  const content = 'Xin chào, tôi vẫn giữ nguyên lời nhắn này.';
  const root = await render(History, {
    roomId: 'a',
    room: { ...room, status: 'Closed' },
    messages: [{ messageId: 'literal', senderRole: 'User2', content }],
  });
  const copy = () => root.findAllByType('Text').map(n => n.props.children);
  expect(copy()).toContain(language.t('chat.closed'));
  await act(async () => language.setLanguage('en'));
  expect(copy()).toContain(language.t('chat.closed'));
  expect(copy()).toContain(content);
  expect(root.findByType(Message).props.message.messageId).toBe('literal');
  expect(button('chat.send')).toBeUndefined();
  expect(button('details.report')).toBeUndefined();
});

test('near-end pagination locks each cursor, preserves rooms and requires another scroll for the next page', async () => {
  const more = jest.fn();
  const root = await render(List, {
    rooms: [room],
    nextCursor: 'page-2',
    onLoadMore: more,
  });
  const end = () => root.findByType('FlatList').props.onEndReached();
  await act(async () => {
    end();
    end();
  });
  expect(more.mock.calls).toEqual([['page-2']]);
  await act(async () => end());
  expect(more).toHaveBeenCalledTimes(1);
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <List
          rooms={[room, { ...room, roomId: 'b' }, room]}
          nextCursor="page-3"
          onLoadMore={more}
        />
      </LanguageProvider>,
    ),
  );
  expect(root.findAllByType(Row).map(n => n.props.room.roomId)).toEqual([
    'a',
    'b',
  ]);
  // A new cursor/data render is not permission to drain every remaining page.
  await act(async () => end());
  expect(more).toHaveBeenCalledTimes(1);
  await act(async () => {
    root.findByType('FlatList').props.onScroll({
      nativeEvent: {
        contentOffset: { y: 0 },
        layoutMeasurement: { height: 100 },
        contentSize: { height: 140 },
      },
    });
    end();
  });
  expect(more).toHaveBeenCalledTimes(1);
  await act(async () => {
    root.findByType('FlatList').props.onScroll({
      nativeEvent: {
        contentOffset: { y: 40 },
        layoutMeasurement: { height: 100 },
        contentSize: { height: 140 },
      },
    });
    end();
  });
  expect(more.mock.calls).toEqual([['page-2'], ['page-3']]);
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <List
          rooms={[room, { ...room, roomId: 'b' }]}
          nextCursor={null}
          onLoadMore={more}
        />
      </LanguageProvider>,
    ),
  );
  await act(async () => {
    root.findByType('FlatList').props.onScrollBeginDrag();
    end();
  });
  expect(more).toHaveBeenCalledTimes(2);
});

test('pending and rejected page callbacks preserve rooms, block duplicates and allow explicit retry', async () => {
  let reject;
  const more = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, fail) => {
          reject = fail;
        }),
    )
    .mockResolvedValueOnce();
  const root = await render(List, {
    rooms: [room],
    nextCursor: 'opaque',
    onLoadMore: more,
  });
  const end = () => root.findByType('FlatList').props.onEndReached();
  await act(async () => {
    end();
    root.findByType('FlatList').props.onScrollBeginDrag();
    end();
  });
  expect(more).toHaveBeenCalledTimes(1);
  await act(async () => reject(new Error('private transport details')));
  expect(root.findAllByType(Row)).toHaveLength(1);
  expect(root.findAllByType('Text').map(n => n.props.children)).not.toContain(
    'private transport details',
  );
  await act(async () => end());
  expect(more).toHaveBeenCalledTimes(1);
  await act(async () => button('chat.retry').props.onPress());
  expect(more.mock.calls).toEqual([['opaque'], ['opaque']]);
  expect(button('chat.retry')).toBeUndefined();
});

test.each([{ loading: true }, { error: true }, { nextCursor: null }])(
  'pagination waits when blocked by %p',
  async props => {
    const more = jest.fn();
    const root = await render(List, {
      rooms: [room],
      nextCursor: 'next',
      onLoadMore: more,
      ...props,
    });
    await act(async () => root.findByType('FlatList').props.onEndReached());
    expect(more).not.toHaveBeenCalled();
    expect(root.findAllByType(Row)).toHaveLength(1);
  },
);

test('a deliberate scroll on a short filtered page can request the next cursor without another native end event', async () => {
  const more = jest.fn();
  const root = await render(List, {
    rooms: [room],
    nextCursor: 'page-2',
    onLoadMore: more,
  });
  act(() => button('chat.closed').props.onPress());
  await act(async () => root.findByType('FlatList').props.onEndReached());
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <List rooms={[room]} nextCursor="page-3" onLoadMore={more} />
      </LanguageProvider>,
    ),
  );
  const list = root.findByType('FlatList');
  act(() => {
    list.props.onLayout({ nativeEvent: { layout: { height: 400 } } });
    list.props.onContentSizeChange(360, 200);
  });
  expect(more.mock.calls).toEqual([['page-2']]);
  await act(async () => list.props.onScrollBeginDrag());
  expect(more.mock.calls).toEqual([['page-2'], ['page-3']]);
  expect(root.findAllByType(Row)).toHaveLength(0);
});

function LabeledRoomList(props) {
  const { t } = useTranslation();
  return (
    <List
      {...props}
      privateLabelsByRoomId={{
        first: t('chat.conversationLabel', { number: '01' }),
        second: 'Bạn mê âm nhạc',
        third: t('chat.conversationLabel', { number: '07' }),
        closed: 'Gaming buddy',
      }}
    />
  );
}
test('room-specific labels survive filtering, page reordering and language changes without replacing room identity', async () => {
  const first = { ...room, roomId: 'first', partnerNickname: 'Anonymous Fox' };
  const second = { ...first, roomId: 'second' };
  const closed = { ...first, roomId: 'closed', status: 'Closed' };
  const open = jest.fn(),
    more = jest.fn();
  const root = await render(LabeledRoomList, {
    rooms: [first, second, closed],
    nextCursor: 'page-2',
    onLoadMore: more,
    onOpenRoom: open,
  });
  const pairs = () =>
    root
      .findAllByType(Row)
      .map(n => [n.props.room.roomId, n.props.privateDisplayLabel]);
  expect(pairs()).toEqual([
    ['first', 'Cuộc trò chuyện 01'],
    ['second', 'Bạn mê âm nhạc'],
    ['closed', 'Gaming buddy'],
  ]);
  for (const rowNode of root.findAllByType(Row))
    expect(rowNode.findAllByType('Text').map(n => n.props.children)).toContain(
      rowNode.props.privateDisplayLabel,
    );
  act(() => button('chat.active').props.onPress());
  expect(pairs()).toEqual([
    ['first', 'Cuộc trò chuyện 01'],
    ['second', 'Bạn mê âm nhạc'],
  ]);
  act(() => root.findAllByType(Row)[1].findByType('Pressable').props.onPress());
  expect(open).toHaveBeenLastCalledWith('second');
  await act(async () => root.findByType('FlatList').props.onEndReached());
  expect(more).toHaveBeenCalledWith('page-2');
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <LabeledRoomList
          rooms={[second, closed, first, { ...first, roomId: 'third' }, first]}
          nextCursor={null}
          onOpenRoom={open}
        />
      </LanguageProvider>,
    ),
  );
  expect(pairs()).toEqual([
    ['second', 'Bạn mê âm nhạc'],
    ['first', 'Cuộc trò chuyện 01'],
    ['third', 'Cuộc trò chuyện 07'],
  ]);
  await act(async () => language.setLanguage('en'));
  expect(pairs()).toEqual([
    ['second', 'Bạn mê âm nhạc'],
    ['first', 'Conversation 01'],
    ['third', 'Conversation 07'],
  ]);
  expect(
    root
      .findAllByType(Row)
      .every(n => n.props.room.partnerNickname === 'Anonymous Fox'),
  ).toBe(true);
  const list = root.findByType('FlatList');
  expect(list.props.keyExtractor(first)).toBe('first');
  act(() => button('chat.closed').props.onPress());
  expect(pairs()).toEqual([['closed', 'Gaming buddy']]);
  const closedRow = root.findByType(Row);
  expect(closedRow.findAllByType('Text').map(n => n.props.children)).toContain(
    language.t('chat.readOnly'),
  );
  act(() => closedRow.findByType('Pressable').props.onPress());
  expect(open).toHaveBeenLastCalledWith('closed');
});

test.each([undefined, null, '', '  ', 42, {}])(
  'absent or invalid private label %p has no ID or numbering fallback',
  async label => {
    const privateRoom = { ...room, roomId: 'internal-room-id-not-for-display' };
    const root = await render(List, {
      rooms: [privateRoom],
      privateLabelsByRoomId: { [privateRoom.roomId]: label },
      onOpenRoom: jest.fn(),
    });
    const copy = root.findAllByType('Text').map(n => n.props.children);
    expect(copy).not.toContain(privateRoom.roomId);
    expect(
      copy.filter(
        s =>
          typeof s === 'string' &&
          /(?:Conversation|Cuộc trò chuyện) \d/.test(s),
      ),
    ).toHaveLength(0);
  },
);

test('labels are supplied separately from shared room DTOs and inherited map entries are ignored', async () => {
  const root = await render(List, {
    rooms: [{ ...room, privateDisplayLabel: 'counterpart-only alias' }],
    privateLabelsByRoomId: Object.create({ a: 'inherited alias' }),
  });
  const copy = root.findAllByType('Text').map(n => n.props.children);
  expect(copy).not.toContain('counterpart-only alias');
  expect(copy).not.toContain('inherited alias');
});

test('server room codes distinguish identical animals and the owner nickname takes precedence in both languages', async () => {
  const first = { ...room, conversationCode: 'A2' };
  const second = { ...room, roomId: 'another-room', conversationCode: 'B2', privateNickname: 'Panda học Java' };
  const open = jest.fn();
  const root = await render(List, { rooms: [first, second], onOpenRoom: open });
  const copy = () => root.findAllByType('Text').map(node => node.props.children);
  for (const locale of ['vi', 'en']) {
    await act(async () => language.setLanguage(locale));
    expect(copy()).toContain(language.t(nicknameKey(first.partnerNickname)));
    expect(copy()).toContain('(A2)');
    expect(copy()).not.toContain('(B2)');
    expect(copy()).not.toContain('· A2');
    expect(copy()).toContain('Panda học Java');
    expect(copy()).not.toContain(second.roomId);
  }
  act(() => root.findAllByType(Row)[1].findByType('Pressable').props.onPress());
  expect(open).toHaveBeenCalledWith(second.roomId);
});

test('room details saves and clears only the private nickname of the displayed room', async () => {
  const save = jest.fn(async () => ({ accepted: true }));
  const root = await render(Details, { room: { ...room, privateNickname: 'Panda học Java' }, onSaveNickname: save });
  act(() => button('chatNickname.edit').props.onPress());
  const input = root.findByType(AppTextInput);
  expect(input.props.value).toBe('Panda học Java');
  act(() => input.props.onChangeText('Bạn học C#'));
  await act(async () => button('chatNickname.save').props.onPress());
  expect(save).toHaveBeenCalledWith(room.roomId, 'Bạn học C#');
  act(() => button('chatNickname.edit').props.onPress());
  await act(async () => button('chatNickname.clear').props.onPress());
  expect(save).toHaveBeenLastCalledWith(room.roomId, '');
});

test('Conversations aligns its heading with the list and uses one safe-area surface', async () => {
  const root = await render(List, {
    rooms: [room],
    privateLabelsByRoomId: { a: 'Private label' },
  });
  const heading = root
    .findAllByType('Text')
    .find(n => n.props.accessibilityRole === 'header');
  expect(Object.assign({}, ...heading.props.style.flat()).textAlign).not.toBe('center');
  const safeArea = root.findByType('SafeAreaView');
  expect(Object.assign({}, ...safeArea.props.style.flat()).backgroundColor).toBe(colors.surface);
  const row = root.findByType(Row);
  row
    .findAllByType('Text')
    .forEach(n =>
      expect(Object.assign({}, ...n.props.style.flat()).textAlign).not.toBe(
        'center',
      ),
    );
});

test('tab-root safe-area edges are forwarded so the tab bar owns the bottom inset', async () => {
  const edges = ['top', 'left', 'right'];
  await render(List, { safeAreaEdges: edges });
  expect(tree.root.findByType('SafeAreaView').props.edges).toEqual(edges);
});
