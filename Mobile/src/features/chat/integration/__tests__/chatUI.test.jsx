import { useSecureSharing } from '../useSecureSharing';
import { locationMapUrl } from '../../data/locationFix';
/* eslint-env jest */
import SafetyNotice from '../../components/SafetyNotice';
import React from 'react';
import { AppState } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { ChatUIProvider } from '../ChatUIProvider';
import {
  AnonymousChatContainer,
  ChatRoomListContainer,
  ChatRoomDetailsContainer,
  ChatHistoryContainer,
  RoomMutationContainer,
} from '../ChatContainers';
import List from '../../screens/ChatRoomListScreen';
import Chat from '../../screens/AnonymousChatScreen';
import RevealedChat from '../../screens/RevealedChatScreen';
import Details from '../../screens/ChatRoomDetailsScreen';
import History from '../../screens/ChatHistoryScreen';
import Report from '../../screens/ReportUserScreen';
import Unmatch from '../../screens/UnmatchConfirmationScreen';
import Message from '../../components/ChatMessage';
import Home from '../../../home/screens/HomeScreen';
import Login from '../../../auth/screens/LoginScreen';
import { AppButton, AppTextInput } from '../../../../shared/ui';
import { LanguageProvider, useTranslation } from '../../../../shared/i18n';
import {
  integrationHarness,
  http,
  ticks,
} from '../../data/__tests__/integrationFixtures';
import {
  deferred,
  detailDto,
  messageDto,
  roomDto,
} from '../../data/__tests__/fixtures';

