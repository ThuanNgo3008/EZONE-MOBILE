/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import AdditionalScreenReview from '../AdditionalScreenReview';
import { ROUTES } from '../../app/navigation/routes';
jest.mock('react-native', () => ({
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: v => v },
}));
jest.mock('../../shared/ui', () => ({ AppText: 'Text' }));
jest.mock('../../shared/i18n', () => ({
  useTranslation: () => ({ t: key => key }),
}));
jest.mock('../productScreenCatalog', () => ({
  PRODUCT_SCREENS: Object.fromEntries(
    Object.values(require('../../app/navigation/routes').ROUTES).map(route => [
      route,
      'ProductFixture',
    ]),
  ),
}));
let tree;
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => act(() => tree?.unmount()));
function mount(route) {
  act(() => {
    tree = Renderer.create(
      <AdditionalScreenReview route={route} onBack={() => {}} />,
    );
  });
}
function tap(label) {
  act(() =>
    tree.root
      .findAllByType('Pressable')
      .find(n => n.props.accessibilityLabel === label)
      .props.onPress(),
  );
}
const product = () => tree.root.findByType('ProductFixture');
test('authorization is absent by default; consent intent cannot create mutual authorization', () => {
  mount(ROUTES.AFFINITY_IDENTITY_REVEAL);
  expect(product().props.access).toBeUndefined();
  tap('Final fixture: eligible');
  expect(product().props.access.revealStatus).toBe('eligible');
  act(() => product().props.onConsent('preview-room-a', {}));
  expect(product().props.access.revealStatus).toBe('eligible');
  expect(JSON.stringify(tree.toJSON())).toContain('intent only');
});
test('calls and permissions require explicit external fixture selection; intents never grant permission', () => {
  mount(ROUTES.VOICE_VIDEO_CALL);
  expect(product().props.permissions.microphone).toBe('unknown');
  tap('Final fixture: authorized');
  act(() => product().props.onReviewPermissions('preview-room-a', 'voice'));
  expect(product().props.permissions.microphone).toBe('unknown');
  tap('Call fixture: video');
  expect(product().props.kind).toBe('video');
  tap('Synthetic permissions: unknown');
  expect(product().props.permissions.camera).toBe('granted');
  act(() => product().props.onRequestCall('preview-room-a', 'video'));
  expect(product().props.callState).toBeUndefined();
});
test('loading and error fixtures do not authorize identity and room switching preserves scoped ownership', () => {
  mount(ROUTES.REVEALED_CHAT);
  tap('Final fixture: loading');
  expect(product().props.access.revealStatus).toBe('unavailable');
  tap('Final fixture: error');
  expect(product().props.access.revealStatus).toBe('unavailable');
  tap('Final fixture: authorized');
  tap('Final room: preview-room-b');
  expect(product().props.room.myRole).toBe('User2');
  expect(product().props.access.roomId).toBe('preview-room-b');
  expect(
    product().props.messages.every(m =>
      m.messageId.startsWith('preview-room-b'),
    ),
  ).toBe(true);
});
test('Unmatch and Report callbacks cannot alter the selected room', () => {
  mount(ROUTES.UNMATCH_CONFIRMATION);
  act(() => product().props.onConfirm('preview-room-a'));
  expect(product().props.room.status).toBe('Active');
  act(() => tree.update(<AdditionalScreenReview route={ROUTES.REPORT_USER} />));
  act(() => product().props.onSubmit('preview-room-a', {}));
  expect(product().props.room.status).toBe('Active');
  expect(product().props.evidence.roomId).toBe(product().props.roomId);
});
