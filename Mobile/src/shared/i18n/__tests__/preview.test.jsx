/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import SharedUIReview from '../../../dev/SharedUIReview';
jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  Circle: 'Circle',
  Path: 'Path',
}));
jest.mock('../../../shared/artwork', () => ({
  AnimalArtwork: 'AnimalArtwork',
}));
jest.mock(
  '../../../features/matching/components/MatchingScene',
  () => 'MatchingScene',
);
jest.mock('../../../features/matching/components/ConnectionArtwork', () => ({
  BackChevron: 'BackChevron',
  MatchingMark: 'MatchingMark',
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => 'vi'),
  setItem: jest.fn(async () => {}),
}));
jest.mock('react-native', () => ({
  I18nManager: { getConstants: () => ({ localeIdentifier: 'vi_VN' }) },
  Keyboard: { dismiss: jest.fn() },
  StatusBar: 'StatusBar',
  View: 'View',
  ScrollView: 'ScrollView',
  Pressable: 'Pressable',
  StyleSheet: { create: value => value },
  useWindowDimensions: () => ({ width: 360, fontScale: 2 }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: 'SafeAreaProvider',
  SafeAreaView: 'SafeAreaView',
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));
jest.mock('../../ui', () => ({
  AppText: 'AppText',
  AppButton: 'AppButton',
  AppTextInput: 'AppTextInput',
  AppCard: 'AppCard',
  ScreenContainer: 'ScreenContainer',
}));
let tree;
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.__DEV__ = true;
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
});
const button = title =>
  tree.root.findAllByType('AppButton').find(node => node.props.title === title);

test('preview switches interface language while preserving edited text and button count', async () => {
  await act(async () => {
    tree = Renderer.create(<SharedUIReview />);
  });
  act(() => {
    tree.root
      .findAllByType('AppTextInput')[0]
      .props.onChangeText('Nguyễn Minh');
    button('Hành động chính').props.onPress();
  });
  await act(async () => {
    button('English').props.onPress();
  });
  expect(button('Primary action')).toBeDefined();
  expect(button('English').props.accessibilityState.selected).toBe(true);
  expect(tree.root.findAllByType('AppTextInput')[0].props.value).toBe(
    'Nguyễn Minh',
  );
  expect(
    tree.root
      .findAllByType('AppText')
      .some(node => node.props.children === 'Enabled button presses: 1'),
  ).toBe(true);
  await act(async () => {
    button('Tiếng Việt').props.onPress();
  });
  expect(button('Hành động chính')).toBeDefined();
  expect(tree.root.findAllByType('AppTextInput')[0].props.value).toBe(
    'Nguyễn Minh',
  );
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
    '@ezone/preferences/language/v1',
    'vi',
  );
});
test('translated labels remain untruncated and the preview keeps scrolling available', async () => {
  await act(async () => {
    tree = Renderer.create(<SharedUIReview />);
  });
  expect(tree.root.findByType('ScreenContainer').props.scroll).toBe(true);
  expect(
    button('Tiếp tục cuộc trò chuyện với sự tôn trọng và đồng thuận'),
  ).toBeDefined();
  for (const label of tree.root.findAllByType('AppText'))
    expect(label.props.numberOfLines).toBeUndefined();
});
