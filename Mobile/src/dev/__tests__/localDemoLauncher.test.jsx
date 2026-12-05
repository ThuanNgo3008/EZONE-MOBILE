/* eslint-env jest */
// Offline launcher contracts inject the native boundary; no Android APIs execute in Node.
jest.mock('../../features/chat/data/nativeSharingIO',()=>({createNativeSharingIO:()=>null}));
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from '@babel/core';
import { rewriteLocalDemoRequest } from '../localDemoLauncher.cjs';
import { createDemoCredentials } from '../demoCredentials';
import { createFirebaseSessionAdapter } from '../../app/session/sessionAdapter';
import { SESSION_STATES as S } from '../../app/navigation/sessionContract';
import * as matchingOwner from '../../features/matching/data/sessionMatchingIntegration';
import { createLocalAndroidPorts } from '../localAndroidPorts';

test('explicit local Metro config redirects only Android development entry requests', () => {
  expect(rewriteLocalDemoRequest('/index.bundle?platform=android&dev=true')).toBe('/index.local-demo.bundle?platform=android&dev=true');
});
test.each([
  '/index.bundle?platform=android&dev=false',
  '/index.bundle?platform=android',
  '/index.bundle?platform=ios&dev=true',
  '/index.bundle?platform=android&dev=1',
  '/status',
])('does not opt in unrelated or release request %s', request => {
  expect(rewriteLocalDemoRequest(request)).toBe(request);
});
test.each([false, true])('actual alternate entry enforces development=%s before demo import', development => {
  const entry = path.resolve(__dirname, '../../../index.local-demo.js');
  const requested = [];
  const normal = jest.fn(), local = jest.fn();
  let root;
  vm.runInNewContext(transformSync(fs.readFileSync(entry, 'utf8'), { filename: entry }).code, {
    __DEV__: development,
    require(id) {
      requested.push(id);
      if (id === 'react-native-url-polyfill/auto') return {};
      if (id === 'react') return require('react');
      if (id === 'react/jsx-runtime' || id.startsWith('@babel/runtime/')) return require(id);
      if (id === 'react-native') return { AppRegistry: { registerComponent: (_, factory) => { root = factory(); } } };
      if (id === './app.json') return { name: 'Mobile_Frontend' };
      if (id === './App') return { __esModule: true, default: normal };
      if (id === './src/dev/LocalAndroidIntegration') return { default: local };
      throw new Error(`Unexpected entry import: ${id}`);
    },
  });
  const element = root();
  expect(element.type).toBe(development ? local : normal);
  expect(requested.includes('./src/dev/LocalAndroidIntegration')).toBe(development);
  if (development) expect(element.props.enabled).toBe(true);
});
test('normal entry and Metro configuration remain outside local demo', () => {
  for (const file of ['index.js', 'metro.config.js']) {
    expect(fs.readFileSync(path.resolve(__dirname, '../../..', file), 'utf8')).not.toMatch(/local-demo|LocalAndroidIntegration/);
  }
});
test('new process storage is empty; disposal clears tokens and rejects late saves', async () => {
  const first = createDemoCredentials();
  await first.saveToken('transient-test-refresh');
  expect(await first.readToken()).toBe('transient-test-refresh');
  expect(await createDemoCredentials().readToken()).toBeNull();
  first.dispose();
  expect(await first.readToken()).toBeNull();
  await expect(first.saveToken('late')).rejects.toThrow();
});
test('real session adapter logout clears demo credentials and a new owner restores signed out', async () => {
  const storage = createDemoCredentials();
  const response = body => ({ status: 200, text: async () => JSON.stringify(body) });
  const network = jest.fn()
    .mockResolvedValueOnce(response({ localId: 'demo', idToken: 'test-id', refreshToken: 'test-refresh', expiresIn: '3600' }))
    .mockResolvedValueOnce(response({ success: true, userId: 'demo', email: 'demo@example.invalid' }));
  const options = { apiKey: 'fake-api-key', baseUrl: 'http://127.0.0.1:5044/api', fetchImpl: network, storage };
  const adapter = createFirebaseSessionAdapter(options);
  try {
    expect((await adapter.signIn({ email: 'demo@example.invalid', password: 'fixture' })).status).toBe(S.AUTHENTICATED);
    expect((await adapter.signOut()).cleanupComplete).toBe(true);
    expect(await storage.readToken()).toBeNull();
    const next = createFirebaseSessionAdapter({ ...options, storage: createDemoCredentials() });
    try {
      expect((await next.restoreSession()).status).toBe(S.SIGNED_OUT);
      expect(network).toHaveBeenCalledTimes(2);
    } finally { next.dispose(); }
  } finally { adapter.dispose(); storage.dispose(); }
});
test('actual local owner clears credentials even when integration disposal fails', async () => {
  const previous = global.__DEV__;
  global.__DEV__ = true;
  let storage;
  const factory = jest.spyOn(matchingOwner, 'createSessionMatchingIntegration').mockImplementation(options => {
    storage = options.chatOptions.sessionOptions.storage;
    return { dispose: async () => { throw new Error('fixture cleanup failure'); } };
  });
  try {
    const ports = createLocalAndroidPorts();
    await storage.saveToken('transient-test-refresh');
    await expect(ports.integration.dispose()).rejects.toThrow('fixture cleanup failure');
    expect(await storage.readToken()).toBeNull();
    await expect(storage.saveToken('late')).rejects.toThrow();
  } finally { factory.mockRestore(); global.__DEV__ = previous; }
});