jest.mock('../../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
  Rect: 'Rect',
  Text: 'SvgText',
}));
jest.mock('react-native', () => {
  const R = require('react');
  const appStateListeners = new Set();
  return {
    useWindowDimensions: () => ({ width: 360, height: 800, fontScale: 1 }),
    AccessibilityInfo: {
      setAccessibilityFocus: jest.fn(),
      isReduceMotionEnabled: async () => true,
      addEventListener: () => ({ remove() {} }),
    },
    Animated: { View: 'AnimatedView', Value: class { setValue() {} interpolate() { return 0; } } },
    findNodeHandle: () => 1,
    AppState: {
      currentState: 'active',
      addEventListener: (_, listener) => {
        appStateListeners.add(listener);
        return { remove: () => appStateListeners.delete(listener) };
      },
      emit(next) {
        this.currentState = next;
        [...appStateListeners].forEach(listener => listener(next));
      },
    },
    Keyboard: { dismiss: jest.fn() },
    Image: 'Image',
    Text: 'Text',
    View: 'View',
    Modal: 'Modal',
    Pressable: 'Pressable',
    TextInput: 'TextInput',
    ScrollView: 'ScrollView',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    ActivityIndicator: 'ActivityIndicator',
    Platform: { OS: 'android' },
    StyleSheet: { create: styles => styles },
    I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
    FlatList: props =>
      R.createElement(
        'FlatList',
        props,
        props.ListHeaderComponent,
        props.data.map(item =>
          R.createElement(
            R.Fragment,
            { key: props.keyExtractor(item) },
            props.renderItem({ item }),
          ),
        ),
        props.data.length ? null : props.ListEmptyComponent,
        props.ListFooterComponent,
      ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: async () => null,
  setItem: async () => {},
}));
let tree, language;
const owners = [];
function Probe() {
  language = useTranslation();
  return null;
}
const setup = options => {
  const h = integrationHarness(options);
  h.previewSending = options?.enableSending === true;
  h.previewMutations = options?.enableRoomMutations === true;
  owners.push(h);
  return h;
};
function surface(h, child) {
  return (
    <LanguageProvider>
      <Probe />
      <ChatUIProvider
        integration={h}
        productEnabled={h.productEnabled === true}
        sendingEnabled={h.previewSending}
        mutationsEnabled={h.previewMutations}
      >
        {child}
      </ChatUIProvider>
    </LanguageProvider>
  );
}
async function mount(h, child) {
  await act(async () => {
    tree = Renderer.create(surface(h, child));
    await ticks();
  });
}
async function update(h, child) {
  await act(async () => {
    tree.update(surface(h, child));
    await ticks();
  });
}
const screen = Type => tree.root.findByType(Type);
const text = () =>
  tree.root
    .findAllByType('Text')
    .map(node => node.props.children)
    .filter(value => typeof value === 'string')
    .join('\n');
async function signed(options) {
  const h = setup(options);
  await h.signIn();
  return h;
}

test('restriction disables both matching entries while preserving conversations', async () => {
  const h = await signed();
  const random = jest.fn(),
    smart = jest.fn(),
    chats = jest.fn();
  await mount(
    h,
    <Home
      matchingRestricted
      restrictionNotice="private notice"
      onRandomMatch={random}
      onSmartMatch={smart}
      onConversations={chats}
    />,
  );
  const buttons = tree.root.findAllByType(AppButton);
  expect(
    buttons.find(x => x.props.title === language.t('match.random')).props
      .disabled,
  ).toBe(true);
  expect(
    buttons.find(x => x.props.title === language.t('match.smart')).props
      .disabled,
  ).toBe(true);
  const conversations = buttons.find(
    x => x.props.title === language.t('match.chats'),
  );
  expect(conversations.props.disabled).toBe(false);
  conversations.props.onPress();
  expect(chats).toHaveBeenCalledTimes(1);
});

test('banned login is support-only, bilingual, preserves appeal draft and exposes explicit logout/access refresh', async () => {
  const h = setup();
  const submit = jest.fn(async () => ({
    accepted: true,
    accountAppealStatus: 'Pending',
  }));
  const logout = jest.fn(),
    refresh = jest.fn();
  const status = jest.fn(async () => ({ accepted: true }));
  await mount(
    h,
    <Login
      accountBanned
      onSubmitAccountAppeal={submit}
      onGetAccountSupportStatus={status}
      onAccountSignOut={logout}
      onRefreshAccountStatus={refresh}
    />,
  );
  await act(async () => {
    tree.root
      .findByType(AppTextInput)
      .props.onChangeText('Xin xem lại quyết định');
    await language.setLanguage('en');
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe(
    'Xin xem lại quyết định',
  );
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(1);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(x => x.props.title === language.t('settings.appeal'))
      .props.onPress();
    await ticks();
  });
  expect(submit).toHaveBeenCalledWith('Xin xem lại quyết định');
  expect(text()).toContain(language.t('enforcement.appeal.Pending'));
  tree.root
    .findAllByType(AppButton)
    .find(x => x.props.title === language.t('enforcement.signOut'))
    .props.onPress();
  expect(logout).toHaveBeenCalledTimes(1);
  tree.root
    .findAllByType(AppButton)
    .find(x => x.props.title === language.t('enforcement.refresh'))
    .props.onPress();
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(h.fetchImpl).not.toHaveBeenCalled();
});
beforeEach(() => {
  global.__DEV__ = true;
  AppState.currentState = 'active';
  jest.useFakeTimers();
  jest.setSystemTime(1000000);
});

const sendButton = () =>
  tree.root
    .findAllByType(AppButton)
    .find(node => node.props.title === language.t('chat.send'));
function sendingServer(h, response) {
  h.server.override = (url, request) =>
    url.endsWith('/firebase-chat-messages') && request.method === 'POST'
      ? response(request)
      : undefined;
}
const confirmation = (content, messageId = 'authoritative-send') => ({
  messageId,
  senderRole: 'User1',
  content,
  createdAt: '2026-11-01T10:05:00Z',
});
async function writeDraft(value) {
  await act(async () => {
    tree.root.findByType(AppTextInput).props.onChangeText(value);
  });
}
test('opt-in composer confirms real DTO, clears only the confirmed draft and deduplicates SignalR reconciliation', async () => {
  const h = await signed({ enableSending: true });
  sendingServer(h, request => {
    const body = JSON.parse(request.body);
    const message = confirmation(body.content.trim(), body.idempotencyKey);
    h.server.messages.set('room-a', [message]);
    return http(200, message);
  });
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await writeDraft('Xin chào');
  expect(sendButton().props.disabled).toBe(false);
  await act(async () => {
    const press = sendButton().props.onPress;
    press();
    press();
    await ticks();
  });
  expect(
    h.fetchImpl.mock.calls.filter(
      ([url, request]) =>
        url.endsWith('/firebase-chat-messages') && request.method === 'POST',
    ),
  ).toHaveLength(1);
  expect(tree.root.findByType(AppTextInput).props.value).toBe('');
  expect(
    screen(Chat).props.messages.filter(
      m => m.messageId === JSON.parse(
        h.fetchImpl.mock.calls.find(
          ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
        )[1].body,
      ).idempotencyKey,
    ),
  ).toHaveLength(1);
  await act(async () => {
    h.connections[0].emit(
      'ReceiveMessage',
      confirmation('unscoped hint is not assigned'),
    );
    await h.connection.flush();
  });
  expect(
    screen(Chat).props.messages.filter(
      m => m.messageId === JSON.parse(
        h.fetchImpl.mock.calls.find(
          ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
        )[1].body,
      ).idempotencyKey,
    ),
  ).toHaveLength(1);
  expect(h.connections).toHaveLength(1);
});
test.each([400, 503])(
  'HTTP %s preserves bilingual draft; uncertainty pauses further sending',
  async status => {
    const h = await signed({ enableSending: true });
    sendingServer(h, () => http(status));
    await mount(h, <AnonymousChatContainer roomId="room-a" />);
    await act(async () => {
      await h.connection.flush();
    });
    await writeDraft('Bản nháp riêng');
    await act(async () => {
      await sendButton().props.onPress();
    });
    expect(tree.root.findByType(AppTextInput).props.value).toBe(
      'Bản nháp riêng',
    );
    expect(screen(Chat).props.sendBlocked).toBe(status === 503);
    expect(text()).toContain(
      language.t(status === 503 ? 'chat.sendUncertain' : 'chat.sendError'),
    );
    await act(async () => {
      await language.setLanguage('en');
    });
    expect(tree.root.findByType(AppTextInput).props.value).toBe(
      'Bản nháp riêng',
    );
    expect(text()).toContain(
      language.t(status === 503 ? 'chat.sendUncertain' : 'chat.sendError'),
    );
    if (status === 503) {
      const idempotencyKey = JSON.parse(
        h.fetchImpl.mock.calls.find(
          ([url, request]) =>
            url.endsWith('/firebase-chat-messages') && request.method === 'POST',
        )[1].body,
      ).idempotencyKey;
      h.server.override = (url, request) =>
        request.method === 'GET' &&
        url.endsWith(`/firebase-chat-messages/room-a/${idempotencyKey}`)
          ? http(200, confirmation('Bản nháp riêng', idempotencyKey))
          : undefined;
      await act(async () => {
        const recovery = tree.root
          .findAllByType(AppButton)
          .find(x => x.props.title === language.t('chat.reviewRecent'));
        recovery.props.onPress();
        await ticks();
      });
      expect(tree.root.findByType(AppTextInput).props.value).toBe('');
      expect(screen(Chat).props.sendBlocked).toBe(false);
      await writeDraft('A second message');
      expect(sendButton().props.disabled).toBe(false);
      expect(
        screen(Chat).props.messages.filter(m => m.messageId === idempotencyKey),
      ).toHaveLength(1);
    }
  },
);
test('failed delivery-status check keeps the draft and keeps Send paused', async () => {
  const h = await signed({ enableSending: true });
  sendingServer(h, () => http(503));
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => { await h.connection.flush(); });
  await writeDraft('Giữ lại bản nháp');
  await act(async () => { await sendButton().props.onPress(); });
  const idempotencyKey = JSON.parse(
    h.fetchImpl.mock.calls.find(
      ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
    )[1].body,
  ).idempotencyKey;
  h.server.override = (url, request) => {
    if (request.method === 'GET' && url.endsWith(`/firebase-chat-messages/room-a/${idempotencyKey}`))
      throw new Error('Backend unavailable');
    return undefined;
  };
  await act(async () => {
    tree.root.findAllByType(AppButton)
      .find(x => x.props.title === language.t('chat.reviewRecent'))
      .props.onPress();
    await ticks();
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('Giữ lại bản nháp');
  expect(screen(Chat).props.sendBlocked).toBe(true);
  expect(sendButton().props.disabled).toBe(true);
  expect(h.fetchImpl.mock.calls.filter(
    ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
  )).toHaveLength(1);
});
test('successful recovery does not clear a newer draft typed after the uncertain send', async () => {
  const h = await signed({ enableSending: true });
  sendingServer(h, () => http(503));
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => { await h.connection.flush(); });
  await writeDraft('Original pending message');
  await act(async () => { await sendButton().props.onPress(); });
  const idempotencyKey = JSON.parse(
    h.fetchImpl.mock.calls.find(
      ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
    )[1].body,
  ).idempotencyKey;
  await writeDraft('A newer draft');
  h.server.override = (url, request) =>
    request.method === 'GET' && url.endsWith(`/firebase-chat-messages/room-a/${idempotencyKey}`)
      ? http(200, confirmation('Original pending message', idempotencyKey))
      : undefined;
  await act(async () => {
    tree.root.findAllByType(AppButton)
      .find(x => x.props.title === language.t('chat.reviewRecent'))
      .props.onPress();
    await ticks();
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('A newer draft');
  expect(screen(Chat).props.sendBlocked).toBe(false);
  expect(sendButton().props.disabled).toBe(false);
  expect(screen(Chat).props.messages.some(message => message.messageId === idempotencyKey)).toBe(true);
  expect(h.fetchImpl.mock.calls.filter(
    ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
  )).toHaveLength(1);
});
test('moderation hold retains bilingual draft, exposes safety access and renders only confirmed warning/restriction state', async () => {
  const h = await signed({ enableSending: true, enableModeration: true });
  const safety = jest.fn();
  let state = {
    confirmedCount: 0,
    chatRestricted: false,
    restrictedUntil: null,
    latestCaseId: null,
    restrictionScope: 'ChatOnly',
    caseStatus: null,
    appealStatus: null,
  };
  h.server.override = (url, request) =>
    url.endsWith('/firebase-moderation/status')
      ? http(200, state)
      : url.endsWith('/firebase-chat-messages') && request.method === 'POST'
      ? http(422, {
          code: 'moderation_review',
          rejected: true,
          caseId: 'a'.repeat(64),
        })
      : undefined;
  await mount(
    h,
    <AnonymousChatContainer roomId="room-a" onModerationDetails={safety} />,
  );
  await act(async () => {
    await h.connection.flush();
  });
  await writeDraft('Bản nháp được giữ lại');
  await act(async () => {
    await sendButton().props.onPress();
    await ticks();
  });
  expect(screen(Chat).props.sendError).toBe(
    language.t('moderation.moderation_review'),
  );
  expect(tree.root.findByType(AppTextInput).props.value).toBe(
    'Bản nháp được giữ lại',
  );
  expect(screen(Chat).props.moderationNotice).toBeUndefined();
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(text()).toContain(language.t('safetyNotice.review'));
  expect(text()).not.toContain(language.t('moderation.moderation_review'));
  tree.root.findByType(SafetyNotice).props.onDetails();
  expect(safety).toHaveBeenCalledTimes(1);
  state = {
    ...state,
    confirmedCount: 1,
    latestCaseId: 'a'.repeat(64),
    caseStatus: 'Confirmed',
  };
  await act(async () => {
    await h.store.loadModeration();
  });
  expect(screen(Chat).props.moderationNotice).toBe(
    language.t('moderation.warning'),
  );
  expect(screen(Chat).props.sendError).toBe(
    language.t('moderation.moderation_blocked'),
  );
  state = { ...state, latestCaseId: 'b'.repeat(64) };
  await act(async () => {
    await h.store.loadModeration();
  });
  expect(screen(Chat).props.sendError).toBe(
    language.t('moderation.moderation_review'),
  );
  state = {
    ...state,
    latestCaseId: 'a'.repeat(64),
    caseStatus: 'Dismissed',
    confirmedCount: 0,
  };
  await act(async () => {
    await h.store.loadModeration();
  });
  expect(screen(Chat).props.sendError).toBe(
    language.t('moderation.moderation_dismissed'),
  );
  expect(screen(Chat).props.moderationNotice).toBeUndefined();
  state = {
    ...state,
    confirmedCount: 2,
    chatRestricted: true,
    restrictedUntil: '2030-01-01T00:00:00Z',
  };
  await act(async () => {
    await h.store.loadModeration();
  });
  expect(screen(Chat).props.sendBlocked).toBe(true);
  expect(sendButton().props.disabled).toBe(true);
  expect(tree.root.findByType(AppTextInput).props.value).toBe(
    'Bản nháp được giữ lại',
  );
  expect(
    screen(Chat).props.messages.some(
      x => x.content === 'Bản nháp được giữ lại',
    ),
  ).toBe(false);
});
test('room departure suppresses late clearing, keeps drafts isolated and blocks stale send callbacks', async () => {
  const h = await signed({ enableSending: true }),
    gate = deferred();
  sendingServer(h, () => gate.promise);
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await writeDraft('draft A');
  const stale = screen(Chat).props.onSend;
  let sending;
  await act(async () => {
    sending = sendButton().props.onPress();
    await ticks();
  });
  expect(sendButton().props.disabled).toBe(true);
  await update(h, <AnonymousChatContainer roomId="room-b" />);
  await writeDraft('draft B');
  const idempotencyKey = JSON.parse(
    h.fetchImpl.mock.calls.find(
      ([url, request]) => url.endsWith('/firebase-chat-messages') && request.method === 'POST',
    )[1].body,
  ).idempotencyKey;
  gate.resolve(http(200, confirmation('draft A', idempotencyKey)));
  await act(async () => {
    await sending;
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('draft B');
  expect((await stale('must not send')).accepted).toBe(false);
  await update(h, <AnonymousChatContainer roomId="room-a" />);
  expect(tree.root.findByType(AppTextInput).props.value).toBe('draft A');
  expect(
    screen(Chat).props.messages.some(m => m.messageId === idempotencyKey),
  ).toBe(true);
});
test.each(['logout', 'switch'])(
  'pending composer after %s cannot restore a private draft or transcript',
  async action => {
    const h = await signed({ enableSending: true }),
      gate = deferred();
    sendingServer(h, () => gate.promise);
    await mount(h, <AnonymousChatContainer roomId="room-a" />);
    await act(async () => {
      await h.connection.flush();
    });
    await writeDraft('private outgoing draft');
    let sending;
    await act(async () => {
      sending = sendButton().props.onPress();
      await ticks();
    });
    await act(async () => {
      if (action === 'logout') await h.session.signOut();
      else await h.signIn('b');
    });
    gate.resolve(http(200, confirmation('private outgoing draft')));
    await act(async () => {
      await sending;
      await ticks();
    });
    expect(text()).not.toContain('private outgoing draft');
    expect(
      screen(Chat).props.messages.some(
        m => m.messageId === 'authoritative-send',
      ),
    ).toBe(false);
    if (action === 'switch')
      expect(tree.root.findByType(AppTextInput).props.value).toBe('');
  },
);
test('release cannot enable composer even when a caller supplies the development opt-in', async () => {
  const h = await signed({ enableSending: true });
  global.__DEV__ = false;
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  expect(screen(Chat).props.onSend).toBeUndefined();
  expect(
    h.fetchImpl.mock.calls.filter(
      ([, request]) =>
        request.method === 'POST' && request.body?.includes('roomId'),
    ),
  ).toHaveLength(0);
});

const mutationPosts = h =>
  h.fetchImpl.mock.calls.filter(
    ([url, request]) =>
      request.method === 'POST' && /\/(reports|unmatch)$/.test(url),
  );
function mutationServer(h, response) {
  h.server.override = (url, request) =>
    request.method === 'POST' && /\/(reports|unmatch)$/.test(url)
      ? response(url, request)
      : undefined;
}
const reportAck = {
  reportId: 'report-1',
  roomStatus: 'Closed',
  message: 'Report submitted successfully.',
};
async function reason() {
  await act(async () => {
    tree.root
      .findAllByType('Pressable')
      .find(
        node =>
          node.props.accessibilityLabel === language.t('report.harassment'),
      )
      .props.onPress();
  });
}
async function pressCopy(key) {
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(node => node.props.title === language.t(key))
      .props.onPress();
    await ticks();
  });
}
test('Report requires reason, closure warning and a second deliberate confirmation in VI and EN', async () => {
  const h = await signed({ enableRoomMutations: true }),
    closed = jest.fn();
  mutationServer(h, () => http(200, reportAck));
  await mount(
    h,
    <RoomMutationContainer roomId="room-a" kind="report" onClosed={closed} />,
  );
  expect(text()).toContain(language.t('report.closesConversation'));
  expect(
    tree.root
      .findAllByType(AppButton)
      .find(node => node.props.title === language.t('report.submit')).props
      .disabled,
  ).toBe(true);
  await reason();
  await pressCopy('report.submit');
  expect(mutationPosts(h)).toHaveLength(0);
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(text()).toContain(language.t('report.closesConversation'));
  await pressCopy('report.confirmClosure');
  expect(mutationPosts(h)).toHaveLength(1);
  expect(closed).toHaveBeenCalledWith('room-a');
  expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Closed');
});
test('cancel Report confirmation and cancel Unmatch never mutate or leave the room', async () => {
  const h = await signed({ enableRoomMutations: true }),
    back = jest.fn();
  await mount(
    h,
    <RoomMutationContainer roomId="room-a" kind="report" onBack={back} />,
  );
  await reason();
  await pressCopy('report.submit');
  await pressCopy('report.keepEditing');
  expect(mutationPosts(h)).toHaveLength(0);
  await update(
    h,
    <RoomMutationContainer roomId="room-a" kind="unmatch" onBack={back} />,
  );
  await pressCopy('unmatch.keep');
  expect(back).toHaveBeenCalledTimes(1);
  expect(mutationPosts(h)).toHaveLength(0);
  expect(h.connections).toHaveLength(0);
});
test('explicit Unmatch confirmation closes only that room and enables read-only history', async () => {
  const h = await signed({ enableRoomMutations: true });
  mutationServer(h, () =>
    http(200, {
      status: 'Closed',
      unmatched: true,
      message: 'Connection ended successfully.',
    }),
  );
  await mount(h, <RoomMutationContainer roomId="room-a" kind="unmatch" />);
  await pressCopy('unmatch.confirm');
  expect(mutationPosts(h)).toHaveLength(1);
  await update(h, <ChatHistoryContainer roomId="room-a" />);
  expect(screen(History).props.room.status).toBe('Closed');
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(0);
});
test.each([400, 503])(
  'Report HTTP %i displays rejection or uncertainty without closing or retrying',
  async status => {
    const h = await signed({ enableRoomMutations: true }),
      closed = jest.fn();
    mutationServer(h, () => http(status));
    await mount(
      h,
      <RoomMutationContainer roomId="room-a" kind="report" onClosed={closed} />,
    );
    await reason();
    await pressCopy('report.submit');
    await pressCopy('report.confirmClosure');
    expect(closed).not.toHaveBeenCalled();
    expect(h.store.getSnapshot().rooms['room-a'].room.status).toBe('Active');
    expect(screen(Report).props.blocked).toBe(status === 503);
    if (status === 503) {
      expect(text()).toContain(language.t('chat.mutationUncertain'));
      await pressCopy('chat.reviewRoom');
      expect(screen(Report).props.blocked).toBe(true);
    }
    expect(mutationPosts(h)).toHaveLength(1);
  },
);
test('Message report screen requires authorized counterpart evidence; own and missing messages cannot submit', async () => {
  const h = await signed({ enableRoomMutations: true });
  h.server.messages.set('room-a', [
    messageDto('partner', 'User2'),
    messageDto('own', 'User1'),
  ]);
  await mount(
    h,
    <RoomMutationContainer roomId="room-a" messageId="partner" kind="report" />,
  );
  expect(screen(Report).props.evidence).toEqual({
    roomId: 'room-a',
    messageId: 'partner',
    senderRole: 'User2',
  });
  await update(
    h,
    <RoomMutationContainer roomId="room-a" messageId="own" kind="report" />,
  );
  await reason();
  await pressCopy('report.submit');
  expect(mutationPosts(h)).toHaveLength(0);
});
test('departed or unfocused mutation callback cannot submit or navigate after completion', async () => {
  const h = await signed({ enableRoomMutations: true }),
    gate = deferred(),
    closed = jest.fn();
  mutationServer(h, () => gate.promise);
  let focused = true;
  await mount(
    h,
    <RoomMutationContainer
      roomId="room-a"
      kind="unmatch"
      onClosed={closed}
      isFocused={() => focused}
    />,
  );
  const stale = screen(Unmatch).props.onConfirm;
  focused = false;
  stale('room-a');
  expect(mutationPosts(h)).toHaveLength(0);
  focused = true;
  await pressCopy('unmatch.confirm');
  await update(h, <ChatRoomListContainer />);
  gate.resolve(http(200, { status: 'Closed', unmatched: true }));
  await act(async () => {
    await ticks();
  });
  stale('room-a');
  expect(mutationPosts(h)).toHaveLength(1);
  expect(closed).not.toHaveBeenCalled();
});
test.each(['logout', 'switch'])(
  '%s suppresses late mutation UI navigation and private Report form state',
  async action => {
    const h = await signed({ enableRoomMutations: true }),
      gate = deferred(),
      closed = jest.fn();
    mutationServer(h, () => gate.promise);
    await mount(
      h,
      <RoomMutationContainer roomId="room-a" kind="report" onClosed={closed} />,
    );
    await reason();
    await act(async () => {
      tree.root
        .findByType(AppTextInput)
        .props.onChangeText('Private synthetic report');
    });
    await pressCopy('report.submit');
    await pressCopy('report.confirmClosure');
    await act(async () => {
      if (action === 'logout') await h.session.signOut();
      else await h.signIn('b');
    });
    gate.resolve(http(200, reportAck));
    await act(async () => {
      await ticks();
    });
    expect(closed).not.toHaveBeenCalled();
    expect(tree.root.findByType(AppTextInput).props.value).toBe('');
    expect(h.store.getSnapshot().mutations).toEqual({});
  },
);
test('release ignores explicit mutation UI opt-in and Details retains no mutation callbacks by default', async () => {
  const h = await signed({ enableRoomMutations: true });
  global.__DEV__ = false;
  await mount(h, <RoomMutationContainer roomId="room-a" kind="report" />);
  expect(screen(Report).props.onSubmit).toBeUndefined();
  expect(mutationPosts(h)).toHaveLength(0);
});
afterEach(async () => {
  if (tree)
    await act(async () => {
      tree.unmount();
      tree = null;
      await ticks();
    });
  for (const h of owners.splice(0)) await h.dispose();
  // React's act scheduler uses queueMicrotask; drain those without advancing or
  // clearing application timers, so the timer-leak assertion stays meaningful.
  jest.runAllTicks();
  await ticks();
  expect(jest.getTimerCount()).toBe(0);
  jest.useRealTimers();
});

test('ChatUIProvider scopes automatic connection recovery to foreground lifecycle', async () => {
  const foreground = jest.fn();
  const inertPort = { subscribe: () => () => {} };
  const integration = {
    session: inertPort,
    store: inertPort,
    connection: {
      ...inertPort,
      setForeground: foreground,
      stop: async () => {},
    },
  };
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <ChatUIProvider integration={integration}><></></ChatUIProvider>
      </LanguageProvider>,
    );
  });
  expect(foreground).toHaveBeenLastCalledWith(true);
  await act(async () => AppState.emit('background'));
  expect(foreground).toHaveBeenLastCalledWith(false);
  await act(async () => AppState.emit('active'));
  expect(foreground).toHaveBeenLastCalledWith(true);
});

