/* eslint-env jest */
import React from 'react';
import { ToastAndroid } from 'react-native';
import Renderer, { act } from 'react-test-renderer';
import { LanguageProvider, useTranslation } from '../../i18n';
import { AppButton, AppTextInput } from '..';
import Unmatch from '../../../features/chat/screens/UnmatchConfirmationScreen';
import Report from '../../../features/chat/screens/ReportUserScreen';
import Profile from '../../../features/profile/screens/MyProfileScreen';
import Edit from '../../../features/profile/screens/EditProfileScreen';
import { SafetySupportScreen as SafetySupport } from '../../../features/profile/screens/SafetySupportScreens';
import Settings from '../../../features/profile/screens/SettingsScreen';
import Appeals from '../../../features/profile/screens/AppealsScreen';
import SafetyNotice from '../../../features/chat/components/SafetyNotice';
import ScreenContainer from '../ScreenContainer';
import { colors } from '../../theme';
import Logout from '../../../features/profile/screens/LogoutConfirmationScreen';
import Reveal from '../../../features/chat/screens/AffinityIdentityRevealScreen';
import Revealed from '../../../features/chat/screens/RevealedChatScreen';
import Call, { LiveCall } from '../../../features/chat/screens/VoiceVideoCallScreen';
import Sharing from '../../../features/chat/screens/MediaLocationSharingScreen';
import Tool from '../../../features/chat/components/ChatToolButton';
import AsyncStorage from '@react-native-async-storage/async-storage';
jest.mock('react-native-svg', () => ({
  Defs: 'Defs', LinearGradient: 'LinearGradient', Rect: 'Rect', Stop: 'Stop',
  __esModule: true,
  default: 'Svg',
  Path: 'Path',
  Circle: 'Circle',
  G: 'G',
}));
jest.mock('../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock('../../../features/chat/assets/callGlyphs', () => ({
  mic: 1, muted: 2, speaker: 3, camera: 4, cameraOff: 5, switchCamera: 6, end: 7, answer: 8,
}));
const mockAnimationStops = [];
jest.mock('react-native', () => {
  const R = require('react');
  return {
    useWindowDimensions: () => ({ width: 360, height: 800, fontScale: 1 }),
    findNodeHandle: () => 1,
    Text: 'Text',
    View: 'View',
    Image: 'Image',
    StatusBar: 'StatusBar',
    TextInput: 'TextInput',
    ToastAndroid: { SHORT: 0, show: jest.fn() },
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    Modal: 'Modal',
    Keyboard: { dismiss: jest.fn() },
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    ActivityIndicator: 'ActivityIndicator',
    Platform: { OS: 'android' },
    StyleSheet: { create: v => v },
    I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
    AccessibilityInfo: {
      setAccessibilityFocus: jest.fn(),
      addEventListener: () => ({ remove: jest.fn() }),
      isReduceMotionEnabled: async () => true,
    },
    Animated: {
      View: 'AnimatedView',
      Value: class {
        setValue() {}
        interpolate() {
          return 0;
        }
      },
      timing: (_value, config) => {
        const stop = jest.fn();
        stop.duration = config.duration;
        stop.nativeDriver = config.useNativeDriver;
        mockAnimationStops.push(stop);
        return { start: jest.fn(), stop };
      },
      loop: animation => animation,
    },
    FlatList: p =>
      R.createElement(
        'FlatList',
        p,
        p.ListHeaderComponent,
        p.data.map(item =>
          R.createElement(
            R.Fragment,
            { key: p.keyExtractor(item) },
            p.renderItem({ item }),
          ),
        ),
        p.ListEmptyComponent,
      ),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
let tree, language;
const room = Object.freeze({
  roomId: 'room-a',
  myRole: 'User1',
  status: 'Active',
  partnerNickname: 'Anonymous Panda',
});
const profile = {
  fullname: 'Fictional Student',
  email: 'fixture@eiu.edu.vn',
  majorCode: 'CIT',
  cohort: 'K22',
  birthYear: 2004,
  interests: ['Music', 'Reading', 'Badminton'],
  anonymousAnimal: 'Anonymous Fox',
};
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
    .find(n => n.props.title === language.t(key));
const text = () => tree.root.findAllByType('Text').map(n => n.props.children);
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  if (tree) act(() => tree.unmount());
  tree = null;
  jest.clearAllMocks();
});

test('avatar selection only toasts after a successful save and duplicate presses share one request', async () => {
  let finish;
  const save = jest.fn(() => new Promise(resolve => { finish = resolve; }));
  const root = await render(Edit, { profile, profileKey: 'account', canEdit: true, onSave: save });
  expect(text()).not.toContain(language.t('delivery.profileSaved'));
  const panda = root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === language.t('avatar.Panda'));
  act(() => panda.props.onPress());
  expect(ToastAndroid.show).not.toHaveBeenCalled();
  const press = button('profile.save').props.onPress;
  act(() => { press(); press(); });
  expect(save).toHaveBeenCalledTimes(1);
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ anonymousAnimal: 'Anonymous Panda' }));
  await act(async () => finish({ accepted: true }));
  expect(ToastAndroid.show).toHaveBeenCalledWith(language.t('delivery.profileSaved'), ToastAndroid.SHORT);
  expect(text()).not.toContain(language.t('delivery.profileSaved'));
  save.mockRejectedValueOnce(new Error('transport failure'));
  await act(async () => button('profile.save').props.onPress());
  expect(text()).toContain(language.t('profile.saveError'));
  expect(ToastAndroid.show).toHaveBeenCalledTimes(1);
});
test.each([
  Unmatch,
  Report,
  Profile,
  Edit,
  Settings,
  Logout,
  Reveal,
  Revealed,
  Call,
  Sharing,
])('new shell localizes offline without inventing success', async Screen => {
  const fetch = jest.spyOn(global, 'fetch');
  await render(Screen);
  await act(async () => language.setLanguage('en'));
  expect(fetch).not.toHaveBeenCalled();
  expect(
    text().some(v => typeof v === 'string' && /^\[[\w.]+\]$/.test(v)),
  ).toBe(false);
  fetch.mockRestore();
});
test('Unmatch delegates only the selected Active ID, without mutating any room', async () => {
  const confirm = jest.fn();
  await render(Unmatch, { roomId: room.roomId, room, onConfirm: confirm });
  act(() => button('unmatch.confirm').props.onPress());
  expect(confirm).toHaveBeenCalledWith('room-a');
  expect(room.status).toBe('Active');
});
test.each([
  { roomId: undefined, room },
  { roomId: 'other', room },
  { roomId: 'room-a', room: { ...room, status: 'Closed' } },
])('invalid or Closed Unmatch scope %p is blocked', async props => {
  const confirm = jest.fn();
  await render(Unmatch, { ...props, onConfirm: confirm });
  expect(button('unmatch.confirm').props.disabled).toBe(true);
  act(() => button('unmatch.confirm').props.onPress());
  expect(confirm).not.toHaveBeenCalled();
});
test('report retains draft on language switching and emits only scoped evidence', async () => {
  const submit = jest.fn();
  const root = await render(Report, {
    roomId: room.roomId,
    room,
    messageId: 'message-a',
    evidence: {
      roomId: room.roomId,
      messageId: 'message-a',
      senderRole: 'User2',
      excerpt: 'Original message.',
    },
    onSubmit: submit,
  });
  act(() =>
    root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityLabel === language.t('report.harassment'))
      .props.onPress(),
  );
  act(() =>
    root.findByType(AppTextInput).props.onChangeText('My account of events.'),
  );
  await act(async () => language.setLanguage('en'));
  expect(root.findByType(AppTextInput).props.value).toBe(
    'My account of events.',
  );
  act(() => button('report.submit').props.onPress());
  expect(submit).toHaveBeenCalledWith('room-a', {
    reportType: 'Message',
    reason: 'harassment',
    description: 'My account of events.',
    reportedMessageId: 'message-a',
  });
  expect(room.status).toBe('Active');
});
test.each([
  { roomId: 'other', messageId: 'message-a', senderRole: 'User2' },
  { roomId: 'room-a', messageId: 'other', senderRole: 'User2' },
  { roomId: 'room-a', messageId: 'message-a', senderRole: 'User1' },
])('unsafe evidence %p is withheld', async evidence => {
  await render(Report, {
    roomId: room.roomId,
    room,
    messageId: 'message-a',
    evidence: { ...evidence, excerpt: 'PRIVATE' },
    onSubmit: jest.fn(),
  });
  expect(text()).not.toContain('PRIVATE');
  expect(button('report.submit').props.disabled).toBe(true);
});
test('Profile allowlists fields and keeps avatar customization in Edit Profile', async () => {
  const root = await render(Profile, {
    profile: { ...profile, uid: 'SECRET', anonymousAnimal: 'Anonymous Shiba' },
  });
  expect(text()).not.toContain('SECRET');
  expect(root.findByType('AnimalArtwork').props.identifier).toBe(
    'Anonymous Shiba',
  );
  expect(button('profile.chooseAvatar')).toBeUndefined();
  expect(text()).not.toContain(language.t('delivery.avatarPolicy'));
});
test('Edit validates interests, retains locale-independent fields and does not fabricate a saved result', async () => {
  const save = jest.fn();
  const root = await render(Edit, {
    profile,
    profileKey: 'owner-a',
    canEdit: true,
    onSave: save,
  });
  act(() => root.findAllByType(AppTextInput)[2].props.onChangeText('K23'));
  await act(async () => language.setLanguage('en'));
  act(() => button('profile.save').props.onPress());
  expect(save).toHaveBeenCalledWith({
    fullname: profile.fullname,
    majorCode: 'CIT',
    cohort: 'K23',
    birthYear: 2004,
    interests: profile.interests,
    anonymousAnimal: profile.anonymousAnimal,
  });
  expect(root.findAllByType(AppTextInput)[2].props.value).toBe('K23');
  act(() =>
    root
      .findAllByType(AppTextInput)[4]
      .props.onChangeText('music, Music, Reading'),
  );
  act(() => button('profile.save').props.onPress());
  expect(save).toHaveBeenCalledTimes(1);
});
test('Settings keeps moderation state out of the main list and links to Safety & Support', async () => {
  const open = jest.fn(), appealFallback = jest.fn();
  const root = await render(Settings, {
    restriction: { scope: 'review' },
    onSafety: open,
    onAppeals: appealFallback,
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(root.findAllByType('Pressable').some(node =>
    node.props.accessibilityLabel === language.t('safetyNotice.review'),
  )).toBe(false);
  expect(text()).not.toContain(language.t('safetyNotice.review'));
  expect(text()).not.toContain(language.t('safetyNotice.reviewBody'));
  const languageRow = () => root.findAllByType('Pressable').find(n => n.props.testID === 'entry-language-toggle');
  expect(languageRow().props.accessibilityHint).toContain(language.t('language.vi'));
  act(() =>
    root
      .findAllByType('Pressable')
      .find(n => n.props.testID === 'entry-language-toggle')
      .props.onPress(),
  );
  await act(async () =>
    root
      .findAllByType('Pressable')
      .find(n => n.props.testID === 'entry-language-en')
      .props.onPress(),
  );
  expect(language.language).toBe('en');
  expect(languageRow().props.accessibilityHint).toContain(language.t('language.en'));
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    '@ezone/preferences/language/v1',
    'en',
  );
  act(() => root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === language.t('support.title')).props.onPress());
  expect(open).toHaveBeenCalledTimes(1);
  expect(appealFallback).not.toHaveBeenCalled();
  expect(root.findByType(ScreenContainer).props.insetBackgroundColor).toBe(
    colors.surface,
  );
});
test('Profile and Safety use continuous white surfaces with one title and preserve report and appeal callbacks', async () => {
  const report = jest.fn(), appeal = jest.fn();
  let root = await render(SafetySupport, { onReports: report, onAppeals: appeal });
  expect(root.findByType(ScreenContainer).props.insetBackgroundColor).toBe(colors.surface);
  expect(text().filter(copy => copy === language.t('support.title'))).toHaveLength(1);
  for (const key of ['support.reports', 'support.appeals']) {
    const action = root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === language.t(key));
    act(() => action.props.onPress());
  }
  expect(report).toHaveBeenCalledTimes(1);
  expect(appeal).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
  tree = null;
  root = await render(Profile, { profile });
  expect(root.findByType(ScreenContainer).props.insetBackgroundColor).toBe(colors.surface);
  expect(text().filter(copy => copy === language.t('profile.title'))).toHaveLength(1);
});

