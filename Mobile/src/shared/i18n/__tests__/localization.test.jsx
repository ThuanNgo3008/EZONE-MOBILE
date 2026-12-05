/* eslint-env jest */
import React, { useState } from 'react';
import Renderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { I18nManager } from 'react-native';
import { LanguageProvider, useTranslation } from '..';
import {
  LANGUAGE_STORAGE_KEY,
  normalizeLocale,
  detectDeviceLanguage,
  translate,
  translations,
} from '../core';
import { moderationNotice } from '../../../features/chat/integration/moderationNotice';

test.each(['vi','en'])('enforcement copy is bilingual, private and uses authoritative status (%s)', language => {
  expect(Object.keys(translations.vi).sort()).toEqual(Object.keys(translations.en).sort());
  const t=(key,values)=>translate(language,key,values);
  const neutral=t('moderation.partnerRestricted');
  expect(neutral).not.toMatch(/^\[/);
  const state={loaded:true,confirmedCount:2,chatRestricted:true,policyCategory:'Threat',restrictedUntil:'2026-11-26T08:30:00Z'};
  expect(moderationNotice(state,t,language)).toContain(t('enforcement.category.Threat'));
  expect(moderationNotice({...state,chatRestricted:false,confirmedCount:0},t,language)).toBeUndefined();
  expect(moderationNotice({...state,chatRestricted:false,confirmedCount:1},t,language)).toBe(t('moderation.warning'));
});

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));
jest.mock('react-native', () => ({ I18nManager: { getConstants: jest.fn() } }));
let tree;
let current;
let userContent;
const saved = new Map();
function Probe() {
  current = useTranslation();
  const [count, setCount] = useState(0);
  const [text, setText] = useState('Tin nhắn của tôi');
  userContent = { count, setCount, text, setText };
  return null;
}
async function mount() {
  await act(async () => {
    tree = Renderer.create(
      <LanguageProvider>
        <Probe />
      </LanguageProvider>,
    );
  });
}
beforeAll(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  saved.clear();
  jest.clearAllMocks();
  I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'vi_VN' });
  AsyncStorage.getItem.mockImplementation(async key => saved.get(key) ?? null);
  AsyncStorage.setItem.mockImplementation(async (key, value) => {
    saved.set(key, value);
  });
});
afterEach(() => {
  if (tree) {
    act(() => tree.unmount());
    tree = null;
  }
});

test.each([
  ['vi-VN', 'vi'],
  ['VI_vn', 'vi'],
  ['en-US', 'en'],
  ['en_GB', 'en'],
  ['fr-FR', 'vi'],
  ['', 'vi'],
  [null, 'vi'],
])('normalizes %p to %s', (locale, expected) => {
  expect(normalizeLocale(locale)).toBe(expected);
});
test('uses the installed native Android locale and falls back on unsupported languages', () => {
  I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'en_US' });
  expect(detectDeviceLanguage()).toBe('en');
  I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'ja_JP' });
  expect(detectDeviceLanguage()).toBe('vi');
});
test('locale lookup failures never block startup', () => {
  I18nManager.getConstants.mockImplementation(() => {
    throw new Error('Unavailable');
  });
  const intl = jest.spyOn(Intl, 'DateTimeFormat').mockImplementation(() => {
    throw new Error('Unavailable');
  });
  try {
    expect(detectDeviceLanguage()).toBe('vi');
  } finally {
    intl.mockRestore();
  }
});
test('catalogs contain matching keys, nonempty copy and identical interpolation fields', () => {
  expect(Object.keys(translations.en).sort()).toEqual(
    Object.keys(translations.vi).sort(),
  );
  for (const key of Object.keys(translations.vi)) {
    expect(typeof translations.en[key]).toBe('string');
    expect(translations.en[key].trim().length).toBeGreaterThan(0);
    expect(translations.vi[key].trim().length).toBeGreaterThan(0);
    expect((translations.en[key].match(/\{\w+\}/g) || []).sort()).toEqual(
      (translations.vi[key].match(/\{\w+\}/g) || []).sort(),
    );
  }
});
test('missing English entry falls back to Vietnamese', () => {
  expect(
    translate('en', 'greeting', {}, { en: {}, vi: { greeting: 'Xin chào' } }),
  ).toBe('Xin chào');
});
test('fully missing and inherited keys produce an explicit safe marker', () => {
  expect(translate('en', 'missing.key')).toBe('[missing.key]');
  expect(translate('en', 'constructor')).toBe('[constructor]');
});
test('interpolation preserves zero, literals and unresolved placeholders', () => {
  expect(translate('en', 'preview.presses', { count: 0 })).toBe(
    'Enabled button presses: 0',
  );
  expect(
    translate(
      'en',
      'x',
      { value: '$&' },
      { en: { x: '{value} {missing}' }, vi: {} },
    ),
  ).toBe('$& {missing}');
});
test('first launch uses the device language when no preference exists', async () => {
  I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'en_US' });
  await mount();
  expect(current.language).toBe('en');
  expect(current.isReady).toBe(true);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});