test('signed-out UI neither loads rooms nor creates a connection', async () => {
  const h = setup();
  await mount(h, <ChatRoomListContainer />);
  expect(h.fetchImpl).not.toHaveBeenCalled();
  expect(h.connections).toHaveLength(0);
  expect(screen(List).props.rooms).toEqual([]);
  expect(text()).toContain(language.t('chat.sessionUnavailable'));
});
test('room list renders independent same-animal rooms and routes the authoritative roomId', async () => {
  const h = await signed();
  const open = jest.fn();
  h.store.setPrivateLabel('room-a', 'Music buddy');
  h.store.setPrivateLabel('room-b', 'Gaming buddy');
  await mount(h, <ChatRoomListContainer onOpenRoom={open} />);
  expect(screen(List).props.rooms.map(r => r.roomId)).toEqual([
    'room-a',
    'room-b',
  ]);
  expect(text()).toContain('Music buddy');
  expect(text()).toContain('Gaming buddy');
  await act(async () => screen(List).props.onOpenRoom('room-b'));
  expect(open).toHaveBeenCalledWith('room-b');
  expect(h.connections).toHaveLength(0);
});
test('revealed conversation avatars refresh on app foreground while anonymous rooms stay animal-only', async () => {
  const h = await signed({ enableReveal: true });
  const photos = {
    'room-a': 'data:image/jpeg;base64,AAAA',
    'room-b': 'data:image/jpeg;base64,AAAB',
  };
  const reads = { 'room-a': 0, 'room-b': 0 };
  const onAppState = [];
  const appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'change') onAppState.push(listener);
    return { remove: jest.fn() };
  });
  h.server.override = url => {
    if (url.includes('/firebase-chat-rooms?'))
      return http(200, {
        rooms: [
          { ...roomDto('room-a'), revealAvailable: true },
          { ...roomDto('room-b'), revealAvailable: true },
          { ...roomDto('room-anonymous'), revealAvailable: false },
        ],
        nextCursor: null,
      });
    const reveal = url.match(/\/firebase-chat-rooms\/([^/]+)\/reveal$/);
    if (reveal) {
      const roomId = decodeURIComponent(reveal[1]);
      if (Object.hasOwn(reads, roomId)) reads[roomId] += 1;
      return http(200, {
        roomId,
        status: 'Revealed',
        epoch: 1,
        revision: 2,
        ownConsented: true,
        partnerConsented: true,
        policyVersion: 'registered-profile-visual-v5',
        disclosedFields: ['displayName', 'profilePhoto'],
        partnerProfile: { displayName: `Partner ${roomId}`, profilePhoto: photos[roomId] },
      });
    }
    return null;
  };

  try {
    await mount(h, <ChatRoomListContainer />);
    expect(reads).toEqual({ 'room-a': 1, 'room-b': 1 });
    expect(screen(List).props.reveals['room-a'].value.partnerProfile.profilePhoto).toBe(photos['room-a']);
    expect(screen(List).props.reveals['room-anonymous']).toBeUndefined();

    photos['room-a'] = 'data:image/jpeg;base64,AAAC';
    photos['room-b'] = 'data:image/jpeg;base64,AAAD';
    await act(async () => {
      onAppState.forEach(listener => listener('background'));
      onAppState.forEach(listener => listener('active'));
      await ticks();
    });
    expect(reads).toEqual({ 'room-a': 2, 'room-b': 2 });
    expect(screen(List).props.reveals['room-a'].value.partnerProfile.profilePhoto).toBe(photos['room-a']);
    expect(screen(List).props.reveals['room-b'].value.partnerProfile.profilePhoto).toBe(photos['room-b']);
    expect(screen(List).props.rooms.find(room => room.roomId === 'room-anonymous'))
      .not.toHaveProperty('profilePhoto');
  } finally {
    appStateSpy.mockRestore();
  }
});
test('initial loading state resolves without fake data', async () => {
  const h = await signed();
  const pending = deferred();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?') ? pending.promise : null;
  await mount(h, <ChatRoomListContainer />);
  expect(screen(List).props.loading).toBe(true);
  expect(screen(List).props.rooms).toEqual([]);
  await act(async () =>
    pending.resolve(http(200, { rooms: [], nextCursor: null })),
  );
  expect(screen(List).props.loading).toBe(false);
  expect(text()).toContain(language.t('chat.empty'));
});
test('list filters remain controlled by the existing store; closed filter opens the right room', async () => {
  const h = await signed();
  h.server.rooms.set('room-b', detailDto('room-b', 'Closed'));
  const open = jest.fn();
  await mount(h, <ChatRoomListContainer onOpenRoom={open} />);
  await act(async () => screen(List).props.onFilterChange('Closed'));
  expect(screen(List).props.rooms.map(r => r.roomId)).toEqual(['room-b']);
  expect(screen(List).props.filter).toBe('Closed');
  screen(List).props.onOpenRoom('room-a');
  expect(open).not.toHaveBeenCalled();
  screen(List).props.onOpenRoom('room-b');
  expect(open).toHaveBeenCalledWith('room-b');
  await act(async () => screen(List).props.onFilterChange('Active'));
  expect(screen(List).props.rooms.map(r => r.roomId)).toEqual(['room-a']);
});
test('near-end callback loads a cursor page, deduplicates rooms and retains labels', async () => {
  const h = await signed();
  h.store.setPrivateLabel('room-a', 'Private label');
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?')
      ? http(
          200,
          url.includes('cursor=next')
            ? {
                rooms: [roomDto('room-a'), roomDto('room-b')],
                nextCursor: null,
              }
            : { rooms: [roomDto('room-a')], nextCursor: 'next' },
        )
      : null;
  await mount(h, <ChatRoomListContainer />);
  expect(text()).toContain(language.t('chat.loadedRoomsOnly'));
  await act(async () => {
    await screen(List).props.onLoadMore('next');
  });
  expect(screen(List).props.rooms.map(r => r.roomId)).toEqual([
    'room-a',
    'room-b',
  ]);
  expect(screen(List).props.privateLabelsByRoomId['room-a']).toBe(
    'Private label',
  );
  expect(screen(List).props.nextCursor).toBe(null);
  expect(screen(List).props.paginationHint).toBeUndefined();
});
test('page failure retains rows and same cursor for the screen retry mechanism', async () => {
  const h = await signed();
  let failed = true;
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?')
      ? url.includes('cursor=next') && failed
        ? http(503)
        : http(200, {
            rooms: [roomDto('room-a')],
            nextCursor: url.includes('cursor=next') ? null : 'next',
          })
      : null;
  await mount(h, <ChatRoomListContainer />);
  await act(async () => {
    await expect(screen(List).props.onLoadMore('next')).rejects.toMatchObject({
      code: 'service_unavailable',
    });
  });
  expect(screen(List).props.rooms).toHaveLength(1);
  expect(screen(List).props.nextCursor).toBe('next');
  expect(screen(List).props.error).toBe(false);
  failed = false;
  await act(async () => {
    await screen(List).props.onLoadMore('next');
  });
  expect(screen(List).props.nextCursor).toBe(null);
});
test('initial list failure is localized and explicit retry succeeds', async () => {
  const h = await signed();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?') ? http(503) : null;
  await mount(h, <ChatRoomListContainer />);
  expect(screen(List).props.error).toBe(language.t('chat.error'));
  expect(text()).toContain(language.t('chat.inboxError'));
  h.server.override = null;
  await act(async () => {
    screen(List).props.onRetry();
    await ticks();
  });
  expect(screen(List).props.rooms).toHaveLength(2);
});
test('authorized anonymous chat renders messages with role-based incoming/outgoing alignment', async () => {
  const h = await signed();
  h.server.messages.set('room-a', [
    messageDto('a', 'User1'),
    messageDto('b', 'User2'),
  ]);
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  expect(screen(Chat).props.room).toMatchObject({
    roomId: 'room-a',
    myRole: 'User1',
  });
  expect(screen(Chat).props.messages).toHaveLength(2);
  expect(
    tree.root
      .findAllByType(Message)
      .map(node => [node.props.message.senderRole, node.props.myRole]),
  ).toEqual([
    ['User2', 'User1'],
    ['User1', 'User1'],
  ]);
  expect(screen(Chat).props.connectionStatus).toBe('connected');
});
test('composer accepts multiline draft but Send remains disabled and invokes nothing', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  const input = tree.root.findByType(AppTextInput);
  await act(async () => input.props.onChangeText('Xin chào\nLong message'));
  expect(tree.root.findByType(AppTextInput).props.value).toBe(
    'Xin chào\nLong message',
  );
  expect(screen(Chat).props.onSend).toBeUndefined();
  const send = tree.root
    .findAllByType(AppButton)
    .find(node => node.props.title === language.t('chat.send'));
  expect(send.props.disabled).toBe(true);
  expect(
    h.connections[0].invoke.mock.calls.some(
      ([method]) => method === 'SendMessage',
    ),
  ).toBe(false);
});
test('language changes preserve drafts and do not refetch or resubscribe', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await act(async () =>
    tree.root.findByType(AppTextInput).props.onChangeText('Bản nháp'),
  );
  const calls = h.fetchImpl.mock.calls.length,
    joins = h.connections[0].invoke.mock.calls.length;
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('Bản nháp');
  expect(language.language).toBe('en');
  expect(text()).toContain(language.t('chat.connected'));
  expect(h.fetchImpl).toHaveBeenCalledTimes(calls);
  expect(h.connections[0].invoke).toHaveBeenCalledTimes(joins);
});
test('unscoped SignalR event reconciles messages without cross-room leakage', async () => {
  const h = await signed();
  await mount(
    h,
    <>
      <AnonymousChatContainer roomId="room-a" />
      <AnonymousChatContainer roomId="room-b" />
    </>,
  );
  await act(async () => {
    await h.connection.flush();
  });
  expect(h.connections).toHaveLength(1);
  h.server.messages.set('room-a', [
    messageDto('new-a'),
    messageDto('message-a'),
  ]);
  await act(async () => {
    h.connections[0].emit('ReceiveMessage', messageDto('unscoped-id'));
    await h.connection.flush();
  });
  const chats = tree.root.findAllByType(Chat);
  expect(chats[0].props.messages.map(m => m.messageId)).toEqual([
    'message-a',
    'new-a',
  ]);
  expect(chats[1].props.messages.map(m => m.messageId)).toEqual(['message-b']);
});
test('missing optional metadata does not fabricate preview, timestamp or unread count', async () => {
  const h = await signed();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?')
      ? http(200, {
          rooms: [{ roomId: 'room-a', status: 'Active', myRole: 'User1' }],
          nextCursor: null,
        })
      : null;
  await mount(h, <ChatRoomListContainer />);
  const row = screen(List).props.rooms[0];
  expect(row.createdAt).toBeUndefined();
  expect(row.lastActivityAt).toBeUndefined();
  expect(screen(List).props.summariesByRoomId['room-a']).toEqual({
    lastMessageText: undefined, lastMessageTimeLabel: undefined, unreadCount: undefined,
  });
});
test.each([403, 404])(
  'room HTTP %s is shown safely without leaking old messages',
  async status => {
    const h = await signed();
    h.server.override = url =>
      url.includes('/firebase-chat-rooms/room-a')
        ? http(status, { message: 'internal UID details' })
        : null;
    await mount(h, <AnonymousChatContainer roomId="room-a" />);
    await act(async () => {
      await h.connection.flush();
    });
    expect(screen(Chat).props.room).toBeUndefined();
    expect(screen(Chat).props.messages).toEqual([]);
    expect(text()).toContain(language.t('chat.accessUnavailable'));
    expect(text()).not.toContain('internal UID');
  },
);
test('Closed history is read-only and never creates a SignalR connection', async () => {
  const h = await signed();
  h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
  await mount(h, <ChatHistoryContainer roomId="room-a" />);
  expect(screen(History).props.room.status).toBe('Closed');
  expect(screen(History).props.messages).toHaveLength(1);
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(h.connections).toHaveLength(0);
  expect(text()).toContain(language.t('chat.readOnly'));
});
test('Active room cannot be relabeled Closed for a history route', async () => {
  const h = await signed();
  await mount(h, <ChatHistoryContainer roomId="room-a" />);
  expect(screen(History).props.room).toBeUndefined();
  expect(screen(History).props.messages).toEqual([]);
  expect(text()).toContain(language.t('history.unavailable'));
});
test('details use actual room state and do not expose Report/Unmatch mutations', async () => {
  const h = await signed();
  await mount(h, <ChatRoomDetailsContainer roomId="room-a" />);
  expect(screen(Details).props.room.roomId).toBe('room-a');
  expect(screen(Details).props.onReport).toBeUndefined();
  expect(screen(Details).props.onUnmatchConfirmation).toBeUndefined();
  expect(h.connections).toHaveLength(0);
  expect(
    h.fetchImpl.mock.calls.some(([url]) => /reports|unmatch/.test(url)),
  ).toBe(false);
});
test('Closed details history callback remains scoped to its correct roomId', async () => {
  const h = await signed();
  const open = jest.fn();
  h.server.rooms.set('room-b', detailDto('room-b', 'Closed'));
  await mount(h, <ChatRoomDetailsContainer roomId="room-b" onHistory={open} />);
  screen(Details).props.onHistory('room-a');
  expect(open).not.toHaveBeenCalled();
  screen(Details).props.onHistory('room-b');
  expect(open).toHaveBeenCalledWith('room-b');
});
test('logout clears displayed data/draft, detaches events and prevents stale navigation', async () => {
  const h = await signed();
  const open = jest.fn();
  await mount(
    h,
    <AnonymousChatContainer roomId="room-a" onOpenDetails={open} />,
  );
  await act(async () => {
    await h.connection.flush();
  });
  const previousAction = screen(Chat).props.onRoomActions;
  await act(async () =>
    tree.root.findByType(AppTextInput).props.onChangeText('private draft'),
  );
  await act(async () => {
    await h.session.signOut();
    await h.connection.flush();
  });
  expect(screen(Chat).props.room).toBeUndefined();
  expect(screen(Chat).props.messages).toEqual([]);
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(0);
  previousAction('room-a');
  expect(open).not.toHaveBeenCalled();
  expect(h.connections[0].handlers.get('ReceiveMessage').size).toBe(0);
});
test('pending old-account room list cannot reappear after account switching', async () => {
  const h = await signed();
  const pending = deferred();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?') ? pending.promise : null;
  await mount(h, <ChatRoomListContainer />);
  h.server.override = null;
  await act(async () => {
    await h.signIn('b');
    await ticks();
  });
  await act(async () =>
    pending.resolve(
      http(200, { rooms: [roomDto('old-private-room')], nextCursor: null }),
    ),
  );
  expect(screen(List).props.rooms.map(r => r.roomId)).toEqual([
    'room-a',
    'room-b',
  ]);
});
test('switching room props keeps drafts separate and releases only the prior room', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await act(async () =>
    tree.root.findByType(AppTextInput).props.onChangeText('draft A'),
  );
  await update(h, <AnonymousChatContainer roomId="room-b" />);
  await act(async () => {
    await h.connection.flush();
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('');
  expect(screen(Chat).props.room.roomId).toBe('room-b');
  await update(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('draft A');
  expect(h.connections[0].invoke).toHaveBeenCalledWith('LeaveRoom', 'room-a');
});
test('provider unmount stops the connection and releases handlers without logging out', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await act(async () => {
    tree.unmount();
    tree = null;
    await h.connection.flush();
  });
  expect(h.connections[0].stop).toHaveBeenCalled();
  expect(h.connections[0].handlers.get('ReceiveMessage').size).toBe(0);
  expect(h.session.getSnapshot().status).toBe('authenticated');
});

test('Closed history older-page error retains transcript and retries the same message cursor', async () => {
  const h = await signed();
  h.server.rooms.set('room-a', detailDto('room-a', 'Closed'));
  let fail = true;
  h.server.override = url => {
    if (!url.includes('/firebase-chat-messages/room-a')) return null;
    if (url.includes('cursor=message-a'))
      return fail
        ? http(503)
        : http(200, {
            messages: [messageDto('older', 'User2', '2026-10-01T00:00:00Z')],
            nextCursor: null,
            hasMore: false,
          });
    return http(200, {
      messages: [messageDto('message-a')],
      nextCursor: 'message-a',
      hasMore: true,
    });
  };
  await mount(h, <ChatHistoryContainer roomId="room-a" />);
  await act(async () => {
    await screen(History).props.onLoadOlder();
  });
  expect(screen(History).props.messages.map(m => m.messageId)).toEqual([
    'message-a',
  ]);
  expect(screen(History).props.nextCursor).toBe('message-a');
  expect(screen(History).props.error).toBe(false);
  expect(screen(History).props.olderError).toBe(true);
  expect(text()).toContain(language.t('chat.olderError'));
  fail = false;
  await act(async () => {
    await screen(History).props.onLoadOlder('message-a');
  });
  expect(screen(History).props.messages.map(m => m.messageId)).toEqual([
    'older',
    'message-a',
  ]);
  expect(screen(History).props.nextCursor).toBe(null);
  expect(screen(History).props.olderError).toBe(false);
});
test('transport startup failure falls back to authorized REST messages with disabled sending', async () => {
  const h = await signed({
    configureConnection: c =>
      c.start.mockRejectedValueOnce(new Error('transport failed')),
  });
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
    await ticks();
  });
  expect(screen(Chat).props.messages.map(m => m.messageId)).toEqual([
    'message-a',
  ]);
  expect(screen(Chat).props.connectionStatus).toBe('disconnected');
  expect(screen(Chat).props.room.status).toBe('Active');
  expect(screen(Chat).props.onSend).toBeUndefined();
});

