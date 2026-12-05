/* eslint-env jest */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { transformSync } from '@babel/core';

// Evaluate the real entry-point branch without loading product services or native modules.
function mount({ development, enabled }) {
  const entry = path.resolve(__dirname, '../../../../App.jsx');
  const original = fs.readFileSync(entry, 'utf8');
  const declaration = /const ENABLE_SHARED_UI_PREVIEW = (true|false);/g;
  const matches = [...original.matchAll(declaration)];
  // Fail if mounting changes rather than silently reusing the current flag
  // for every test fixture. A debug preference is not a release boundary.
  expect(matches).toHaveLength(1);
  const configuredEnabled = matches[0][1] === 'true';
  const source =
    enabled === undefined
      ? original
      : original.replace(
          declaration,
          `const ENABLE_SHARED_UI_PREVIEW = ${enabled};`,
        );
  const transformed = transformSync(source, { filename: entry }).code;
  const navigator = jest.fn();
  const preview = jest.fn();
  const requested = [];
  const exports = {};
  const sandbox = {
    __DEV__: development,
    exports,
    require: id => {
      requested.push(id);
      if (id === 'react') return require('react');
      if (id === 'react/jsx-runtime') return require('react/jsx-runtime');
      if (id.startsWith('@babel/runtime/')) return require(id);
      if (id === 'react-native-screens') return { enableScreens: jest.fn() };
      if (id === './src/app/OfficialApp') return { default: navigator };
      if (id === './src/dev/SharedUIReview') return { default: preview };
      throw new Error(`Unexpected entry dependency: ${id}`);
    },
  };
  vm.runInNewContext(transformed, sandbox);
  return {
    element: exports.default(),
    navigator,
    preview,
    requested,
    configuredEnabled,
  };
}

test.each([
  [true, false],
  [true, true],
  [false, false],
  [false, true],
])(
  'real entry gate with development=%s and enabled=%s imports only the permitted root',
  (development, enabled) => {
    const result = mount({ development, enabled });
    const previewAllowed = development && enabled;
    expect(result.element.type).toBe(
      previewAllowed ? result.preview : result.navigator,
    );
    expect(result.requested).toContain(
      previewAllowed
        ? './src/dev/SharedUIReview'
        : './src/app/OfficialApp',
    );
    expect(result.requested).not.toContain(
      previewAllowed
        ? './src/app/OfficialApp'
        : './src/dev/SharedUIReview',
    );
  },
);

test.each([true, false])(
  'unchanged workspace entry respects its actual preference with development=%s',
  development => {
    const result = mount({ development });
    const previewAllowed = development && result.configuredEnabled;
    expect(result.element.type).toBe(
      previewAllowed ? result.preview : result.navigator,
    );
    expect(result.requested).not.toContain(
      previewAllowed
        ? './src/app/OfficialApp'
        : './src/dev/SharedUIReview',
    );
  },
);

