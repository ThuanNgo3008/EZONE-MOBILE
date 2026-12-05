import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_STORAGE_KEY,
  detectDeviceLanguage,
  isSupportedLanguage,
  translate,
} from './core';

const LanguageContext = createContext(null);
export function LanguageProvider({ children }) {
  const [language, updateLanguage] = useState(DEFAULT_LANGUAGE);
  const [isReady, setReady] = useState(false);
  const [isSaving, setSaving] = useState(false);
  const [storageError, setStorageError] = useState(null);
  const [savedRevision, setSavedRevision] = useState(0);
  const selected = useRef(false);
  const mounted = useRef(false);
  const writes = useRef(Promise.resolve());
  const revision = useRef(0);
  const persisted = useRef(DEFAULT_LANGUAGE);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    const load = async () => {
      let initial = detectDeviceLanguage();
      let error = null;
      try {
        const saved = await AsyncStorage.getItem(LANGUAGE_STORAGE_KEY);
        if (isSupportedLanguage(saved)) initial = saved;
      } catch {
        error = 'read';
      }
      if (active) {
        if (!selected.current) {
          persisted.current = initial;
          updateLanguage(initial);
          setStorageError(error);
        }
        setReady(true);
      }
    };
    load();
    return () => {
      active = false;
      mounted.current = false;
    };
  }, []);
  const setLanguage = useCallback(next => {
    if (!isSupportedLanguage(next))
      throw new RangeError('Unsupported interface language');
    selected.current = true;
    updateLanguage(next);
    setStorageError(null);
    setSaving(true);
    setSavedRevision(0);
    const current = ++revision.current;
    // Serialize writes so an older slow operation cannot overwrite the last choice.
    const operation = writes.current.then(async () => {
      await AsyncStorage.setItem(LANGUAGE_STORAGE_KEY, next);
      persisted.current = next;
    });
    writes.current = operation.catch(() => {});
    return operation.then(
      () => {
        if (mounted.current && current === revision.current) {
          setSaving(false);
          setStorageError(null);
          setSavedRevision(current);
        }
        return true;
      },
      () => {
        if (mounted.current && current === revision.current) {
          setSaving(false);
          setStorageError('write');
          updateLanguage(persisted.current);
        }
        return false;
      },
    );
  }, []);
  const t = useCallback(
    (key, values) => translate(language, key, values),
    [language],
  );
  const value = useMemo(
    () => ({ language, setLanguage, t, isReady, isSaving, storageError, savedRevision }),
    [language, setLanguage, t, isReady, isSaving, storageError, savedRevision],
  );
  return (
    <LanguageContext.Provider value={value}>
      {children}
    </LanguageContext.Provider>
  );
}
export function useTranslation() {
  const value = useContext(LanguageContext);
  if (!value) throw new Error('useTranslation requires LanguageProvider');
  return value;
}