test('active Chat automatically reconnects, restores the room and clears the paused notice', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
    await ticks();
  });
  expect(screen(Chat).props.connectionStatus).toBe('connected');
  h.server.messages.set('room-a', [messageDto('arrived-while-offline')]);
  await act(async () => {
    h.connections[0].lifecycle.close(new Error('temporary connection loss'));
    await ticks();
    await h.connection.flush();
  });
  expect(screen(Chat).props.realtimeInterrupted).toBe(true);

  await act(async () => {
    await jest.advanceTimersByTimeAsync(1000);
    await h.connection.flush();
    await ticks();
  });
  expect(h.connections).toHaveLength(2);
  expect(screen(Chat).props.connectionStatus).toBe('connected');
  expect(screen(Chat).props.realtimeInterrupted).toBe(false);
  expect(screen(Chat).props.messages.map(message => message.messageId)).toContain(
    'arrived-while-offline',
  );
  expect(h.connections[1].invoke).toHaveBeenCalledWith('JoinRoom', 'room-a');
});

test('authorized Revealed Chat can submit a safe draft over REST while realtime is interrupted', async () => {
  const send = jest.fn(async () => ({ accepted: true, outcome: 'confirmed' }));
  const room = detailDto();
  const access = { roomId: room.roomId, membership: 'authorized', revealStatus: 'confirmed',
    disclosedFields: ['displayName'], policyVersion: 'room-display-name-v1',
    identity: { displayName: 'Allowed Alias' }, capabilities: { textChat: true } };
  await mount(setup(), <RevealedChat roomId={room.roomId} room={room} access={access}
    connectionStatus="disconnected" realtimeInterrupted authorizedRest onSend={send} />);
  await writeDraft('Safe message');
  const button = tree.root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === language.t('chat.send'));
  expect(button.props.disabled).toBe(false);
  expect(text()).toContain(language.t('chat.realtimeInterrupted'));
  await act(async () => { await button.props.onPress(); });
  expect(send).toHaveBeenCalledWith('Safe message');
});
test('Revealed Chat recovery action clears only a store-confirmed matching draft', async () => {
  const room = detailDto();
  const access = {
    roomId: room.roomId,
    membership: 'authorized',
    revealStatus: 'confirmed',
    disclosedFields: ['displayName'],
    policyVersion: 'room-display-name-v1',
    identity: { displayName: 'Allowed Alias' },
    capabilities: { textChat: true },
  };
  const onDraftChange = jest.fn();
  const onReviewSend = jest.fn(async () => ({
    accepted: true,
    outcome: 'confirmed',
    clearDraft: true,
  }));
  await mount(setup(), <RevealedChat
    roomId={room.roomId}
    room={room}
    access={access}
    draftValue="Saved draft"
    onDraftChange={onDraftChange}
    sendBlocked
    onReviewSend={onReviewSend}
  />);
  const recovery = tree.root.findAllByType(AppButton)
    .find(button => button.props.title === language.t('chat.reviewRecent'));
  expect(recovery).toBeDefined();
  await act(async () => {
    recovery.props.onPress();
    await ticks();
  });
  expect(onReviewSend).toHaveBeenCalledTimes(1);
  expect(onDraftChange).toHaveBeenCalledWith('', 'Saved draft');
});
test('old room callback is ignored after switching the selected room', async () => {
  const h = await signed();
  const action = jest.fn();
  await mount(
    h,
    <AnonymousChatContainer roomId="room-a" onOpenDetails={action} />,
  );
  await act(async () => {
    await h.connection.flush();
  });
  const previous = screen(Chat).props.onRoomActions;
  await update(
    h,
    <AnonymousChatContainer roomId="room-b" onOpenDetails={action} />,
  );
  await act(async () => {
    await h.connection.flush();
  });
  previous('room-a');
  // A cached room may remain readable, but callbacks from a replaced screen
  // must not redirect the new room's UI.
  expect(action).not.toHaveBeenCalled();
});
test('account switching clears the previous account draft even when the same room ID is reused in fixtures', async () => {
  const h = await signed();
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  await act(async () =>
    tree.root
      .findByType(AppTextInput)
      .props.onChangeText('Account A private draft'),
  );
  await act(async () => {
    await h.signIn('b');
    await ticks();
  });
  await act(async () => {
    await h.connection.flush();
  });
  expect(tree.root.findByType(AppTextInput).props.value).toBe('');
  expect(h.connections).toHaveLength(2);
});
test('actual near-end list event requests one page and null cursor prevents further I/O', async () => {
  const h = await signed();
  h.server.override = url =>
    url.includes('/firebase-chat-rooms?')
      ? http(200, {
          rooms: [roomDto('room-a')],
          nextCursor: url.includes('cursor=next') ? null : 'next',
        })
      : null;
  await mount(h, <ChatRoomListContainer />);
  await act(async () => {
    tree.root.findByType('FlatList').props.onEndReached();
    await ticks();
  });
  expect(screen(List).props.nextCursor).toBe(null);
  const calls = h.fetchImpl.mock.calls.length;
  await act(async () => {
    tree.root.findByType('FlatList').props.onEndReached();
    await ticks();
  });
  expect(h.fetchImpl).toHaveBeenCalledTimes(calls);
});