test.each([
  ['pending review', { loaded: true, caseStatus: 'PendingReview' }, 'support.pendingReview'],
  ['warning', { loaded: true, caseStatus: 'Confirmed', confirmedCount: 1 }, 'support.warning'],
  ['restriction', { loaded: true, chatRestricted: true, confirmedCount: 2 }, 'support.restricted'],
  ['ban', null, 'support.accountBanned'],
])('Safety & Support shows genuine %s status and keeps My Appeals reachable', async (_, moderation, statusKey) => {
  const appeals = jest.fn();
  const root = await render(SafetySupport, {
    moderation,
    accountBanned: statusKey === 'support.accountBanned',
    onAppeals: appeals,
  });
  expect(root.findByProps({ testID: 'safety-moderation-status' })).toBeDefined();
  expect(text()).toContain(language.t(statusKey));
  const action = root.findAllByType('Pressable')
    .find(node => node.props.accessibilityLabel === language.t('support.appeals'));
  act(() => action.props.onPress());
  expect(appeals).toHaveBeenCalledTimes(1);
  await act(async () => { await language.setLanguage('en'); });
  const englishKey = statusKey;
  expect(text()).toContain(language.t(englishKey));
});

test('pending message review is not rendered as an appeal record or offered for appeal', async () => {
  const submit = jest.fn();
  const root = await render(Appeals, {
    enforcement: { loaded: true, caseStatus: 'PendingReview', latestCaseId: 'case-fixture' },
    loadAppeals: async () => [],
    onSubmit: submit,
  });
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(button('settings.appeal')).toBeUndefined();
  expect(text()).not.toContain(language.t('appeals.review'));
  expect(text()).not.toContain(language.t('appeals.reviewBody'));
  expect(text()).toContain(language.t('support.emptyAppeals'));
  expect(submit).not.toHaveBeenCalled();
});

