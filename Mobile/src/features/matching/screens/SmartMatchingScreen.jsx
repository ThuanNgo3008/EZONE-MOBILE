import React, { useRef, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, View } from 'react-native';
import PresentationScreen from '../../shared/PresentationScreen';
import { AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { MediaGlyph } from '../../../shared/ui/MediaSheet';
import { colors, radii } from '../../../shared/theme';

function unique(values) {
  const byName = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    const name = typeof value === 'string' ? value.trim() : '';
    if (name && !byName.has(name.toLowerCase())) byName.set(name.toLowerCase(), name);
  }
  return Array.from(byName.values());
}

export default function SmartMatchingScreen({ onBack, onSubmit, profileInterests = [], safeAreaEdges }) {
  const { t } = useTranslation();
  const [purpose, setPurpose] = useState('');
  const [draft, setDraft] = useState('');
  const [interests, setInterests] = useState([]);
  const [failure, setFailure] = useState(false);
  const [busy, setBusy] = useState(false);
  const flight = useRef(false);
  const values = unique([...interests, ...draft.split(',')]);
  const interestsValid = values.length <= 10 && values.every(x => x.length <= 60);
  const valid = purpose.trim().length > 0 && purpose.trim().length <= 160 && values.length > 0 && interestsValid;
  const suggestions = unique(profileInterests).filter(x => x.length <= 60 && !interests.some(item => item.toLowerCase() === x.toLowerCase()));
  const add = () => {
    if (!interestsValid) return;
    setInterests(values);
    setDraft('');
  };
  const start = async () => {
    if (!onSubmit || !valid || flight.current) return;
    flight.current = true;
    setBusy(true);
    setFailure(false);
    Keyboard?.dismiss?.();
    try { await onSubmit({ purpose: purpose.trim(), interests: values }); }
    catch { setFailure(true); }
    finally { flight.current = false; setBusy(false); }
  };
  return (
    <PresentationScreen showHero={false} keyboard safeAreaEdges={safeAreaEdges} title={t('match.smart')} onBack={onBack}>
      <AppText style={styles.subtitle} color={colors.textSecondary}>{t('match.smartSubtitle')}</AppText>
      <AppTextInput
        label={t('match.topic')}
        placeholder={t('match.topicExample')}
        value={purpose}
        onChangeText={setPurpose}
        multiline
        maxLength={160}
        inputStyle={styles.topicInput}
        editable={!busy}
      />
      <View style={styles.section}>
        <AppText variant="labelLarge">{t('match.interests')}</AppText>
        {interests.length ? <View style={styles.chips}>{interests.map(item => (
          <Pressable key={item} accessibilityRole="button" accessibilityLabel={t('match.removeInterest', { value: item })}
            onPress={() => setInterests(old => old.filter(x => x !== item))} style={styles.chip} disabled={busy}>
            <AppText variant="labelSmall" color={colors.primary} style={styles.chipLabel}>{item}</AppText>
            <MediaGlyph kind="close" size={14} />
          </Pressable>
        ))}</View> : null}
        <View style={styles.inputRow}>
          <AppTextInput accessibilityLabel={t('match.interests')} value={draft} onChangeText={setDraft}
            placeholder={t('match.interestExample')} maxLength={609} onSubmitEditing={add}
            editable={!busy} returnKeyType="done" style={styles.interestField} />
          <AppButton title={t('match.addInterest')} variant="secondary" onPress={add} disabled={!draft.trim() || !interestsValid || busy} />
        </View>
        {!interestsValid ? <AppText variant="labelSmall" color={colors.error} accessibilityLiveRegion="polite">{t('match.interestLimit')}</AppText> : null}
        {suggestions.length && interests.length < 10 ? <>
          <AppText variant="labelSmall" color={colors.textSecondary}>{t('match.profileInterests')}</AppText>
          <View style={styles.chips}>{suggestions.map(item => (
            <Pressable key={item} accessibilityRole="button" accessibilityLabel={t('match.addNamedInterest', { value: item })}
              onPress={() => setInterests(old => unique([...old, item]).slice(0, 10))} style={[styles.chip, styles.suggestion]} disabled={busy}>
              <AppText variant="labelSmall" style={styles.chipLabel}>{item}</AppText>
            </Pressable>
          ))}</View>
        </> : null}
      </View>
      {failure ? <AppText color={colors.error} accessibilityLiveRegion="polite">{t('chat.error')}</AppText> : null}
      <AppButton title={t('match.startSmart')} disabled={!onSubmit || !valid} loading={busy} onPress={start} />
      <AppText variant="labelSmall" style={styles.subtitle} color={colors.textSecondary}>{t('match.smartPrivacyShort')}</AppText>
    </PresentationScreen>
  );
}

const styles = StyleSheet.create({
  subtitle: { textAlign: 'center' },
  topicInput: { minHeight: 100, borderRadius: radii.card, backgroundColor: colors.background },
  section: { gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 48, maxWidth: '100%', flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: colors.lavender },
  chipLabel: { flexShrink: 1 },
  suggestion: { backgroundColor: colors.background, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.divider },
  inputRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  interestField: { flex: 1, minWidth: 0 },
});