const mutationButton = key =>
  tree.root
    .findAllByType(AppButton)
    .find(n => n.props.title === language.t('messageActions.' + key));
const longPressOwn = () =>
  tree.root
    .findAllByType('Pressable')
    .find(n => typeof n.props.onLongPress === 'function')
    .props.onLongPress();
const mutableMessage = {
  messageId: 'mutable-message',
  senderRole: 'User1',
  content: 'Original private text',
  createdAt: '2026-11-28T00:00:00Z',
  version: 0,
  recalled: false,
};
function mutationSurface(Type, action, overrides = {}) {
  const room = detailDto('room-a');
  return (
    <Type
      roomId="room-a"
      room={room}
      messages={[mutableMessage]}
      connectionStatus="connected"
      onSend={jest.fn()}
      draftValue="Unsent draft"
      onMutateMessage={action}
      access={{
        roomId: 'room-a',
        membership: 'authorized',
        revealStatus: 'confirmed',
        disclosedFields: ['displayName'],
        identity: { displayName: 'Chosen partner name' },
        capabilities: { textChat: true },
      }}
      {...overrides}
    />
  );
}
test.each([Chat, RevealedChat])(
  'both Chat presentations support cancel edit, saved confirmation and untouched send draft (%p)',
  async Type => {
    const h = await signed();
    const action = jest.fn(async () => ({ accepted: true }));
    await mount(h, mutationSurface(Type, action));
    await act(async () => {
      longPressOwn();
    });
    await act(async () => {
      mutationButton('edit').props.onPress();
    });
    const editor = () =>
      tree.root
        .findAllByType(AppTextInput)
        .find(
          n =>
            n.props.accessibilityLabel ===
            language.t('messageActions.editText'),
        );
    expect(editor().props.multiline).toBe(true);
    expect(text()).not.toContain(language.t('chat.notReady'));
    await act(async () => {
      editor().props.onChangeText('Corrected text');
      await language.setLanguage('en');
    });
    expect(editor().props.value).toBe('Corrected text');
    await act(async () => {
      mutationButton('cancel').props.onPress();
    });
    expect(action).not.toHaveBeenCalled();
    expect(tree.root.findByType(AppTextInput).props.value).toBe('Unsent draft');
    expect(text()).toContain(mutableMessage.content);
    await act(async () => {
      longPressOwn();
    });
    await act(async () => {
      mutationButton('edit').props.onPress();
    });
    await act(async () => {
      editor().props.onChangeText('Saved correction');
    });
    await act(async () => {
      await mutationButton('save').props.onPress();
      await ticks();
    });
    expect(action).toHaveBeenCalledWith(
      'mutable-message',
      'edit',
      'Saved correction',
      0,
    );
    expect(tree.root.findByType(AppTextInput).props.value).toBe('Unsent draft');
    // The pure screen never fabricates content: only a new authoritative caller snapshot may replace it.
    expect(text()).toContain(mutableMessage.content);
  },
);
test('recall requires confirmation, duplicate taps are fenced and pending/errors never fabricate a recalled placeholder', async () => {
  const h = await signed();
  const work = deferred();
  const action = jest.fn(() => work.promise);
  await mount(h, mutationSurface(Chat, action));
  await act(async () => {
    longPressOwn();
  });
  await act(async () => {
    mutationButton('recall').props.onPress();
  });
  expect(action).not.toHaveBeenCalled();
  expect(text()).toContain(language.t('messageActions.recallNotice'));
  await act(async () => {
    const press = mutationButton('recall').props.onPress;
    press();
    press();
    await ticks();
  });
  expect(action).toHaveBeenCalledTimes(1);
  expect(text()).toContain(mutableMessage.content);
  await act(async () => {
    work.reject(
      Object.assign(new Error(), { code: 'message_version_conflict' }),
    );
    await ticks();
  });
  expect(text()).toContain(language.t('messageActions.changed'));
  expect(text()).not.toContain(language.t('messageActions.recalled'));
});
test('recalled presentation scrubs content from text and accessibility; Closed history exposes no mutation controls', async () => {
  const h = await signed();
  await mount(
    h,
    <History
      roomId="room-a"
      room={detailDto('room-a', 'Closed')}
      messages={[
        {
          ...mutableMessage,
          recalled: true,
          content: 'HIDDEN ORIGINAL',
          version: 1,
          recalledAt: '2026-11-28T00:01:00Z',
        },
      ]}
    />,
  );
  expect(text()).toContain(language.t('messageActions.recalled'));
  expect(text()).not.toContain('HIDDEN ORIGINAL');
  expect(
    tree.root
      .findAll(
        node =>
          typeof node.type === 'string' &&
          typeof node.props.accessibilityLabel === 'string',
      )
      .map(node => node.props.accessibilityLabel)
      .join(' '),
  ).not.toContain('HIDDEN ORIGINAL');
  expect(
    tree.root.findAllByType('Pressable').filter(n => n.props.onLongPress),
  ).toHaveLength(0);
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(0);
});
test('an open editor is cleared when authoritative recall arrives from another client', async () => {
  const h = await signed();
  const action = jest.fn();
  await mount(h, mutationSurface(Chat, action));
  await act(async () => {
    longPressOwn();
  });
  await act(async () => {
    mutationButton('edit').props.onPress();
  });
  const input = tree.root
    .findAllByType(AppTextInput)
    .find(
      n => n.props.accessibilityLabel === language.t('messageActions.editText'),
    );
  await act(async () => {
    input.props.onChangeText('Unsubmitted edit');
  });
  await update(
    h,
    mutationSurface(Chat, action, {
      messages: [
        { ...mutableMessage, version: 1, recalled: true, content: '' },
      ],
    }),
  );
  expect(tree.root.findAllByType(AppTextInput)).toHaveLength(1);
  expect(tree.root.findByType(AppTextInput).props.value).toBe('Unsent draft');
  expect(text()).toContain(language.t('messageActions.recalled'));
  expect(text()).not.toContain(mutableMessage.content);
  expect(action).not.toHaveBeenCalled();
});

