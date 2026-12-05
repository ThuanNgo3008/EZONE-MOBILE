import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  findNodeHandle,
  Modal,
  Pressable,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppText from '../ui/AppText';
import { colors } from '../theme';
import { useTranslation } from './LanguageProvider';

/** Shared presentation; LanguageProvider alone owns language and persistence. */
export default function LanguageSelector({ row = false }) {
  const { t, language, setLanguage } = useTranslation();
  const languageControl = useRef(null);
  const firstOption = useRef(null);
  const [languageOpen, setLanguageOpen] = useState(false);
  const [anchor, setAnchor] = useState(null);
  const { height, width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const menuWidth = Math.min(180, width - insets.left - insets.right - 24);
  const menuHeight = 8 + 2 * Math.max(48, 21 * (fontScale || 1) + 20);
  const menuTop = Math.max(
    insets.top + 6,
    Math.min(
      anchor?.bottom ?? insets.top + 54,
      height - insets.bottom - menuHeight - 8,
    ),
  );
  const menuRight = Math.max(
    insets.right + 12,
    Math.min(
      anchor?.right ?? insets.right + 24,
      width - insets.left - menuWidth - 12,
    ),
  );
  const focus = ref => {
    const node = ref.current && findNodeHandle(ref.current);
    if (node) AccessibilityInfo.setAccessibilityFocus(node);
  };
  const close = () => {
    setLanguageOpen(false);
    focus(languageControl);
  };
  const openLanguages = () => {
    if (languageControl.current?.measureInWindow) {
      languageControl.current.measureInWindow(
        (x, y, controlWidth, controlHeight) => {
          setAnchor({
            bottom: y + controlHeight + 3,
            right: width - x - controlWidth,
          });
          setLanguageOpen(true);
        },
      );
    } else setLanguageOpen(true);
  };
  return (
    <>
      <Pressable
        ref={languageControl}
        testID="entry-language-toggle"
        accessibilityRole="button"
        accessibilityLabel={t('language.title')}
        accessibilityHint={row ? `${t('language.' + language)}. ${t('language.hint')}` : t('language.hint')}
        accessibilityState={{ expanded: languageOpen }}
        onPress={openLanguages}
        style={({ pressed }) => [row ? styles.rowControl : styles.control, pressed && styles.pressed]}
      >
        {row ? <>
          <AppText variant="bodyLarge" style={styles.rowLabel}>{t('language.title')}</AppText>
          <AppText variant="bodyMedium" style={styles.currentLanguage} color={colors.textSecondary}>{t('language.' + language)}</AppText>
          <Svg width={16} height={16} viewBox="0 0 24 24" accessible={false}>
            <Path d="m9 5 7 7-7 7" fill="none" stroke={colors.primary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        </> : <Svg width={20} height={20} viewBox="0 0 24 24" accessible={false}>
          <Circle
            cx={12}
            cy={12}
            r={9}
            fill="none"
            stroke={colors.primary}
            strokeWidth={1.6}
          />
          <Path
            d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"
            fill="none"
            stroke={colors.primary}
            strokeWidth={1.6}
            strokeLinecap="round"
          />
        </Svg>}
      </Pressable>
      {languageOpen ? (
        <Modal
          transparent
          statusBarTranslucent
          animationType="none"
          visible
          onRequestClose={close}
          onShow={() => focus(firstOption)}
        >
          <View style={styles.menuRoot}>
            <Pressable
              style={styles.backdrop}
              accessible={false}
              testID="entry-language-backdrop"
              onPress={close}
            />
            <View
              style={[
                styles.menu,
                { top: menuTop, right: menuRight, width: menuWidth },
              ]}
              accessibilityViewIsModal
            >
              {['vi', 'en'].map(code => (
                <Pressable
                  key={code}
                  ref={code === language ? firstOption : undefined}
                  testID={'entry-language-' + code}
                  accessibilityRole="radio"
                  accessibilityLabel={
                    code.toUpperCase() + ' — ' + t('language.' + code)
                  }
                  accessibilityState={{ checked: language === code }}
                  onPress={() => {
                    close();
                    setLanguage(code);
                  }}
                  style={({ pressed }) => [
                    styles.option,
                    language === code && styles.selected,
                    pressed && styles.pressed,
                  ]}
                >
                  <AppText
                    variant="labelLarge"
                    color={language === code ? colors.primary : colors.text}
                    style={styles.optionLabel}
                  >
                    {code.toUpperCase()} — {t('language.' + code)}
                  </AppText>
                  {language === code ? (
                    <Svg
                      width={14}
                      height={14}
                      viewBox="0 0 16 16"
                      accessible={false}
                    >
                      <Path
                        d="m3 8 3 3 7-7"
                        fill="none"
                        stroke={colors.primary}
                        strokeWidth={1.7}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </Svg>
                  ) : null}
                </Pressable>
              ))}
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}
const styles = StyleSheet.create({
  control: {
    width: 48,
    minWidth: 48,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  pressed: { backgroundColor: colors.lavender },
  rowControl: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.divider },
  rowLabel: { flex: 1 },
  currentLanguage: { maxWidth: '50%', flexShrink: 1, textAlign: 'right' },
  menuRoot: { flex: 1 },
  backdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  menu: {
    position: 'absolute',
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.divider,
    padding: 4,
    elevation: 2,
  },
  option: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 8,
  },
  optionLabel: { flex: 1 },
  selected: { backgroundColor: colors.background },
});
