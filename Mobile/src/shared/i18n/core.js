import { I18nManager } from 'react-native';
import vi from './vi';
import en from './en';

export const DEFAULT_LANGUAGE = 'vi';
export const SUPPORTED_LANGUAGES = Object.freeze(['vi', 'en']);
export const LANGUAGE_STORAGE_KEY = '@ezone/preferences/language/v1';
export const translations = Object.freeze({ vi, en });
export const isSupportedLanguage = value => SUPPORTED_LANGUAGES.includes(value);
export function normalizeLocale(locale) {
  if (typeof locale !== 'string') return DEFAULT_LANGUAGE;
  const base = locale.trim().toLowerCase().split(/[-_]/)[0];
  return isSupportedLanguage(base) ? base : DEFAULT_LANGUAGE;
}
export function detectDeviceLanguage() {
  // Verified in the installed RN 0.86 Android I18nManager implementation.
  try {
    const locale = I18nManager.getConstants?.().localeIdentifier;
    if (locale) return normalizeLocale(locale);
  } catch {
    /* Locale lookup must never block startup. */
  }
  try {
    return normalizeLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return DEFAULT_LANGUAGE;
  }
}
// The optional catalog is a pure-function test seam, not a runtime translation loader.
export function translate(language, key, values = {}, catalog = translations) {
  const own = object =>
    object &&
    Object.hasOwn(object, key) &&
    typeof object[key] === 'string' &&
    object[key].length
      ? object[key]
      : undefined;
  const text =
    own(catalog[language]) ?? own(catalog[DEFAULT_LANGUAGE]) ?? `[${key}]`;
  return text.replace(/\{([a-zA-Z]\w*)\}/g, (placeholder, name) =>
    Object.hasOwn(values, name) &&
    ['string', 'number'].includes(typeof values[name])
      ? String(values[name])
      : placeholder,
  );
}