function SharingSurface({
  h,
  focused = () => true,
  messages = [],
  restricted = false,
  sharingEnabled,
  connectionStatus = 'disconnected',
  realtimeInterrupted = connectionStatus !== 'connected',
}) {
  const state = {
    integration: h,
    scope: h.session.getSnapshot().accountKey,
    room: { ...detailDto('room-a'), sharingEnabled },
    messages,
    connectionStatus,
    realtimeInterrupted,
    reveal: { value: { status: 'Revealed' } },
    moderation: { chatRestricted: restricted },
  };
  const sharing = useSecureSharing(state, 'room-a', focused);
  return (
    <>
      <AppButton
        title="open-sharing"
        onPress={() => sharing.open?.()}
      />
      <AppButton
        title="open-video"
        onPress={() => sharing.openMessage?.({ messageId: 'a'.repeat(64) })}
      />
      {sharing.controls}
    </>
  );
}
test('failed image thumbnails do not retry on Chat publications and disabled sharing issues no downloads', async () => {
  const io = { clear: jest.fn(), release: jest.fn(), transfer: jest.fn(async () => ({ status: 404 })) };
  const h = await signed({ sharingIO: io });
  const messages = () => [{ kind: 'Image', messageId: 'a'.repeat(64), version: 0 }];
  await mount(h, <SharingSurface h={h} sharingEnabled={false} messages={messages()} />);
  expect(io.transfer).not.toHaveBeenCalled();
  await act(async () => {
    tree.update(surface(h, <SharingSurface h={h} sharingEnabled messages={messages()} />));
    await ticks();
  });
  expect(io.transfer).toHaveBeenCalledTimes(1);
  for (let iteration = 0; iteration < 4; iteration++) {
    await act(async () => {
      tree.update(surface(h, <SharingSurface h={h} sharingEnabled messages={messages()} />));
      await ticks();
    });
  }
  expect(io.transfer).toHaveBeenCalledTimes(1);
});
const sharingButton = key =>
  tree.root
    .findAllByType(AppButton)
    .find(n => n.props.title === language.t('sharingV2.' + key));
const sharingAction = key => tree.root.findAllByType('Pressable')
  .find(n => n.props.accessibilityLabel === language.t('sharingV2.' + key));