test('Edit Profile previews a selected photo locally and submits it only with Save', async () => {
  const photo = 'data:image/jpeg;base64,/9j/';
  const save = jest.fn(async () => ({ accepted: true }));
  const root = await render(Edit, {
    profile, profileKey: 'owner-a', canEdit: true, onSave: save,
    onPickPhoto: jest.fn(async () => photo),
  });
  expect(root.findAllByType('Image')).toHaveLength(0);
  const photoAction = key => root.findAllByType('Pressable').find(n => n.props.accessibilityLabel === language.t(key));
  act(() => photoAction('profile.editPhoto').props.onPress());
  await act(async () => { await photoAction('profile.choosePhoto').props.onPress(); });
  expect(root.findByType('Image').props.source.uri).toBe(photo);
  expect(button('sharingV2.usePhoto').props.disabled).toBe(true);
  act(() => root.findByType('Image').props.onLoad());
  act(() => button('sharingV2.usePhoto').props.onPress());
  expect(root.findByType('Image').props.source.uri).toBe(photo);
  expect(save).not.toHaveBeenCalled();
  await act(async () => language.setLanguage('en'));
  expect(root.findByType('Image').props.source.uri).toBe(photo);
  await act(async () => { button('profile.save').props.onPress(); });
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ profilePhoto: photo }));
});
test('Logout emits a callback without changing credential storage', async () => {
  const confirm = jest.fn();
  await render(Logout, { onConfirm: confirm });
  act(() => button('logout.action').props.onPress());
  expect(confirm).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});

