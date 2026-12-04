import React, { useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import AppText from './AppText';
import AppButton from './AppButton';
import ScreenContainer from './ScreenContainer';
import { MediaGlyph } from './MediaSheet';
import { colors, radii } from '../theme';
import { useTranslation } from '../i18n';

export default function PhotoReview({ uri, onClose, onConfirm, onReplace, replaceLabel, confirmLabel, busy, feedback }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState('loading');
  return (
    <Modal onRequestClose={onClose} animationType="none">
      <ScreenContainer style={styles.surface} contentContainerStyle={styles.content} accessibilityViewIsModal>
        <View style={styles.header}>
          <AppText variant="titleMedium" style={styles.title} accessibilityRole="header">{t('sharingV2.reviewPhoto')}</AppText>
          <Pressable style={styles.close} accessibilityRole="button" accessibilityLabel={t('sharingV2.close')}
            onPress={onClose}><MediaGlyph kind="close" /></Pressable>
        </View>
        <View style={styles.imageArea}>
          {status !== 'error' ? <Image source={{ uri }} style={StyleSheet.absoluteFill}
            resizeMode="contain" resizeMethod="resize" fadeDuration={0} accessibilityLabel={t('sharingV2.preview')}
            onLoad={() => setStatus('ready')} onError={() => setStatus('error')} /> : null}
          {status === 'loading' ? <ActivityIndicator accessibilityLabel={t('sharingV2.busy')} color={colors.primary} /> : null}
          {status === 'error' ? <AppText color={colors.error} accessibilityLiveRegion="polite" style={styles.error}>
            {t('sharingV2.photoUnavailable')}
          </AppText> : null}
        </View>
        {feedback}
        {onReplace || onConfirm ? <View style={styles.actions}>
          {onReplace ? <AppButton title={replaceLabel} variant="text" disabled={busy} onPress={onReplace} /> : null}
          {onConfirm ? <AppButton title={confirmLabel} disabled={status !== 'ready' || busy} loading={busy} onPress={onConfirm} /> : null}
        </View> : null}
      </ScreenContainer>
    </Modal>
  );
}

const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface },
  content: { flex: 1, padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
  title: { flex: 1 },
  close: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  imageArea: { flex: 1, minHeight: 0, overflow: 'hidden', backgroundColor: colors.background,
    borderRadius: radii.card, justifyContent: 'center', alignItems: 'center' },
  error: { textAlign: 'center', padding: 16 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 8 },
});
