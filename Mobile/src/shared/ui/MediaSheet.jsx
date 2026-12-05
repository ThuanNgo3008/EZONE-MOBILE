import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import AppText from './AppText';
import { colors, radii } from '../theme';
import { useTranslation } from '../i18n';

const icons = {
  camera: 'M3 7h4l3-3h4l3 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  gallery: 'M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M15 8h.01',
  location: 'M12 22s7-7.5 7-13a7 7 0 1 0-14 0c0 5.5 7 13 7 13Zm3-13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  close: 'm6 6 12 12M6 18 18 6',
  edit: 'm4 16 12-12 4 4L8 20H4zm9-9 4 4',
  rotate: 'M3 10a9 9 0 0 1 16-4l2 3m0-5v5h-5M21 14a9 9 0 0 1-16 4l-2-3m0 5v-5h5',
  remove: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-7 4v7m3-7v7',
};

export function MediaGlyph({ kind, color = colors.primary, size = 22 }) {
  return <Svg accessible={false} width={size} height={size} viewBox="0 0 24 24">
    <Path d={icons[kind]} fill="none" stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
  </Svg>;
}

export function MediaAction({ kind, label, onPress, disabled, detail, selected, danger = false }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={detail}
      accessibilityState={{ disabled: !!disabled, selected }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <View style={styles.icon}><MediaGlyph kind={kind} color={danger ? colors.error : colors.primary} /></View>
      <View style={styles.copy}>
        <AppText variant="labelLarge" color={danger ? colors.error : colors.text}>{label}</AppText>
        {detail ? <AppText variant="labelSmall" color={colors.textSecondary}>{detail}</AppText> : null}
      </View>
    </Pressable>
  );
}

export default function MediaSheet({ title, onClose, children }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent animationType="none" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} importantForAccessibility="no" onPress={onClose} />
        <ScrollView style={styles.sheet} contentContainerStyle={[styles.content, { paddingBottom: Math.max(16, insets.bottom) }]}
          keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
          <View style={styles.heading}>
            <AppText variant="titleMedium" accessibilityRole="header" style={styles.copy}>{title}</AppText>
            <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t('sharingV2.close')}
              onPress={onClose}><MediaGlyph kind="close" /></Pressable>
          </View>
          {children}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
  sheet: { maxHeight: '90%', flexGrow: 0, backgroundColor: colors.surface, borderTopLeftRadius: radii.sheet, borderTopRightRadius: radii.sheet },
  content: { paddingHorizontal: 18, paddingTop: 9, gap: 4 },
  heading: { flexDirection: 'row', alignItems: 'center', paddingLeft: 6 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  action: { minHeight: 58, padding: 6, gap: 12, flexDirection: 'row', alignItems: 'center', borderRadius: radii.control },
  icon: { width: 38, height: 38, borderRadius: radii.control, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.lavender },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { backgroundColor: colors.surfacePressed },
});
