/* eslint-env jest */
import React from 'react';
import Renderer, { act } from 'react-test-renderer';
import fs from 'node:fs';
import path from 'node:path';
import { AnimalArtwork, FoxArtwork, PandaArtwork } from '../../shared/artwork';
import ArtworkReview from '../ArtworkReview';

jest.mock('react-native-svg', () => ({
  __esModule: true,
  default: 'Svg',
  SvgXml: 'SvgXml',
  Path: 'Path',
  G: 'G',
  Circle: 'Circle',
  Ellipse: 'Ellipse',
}));
jest.mock('react-native', () => ({
  Text: 'Text',
  View: 'View',
  Pressable: 'Pressable',
  ScrollView: 'ScrollView',
  StyleSheet: { create: value => value },
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: 'SafeAreaView',
  SafeAreaProvider: 'SafeAreaProvider',
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) },
}));
jest.mock('../../shared/ui', () => ({ AppText: 'Text' }));
jest.mock('../../shared/i18n', () => ({
  useTranslation: () => ({ t: key => key }),
}));
let tree;
const render = element =>
  act(() => {
    tree = Renderer.create(element);
  });
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  global.__DEV__ = true;
});
afterEach(() => {
  if (tree) act(() => tree.unmount());
  tree = null;
});

// Compare every native primitive's master attributes, including group inheritance,
// instead of checking a hand-picked subset of paths or a self-generated snapshot.
test.each([
  ['fox', FoxArtwork, 'friendly'],
  ['fox', FoxArtwork, 'waiting'],
  ['panda', PandaArtwork, 'friendly'],
  ['panda', PandaArtwork, 'waiting'],
])(
  '%s %s expression %s preserves original SVG geometry and paint',
  (species, Component, expression) => {
    const master = fs.readFileSync(
      path.resolve(
        __dirname,
        'fixtures/anonymous-' +
          species +
          '.svg',
      ),
      'utf8',
    );
    const expected = [...master.matchAll(/<(path|ellipse|circle|g)\b([^>]*)>/g)]
      .map(match => ({
        type: match[1],
        attrs: Object.fromEntries(
          [...match[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(attr => [
            attr[1],
            attr[2],
          ]),
        ),
      }))
      .filter(
        node =>
          !(
            node.attrs.class ===
            (expression === 'waiting' ? 'smile' : 'thinking-mouth')
          ),
      );
    render(<Component expression={expression} />);
    const nodes = tree.root.findAll(
      node =>
        typeof node.type === 'string' &&
        ['Path', 'Ellipse', 'Circle', 'G'].includes(node.type),
    );
    expect(nodes).toHaveLength(expected.length);
    nodes.forEach((node, index) => {
      expect(node.type.toLowerCase()).toBe(expected[index].type);
      Object.entries(expected[index].attrs).forEach(([attribute, value]) => {
        if (['class', 'display'].includes(attribute)) return;
        const prop = attribute.replace(/-([a-z])/g, (_, letter) =>
          letter.toUpperCase(),
        );
        if (/^-?(?:\d*\.)?\d+$/.test(value))
          expect(Number(node.props[prop])).toBe(Number(value));
        else expect(node.props[prop]).toBe(value);
      });
    });
    expect(tree.root.findByType('Svg').props.viewBox).toBe('0 0 120 120');
  },
);

test.each([36, 55, 104, 120])(
  'both original animals scale to %s dp without a background fill',
  size => {
    render(
      <>
        <AnimalArtwork identifier="Anonymous Fox" size={size} />
        <AnimalArtwork identifier="Anonymous Panda" size={size} />
      </>,
    );
    const roots = tree.root.findAllByType('Svg');
    expect(roots).toHaveLength(2);
    roots.forEach(node => {
      expect(node.props.width).toBe(size);
      expect(node.props.height).toBe(size);
      expect(node.props.style).toBeUndefined();
    });
  },
);

test.each([
  undefined,
  'concept:rabbit',
  'constructor',
  'private@example.invalid',
])(
  'unknown identifier %s never substitutes an animal or exposes the identifier',
  identifier => {
    render(<AnimalArtwork identifier={identifier} />);
    expect(tree.root.findAllByType('Svg')).toHaveLength(0);
    expect(tree.root.findByType('View').props.accessibilityLabel).toBe(
      'chat.anonymous',
    );
  },
);

test('a registered future concept renders its own SVG without substituting Fox or Panda', () => {
  render(<AnimalArtwork identifier="Anonymous Owl" />);
  expect(tree.root.findByType('SvgXml').props.accessibilityLabel).toBe(
    'Anonymous Owl',
  );
  expect(tree.root.findAllByType('Svg')).toHaveLength(0);
});

test('decorative rendering avoids duplicate accessibility announcements', () => {
  render(<AnimalArtwork identifier="Anonymous Fox" decorative />);
  expect(tree.root.findByType('Svg').props.accessible).toBe(false);
  expect(tree.root.findByType('Svg').props.accessibilityLabel).toBeUndefined();
});

test('invalid size safely falls back and unsupported expression remains Friendly', () => {
  render(
    <AnimalArtwork
      identifier="Anonymous Panda"
      size={NaN}
      expression="unsupported"
    />,
  );
  expect(tree.root.findByType('Svg').props.width).toBe(104);
  expect(
    tree.root
      .findAllByType('Path')
      .some(node => node.props.d === 'M50 85q10 9 20 0'),
  ).toBe(true);
});

test('developer gallery switches both animals to Waiting without changing identities', () => {
  render(<ArtworkReview />);
  act(() =>
    tree.root
      .findAllByType('Pressable')
      .find(
        node => node.props.accessibilityLabel === 'Artwork expression: waiting',
      )
      .props.onPress(),
  );
  const animals = tree.root
    .findAllByType(AnimalArtwork)
    .filter(node => node.props.identifier !== 'unsupported-fixture');
  expect(animals).toHaveLength(10);
  expect(animals.every(node => node.props.expression === 'waiting')).toBe(true);
});

test('developer gallery cannot mount its artwork surface in a release build', () => {
  global.__DEV__ = false;
  try {
    render(<ArtworkReview />);
    expect(tree.toJSON()).toBeNull();
  } finally {
    global.__DEV__ = true;
  }
});
