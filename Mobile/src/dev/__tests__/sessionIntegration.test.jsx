/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from '@babel/core';
import {
  createSessionIntegrationPorts,
  fixtureInput,
} from '../sessionIntegrationPorts';
import {
  VerifiedSessionProvider,
  useVerifiedSession,
} from '../../app/session/VerifiedSessionProvider';
import { createNativeFirebaseSessionAdapter } from '../../app/session/nativeSessionAdapter';
import { SESSION_STATES as S } from '../../app/navigation/sessionContract';
import { sessionTreeKey } from '../../app/navigation/integration';

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: () => ({ remove() {} }),
  },
}));
jest.mock('../../app/session/nativeSessionAdapter', () => ({
  createNativeFirebaseSessionAdapter: jest.fn(() => {
    throw new Error('Native I/O forbidden');
  }),
}));
let tree, current, ports;
const previousDev = global.__DEV__;
function Probe() {
  current = useVerifiedSession();
  return null;
}
beforeEach(async () => {
  global.__DEV__ = true;
  ports = createSessionIntegrationPorts();
  await act(async () => {
    tree = Renderer.create(
      <VerifiedSessionProvider createAdapter={ports.createAdapter}>
        <Probe />
      </VerifiedSessionProvider>,
    );
  });
});
afterEach(async () => {
  await act(async () => tree.unmount());
  expect(createNativeFirebaseSessionAdapter).not.toHaveBeenCalled();
  global.__DEV__ = previousDev;
});
async function signIn(id = 'a') {
  await act(async () => {
    await current.actions.signIn(fixtureInput(id));
  });
}
test('initial restoration is signed out and cannot manufacture an account', () => {
  expect(current.hasRestored).toBe(true);
  expect(current.session.status).toBe(S.SIGNED_OUT);
  expect(current.session.accountKey).toBeNull();
});
test('actual provider publishes adapter-validated eligibility without exposing credentials', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn(() => {
    throw new Error('External I/O forbidden');
  });
  try {
    await signIn();
    expect(current.session.status).toBe(S.AUTHENTICATED);
    expect(JSON.stringify(current)).not.toMatch(
      /offline-id|offline-refresh|password|example.invalid/,
    );
    expect(global.fetch).not.toHaveBeenCalled();
  } finally {
    global.fetch = originalFetch;
  }
});
test('generic 403 denies access without guessing verification', async () => {
  ports.setScenario('denied');
  await signIn();
  expect(current.session.status).toBe(S.ACCOUNT_INELIGIBLE);
  expect(current.session.status).not.toBe(S.VERIFICATION_REQUIRED);
});
test('temporary backend failure hides protected navigation and recovery revalidates retained credentials', async () => {
  await signIn();
  ports.setScenario('unavailable');
  await act(async () => {
    await current.actions.refreshSession();
  });
  expect(current.session.status).toBe(S.RESTORE_UNAVAILABLE);
  ports.setScenario('eligible');
  await act(async () => {
    await current.actions.refreshSession();
  });
  expect(current.session.status).toBe(S.AUTHENTICATED);
});
test('account switching and logout change the account-scoped navigation key', async () => {
  await signIn();
  const a = sessionTreeKey(current.session);
  await signIn('b');
  expect(current.session.status).toBe(S.AUTHENTICATED);
  expect(sessionTreeKey(current.session)).not.toBe(a);
  await act(async () => {
    await current.actions.signOut();
  });
  expect(current.session.status).toBe(S.SIGNED_OUT);
  expect(current.session.accountKey).toBeNull();
  expect(ports.getInvalidationCount()).toBeGreaterThan(0);
});
test('only a registration receipt opens restricted verification; unavailable lookup stays restricted', async () => {
  ports.setScenario('verification');
  await act(async () => {
    await current.actions.register(fixtureInput('a'));
    await current.actions.signIn(fixtureInput('a'), {
      registrationVerification: true,
    });
  });
  expect(current.session.status).toBe(S.VERIFICATION_REQUIRED);
  await act(async () => {
    await current.actions.refreshVerificationStatus();
  });
  expect(current.session.status).toBe(S.VERIFICATION_REQUIRED);
  expect(current.reason).toBe('verification_status_unavailable');
});
test('credential deletion failure is visible and cannot leave protected access', async () => {
  await signIn();
  ports.setScenario('storageFailure');
  await act(async () => {
    await current.actions.signOut();
  });
  expect(current.session.status).not.toBe(S.AUTHENTICATED);
  expect(current.cleanupRequired).toBe(true);
});
test('new process-equivalent ports cannot restore an authenticated fixture', async () => {
  await signIn();
  const next = createSessionIntegrationPorts().createAdapter();
  try {
    await next.restoreSession();
    expect(next.getSnapshot().status).toBe(S.SIGNED_OUT);
  } finally {
    next.dispose();
  }
});
test('release rejects the development I/O factory', () => {
  global.__DEV__ = false;
  expect(createSessionIntegrationPorts).toThrow(
    'Development integration unavailable',
  );
});
test.each([true, false])(
  'release ignores integration opt-in=%s and never imports its module',
  enabled => {
    const file = path.resolve(__dirname, '../../../App.jsx');
    const source = fs
      .readFileSync(file, 'utf8')
      .replace(
        /const ENABLE_SESSION_INTEGRATION_QA = (?:true|false);/,
        `const ENABLE_SESSION_INTEGRATION_QA = ${enabled};`,
      );
    const exports = {},
      requested = [],
      legacy = () => null;
    vm.runInNewContext(transformSync(source, { filename: file }).code, {
      __DEV__: false,
      exports,
      require: id => {
        requested.push(id);
        if (
          id === 'react' ||
          id === 'react/jsx-runtime' ||
          id.startsWith('@babel/runtime/')
        )
          return require(id);
        if (id === 'react-native-screens') return { enableScreens() {} };
        if (id === './src/navigation/AppNavigator' || id === './src/app/OfficialApp') return { default: legacy };
        throw new Error('Forbidden release import: ' + id);
      },
    });
    expect(exports.default().type).toBe(legacy);
    expect(requested).not.toContain('./src/dev/SessionIntegrationQA');
  },
);
test('development root has one container, explicit injected provider and trusted session wiring', () => {
  const source = fs.readFileSync(
    path.resolve(__dirname, '../SessionIntegrationQA.jsx'),
    'utf8',
  );
  expect(source.match(/<NavigationContainer>/g)).toHaveLength(1);
  expect(source).toContain('createAdapter={ports.current.createAdapter}');
  expect(source).toContain('session={session}');
  expect(source).toContain('if (!__DEV__) return null;');
  expect(source).not.toMatch(
    /createNativeFirebaseSessionAdapter|firebaseStorage|constants\/config/,
  );
});