test('saved preference overrides the device and survives provider remount', async () => {
  I18nManager.getConstants.mockReturnValue({ localeIdentifier: 'en_US' });
  saved.set(LANGUAGE_STORAGE_KEY, 'vi');
  await mount();
  expect(current.language).toBe('vi');
  await act(async () => {
    await current.setLanguage('en');
  });
  act(() => tree.unmount());
  tree = null;
  await mount();
  expect(current.language).toBe('en');
  expect(saved.get(LANGUAGE_STORAGE_KEY)).toBe('en');
});
test('switching updates copy without resetting local state or translating user content', async () => {
  await mount();
  act(() => {
    userContent.setCount(3);
    userContent.setText('Nội dung riêng tư');
  });
  await act(async () => {
    await current.setLanguage('en');
  });
  expect(current.t('language.title')).toBe('Language');
  expect(userContent.count).toBe(3);
  expect(userContent.text).toBe('Nội dung riêng tư');
});
test('invalid saved data falls back without changing unrelated storage', async () => {
  saved.set(LANGUAGE_STORAGE_KEY, 'unsupported');
  saved.set('session-fixture', 'untouched');
  await mount();
  expect(current.language).toBe('vi');
  await act(async () => {
    await current.setLanguage('en');
  });
  expect(saved.get('session-fixture')).toBe('untouched');
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY, 'en');
});
test('unsupported choices are rejected without writes', async () => {
  await mount();
  expect(() => current.setLanguage('fr')).toThrow(RangeError);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
});
test('storage read failure leaves selection usable with a visible error state', async () => {
  AsyncStorage.getItem.mockRejectedValueOnce(new Error('Disk unavailable'));
  await mount();
  expect(current.isReady).toBe(true);
  expect(current.storageError).toBe('read');
  await act(async () => {
    await current.setLanguage('en');
  });
  expect(current.language).toBe('en');
  expect(current.storageError).toBeNull();
});
test('write failure restores the saved UI language and can be retried', async () => {
  await mount();
  AsyncStorage.setItem.mockRejectedValueOnce(new Error('Disk unavailable'));
  let result;
  await act(async () => {
    result = await current.setLanguage('en');
  });
  expect(result).toBe(false);
  expect(current.language).toBe('vi');
  expect(current.storageError).toBe('write');
  expect(current.savedRevision).toBe(0);
  await act(async () => {
    result = await current.setLanguage('en');
  });
  expect(result).toBe(true);
  expect(current.language).toBe('en');
  expect(current.savedRevision).toBeGreaterThan(0);
  expect(saved.get(LANGUAGE_STORAGE_KEY)).toBe('en');
});
test('slow preference hydration cannot overwrite a newer explicit choice', async () => {
  let finishRead;
  AsyncStorage.getItem.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finishRead = resolve;
      }),
  );
  await mount();
  expect(current.isReady).toBe(false);
  await act(async () => {
    await current.setLanguage('en');
    finishRead('vi');
  });
  expect(current.language).toBe('en');
  expect(current.isReady).toBe(true);
});
test('rapid switches serialize persistence and retain the latest choice', async () => {
  await mount();
  let finishFirst;
  let finishSecond;
  AsyncStorage.setItem
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishFirst = resolve;
        }),
    )
    .mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finishSecond = resolve;
        }),
    );
  let first;
  let second;
  await act(async () => {
    first = current.setLanguage('en');
    second = current.setLanguage('vi');
  });
  expect(current.language).toBe('vi');
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
  await act(async () => {
    finishFirst();
    await first;
  });
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(2);
  expect(current.isSaving).toBe(true);
  await act(async () => {
    finishSecond();
    await second;
  });
  expect(current.isSaving).toBe(false);
  expect(current.language).toBe('vi');
});
test('hydration finishing after unmount has no mounted consumer', async () => {
  let resolveRead;
  AsyncStorage.getItem.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        resolveRead = resolve;
      }),
  );
  await mount();
  act(() => tree.unmount());
  tree = null;
  await act(async () => {
    resolveRead('en');
  });
  expect(tree).toBeNull();
});