const access = {
  roomId: 'room-a',
  membership: 'authorized',
  revealStatus: 'confirmed',
  disclosedFields: ['displayName', 'majorCode'],
  identity: {
    displayName: 'Authorized Fixture',
    majorCode: 'CIT',
    cohort: 'DO NOT SHOW',
    email: 'PRIVATE',
  },
  capabilities: {
    textChat: true,
    voiceCall: true,
    videoCall: true,
    imageSharing: true,
    locationSharing: true,
    camera: true,
  },
};
const registeredAccess = {
  ...access,
  revealStatus: 'eligible',
  policyVersion: 'registered-profile-name-v2',
  consentEpoch: 3,
  nameVersion: 'A'.repeat(64),
  ownDisplayName: 'Registered Fixture',
  disclosedFields: ['displayName'],
  capabilities: { requestReveal: true },
};
const tools = kind =>
  tree.root.findAllByType(Tool).find(n => n.props.kind === kind);
const tapLabel = label =>
  act(() =>
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityLabel === language.t(label))
      .props.onPress(),
  );
test.each([
  { ...access, roomId: 'other' },
  { ...access, membership: 'denied' },
  { ...access, revealStatus: 'ownConsentRecorded' },
  { ...access, disclosedFields: [] },
])(
  'reveal snapshot %p cannot disclose identity or mount privileged chat',
  async denied => {
    await render(Revealed, {
      roomId: room.roomId,
      room: { ...room, isRevealed: true },
      access: denied,
      messages: [
        { messageId: 'm', senderRole: 'User1', content: 'PRIVATE HISTORY' },
      ],
    });
    expect(text()).not.toContain('Authorized Fixture');
    expect(text()).not.toContain('PRIVATE HISTORY');
    expect(tree.root.findAllByType(Tool)).toHaveLength(0);
  },
);
test('review requires explicit consent, never counts local choices as mutual confirmation, and hides unapproved fields', async () => {
  const consent = jest.fn();
  const root = await render(Reveal, {
    roomId: room.roomId,
    room,
    access: registeredAccess,
    onConsent: consent,
    reducedMotion: true,
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(text()).toContain('Registered Fixture');
  expect(text()).not.toContain('Authorized Fixture');
  act(() => button('reveal.review').props.onPress());
  expect(button('reveal.confirm').props.disabled).toBe(true);
  expect(
    root.findByType('Modal').findByType('ScrollView').props
      .keyboardShouldPersistTaps,
  ).toBe('handled');
  tapLabel('reveal.acknowledge');
  act(() => button('reveal.confirm').props.onPress());
  expect(consent).toHaveBeenCalledWith('room-a', {
    nameVersion: registeredAccess.nameVersion,
    epoch: registeredAccess.consentEpoch,
  });
  expect(
    root.findAllByProps({ testID: 'authorized-reveal-identity' }),
  ).toHaveLength(0);
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Reveal
          roomId={room.roomId}
          room={room}
          access={access}
          reducedMotion
        />
      </LanguageProvider>,
    ),
  );
  expect(text()).toContain('Authorized Fixture');
  expect(text()).not.toContain('PRIVATE');
  expect(text()).not.toContain('DO NOT SHOW');
});
test('a changed registered name dismisses pending review instead of retaining stale consent', async () => {
  await render(Reveal, {
    roomId: room.roomId,
    room,
    access: registeredAccess,
    onConsent: jest.fn(),
  });
  act(() => button('reveal.review').props.onPress());
  tapLabel('reveal.acknowledge');
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Reveal
          roomId={room.roomId}
          room={room}
          access={{ ...registeredAccess, nameVersion: 'B'.repeat(64), ownDisplayName: 'New Name' }}
          onConsent={jest.fn()}
        />
      </LanguageProvider>,
    ),
  );
  expect(tree.root.findAllByType('Modal')).toHaveLength(0);
  act(() => button('reveal.review').props.onPress());
  expect(button('reveal.confirm').props.disabled).toBe(true);
});
test('reopening an authorized reveal shows the name without replaying the initial motion', async () => {
  mockAnimationStops.length = 0;
  await render(Reveal, { roomId: room.roomId, room, access, reducedMotion: false, animate: true });
  expect(text()).toContain('Authorized Fixture');
  expect(mockAnimationStops.map(animation => animation.duration)).toEqual([3400]);
});
test('pending reveal keeps the partner anonymous and stops its pulse under Reduced Motion', async () => {
  mockAnimationStops.length = 0;
  const pending = { ...access, revealStatus: 'ownConsentRecorded', pending: true };
  await render(Reveal, {
    roomId: room.roomId,
    room,
    access: pending,
    reducedMotion: false,
    animate: true,
  });
  expect(text()).toContain(language.t('reveal.waiting'));
  expect(text()).not.toContain('Authorized Fixture');
  expect(mockAnimationStops).toHaveLength(1);
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Reveal roomId={room.roomId} room={room} access={pending} reducedMotion animate />
      </LanguageProvider>,
    ),
  );
  expect(mockAnimationStops[0]).toHaveBeenCalledTimes(1);
  expect(mockAnimationStops).toHaveLength(1);
});
test('newly confirmed reveal motion stops when authorization disappears', async () => {
  mockAnimationStops.length = 0;
  await render(Reveal, {
    roomId: room.roomId,
    room,
    access: { ...access, revealStatus: 'eligible', capabilities: { requestReveal: true }, policyVersion: 'one' },
    reducedMotion: false,
    animate: true,
  });
  expect(text()).not.toContain('Authorized Fixture');
  expect(mockAnimationStops.map(animation => animation.duration)).toEqual([2400]);
  await act(async () =>
    tree.update(<LanguageProvider><Probe /><Reveal roomId={room.roomId} room={room} access={access} reducedMotion={false} animate /></LanguageProvider>),
  );
  expect(mockAnimationStops.map(animation => animation.duration).sort()).toEqual([2400, 3200, 3400]);
  expect(mockAnimationStops.every(animation => !animation.nativeDriver)).toBe(true);
  expect(button('match.continue').props.disabled).toBe(true);
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Reveal
          roomId={room.roomId}
          room={room}
          access={{ ...access, membership: 'denied' }}
          reducedMotion={false}
          animate
        />
      </LanguageProvider>,
    ),
  );
  expect(mockAnimationStops.find(animation => animation.duration === 3200)).toHaveBeenCalled();
  expect(text()).not.toContain('Authorized Fixture');
});
test('revealed chat uses role-based transcript, room-scoped header intents and a separate plus menu', async () => {
  const call = jest.fn(),
    share = jest.fn(),
    send = jest.fn();
  const root = await render(Revealed, {
    roomId: room.roomId,
    room,
    access,
    onCall: call,
    onSharing: share,
    onSend: send,
    connectionStatus: 'connected',
    messages: [
      {
        messageId: 'stable',
        senderRole: 'User2',
        content: 'Untouched message.',
      },
    ],
  });
  expect(text()).toContain('Authorized Fixture');
  expect(text()).not.toContain('PRIVATE');
  expect(text()).toContain('Untouched message.');
  act(() => tools('voice').props.onPress());
  expect(call).toHaveBeenCalledWith('room-a', 'voice');
  act(() => tools('plus').props.onPress());
  expect(button('revealed.media')).toBeDefined();
  act(() => button('revealed.media').props.onPress());
  expect(share).toHaveBeenCalledWith('room-a', 'image');
  expect(button('revealed.media')).toBeUndefined();
  act(() => root.findByType(AppTextInput).props.onChangeText('Keep my draft.'));
  await act(async () => language.setLanguage('en'));
  act(() => tools('send').props.onPress());
  expect(send).toHaveBeenCalledWith('Keep my draft.');
  expect(root.findByType(AppTextInput).props.value).toBe('Keep my draft.');
  expect(text().filter(v => v === 'Keep my draft.')).toHaveLength(0);
});