function sharingFake(h) {
  const id = 'a'.repeat(64);
  const requests = [];
  h.server.override = (url, request) => {
    if (!url.includes('/sharing/')) return;
    const path = url.split('/sharing/')[1];
    const body = request.body ? JSON.parse(request.body) : undefined;
    requests.push({ path, body, method: request.method });
    if (path === 'location') return http(200, { messageId: id });
    if (path.endsWith('/update'))
      return http(200, { messageId: id, version: 1 });
    if (path.endsWith('/stop')) return http(200, { messageId: id, version: 2 });
    if (path === id)
      return http(200, {
        messageId: id,
        kind: 'LiveLocation',
        version: 0,
        active: true,
        expiresAt: new Date(Date.now() + 60000).toISOString(),
        latitude: 10,
        longitude: 106,
        accuracy: 10,
      });
    if (path === 'uploads')
      return http(200, {
        uploadId: id,
        expiresAt: new Date(Date.now() + 600000).toISOString(),
      });
    return http(200, { cancelled: true });
  };
  return { requests, id };
}
test('attachment tray has Camera and Location, then keeps gallery and capture together', async () => {
  const io = { clear: jest.fn(), release: jest.fn(), pick: jest.fn(async () => null) };
  const h = await signed({ sharingIO: io });
  await mount(h, <SharingSurface h={h} />);
  await act(async () => {
    tree.root.findAllByType(AppButton).find(n => n.props.title === 'open-sharing').props.onPress();
  });
  expect(sharingAction('shareLocation')).toBeDefined();
  expect(sharingAction('Image')).toBeUndefined();
  expect(sharingAction('Video')).toBeUndefined();
  expect(sharingAction('galleryChoice')).toBeUndefined();
  expect(io.pick).not.toHaveBeenCalled();
  await act(async () => { sharingAction('cameraPhotos').props.onPress(); });
  expect(sharingAction('shareLocation')).toBeUndefined();
  expect(io.pick).not.toHaveBeenCalled();
  expect(sharingAction('changeFacing')).toBeUndefined();
  await act(async () => { sharingAction('capture').props.onPress(); await ticks(); });
  expect(io.pick).toHaveBeenCalledWith('Camera', { facing: 'back', language: 'vi' });
  await act(async () => { sharingAction('galleryChoice').props.onPress(); await ticks(); });
  expect(io.pick).toHaveBeenCalledWith('Gallery', { facing: 'back', language: 'vi' });
  expect(tree.root.findAllByType('Pressable').filter(n => n.props.accessibilityLabel === language.t('sharingV2.close'))).toHaveLength(1);
});
test('a camera result received before Android resumes still loads a review and awaits image decoding', async () => {
  const result = deferred();
  const io = { clear: jest.fn(), release: jest.fn(), pick: jest.fn(() => result.promise) };
  const h = await signed({ sharingIO: io });
  await mount(h, <SharingSurface h={h} />);
  const opener = tree.root.findAllByType(AppButton).find(n => n.props.title === 'open-sharing');
  await act(async () => { opener.props.onPress(); });
  await act(async () => { sharingAction('cameraPhotos').props.onPress(); });
  await act(async () => { sharingAction('capture').props.onPress(); });
  const image = { uri: 'file:///private/camera-qa.jpg', mime: 'image/jpeg', kind: 'Image', width: 800, height: 600 };
  AppState.currentState = 'background';
  try {
    await act(async () => { result.resolve(image); await ticks(); });
    expect(tree.root.findByType('Image').props.source).toEqual({ uri: image.uri });
    expect(sharingButton('sendPhoto').props.disabled).toBe(true);
    expect(io.release).not.toHaveBeenCalled();
  } finally {
    AppState.currentState = 'active';
  }
  await act(async () => { tree.root.findByType('Image').props.onLoad(); });
  expect(sharingButton('sendPhoto').props.disabled).toBe(false);
});

test('disabled location services offer Settings without prompting for permission or fetching coordinates', async () => {
  const io = {
    clear: jest.fn(), release: jest.fn(),
    locationAccess: jest.fn(async () => 'disabled'),
    locate: jest.fn(), openLocationSettings: jest.fn(),
  };
  const h = await signed({ sharingIO: io });
  await mount(h, <SharingSurface h={h} />);
  await act(async () => { tree.root.findAllByType(AppButton).find(n => n.props.title === 'open-sharing').props.onPress(); });
  await act(async () => { sharingAction('shareLocation').props.onPress(); await ticks(); });
  expect(text()).toContain(language.t('sharingV2.locationDisabled'));
  await act(async () => { sharingButton('locationSettings').props.onPress(); });
  expect(io.openLocationSettings).toHaveBeenCalledTimes(1);
  expect(io.locate).not.toHaveBeenCalled();
  expect(sharingButton('checkPermission')).toBeUndefined();
});

test('sharing asks for location only on explicit preview; permission denial never sends a point', async () => {
  const io = {
    clear: jest.fn(),
    release: jest.fn(),
    locate: jest.fn(async () => {
      throw { code: 'sharing_permission' };
    }),
  };
  const h = await signed({ sharingIO: io });
  const { requests } = sharingFake(h);
  await mount(h, <SharingSurface h={h} />);
  expect(io.locate).not.toHaveBeenCalled();
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-sharing')
      .props.onPress();
  });
  expect(io.locate).not.toHaveBeenCalled();
  await act(async () => {
    sharingAction('shareLocation').props.onPress();
    await ticks();
  });
  expect(io.locate).toHaveBeenCalledWith(true);
  expect(text()).toContain(language.t('sharingV2.permission'));
  expect(sharingButton('send')).toBeUndefined();
  expect(requests).toHaveLength(0);
});
test('one-time location is default, needs independent consent and remains bilingual without extra acquisition', async () => {
  const io = {
    clear: jest.fn(),
    release: jest.fn(),
    locate: jest.fn(async () => ({
      latitude: 10,
      longitude: 106,
      accuracy: 10,
      capturedAt: Date.now(),
    })),
  };
  const h = await signed({ sharingIO: io });
  const { requests } = sharingFake(h);
  await mount(h, <SharingSurface h={h} />);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-sharing')
      .props.onPress();
  });
  await act(async () => {
    sharingAction('shareLocation').props.onPress();
    await ticks();
  });
  expect(sharingButton('shareLocation').props.disabled).toBe(true);
  await act(async () => {
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityRole === 'checkbox')
      .props.onPress();
    await language.setLanguage('en');
  });
  expect(sharingButton('shareLocation').props.disabled).toBe(false);
  expect(io.locate).toHaveBeenCalledTimes(1);
  await act(async () => {
    sharingButton('shareLocation').props.onPress();
    await ticks();
  });
  expect(requests.find(x => x.path === 'location').body).toMatchObject({
    latitude: 10,
    longitude: 106,
    minutes: 0,
  });
});
test('an aged preview must refresh and reconfirm before submitting exactly the displayed coordinates', async () => {
  const point = { latitude: 10.772113, longitude: 106.698365, accuracy: 4, simulated: true };
  const io = { clear: jest.fn(), release: jest.fn(), locate: jest.fn(async () => ({ ...point, capturedAt: Date.now() })) };
  const h = await signed({ sharingIO: io, authLifetime: '3600' });
  const { requests } = sharingFake(h);
  await mount(h, <SharingSurface h={h} />);
  await act(async () => tree.root.findAllByType(AppButton).find(n => n.props.title === 'open-sharing').props.onPress());
  await act(async () => { sharingAction('shareLocation').props.onPress(); await ticks(); });
  const confirm = () => tree.root.findAllByType('Pressable').find(n => n.props.accessibilityRole === 'checkbox');
  expect(text()).toContain('10.772113, 106.698365');
  await act(async () => confirm().props.onPress());
  await act(async () => { await jest.advanceTimersByTimeAsync(61000); });
  await act(async () => { sharingButton('shareLocation').props.onPress(); await ticks(); });
  expect(requests).toHaveLength(0);
  expect(text()).toContain(language.t('sharingV2.locationStale'));
  await act(async () => { sharingButton('refreshLocation').props.onPress(); await ticks(); });
  expect(sharingButton('shareLocation').props.disabled).toBe(true);
  await act(async () => confirm().props.onPress());
  await act(async () => { sharingButton('shareLocation').props.onPress(); await ticks(); });
  const receipt = requests.find(x => x.path === 'location');
  expect(receipt.body).toEqual({ latitude: point.latitude, longitude: point.longitude, accuracy: 4, minutes: 0, operationId: expect.any(String) });
  expect(locationMapUrl(receipt.body)).toBe('geo:10.772113,106.698365?q=10.772113,106.698365');
  expect(locationMapUrl({ ...receipt.body, latitude: 106.698365 })).toBeNull();
});

test('live updates use granted foreground permission and leaving the focused room stops future collection', async () => {
  const io = {
    clear: jest.fn(),
    release: jest.fn(),
    stopLocation: jest.fn(),
    locate: jest.fn(async () => ({
      latitude: 10,
      longitude: 106,
      accuracy: 10,
      capturedAt: Date.now(),
    })),
  };
  const h = await signed({ sharingIO: io });
  const { requests } = sharingFake(h);
  let focused = true;
  await mount(h, <SharingSurface h={h} focused={() => focused} />);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-sharing')
      .props.onPress();
  });
  await act(async () => {
    sharingAction('shareLocation').props.onPress();
    await ticks();
  });
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === '1 ' + language.t('sharingV2.minutes'))
      .props.onPress();
  });
  await act(async () => {
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityRole === 'checkbox')
      .props.onPress();
  });
  await act(async () => {
    sharingButton('start').props.onPress();
    await ticks();
  });
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10000);
    await ticks();
  });
  expect(io.locate).toHaveBeenCalledWith(false);
  expect(requests.some(x => x.path.endsWith('/update'))).toBe(true);
  focused = false;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(10000);
    await ticks();
  });
  const count = io.locate.mock.calls.length;
  await act(async () => {
    await jest.advanceTimersByTimeAsync(20000);
    await ticks();
  });
  expect(io.locate).toHaveBeenCalledTimes(count);
  expect(requests.some(x => x.path.endsWith('/stop'))).toBe(true);
  expect(io.stopLocation).toHaveBeenCalled();
});

