import React, { useState, useRef, useEffect } from 'react';
import { View, Pressable, StyleSheet, ToastAndroid } from 'react-native';
import { colors } from '../../../shared/theme';
import { AnimalArtwork } from '../../../shared/artwork';
import { conceptSources } from '../../../shared/artwork/conceptSources';
import PresentationScreen, { Feedback } from '../../shared/PresentationScreen';
import { AppText, AppTextInput, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { validId } from '../../chat/components/presentation';
import AliasAvatar from '../../chat/components/AliasAvatar';
import MediaSheet, { MediaAction, MediaGlyph } from '../../../shared/ui/MediaSheet';
import PhotoReview from '../../../shared/ui/PhotoReview';

const profileAnimals = [
  'Fox',
  'Panda',
  ...Object.keys(conceptSources).map(id => id.slice('Anonymous '.length)),
];

/** Remount only when the owning account changes. */
export default function EditProfileScreen(props) {
  const { t } = useTranslation();
  if (!props.profile || !validId(props.profileKey))
    return (
      <PresentationScreen
        title={t('profile.edit')}
        onBack={props.onBack}
        safeAreaEdges={props.safeAreaEdges}
      >
        <Feedback error={props.error} pending={t('profile.unavailable')} />
      </PresentationScreen>
    );
  return <EditForm key={props.profileKey} {...props} />;
}
function EditForm({
  profile,
  onSave,
  onPickPhoto,
  onBack,
  safeAreaEdges,
  canEdit = false,
  loading = false,
  error,
}) {
  const { t, language } = useTranslation();
  const [form, setForm] = useState(() => ({
    fullname: profile.fullname || '',
    majorCode: profile.majorCode || '',
    cohort: profile.cohort || '',
    birthYear: Number.isInteger(profile.birthYear)
      ? String(profile.birthYear)
      : '',
    interests: Array.isArray(profile.interests)
      ? profile.interests.join(', ')
      : '',
  }));
  const [validation, setValidation] = useState(null);
  const [animal, setAnimal] = useState(
    profile.anonymousAnimal || 'Anonymous Fox',
  );
  const [saving, setSaving] = useState(false);
  const saveFlight = useRef(false);
  const [photo, setPhoto] = useState(undefined);
  const [picking, setPicking] = useState(false);
  const [photoSheet, setPhotoSheet] = useState(false);
  const [review, setReview] = useState(null);
  const currentPhoto = photo ?? profile.profilePhoto;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const save = async () => {
    if (!canEdit || !onSave || loading || picking || saveFlight.current) return;
    const interests = form.interests
        .split(',')
        .map(v => v.trim())
        .filter(Boolean),
      year = Number(form.birthYear);
    if (Object.values(form).some(v => !v.trim())) {
      setValidation('shell.required');
      return;
    }
    if (
      !/^\d{4}$/.test(form.birthYear) ||
      year < 1900 ||
      year > Math.min(2100, new Date().getUTCFullYear()) ||
      interests.length < 3 ||
      interests.length > 10 ||
      new Set(interests.map(v => v.toLowerCase())).size !== interests.length
    ) {
      setValidation('shell.profileError');
      return;
    }
    setValidation(null);
    saveFlight.current = true;
    setSaving(true);
    try {
      const receipt = await onSave({
        fullname: form.fullname.trim(),
        majorCode: form.majorCode.trim(),
        cohort: form.cohort.trim(),
        birthYear: year,
        interests,
        anonymousAnimal: animal,
        ...(photo !== undefined ? { profilePhoto: photo } : {}),
      });
      if (mounted.current) {
        if (receipt?.accepted === true) {
          setPhoto(undefined);
          ToastAndroid.show(t('delivery.profileSaved'), ToastAndroid.SHORT);
        } else {
          setValidation('profile.saveError');
        }
      }
    } catch {
      if (mounted.current) setValidation('profile.saveError');
    } finally {
      saveFlight.current = false;
      if (mounted.current) setSaving(false);
    }
  };
  const pickPhoto = async source => {
    setPhotoSheet(false);
    setPicking(true);
    setValidation(null);
    try {
      const selected = await onPickPhoto(source, language);
      if (mounted.current && selected) {
        setReview({ uri: selected, source });
      }
    } catch (problem) {
      if (mounted.current) setValidation(problem?.code === 'sharing_permission'
        ? 'sharingV2.cameraPermission' : problem?.code === 'sharing_camera' ? 'sharingV2.cameraUnavailable' : 'profile.photoError');
    } finally {
      if (mounted.current) setPicking(false);
    }
  };
  return (
    <PresentationScreen
      title={t('profile.edit')}
      whiteSurface
      showHero={false}
      onBack={onBack}
      safeAreaEdges={safeAreaEdges}
      keyboard
    >
      {onPickPhoto ? (
        <View style={styles.photoSection}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('profile.editPhoto')}
            accessibilityState={{ disabled: !canEdit || loading || saving || picking, busy: picking }}
            disabled={!canEdit || loading || saving || picking} onPress={() => setPhotoSheet(true)}>
            <AliasAvatar alias={form.fullname} photo={currentPhoto} size={112} draftPhoto circular />
            <View style={styles.pencil} accessible={false}><MediaGlyph kind="edit" size={17} /></View>
          </Pressable>
          {picking ? <AppText variant="labelSmall" accessibilityLiveRegion="polite">{t('sharingV2.busy')}</AppText> : null}
          {photo !== undefined ? <AppText variant="labelSmall" color={colors.textSecondary}>{t('profile.photoToSave')}</AppText> : null}
        </View>
      ) : null}
      {photoSheet ? <MediaSheet title={t('profile.photo')} onClose={() => setPhotoSheet(false)}>
        <MediaAction kind="camera" label={t('sharingV2.capture')} onPress={() => pickPhoto('Camera')} />
        <MediaAction kind="gallery" label={t('profile.choosePhoto')} onPress={() => pickPhoto('Image')} />
        {currentPhoto ? <MediaAction danger kind="remove" label={t('profile.removePhoto')}
          onPress={() => { setPhoto(''); setPhotoSheet(false); }} /> : null}
      </MediaSheet> : null}
      {review ? <PhotoReview key={review.uri} uri={review.uri} busy={picking}
        onClose={() => setReview(null)} onReplace={() => pickPhoto(review.source)}
        feedback={validation ? <Feedback error={t(validation)} /> : null}
        replaceLabel={t(review.source === 'Camera' ? 'sharingV2.retake' : 'sharingV2.chooseAnother')}
        confirmLabel={t('sharingV2.usePhoto')}
        onConfirm={() => { setPhoto(review.uri); setReview(null); }} /> : null}
      {Object.keys(form).map(key => (
        <AppTextInput
          key={key}
          label={t(
            key === 'birthYear'
              ? 'register.year'
              : key === 'interests'
              ? 'register.interests'
              : 'profile.' + key,
          )}
          value={form[key]}
          editable={!loading && !saving}
          invalid={validation === 'shell.required' && !form[key].trim()}
          keyboardType={key === 'birthYear' ? 'number-pad' : 'default'}
          onChangeText={value => {
            setValidation(null);
            setForm(prev => ({ ...prev, [key]: value }));
          }}
          helperText={
            key === 'interests' ? t('register.interestsHint') : undefined
          }
        />
      ))}
      <Feedback
        error={validation ? t(validation) : error}
        pending={!canEdit || !onSave ? t('flow.preparing') : null}
      />
      <AppText variant="titleSmall" accessibilityRole="header">{t('profile.anonymousAvatar')}</AppText>
      <AppText variant="bodyMedium">{t('delivery.avatarPolicy')}</AppText>
      <View style={styles.animals}>
        {profileAnimals.map(name => (
          <Pressable
            key={name}
            disabled={!canEdit || loading || saving}
            accessibilityRole="radio"
            accessibilityLabel={t('avatar.' + name)}
            accessibilityState={{ selected: animal === 'Anonymous ' + name }}
            onPress={() => {
              setValidation(null);
              setAnimal('Anonymous ' + name);
            }}
            style={[
              styles.animal,
              animal === 'Anonymous ' + name && styles.selected,
            ]}
          >
            <AnimalArtwork
              identifier={'Anonymous ' + name}
              size={55}
              decorative
            />
            <AppText variant="labelSmall" style={styles.animalLabel}>{t('avatar.' + name)}</AppText>
          </Pressable>
        ))}
      </View>
      <AppButton
        title={t('profile.save')}
        onPress={() => { save(); }}
        loading={loading || saving}
        disabled={!canEdit || !onSave || picking || !!review || photoSheet}
      />
    </PresentationScreen>
  );
}
const styles = StyleSheet.create({
  photoSection: { alignItems: 'center', gap: 10, paddingVertical: 12 },
  pencil: { position: 'absolute', right: 0, bottom: 0, width: 32, height: 32, borderRadius: 16,
    backgroundColor: colors.lavender, borderWidth: 1, borderColor: colors.divider,
    alignItems: 'center', justifyContent: 'center', elevation: 1 },
  animals: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 12 },
  animal: {
    width: 88,
    minHeight: 88,
    alignItems: 'center',
    padding: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: 12,
  },
  animalLabel: { textAlign: 'center' },
  selected: { borderColor: colors.primary, backgroundColor: colors.lavender },
});