test('revealed composer shares measured Android keyboard avoidance and keeps its draft', async () => {
  const root = await render(
    Revealed,
    { roomId: room.roomId, room, access },
    {
      createNodeMock: () => ({
        measureInWindow: callback => callback(0, 112, 390, 680),
      }),
    },
  );
  act(() =>
    root.findByType(AppTextInput).props.onChangeText('Local\nmultiline draft'),
  );
  act(() =>
    root
      .findAllByType('View')
      .find(node => node.props.onLayout)
      .props.onLayout(),
  );
  const keyboard = root.findByType('KeyboardAvoidingView');
  expect(keyboard.props.behavior).toBe('height');
  expect(keyboard.props.keyboardVerticalOffset).toBe(112);
  expect(root.findByType(AppTextInput).props.value).toBe(
    'Local\nmultiline draft',
  );
  expect(root.findByType(AppTextInput).props.inputStyle.maxHeight).toBe(144);
});
test('Closed or chat-restricted rooms cannot send or share and restriction information remains reachable', async () => {
  const root = await render(Revealed, {
    roomId: room.roomId,
    room,
    access: { ...access, chatRestricted: true },
    onRestrictionInfo: jest.fn(),
    onSend: jest.fn(),
    onSharing: jest.fn(),
  });
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
  expect(tools('plus')).toBeUndefined();
  expect(root.findByType(SafetyNotice).props.onDetails).toEqual(expect.any(Function));
  expect(text()).toContain(language.t('safetyNotice.restricted'));
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Revealed
          roomId={room.roomId}
          room={{ ...room, status: 'Closed' }}
          access={access}
          messages={[
            {
              messageId: 'm',
              senderRole: 'User1',
              content: 'Read-only content.',
            },
          ]}
        />
      </LanguageProvider>,
    ),
  );
  expect(root.findAllByType(Tool)).toHaveLength(0);
  expect(text()).not.toContain('Authorized Fixture');
  expect(text()).toContain('Read-only content.');
});
test('call intents require room reveal, capability and separate microphone/camera permission; no call result is fabricated', async () => {
  const request = jest.fn();
  await render(Call, {
    roomId: room.roomId,
    room,
    access,
    kind: 'video',
    permissions: { microphone: 'granted' },
    onRequestCall: request,
  });
  expect(button('call.prepare').props.disabled).toBe(true);
  act(() => button('call.prepare').props.onPress());
  expect(request).not.toHaveBeenCalled();
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Call
          roomId={room.roomId}
          room={room}
          access={access}
          kind="video"
          permissions={{ microphone: 'granted', camera: 'granted' }}
          onRequestCall={request}
        />
      </LanguageProvider>,
    ),
  );
  act(() => button('call.prepare').props.onPress());
  expect(request).toHaveBeenCalledWith('room-a', 'video');
  expect(text()).toContain(language.t('call.pending'));
});
test('location needs scoped reveal, granted permission and an explicit unchecked choice, and language changes preserve that choice', async () => {
  const share = jest.fn();
  const root = await render(Sharing, {
    roomId: room.roomId,
    room,
    access,
    kind: 'location',
    permissions: { location: 'granted' },
    onShareLocation: share,
  });
  expect(button('sharing.shareLocation').props.disabled).toBe(true);
  act(() => button('sharing.shareLocation').props.onPress());
  expect(share).not.toHaveBeenCalled();
  tapLabel('sharing.allowLocation');
  await act(async () => language.setLanguage('en'));
  act(() => button('sharing.shareLocation').props.onPress());
  expect(share).toHaveBeenCalledWith('room-a');
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Sharing
          roomId="other"
          room={{ ...room, roomId: 'other' }}
          access={{ ...access, roomId: 'other' }}
          kind="location"
          permissions={{ location: 'granted' }}
          onShareLocation={share}
        />
      </LanguageProvider>,
    ),
  );
  expect(button('sharing.shareLocation').props.disabled).toBe(true);
  expect(
    root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityRole === 'checkbox').props
      .accessibilityState.checked,
  ).toBe(false);
});