test.each([
  ['User1', true, true],
  ['User2', true, false],
  ['User1', false, false],
])('only the owner of an active live-location bubble can stop sharing (%s, %s)', async (myRole, active, showStop) => {
  const h = await signed();
  const stop = jest.fn();
  await mount(h, <Message
    message={{ messageId: 'live-one', kind: 'LiveLocation', senderRole: 'User1' }}
    myRole={myRole}
    locationStatus={{ active, expiresAt: new Date(Date.now() + 60000).toISOString() }}
    onStopLive={stop}
  />);
  const action = sharingAction('stop');
  expect(!!action).toBe(showStop);
  if (action) {
    await act(async () => { action.props.onPress(); });
    expect(stop).toHaveBeenCalledTimes(1);
  }
  if (!active) expect(text()).toContain(language.t('sharingV2.expired'));
});

test('closing a location preview discards a pending poll result', async () => {
  const poll = deferred();
  const io = { clear: jest.fn(), release: jest.fn() };
  const h = await signed({ sharingIO: io });
  const { id } = sharingFake(h);
  const value = {
    messageId: id,
    kind: 'LiveLocation',
    version: 0,
    active: true,
    latitude: 10,
    longitude: 106,
    accuracy: 10,
    expiresAt: new Date(Date.now() + 60000).toISOString(),
  };
  let reads = 0;
  h.server.override = url => {
    if (!url.endsWith('/sharing/' + id)) return;
    return ++reads === 1 ? http(200, value) : poll.promise;
  };
  await mount(h, <SharingSurface h={h} />);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-video')
      .props.onPress();
    await ticks();
  });
  await act(async () => { await jest.advanceTimersByTimeAsync(5000); });
  expect(reads).toBe(2);
  await act(async () => {
    sharingAction('close').props.onPress();
    poll.resolve(http(200, value));
    await ticks();
  });
  expect(sharingAction('close')).toBeUndefined();
  expect(text()).not.toContain('10, 106');
});

test('Live Location uses SignalR updates while connected and retains bounded REST fallback after disconnect', async () => {
  const io = { clear: jest.fn(), release: jest.fn() };
  const h = await signed({ sharingIO: io });
  const { id, requests } = sharingFake(h);
  const message = { messageId: id, kind: 'LiveLocation', version: 0 };
  await mount(h, <SharingSurface h={h} messages={[message]} connectionStatus="connected" />);
  await act(async () => { await ticks(); });
  expect(requests.filter(request => request.path === id)).toHaveLength(1);
  await act(async () => { await jest.advanceTimersByTimeAsync(30000); await ticks(); });
  expect(requests.filter(request => request.path === id)).toHaveLength(1);

  await update(h, <SharingSurface h={h} messages={[{ ...message, version: 1 }]} connectionStatus="connected" />);
  expect(requests.filter(request => request.path === id)).toHaveLength(2);

  await update(h, <SharingSurface h={h} messages={[{ ...message, version: 1 }]} connectionStatus="disconnected" />);
  await act(async () => { await jest.advanceTimersByTimeAsync(10000); await ticks(); });
  expect(requests.filter(request => request.path === id).length).toBeGreaterThanOrEqual(4);
});

test('a delayed live-location response cannot restore coordinates after expiry', async () => {
  const poll = deferred();
  const h = await signed({
    sharingIO: { clear: jest.fn(), release: jest.fn() },
  });
  const { id } = sharingFake(h);
  const value = {
    messageId: id,
    kind: 'LiveLocation',
    version: 0,
    active: true,
    latitude: 10,
    longitude: 106,
    accuracy: 10,
    expiresAt: new Date(Date.now() + 6000).toISOString(),
  };
  let reads = 0;
  h.server.override = url => {
    if (!url.endsWith('/sharing/' + id)) return;
    return ++reads === 1 ? http(200, value) : poll.promise;
  };
  await mount(h, <SharingSurface h={h} />);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-video')
      .props.onPress();
    await ticks();
  });
  expect(text()).toContain('10, 106');
  await act(async () => {
    await jest.advanceTimersByTimeAsync(6000);
  });
  expect(reads).toBe(2);
  expect(text()).toContain(language.t('sharingV2.expired'));
  await act(async () => {
    poll.resolve(http(200, value));
    await ticks();
  });
  expect(text()).not.toContain('10, 106');
});

test('recall during a private download prevents late video playback', async () => {
  const transfer = deferred();
  const uri = 'file:///private/ezone-share-video.bin';
  const io = {
    clear: jest.fn(),
    release: jest.fn(),
    transfer: jest.fn(() => transfer.promise),
    play: jest.fn(),
  };
  const h = await signed({ sharingIO: io });
  const id = 'a'.repeat(64);
  h.server.override = url =>
    url.endsWith('/sharing/' + id)
      ? http(200, {
          messageId: id,
          kind: 'Video',
          version: 0,
          mime: 'video/mp4',
          bytes: 1000,
          width: 128,
          height: 128,
          duration: 1,
        })
      : undefined;
  await mount(h, <SharingSurface h={h} />);
  await act(async () => {
    tree.root
      .findAllByType(AppButton)
      .find(n => n.props.title === 'open-video')
      .props.onPress();
    await ticks();
  });
  expect(io.transfer).toHaveBeenCalledTimes(1);
  await act(async () => {
    tree.update(
      surface(
        h,
        <SharingSurface h={h} messages={[{ messageId: id, recalled: true }]} />,
      ),
    );
    await ticks();
  });
  await act(async () => {
    transfer.resolve({ status: 200, uri });
    await ticks();
  });
  expect(io.play).not.toHaveBeenCalled();
  expect(io.release).toHaveBeenCalledWith(uri);
});

test.each(['recall', 'restriction'])(
  'protected video closes and cached bytes are released after %s',
  async outcome => {
    const playing = deferred();
    const io = {
      clear: jest.fn(),
      release: jest.fn(),
      stopLocation: jest.fn(),
      transfer: jest.fn(async () => ({
        status: 200,
        uri: 'file:///private/ezone-share-video.bin',
      })),
      play: jest.fn(() => playing.promise),
      closeViewer: jest.fn(() => playing.resolve()),
    };
    const h = await signed({ sharingIO: io });
    h.server.override = url =>
      url.endsWith('/sharing/' + 'a'.repeat(64))
        ? http(200, {
            messageId: 'a'.repeat(64),
            kind: 'Video',
            version: 0,
            bytes: 1000,
            width: 128,
            height: 128,
            duration: 1,
            mime: 'video/mp4',
          })
        : undefined;
    await mount(h, <SharingSurface h={h} />);
    await act(async () => {
      tree.root
        .findAllByType(AppButton)
        .find(n => n.props.title === 'open-video')
        .props.onPress();
      await ticks();
    });
    expect(io.play).toHaveBeenCalledWith(
      'file:///private/ezone-share-video.bin',
    );
    io.closeViewer.mockClear();
    await act(async () => {
      tree.update(
        surface(
          h,
          <SharingSurface
            h={h}
            restricted={outcome === 'restriction'}
            messages={
              outcome === 'recall'
                ? [{ messageId: 'a'.repeat(64), recalled: true }]
                : []
            }
          />,
        ),
      );
      await ticks();
    });
    expect(io.closeViewer).toHaveBeenCalled();
    expect(io.release).toHaveBeenCalledWith(
      'file:///private/ezone-share-video.bin',
    );
  },
);

test('official product composition enables release sending only after verified session ownership', async () => {
  const h = await signed({ enableSending: true });
  h.productEnabled = true;
  global.__DEV__ = false;
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  expect(screen(Chat).props.onSend).toEqual(expect.any(Function));
  await act(async () => {
    await h.session.signOut();
    await ticks();
  });
  expect(h.store.getSnapshot().rooms).toEqual({});
  expect(screen(Chat).props.onSend).toBeUndefined();
});

test('two-way typing throttles draft updates, renders partner typing across reveal, and clears on send or timeout', async () => {
  const h = await signed({ enableSending: true, enableReveal: true });
  sendingServer(h, request => {
    const body = JSON.parse(request.body);
    const message = confirmation(body.content.trim(), body.idempotencyKey);
    h.server.messages.set('room-a', [message]);
    return http(200, message);
  });
  await mount(h, <AnonymousChatContainer roomId="room-a" />);
  await act(async () => {
    await h.connection.flush();
  });
  const socket = h.connections[0];
  await writeDraft('Hello');
  expect(socket.invoke).toHaveBeenCalledWith('SetTyping', 'room-a', true);
  socket.invoke.mockClear();
  await writeDraft('Hello world');
  expect(socket.invoke).not.toHaveBeenCalledWith('SetTyping', 'room-a', true);
  await act(async () => {
    socket.emit('RoomTypingChanged', { roomId: 'room-b', senderRole: 'User2', active: true });
    socket.emit('RoomTypingChanged', { roomId: 'room-a', senderRole: 'User1', active: true });
  });
  expect(tree.root.findAllByProps({ testID: 'partner-typing' })).toHaveLength(0);
  await act(async () => {
    socket.emit('RoomTypingChanged', { roomId: 'room-a', senderRole: 'User2', active: true });
  });
  expect(tree.root.findAllByProps({ testID: 'partner-typing' })).toHaveLength(1);
  expect(text()).toContain(language.t('chat.typing'));
  expect(socket.invoke.mock.calls.flat()).not.toContain('Hello world');
  await act(async () => {
    sendButton().props.onPress();
    await ticks();
  });
  expect(socket.invoke).toHaveBeenCalledWith('SetTyping', 'room-a', false);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(3600);
  });
  expect(tree.root.findAllByProps({ testID: 'partner-typing' })).toHaveLength(0);
});
