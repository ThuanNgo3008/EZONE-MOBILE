import React, { useRef, useState } from 'react';
import { Keyboard, StyleSheet, View, useWindowDimensions } from 'react-native';
import ScreenReview from './ScreenReview';
import {
  AppText,
  AppButton,
  AppTextInput,
  AppCard,
  ScreenContainer,
} from '../shared/ui';
import { colors, spacing } from '../shared/theme';
import {
  LanguageProvider,
  useTranslation,
  SUPPORTED_LANGUAGES,
} from '../shared/i18n';

/** Local-only review surface, never a product route or backend-connected screen. */
export default function SharedUIReview() {
  if (!__DEV__) return null;
  return (
    <LanguageProvider>
      <ScreenReview>
        <SharedUIReviewContent />
      </ScreenReview>
    </LanguageProvider>
  );
}

function SharedUIReviewContent() {
  const { t, language, setLanguage, isReady, isSaving, storageError } =
    useTranslation();
  const [presses, setPresses] = useState(0);
  const [name, setName] = useState('Nguyễn Ánh');
  const [note, setNote] = useState('Hôm nay bạn cảm thấy thế nào?');
  const [focused, setFocused] = useState(false);
  const focusRef = useRef(null);
  const { width, fontScale } = useWindowDimensions();
  const recordPress = () => setPresses(value => value + 1);
  return (
    <>
      <ScreenContainer
        scroll
        testID="shared-ui-review"
        contentContainerStyle={styles.content}
        scrollViewProps={{ keyboardDismissMode: 'on-drag' }}
      >
        <View style={styles.section}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {t('language.title')}
          </AppText>
          <AppText variant="bodyMedium">{t('language.hint')}</AppText>
          {SUPPORTED_LANGUAGES.map(code => (
            <AppButton
              key={code}
              title={t('language.' + code)}
              variant={language === code ? 'primary' : 'outlined'}
              accessibilityState={{ selected: language === code }}
              onPress={() => {
                setLanguage(code);
              }}
            />
          ))}
          {!isReady ? <AppText>{t('language.loading')}</AppText> : null}
          {isSaving ? (
            <AppText accessibilityLiveRegion="polite">
              {t('language.saving')}
            </AppText>
          ) : null}
          {storageError ? (
            <AppText color={colors.error} accessibilityLiveRegion="polite">
              {t(
                storageError === 'write'
                  ? 'language.saveError'
                  : 'language.readError',
              )}
            </AppText>
          ) : null}
        </View>
        <View style={styles.section}>
          <AppText variant="headline" accessibilityRole="header">
            {t('preview.title')}
          </AppText>
          <AppText color={colors.textSecondary}>{t('preview.notice')}</AppText>
          <AppText variant="labelSmall">
            {t('preview.dimensions', {
              width: Math.round(width),
              scale: fontScale.toFixed(2),
            })}
          </AppText>
        </View>
        <View style={styles.section}>
          <AppText variant="titleLarge" accessibilityRole="header">
            {t('preview.typography')}
          </AppText>
          <AppText variant="display">{t('preview.hello')}</AppText>
          <AppText variant="headline">{t('preview.connection')}</AppText>
          <AppText variant="titleLarge">{t('preview.space')}</AppText>
          <AppText variant="titleMedium">{t('preview.titles')}</AppText>
          <AppText variant="titleSmall">{t('preview.sections')}</AppText>
          <AppText>{t('preview.paragraph')}</AppText>
          <AppText variant="bodyMedium" color={colors.textSecondary}>
            {t('preview.wrap')}
          </AppText>
          <AppText variant="labelLarge">{t('preview.actionLabel')}</AppText>
          <AppText variant="labelSmall">{t('preview.metadata')}</AppText>
        </View>
        <View style={styles.section}>
          <AppText variant="titleLarge" accessibilityRole="header">
            {t('preview.buttons')}
          </AppText>
          <AppText variant="bodyMedium">{t('preview.hold')}</AppText>
          <AppButton title={t('preview.primary')} onPress={recordPress} />
          <AppButton
            title={t('preview.secondary')}
            variant="secondary"
            onPress={recordPress}
          />
          <AppButton
            title={t('preview.outlined')}
            variant="outlined"
            onPress={recordPress}
          />
          <AppButton
            title={t('preview.text')}
            variant="text"
            onPress={recordPress}
          />
          <AppButton
            title={t('preview.disabled')}
            disabled
            onPress={recordPress}
          />
          <AppButton
            title={t('preview.loading')}
            loading
            onPress={recordPress}
          />
          <AppButton title={t('preview.longAction')} onPress={recordPress} />
          <AppText accessibilityLiveRegion="polite">
            {t('preview.presses', { count: presses })}
          </AppText>
        </View>
        <View style={styles.section}>
          <AppText variant="titleLarge" accessibilityRole="header">
            {t('preview.inputs')}
          </AppText>
          <AppTextInput
            label={t('preview.name')}
            value={name}
            onChangeText={setName}
            helperText={t('preview.localText')}
          />
          <AppButton
            title={t('preview.focusNext')}
            variant="outlined"
            onPress={() => focusRef.current?.focus()}
          />
          <AppTextInput
            ref={focusRef}
            label={t('preview.focusReview')}
            placeholder={t('preview.focusPlaceholder')}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            helperText={focused ? t('preview.focused') : t('preview.unfocused')}
          />
          <AppTextInput
            label={t('preview.validation')}
            defaultValue={t('preview.exampleValue')}
            error={t('preview.error')}
          />
          <AppTextInput
            label={t('preview.disabledInput')}
            value={t('preview.disabledValue')}
            disabled
          />
          <AppTextInput
            label={t('preview.note')}
            value={note}
            onChangeText={setNote}
            multiline
            helperText={t('preview.multilineHint')}
          />
          <AppButton
            title={t('preview.dismissKeyboard')}
            variant="text"
            onPress={() => Keyboard.dismiss()}
          />
        </View>
        <View style={styles.section}>
          <AppText variant="titleLarge" accessibilityRole="header">
            {t('preview.surfaces')}
          </AppText>
          <AppCard style={styles.cardContent}>
            <AppText variant="titleSmall">{t('preview.flatCard')}</AppText>
            <AppText>{t('preview.paragraph')}</AppText>
          </AppCard>
          <AppCard outlined style={styles.cardContent}>
            <AppText variant="titleSmall">{t('preview.outlinedCard')}</AppText>
            <AppText variant="bodyMedium">{t('preview.cardCopy')}</AppText>
          </AppCard>
        </View>
        <AppText color={colors.textSecondary}>{t('preview.end')}</AppText>
      </ScreenContainer>
    </>
  );
}
const styles = StyleSheet.create({
  content: { gap: spacing.xxxl },
  section: { gap: spacing.md },
  cardContent: { gap: spacing.sm },
});