test('a new sharing route kind selects its requested view without carrying old location consent', async () => {
  await render(Sharing, { roomId: room.roomId, room, access, kind: 'image' });
  expect(button('sharing.choose')).toBeDefined();
  await act(async () =>
    tree.update(
      <LanguageProvider>
        <Probe />
        <Sharing
          roomId={room.roomId}
          room={room}
          access={access}
          kind="location"
          permissions={{ location: 'granted' }}
          onShareLocation={jest.fn()}
        />
      </LanguageProvider>,
    ),
  );
  expect(button('sharing.shareLocation').props.disabled).toBe(true);
  expect(button('sharing.choose')).toBeUndefined();
});

test('dedicated appeal keeps draft across language changes, submits once and shows only confirmed receipt', async () => {
  let finish;
  const submit = jest.fn(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  const refresh = jest.fn(async () => ({ accepted: true }));
  const root = await render(Appeals, {
    accountBanned: true,
    onRefresh: refresh,
    onSubmit: submit,
  });
  expect(refresh).toHaveBeenCalledTimes(1);
  act(() =>
    root
      .findByType(AppTextInput)
      .props.onChangeText('Please review this decision.'),
  );
  await act(async () => {
    await language.setLanguage('en');
  });
  expect(root.findByType(AppTextInput).props.value).toBe(
    'Please review this decision.',
  );
  act(() => {
    button('settings.appeal').props.onPress();
    button('settings.appeal').props.onPress();
  });
  expect(submit).toHaveBeenCalledTimes(1);
  expect(text()).not.toContain(language.t('enforcement.appeal.Pending'));
  await act(async () => {
    finish({ accepted: true, accountAppealStatus: 'Pending' });
  });
  expect(text()).toContain(language.t('enforcement.appeal.Pending'));
  expect(root.findAllByType(AppTextInput)).toHaveLength(0);
});

test('failed appeal retains draft, rejected refresh is handled, and late result is harmless after leaving', async () => {
  const root = await render(Appeals, {
    enforcement: { loaded: true, confirmedCount: 1 },
    onSubmit: async () => ({ accepted: false }),
    onRefresh: async () => {
      throw Error('offline');
    },
  });
  expect(text()).toContain(language.t('appeals.error'));
  act(() => root.findByType(AppTextInput).props.onChangeText('Review request'));
  await act(async () => {
    await button('settings.appeal').props.onPress();
  });
  expect(root.findByType(AppTextInput).props.value).toBe('Review request');
  expect(text()).not.toContain(language.t('appeals.received'));
  await act(async () => {
    await button('enforcement.refresh').props.onPress();
  });
  expect(text()).toContain(language.t('appeals.error'));
});

test.each(['Pending', 'Approved', 'Denied'])(
  'existing %s appeal is read-only and cannot duplicate a submission',
  async status => {
    const submit = jest.fn();
    const root = await render(Appeals, {
      accountBanned: true,
      status,
      onSubmit: submit,
    });
    expect(root.findAllByType(AppTextInput)).toHaveLength(0);
    expect(button('settings.appeal')).toBeUndefined();
    expect(text()).toContain(language.t('enforcement.appeal.' + status));
    expect(submit).not.toHaveBeenCalled();
  },
);

test.each(['warning', 'review', 'restricted'])(
  'compact %s safety notice is accessible and opens details',
  async state => {
    const details = jest.fn();
    const root = await render(SafetyNotice, { state, onDetails: details });
    expect(text()).toContain(language.t('safetyNotice.' + state));
    const target = root
      .findAllByType('Pressable')
      .find(x => x.props.accessibilityRole === 'button');
    expect(target.props.accessibilityLabel).toContain(
      language.t('moderation.details'),
    );
    act(() => target.props.onPress());
    expect(details).toHaveBeenCalledTimes(1);
  },
);

test('live incoming video call requires an explicit bilingual answer and never presents a connected state', async () => {
  const accept = jest.fn(), reject = jest.fn();
  const root = await render(LiveCall, { state: { kind: 'video', phase: 'incoming' }, controls: { accept, reject }, Video: 'RTCView' });
  const answer = () => root.findAllByType('Pressable').find(node => node.props.accessibilityLabel === language.t('liveCall.accept'));
  expect(answer()).toBeDefined();
  expect(root.findByProps({ testID: 'live-call-video-status' }).props.style.alignSelf).toBe('center');
  expect(text()).toContain(language.t('liveCall.phase.incoming'));
  expect(text()).not.toContain(language.t('liveCall.phase.connected'));
  expect(tree.root.findAllByType('RTCView')).toHaveLength(0);
  expect(accept).not.toHaveBeenCalled();
  await act(async () => language.setLanguage('en'));
  expect(text()).toContain('Incoming call');
  act(() => answer().props.onPress());
  expect(accept).toHaveBeenCalledTimes(1);
  expect(reject).not.toHaveBeenCalled();
});

test('live video holds its placeholder until the native view reports frames', async () => {
  const localStream = { toURL: () => 'local-registered' };
  const remoteStream = { toURL: () => 'peer-registered' };
  const root = await render(LiveCall, {
    state: { kind: 'video', phase: 'connected', localStream, remoteStream, cameraEnabled: true },
    controls: {},
    Video: 'RTCView',
  });
  expect(text()).toContain(language.t('liveCall.waitingVideo'));
  const remote = root.findAllByType('RTCView').find(view => view.props.streamURL === 'peer-registered');
  act(() => remote.props.onDimensionsChange({ nativeEvent: { width: 640, height: 480 } }));
  expect(text()).not.toContain(language.t('liveCall.waitingVideo'));
  expect(root.findAllByType('RTCView')).toHaveLength(2);
});

test('video retains registered streams and all control glyphs across camera-facing updates', async () => {
  const stream = url => ({ toURL: () => url });
  const state = {
    kind: 'video', phase: 'connected', connectedAt: Date.now(), localStream: stream('local'),
    remoteStream: stream('peer'), cameraEnabled: true,
  };
  const switchCamera = jest.fn();
  const controls = { switchCamera, toggleCamera: jest.fn(), toggleMute: jest.fn() };
  const root = await render(LiveCall, { state, controls, Video: 'RTCView' });
  for (const facing of ['environment', 'user', 'environment']) {
    const action = root.findAllByType('Pressable').find(node =>
      node.props.accessibilityLabel === language.t('liveCall.switchCamera'));
    act(() => action.props.onPress());
    await act(async () => tree.update(
      <LanguageProvider><Probe /><LiveCall state={{ ...state, facing }} controls={controls} Video="RTCView" /></LanguageProvider>,
    ));
    const views = root.findAllByType('RTCView');
    expect(views.find(node => node.props.streamURL === 'peer').props.zOrder).toBe(0);
    expect(views.find(node => node.props.streamURL === 'local').props.mirror).toBe(facing === 'user');
    for (const name of ['mic', 'camera', 'switchCamera', 'end']) {
      expect(root.findAllByProps({ testID: `call-glyph-${name}` }).length).toBeGreaterThan(0);
    }
  }
  expect(switchCamera).toHaveBeenCalledTimes(3);
  const header = root.findByProps({ testID: 'live-call-video-status' });
  expect(header.props.style.backgroundColor).toBeUndefined();
  const duration = header.findByType('Text');
  expect(duration.props.children).toMatch(/^\d{2}:\d{2}$/);
  const durationStyle = Object.assign({}, ...duration.props.style);
  expect(durationStyle).toMatchObject({ color: '#6B46C1', fontSize: 20, fontWeight: '600', textAlign: 'center' });
  expect(durationStyle.textShadowColor).toBeUndefined();
  expect(durationStyle.textShadowRadius).toBeUndefined();
});

test('voice rings stay visible in reduced motion and the three controls invoke their real handlers', async () => {
  const toggleMute = jest.fn();
  const toggleSpeaker = jest.fn();
  const hangUp = jest.fn();
  mockAnimationStops.length = 0;
  const root = await render(LiveCall, {
    state: {
      kind: 'voice', phase: 'connected', speakerAvailable: true,
      localStream: { toURL: () => 'local-registered' },
    },
    controls: { toggleMute, toggleSpeaker },
    onBack: hangUp,
    reducedMotion: true,
  });
  expect(root.findAllByType('AnimatedView').filter(node => node.props.testID?.startsWith('voice-call-ring-'))).toHaveLength(3);
  expect(mockAnimationStops).toHaveLength(0);
  expect(text()).not.toContain('EZone');
  const keys = ['liveCall.speakerOn', 'liveCall.hangUp', 'liveCall.mute'];
  const controls = root.findAllByType('Pressable').filter(node =>
    keys.some(key => node.props.accessibilityLabel === language.t(key)));
  expect(controls.map(node => node.props.accessibilityLabel)).toEqual(keys.map(key => language.t(key)));
  act(() => controls.forEach(node => node.props.onPress()));
  for (const handler of [toggleSpeaker, hangUp, toggleMute]) {
    expect(handler).toHaveBeenCalledTimes(1);
  }
});

test.each(['ended', 'unavailable', 'timeout'])('video end %s uses the solid inset surface and removes RTC views', async reason => {
  const close = jest.fn();
  const stream = { toURL: () => 'released' };
  const root = await render(LiveCall, {
    state: { kind: 'video', phase: 'ended', reason, localStream: stream, remoteStream: stream },
    controls: {}, Video: 'RTCView', onBack: close,
  });
  expect(root.findByType(ScreenContainer).props.insetBackgroundColor).toBe(colors.surface);
  expect(root.findAllByType('RTCView')).toHaveLength(0);
  expect(root.findAllByProps({ testID: 'live-call-video-status' })).toHaveLength(0);
  act(() => button('liveCall.close').props.onPress());
  expect(close).toHaveBeenCalledTimes(1);
});

test('voice call connection-lost state shows recovery actions without inactive media controls', async () => {
  const back = jest.fn();
  const returnToChat = jest.fn();
  const retry = jest.fn();
  const root = await render(LiveCall, {
    state: { kind: 'voice', phase: 'ended', reason: 'disconnected' },
    controls: { toggleMute: jest.fn(), toggleSpeaker: jest.fn() },
    partnerName: 'Authorized Fixture',
    avatar: 'Anonymous Panda',
    onBack: back,
    onReturnToChat: returnToChat,
    onRetry: retry,
    reducedMotion: true,
  });
  expect(text()).toContain(language.t('liveCall.reason.disconnected'));
  expect(text()).toContain(language.t('liveCall.lostHelp'));
  const mediaLabels = ['liveCall.mute', 'liveCall.unmute', 'liveCall.speakerOn', 'liveCall.speakerAuto'].map(k => language.t(k));
  expect(
    root.findAllByType('Pressable').filter(node => mediaLabels.includes(node.props.accessibilityLabel)),
  ).toHaveLength(0);
  act(() => button('liveCall.retry').props.onPress());
  act(() => button('liveCall.returnToChat').props.onPress());
  expect(retry).toHaveBeenCalledTimes(1);
  expect(returnToChat).toHaveBeenCalledTimes(1);
  expect(back).not.toHaveBeenCalled();
});

test('waiting-room-inspired reveal renders ambient rings, seal badges only for consented sides, and clears partner seal on anonymous state', async () => {
  const root = await render(Reveal, {
    roomId: room.roomId,
    room,
    access: { ...registeredAccess, revealStatus: 'ownConsentRecorded', pending: true },
    onCancel: jest.fn(),
    reducedMotion: true,
  });
  expect(
    root.findAllByType('AnimatedView').filter(node => node.props.testID?.startsWith('reveal-ambient-ring-')),
  ).toHaveLength(3);
  expect(root.findAllByProps({ testID: 'own-reveal-seal' })).toHaveLength(1);
  expect(root.findAllByProps({ testID: 'partner-reveal-seal' })).toHaveLength(0);
  expect(button('reveal.cancelPending')).toBeDefined();
});

test('Reveal submits exactly the checked fields and shows only authorized values with the same resting border', async () => {
  const consent = jest.fn();
  const details = {
    ...registeredAccess,
    policyVersion: 'registered-profile-visual-v5',
    ownProfile: { displayName: 'My registered name', majorCode: 'CIT', cohort: 'K23', birthYear: 2001, profilePhoto: 'data:image/jpeg;base64,/9j/' },
  };
  const props = { room, roomId: room.roomId, onConsent: consent, reducedMotion: true };
  const root = await render(Reveal, { ...props, access: details });
  const card = () => root.findByProps({ testID: 'reveal-own-card' });
  const restingStyle = () => Object.assign({}, ...card().props.style);
  const borderBefore = restingStyle();
  act(() => button('reveal.reviewDetails').props.onPress());
  const checks = root.findAllByType('Pressable').filter(node => node.props.accessibilityRole === 'checkbox');
  expect(checks).toHaveLength(4); // Three profile details plus the required acknowledgement.
  expect(checks.map(node => node.props.accessibilityLabel).join(' ')).not.toContain('profile photo');
  expect(checks[0].props.accessibilityState.checked).toBe(false);
  act(() => checks.forEach(check => check.props.onPress()));
  act(() => button('reveal.confirm').props.onPress());
  expect(consent).toHaveBeenCalledWith(room.roomId, expect.objectContaining({
    fields: ['displayName', 'majorCode', 'cohort', 'birthYear'],
  }));
  await act(async () => tree.update(
    <LanguageProvider><Probe /><Reveal {...props} access={{
      ...details, revealStatus: 'confirmed', disclosedFields: ['displayName', 'majorCode'],
      identity: { displayName: 'Partner name', majorCode: 'BBS', birthYear: 1999, email: 'private@example.invalid' },
    }} /></LanguageProvider>,
  ));
  expect(restingStyle()).toMatchObject({
    borderColor: borderBefore.borderColor, borderWidth: borderBefore.borderWidth,
    borderRadius: borderBefore.borderRadius, shadowColor: borderBefore.shadowColor,
  });
  expect(text()).toEqual(expect.arrayContaining(['CIT', 2001, 'BBS']));
  expect(text()).not.toEqual(expect.arrayContaining([1999]));
  expect(JSON.stringify(text())).not.toContain('private@example.invalid');
});

test('v5 Reveal shows both current profile avatars only after mutual disclosure authorizes them', async () => {
  const photo = 'data:image/jpeg;base64,/9j/';
  const base = {
    ...registeredAccess, revealStatus: 'confirmed', policyVersion: 'registered-profile-visual-v5',
    ownProfile: { displayName: 'My registered name', profilePhoto: photo },
    identity: { displayName: 'Partner name', cohort: 'K25', birthYear: 2001, profilePhoto: photo },
  };
  const props = { room, roomId: room.roomId, reducedMotion: true };
  const root = await render(Reveal, { ...props, access: {
    ...base, revealStatus: 'eligible', ownProfile: undefined, identity: undefined,
    disclosedFields: ['displayName'],
  } });
  expect(text()).not.toContain('K25');
  expect(root.findAllByType('Image')).toHaveLength(0);
  await act(async () => tree.update(
    <LanguageProvider><Probe /><Reveal {...props} access={{
      ...base, disclosedFields: ['displayName', 'cohort', 'profilePhoto'],
    }} /></LanguageProvider>,
  ));
  expect(text()).toContain('K25');
  expect(text()).not.toContain(2001);
  expect(root.findAllByType('Image').map(node => node.props.source.uri)).toEqual([photo, photo]);
});
