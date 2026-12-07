/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from '@babel/core';
import {
  navigationQASession,
  navigationQABindings,
  QA_LAYOUTS,
} from '../navigationQAFixtures';
import { ROUTES } from '../../app/navigation/routes';
import { SESSION_STATES as S } from '../../app/navigation/sessionContract';
import { scopedBinding, canOpen } from '../../app/navigation/integration';

const previousDev = global.__DEV__;
beforeEach(() => {
  global.__DEV__ = true;
});
afterAll(() => {
  global.__DEV__ = previousDev;
});
function entry(development, qa, preview = true) {
  const file = path.resolve(__dirname, '../../../App.jsx');
  const original = fs.readFileSync(file, 'utf8');
  const source = original
    .replace(
      /const ENABLE_NAVIGATION_QA = (?:true|false);/,
      'const ENABLE_NAVIGATION_QA = ' + qa + ';',
    )
    .replace(
      /const ENABLE_SHARED_UI_PREVIEW = (?:true|false);/,
      'const ENABLE_SHARED_UI_PREVIEW = ' + preview + ';',
    );
  const requested = [],
    exports = {},
    components = { qa: () => null, preview: () => null, legacy: () => null };
  vm.runInNewContext(transformSync(source, { filename: file }).code, {
    __DEV__: development,
    exports,
    require: id => {
      requested.push(id);
      if (
        id === 'react' ||
        id === 'react/jsx-runtime' ||
        id.startsWith('@babel/runtime/')
      )
        return require(id);
      if (id === 'react-native-screens') return { enableScreens: jest.fn() };
      if (id === './src/dev/NavigationQA') return { default: components.qa };
      if (id === './src/dev/SharedUIReview')
        return { default: components.preview };
      if (id === './src/navigation/AppNavigator')
        return { default: components.legacy };
      if (id === './src/app/OfficialApp')
        return { default: components.legacy };
      throw new Error('Unexpected entry import: ' + id);
    },
  });
  return { type: exports.default().type, requested, components };
}
test.each([true, false])(
  'release ignores QA opt-in=%s and never imports developer roots',
  qa => {
    const out = entry(false, qa);
    expect(out.type).toBe(out.components.legacy);
    expect(out.requested).not.toContain('./src/dev/NavigationQA');
    expect(out.requested).not.toContain('./src/dev/SharedUIReview');
  },
);
test('explicit dev opt-in selects only the isolated QA root', () => {
  const out = entry(true, true);
  expect(out.type).toBe(out.components.qa);
  expect(out.requested).not.toContain('./src/navigation/AppNavigator');
  expect(out.requested).not.toContain('./src/dev/SharedUIReview');
});
test('the checked-in preference leaves the existing preview as default', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../../../App.jsx'),
    'utf8',
  );
  expect(source).toMatch(/const ENABLE_NAVIGATION_QA = false;/);
  const out = entry(true, false);
  expect(out.type).toBe(out.components.preview);
});
test('dev with both preferences off still selects legacy startup', () => {
  const out = entry(true, false, false);
  expect(out.type).toBe(out.components.legacy);
});
test.each(Object.keys(QA_LAYOUTS))(
  'release fixture %s cannot supply app authorization or bindings',
  layout => {
    global.__DEV__ = false;
    expect(navigationQASession(layout)).toEqual({
      status: S.BOOTSTRAPPING,
      accountKey: null,
    });
    expect(
      navigationQABindings({})({ route: { name: ROUTES.HOME } }),
    ).toBeNull();
  },
);
test('fixture snapshots have no credentials or real account identifier and reject arbitrary layouts', () => {
  expect(navigationQASession('app', 4)).toEqual({
    status: S.AUTHENTICATED,
    accountKey: 'offline-qa-layout-4',
  });
  expect(navigationQASession('real-user')).toEqual({
    status: S.BOOTSTRAPPING,
    accountKey: null,
  });
});
test('duplicate animals keep independent stable room routes including Closed history', () => {
  const navigate = jest.fn();
  const get = navigationQABindings({
    t: key => key,
    navigate,
    record: jest.fn(),
  });
  const list = get({ route: { name: ROUTES.CHAT_ROOM_LIST } });
  for (const id of ['preview-room-b', 'preview-room-d', 'preview-room-c'])
    list.onOpenRoom(id);
  expect(navigate.mock.calls).toEqual([
    [ROUTES.ANONYMOUS_CHAT, { roomId: 'preview-room-b' }],
    [ROUTES.ANONYMOUS_CHAT, { roomId: 'preview-room-d' }],
    [ROUTES.CHAT_HISTORY, { roomId: 'preview-room-c' }],
  ]);
});
test('form and Ready callbacks do not fabricate success or record secrets', () => {
  const record = jest.fn(),
    get = navigationQABindings({ t: k => k, record, navigate: jest.fn() });
  get({ route: { name: ROUTES.LOGIN } }).onSubmit({
    password: 'private-fixture',
  });
  const route = {
    name: ROUTES.READY_CONFIRMATION,
    params: { reservationId: 'qa-reservation-1' },
  };
  const ready = get({ route });
  expect(scopedBinding(route, ready)).toBe(ready);
  expect(
    get({ route: { ...route, params: { reservationId: 'unknown' } } }),
  ).toBeNull();
  ready.onReady();
  expect(ready.state).toBe('ready');
  expect(JSON.stringify(record.mock.calls)).not.toContain('private-fixture');
  expect(
    get({
      route: {
        name: ROUTES.MATCH_SUCCESS,
        params: { roomId: 'preview-room-a' },
      },
    }),
  ).toBeNull();
});
test('mutating operations and future reveal authorization are absent from QA room fixtures', () => {
  const get = navigationQABindings({
    t: k => k,
    record: jest.fn(),
    navigate: jest.fn(),
  });
  for (const name of [
    ROUTES.REPORT_USER,
    ROUTES.UNMATCH_CONFIRMATION,
    ROUTES.AFFINITY_IDENTITY_REVEAL,
  ]) {
    const props = get({
      route: { name, params: { roomId: 'preview-room-a' } },
    });
    expect(props.onSubmit).toBeUndefined();
    expect(props.onConfirm).toBeUndefined();
    expect(props.access).toBeUndefined();
  }
  for (const name of [
    ROUTES.REVEALED_CHAT,
    ROUTES.VOICE_VIDEO_CALL,
    ROUTES.MEDIA_LOCATION_SHARING,
  ])
    expect(get({ route: { name } })).toBeNull();
});
test('QA local import graph cannot reach Firebase, Keychain, legacy navigation or production session adapters', () => {
  const qaSource = fs.readFileSync(
    path.resolve(__dirname, '../NavigationQA.jsx'),
    'utf8',
  );
  expect(qaSource).toMatch(/if \(!__DEV__\) return null;/);
  expect(qaSource.match(/<NavigationContainer\b/g)).toHaveLength(1);
  const root = path.resolve(__dirname, '../..');
  const visited = new Set();
  function walk(file) {
    if (visited.has(file)) return;
    visited.add(file);
    const relative = path.relative(root, file).replace(/\\/g, '/');
    expect(relative).not.toMatch(/^services\/|^navigation\/|app\/session\//);
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(
      /(?:from\s+|require\()['"]([^'"]+)['"]/g,
    )) {
      const id = match[1];
      expect(id).not.toMatch(/firebase|keychain/i);
      if (!id.startsWith('.')) continue;
      const base = path.resolve(path.dirname(file), id);
      const target = ['', '.js', '.jsx', '/index.js', '/index.jsx']
        .map(suffix => base + suffix)
        .find(p => fs.existsSync(p) && fs.statSync(p).isFile());
      if (target) walk(target);
    }
  }
  walk(path.resolve(__dirname, '../NavigationQA.jsx'));
  expect(visited.size).toBeGreaterThan(30);
});

test('explicit revealed keyboard fixture is room-scoped, intent-only, and unavailable in release', () => {
  const record = jest.fn();
  const args = {
    t: key => key,
    record,
    navigate: jest.fn(),
    revealedLayout: true,
  };
  const route = {
    name: ROUTES.REVEALED_CHAT,
    params: { roomId: 'preview-room-a' },
  };
  const get = navigationQABindings(args);
  const binding = get({ route });
  expect(scopedBinding(route, binding)).toBe(binding);
  expect(
    canOpen(route.name, route.params, navigationQASession('app'), binding),
  ).toBe(true);
  expect(binding.access.identity).toEqual({ displayName: 'QA Partner' });
  expect(binding.onSend).toBeUndefined();
  expect(binding.onCall).toBeUndefined();
  binding.onSharing('preview-room-a', 'image');
  expect(record).toHaveBeenCalledWith(
    'Offline fixture intent only. No request or business result.',
  );
  expect(
    get({ route: { ...route, params: { roomId: 'preview-room-b' } } }),
  ).toBeNull();
  global.__DEV__ = false;
  expect(navigationQABindings(args)({ route })).toBeNull();
});
