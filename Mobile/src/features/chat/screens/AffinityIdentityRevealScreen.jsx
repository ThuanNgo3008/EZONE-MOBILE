import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  Easing,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Feedback, Fact } from '../../shared/PresentationScreen';
import { AppButton, AppText, ScreenContainer } from '../../../shared/ui';
import HeroHeading from '../../../shared/ui/HeroHeading';
import LavenderCanvas from '../components/LavenderCanvas';
import { AnimalArtwork } from '../../../shared/artwork';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import useReducedMotion from '../../matching/components/useReducedMotion';
import {
  BackChevron,
  ConnectionCurve,
  connectionCurvePath,
  ReadySeal,
} from '../../matching/components/ConnectionArtwork';
import { canRequestRevealPolicy, revealOptionalFields } from '../data/revealPolicy';
import AliasAvatar from '../components/AliasAvatar';
import { nicknameKey } from '../components/presentation';
import {
  roomScope,
  memberAccess,
  disclosedIdentity,
} from '../components/presentationAccess';

const stages = [0, 0.11, 0.305, 0.417, 0.583, 0.833, 1];
const ringSizes = [188, 224, 260];
const detailFields = ['majorCode', 'cohort', 'birthYear'];
const detailOutline = {
  majorCode: 'm2 9 10-5 10 5-10 5-10-5Zm4 2v5c4 3 8 3 12 0v-5',
  cohort: 'M5 5h14v14H5zM8 9h8m-8 5h8',
  birthYear: 'M5 6h14v14H5zM5 10h14M8 4v4m8-4v4',
};
const track = (progress, outputRange) =>
  progress.interpolate({
    inputRange: stages,
    outputRange,
  });

function ProfileIcon({ field }) {
  return (
    <Svg accessible={false} width={14} height={14} viewBox="0 0 24 24">
      <Path
        d={detailOutline[field]}
        fill="none" stroke={colors.primary} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"
      />
    </Svg>
  );
}

/** The trusted room resource resolves consent and the permitted disclosure. */
export default function AffinityIdentityRevealScreen(props) {
  return <RevealRoom key={props.roomId} {...props} />;
}
function RevealRoom({
  roomId,
  room,
  access,
  onBack,
  safeAreaEdges,
  onConsent,
  onCancel,
  onRefresh,
  onContinue,
  onEditProfile,
  busy = false,
  error,
  reducedMotion,
  animate = false,
}) {
  const { t } = useTranslation();
  const reduced = useReducedMotion(reducedMotion);
  const [preview, setPreview] = useState(null);
  const [review, setReview] = useState(false),
    [acknowledged, setAcknowledged] = useState(false);
  const [fields, setFields] = useState([]);
  const progress = useRef(new Animated.Value(1)).current;
  const waitingPulse = useRef(new Animated.Value(0)).current;
  const [threadWidth, setThreadWidth] = useState(0);
  const [playing, setPlaying] = useState(false);
  const observedAnonymous = useRef(false);
  const confirmedOnce = useRef(false);
  const scoped =
    roomScope(room, roomId) &&
    memberAccess(room, access) &&
    room.status === 'Active';
  const identity = scoped ? disclosedIdentity(room, access) : null;
  const authorized = identity !== null;
  const optionalFields = revealOptionalFields(access?.policyVersion);
  const detailsPolicy = optionalFields.length > 0;
  const canReview =
    scoped &&
    access.revealStatus === 'eligible' &&
    access.capabilities?.requestReveal === true &&
    canRequestRevealPolicy(access.policyVersion) &&
    /^[A-F0-9]{64}$/.test(access.nameVersion || '') &&
    !!access.ownDisplayName?.trim();
  const canSubmit =
    canReview &&
    preview?.epoch === access.consentEpoch &&
    preview?.nameVersion === access.nameVersion &&
    acknowledged &&
    !busy &&
    !!onConsent;
  const reviewContext = canReview
    ? JSON.stringify([
        access.policyVersion,
        access.consentEpoch,
        access.nameVersion,
      ])
    : null;
  useEffect(() => {
    setReview(false);
    setAcknowledged(false);
    setFields([]);
  }, [roomId, reviewContext, access?.revealStatus]);
  const waiting = scoped && access.revealStatus === 'ownConsentRecorded';
  const anonymousMotion = scoped && !authorized;
  const ambientMotion = scoped && !playing && !reduced && animate;
  useEffect(() => {
    waitingPulse.setValue(0);
    if (!ambientMotion) return;
    const animation = Animated.loop(
      Animated.timing(waitingPulse, {
        toValue: 1,
        duration: authorized ? 3400 : 2400,
        easing: Easing?.linear,
        isInteraction: false,
        useNativeDriver: false,
      }),
    );
    animation.start();
    return () => animation.stop();
  }, [ambientMotion, authorized, waitingPulse]);
  useLayoutEffect(() => {
    if (anonymousMotion) observedAnonymous.current = true;
    if (!authorized || confirmedOnce.current) {
      progress.setValue(1);
      setPlaying(false);
      return;
    }
    confirmedOnce.current = true;
    if (!observedAnonymous.current || reduced || !animate) return;
    progress.setValue(0);
    setPlaying(true);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 3200,
      easing: Easing?.linear,
      // Consent swaps the animated card layers during Fabric commits.
      // Keep this short timeline off the native node graph during that swap.
      useNativeDriver: false,
      isInteraction: false,
    });
    animation.start(({ finished }) => {
      if (finished) setPlaying(false);
    });
    return () => animation.stop();
  }, [authorized, anonymousMotion, reduced, animate, progress]);
  const status = !scoped
    ? t('reveal.pending')
    : identity
    ? t('reveal.confirmed')
    : access.revealStatus === 'ownConsentRecorded'
    ? t('reveal.waiting')
    : access.revealStatus === 'uncertain'
    ? t('reveal.uncertain')
    : canReview
    ? null
    : t('reveal.pending');
  return (
    <ScreenContainer
      edges={safeAreaEdges}
      insetBackgroundColor="#FAF7FF"
      contentContainerStyle={styles.root}
    >
      <LavenderCanvas />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.appbar}>
          {onBack ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('chat.back')}
              onPress={onBack}
              style={({ pressed }) => [
                styles.barIcon,
                pressed && styles.barPressed,
              ]}
            >
              <BackChevron />
            </Pressable>
          ) : (
            <View style={styles.barIcon} />
          )}
          <AppText variant="labelLarge" style={styles.barTitle}>
            {t('reveal.navigation')}
          </AppText>
          <View style={styles.barIcon} accessible={false} />
        </View>
        <View style={styles.heroWrap}>
          <HeroHeading
            title={t('reveal.title')}
            body={t('reveal.body')}
            titleStyle={styles.heroTitle}
            bodyVariant="bodyMedium"
            bodyStyle={styles.heroCopy}
          />
        </View>
        <View
          style={styles.stage}
          testID={
            authorized && !playing ? 'authorized-reveal-identity' : undefined
          }
        >
          {scoped ? (
            <View
              pointerEvents="none"
              accessible={false}
              style={styles.waves}
            >
              {ringSizes.map((size, idx) => {
                const phase = idx * 0.24;
                const waveOpacity = !authorized
                  ? reduced || !animate
                    ? 0.24 - idx * 0.05
                    : waitingPulse.interpolate({
                        inputRange: [0, phase + 0.25, 1],
                        outputRange: [0.1, waiting ? 0.42 : 0.28, 0.1],
                      })
                  : track(progress, [0.2, 0.34, 0.46, 0.56, 0.28, 0.14, 0.14]);
                const waveScale = !authorized && !reduced && animate
                  ? waitingPulse.interpolate({
                      inputRange: [0, 0.5, 1],
                      outputRange: [0.96, 1.04 + idx * 0.015, 0.96],
                    })
                  : 1;
                return (
                  <Animated.View
                    key={size}
                    testID={'reveal-ambient-ring-' + idx}
                    style={[
                      styles.ambientRing,
                      {
                        width: size,
                        height: size,
                        borderRadius: size / 2,
                        opacity: waveOpacity,
                        transform: [{ scale: waveScale }],
                      },
                    ]}
                  />
                );
              })}
            </View>
          ) : null}
          {scoped ? (
            <Animated.View
              testID="reveal-curved-thread"
              onLayout={event => setThreadWidth(event.nativeEvent.layout.width)}
              pointerEvents="none"
              accessible={false}
              style={[
                styles.curveWrap,
                authorized ? {
                  opacity: track(progress, [0.48, 0.52, 0.8, 1, 0.94, 0.72, 0.72]),
                } : waiting && ambientMotion
                  ? {
                      opacity: waitingPulse.interpolate({
                        inputRange: [0, 0.5, 1],
                        outputRange: [0.42, 0.85, 0.42],
                      }),
                    }
                  : styles.idleCurve,
              ]}
            >
              <ConnectionCurve />
              {authorized && threadWidth > 0 && (playing || ambientMotion) ? (
                <Animated.View
                  style={[
                    styles.threadLight,
                    {
                      left: (threadWidth - 52) / 2,
                      opacity: playing
                        ? track(progress, [0, 0, 0.35, 1, 0.8, 0.35, 0.35])
                        : waitingPulse.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0.85, 0] }),
                      transform: [{ translateX: (playing ? progress : waitingPulse).interpolate({
                        inputRange: [0, 1], outputRange: [-52, 52],
                      }) }],
                    },
                  ]}
                >
                  <Animated.View style={[styles.threadDuplicate, {
                    width: threadWidth,
                    left: (52 - threadWidth) / 2,
                    transform: [{ translateX: (playing ? progress : waitingPulse).interpolate({
                      inputRange: [0, 1], outputRange: [52, -52],
                    }) }],
                  }]}>
                    <Svg width="100%" height="100%" viewBox="0 0 180 70">
                      <Path d={connectionCurvePath} fill="none" stroke="#FAEDFF" strokeWidth={2.4} strokeLinecap="round" />
                    </Svg>
                  </Animated.View>
                </Animated.View>
              ) : null}
            </Animated.View>
          ) : null}
          {authorized && playing ? (
            <View pointerEvents="none" style={styles.connectionCenter}>
              {[0, 1, 2].map(index => (
                <Animated.View
                  key={index}
                  style={[
                    styles.wave,
                    {
                      opacity: track(progress, [
                        0,
                        0,
                        0,
                        index === 0 ? 0.92 : index === 1 ? 0.6 : 0,
                        index === 2 ? 0.65 : 0.42,
                        0,
                        0,
                      ]),
                      transform: [
                        {
                          scale: track(progress, [
                            0.38,
                            0.38,
                            0.42,
                            0.5 + index * 0.14,
                            1.15 + index * 0.34,
                            2.15 + index * 0.22,
                            2.15,
                          ]),
                        },
                      ],
                    },
                  ]}
                />
              ))}

            </View>
          ) : null}
          <View style={styles.pair}>
            {[
              scoped ? room.myNickname : undefined,
              scoped ? room.partnerNickname : undefined,
            ].map((identifier, index) => {
              const details = authorized
                ? (index ? identity : access?.ownProfile)
                : detailsPolicy ? (index ? identity : access?.ownProfile) : undefined;
              const alias = authorized
                ? index
                  ? identity.displayName
                  : access.ownDisplayName
                : undefined;
              const direction = index ? 1 : -1;
              const sealed =
                authorized ||
                (index === 0 ? waiting : scoped && access?.partnerConsented);
              const crossfade =
                alias &&
                progress.interpolate({
                  inputRange: [0, index ? 0.66 : 0.59, index ? 0.83 : 0.77, 1],
                  outputRange: [0, 0, 1, 1],
                });
              const restTilt =
                index === 0
                  ? waiting
                    ? '-3deg'
                    : '-5deg'
                  : '5deg';
              const tilt = authorized
                ? track(
                    progress,
                    index
                      ? ['5deg', '4deg', '2deg', '2deg', '3deg', '4deg', '4deg']
                      : ['-5deg', '-4deg', '-2deg', '-2deg', '-3deg', '-4deg', '-4deg'],
                  )
                : restTilt;
              return (
                <Animated.View
                  key={index}
                  testID={index ? 'reveal-partner-card' : 'reveal-own-card'}
                  style={[
                    styles.animal,
                    playing && styles.cardPulse,
                    {
                      transform: [
                        {
                          translateX: track(
                            progress,
                            [10, 6, -10, -18, -18, -5, 0].map(
                              x => x * direction,
                            ),
                          ),
                        },
                        {
                          translateY: ambientMotion
                            ? waitingPulse.interpolate({
                                inputRange: [0, 0.5, 1],
                                outputRange: [
                                  0,
                                  authorized ? (index ? -2 : 2) : (index ? -6 : 4),
                                  0,
                                ],
                              })
                            : track(progress, [0, -8, -7, -6, -4, -1, 0]),
                        },
                        { rotate: tilt },
                        {
                          scale: track(
                            progress,
                            [1, 1.03, 1.04, 1.05, 1.03, 1.01, 1],
                          ),
                        },
                      ],
                    },
                  ]}
                >
                  {sealed ? (
                    <View
                      testID={index ? 'partner-reveal-seal' : 'own-reveal-seal'}
                      style={styles.seal}
                      accessible={false}
                    >
                      <ReadySeal />
                    </View>
                  ) : null}
                  {waiting && index === 1 ? (
                    <Animated.View
                      pointerEvents="none"
                      style={[
                        styles.waitingRing,
                        {
                          opacity: waitingPulse.interpolate({
                            inputRange: [0, 0.5, 1],
                            outputRange: [0.25, 0.72, 0.25],
                          }),
                          transform: [
                            {
                              scale: waitingPulse.interpolate({
                                inputRange: [0, 0.5, 1],
                                outputRange: [1, 1.06, 1],
                              }),
                            },
                          ],
                        },
                      ]}
                    />
                  ) : null}
                  <View style={styles.portrait}>
                    {!alias || playing ? (
                      <Animated.View
                        style={
                          alias
                            ? {
                                opacity: progress.interpolate({
                                  inputRange: [0, 0.583, 0.77, 1],
                                  outputRange: [1, 1, 0, 0],
                                }),
                                transform: [
                                  {
                                    scale: progress.interpolate({
                                      inputRange: [0, 0.583, 0.77, 1],
                                      outputRange: [1, 1, 0.82, 0.82],
                                    }),
                                  },
                                ],
                              }
                            : undefined
                        }
                      >
                        <AnimalArtwork
                          identifier={identifier}
                          size={84}
                          expression={
                            waiting && index === 1 ? 'waiting' : 'friendly'
                          }
                          decorative
                        />
                      </Animated.View>
                    ) : null}
                    {alias ? (
                      <Animated.View
                        style={[
                          styles.aliasPortrait,
                          {
                            opacity: crossfade,
                            transform: [
                              {
                                scale: progress.interpolate({
                                  inputRange: [
                                    0,
                                    index ? 0.66 : 0.59,
                                    index ? 0.78 : 0.71,
                                    index ? 0.85 : 0.79,
                                    1,
                                  ],
                                  outputRange: [0.72, 0.72, 1.06, 1, 1],
                                }),
                              },
                            ],
                          },
                        ]}
                      >
                        <AliasAvatar alias={alias} size={74} photo={details?.profilePhoto} />
                      </Animated.View>
                    ) : null}
                  </View>
                  <AppText
                    variant="labelSmall"
                    color={colors.textSecondary}
                    style={styles.cardRole}
                  >
                    {t(index ? 'match.partner' : 'match.you')}
                  </AppText>
                  <View style={styles.cardCaption}>
                    {!alias || playing ? (
                      <Animated.View
                        style={
                          alias
                            ? [
                                StyleSheet.absoluteFill,
                                {
                                  opacity: progress.interpolate({
                                    inputRange: [0, 0.59, 0.72, 1],
                                    outputRange: [1, 1, 0, 0],
                                  }),
                                },
                              ]
                            : undefined
                        }
                      >
                        <AppText
                          variant="labelSmall"
                          numberOfLines={2}
                          style={styles.cardName}
                        >
                          {t(nicknameKey(identifier))}
                        </AppText>
                      </Animated.View>
                    ) : null}
                    {alias ? (
                      <Animated.View
                        style={{ opacity: crossfade }}
                        importantForAccessibility={
                          playing ? 'no-hide-descendants' : 'auto'
                        }
                      >
                        <AppText
                          variant="labelLarge"
                          numberOfLines={2}
                          style={styles.cardName}
                        >
                          {alias}
                        </AppText>
                        {detailFields.map((field, order) => details?.[field] ? (
                          <Animated.View
                            key={field}
                            style={[styles.profileDetail, { opacity: progress.interpolate({
                              inputRange: [0, 0.76 + order * 0.07, 0.9 + order * 0.06, 1],
                              outputRange: [0, 0, 1, 1],
                            }) }]}
                            accessible
                            accessibilityLabel={`${t(`reveal.field.${field}`)} ${details[field]}`}
                          >
                            <ProfileIcon field={field} />
                            <AppText numberOfLines={2} variant="labelSmall" color={colors.textSecondary} style={styles.detailValue}>
                              {details[field]}
                            </AppText>
                          </Animated.View>
                        ) : null)}
                      </Animated.View>
                    ) : null}
                  </View>
                </Animated.View>
              );
            })}
          </View>
        </View>
        {status && !playing ? (
          <View
            style={[
              styles.statusPill,
              waiting && styles.waitingPill,
              identity && styles.confirmedPill,
            ]}
          >
            <AppText
              variant="labelLarge"
              color={waiting || identity ? colors.primary : colors.text}
              style={styles.center}
              accessibilityLiveRegion="polite"
            >
              {status}
            </AppText>
            {waiting ? (
              <View
                style={styles.waitingDots}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              >
                {[0, 1, 2].map(dotIndex => (
                  <Animated.View
                    key={dotIndex}
                    style={[
                      styles.waitingDot,
                      reduced || !animate
                        ? styles.idleSpark
                        : {
                            opacity: waitingPulse.interpolate({
                              inputRange: [0, 0.25 + dotIndex * 0.22, 1],
                              outputRange: [0.3, 0.95, 0.3],
                            }),
                          },
                    ]}
                  />
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
        {!identity && scoped && !!access.ownDisplayName ? (
          <View style={styles.ownPreview}>
            <AliasAvatar alias={access.ownDisplayName} size={46} photo={access.ownProfile?.profilePhoto} />
            <View style={styles.previewCopy}>
              <AppText variant="labelSmall" color={colors.textSecondary}>
                {t('reveal.nameLabel')}
              </AppText>
              <AppText variant="titleSmall" color={colors.text}>
                {access.ownDisplayName}
              </AppText>
              <AppText variant="labelSmall" color={colors.textSecondary}>
                {t(waiting ? 'reveal.ownPending' : 'reveal.eligible')}
              </AppText>
            </View>
          </View>
        ) : null}
        {scoped &&
        !identity &&
        !waiting &&
        !busy &&
        canRequestRevealPolicy(access.policyVersion) &&
        !access.ownDisplayName ? (
          <View style={styles.missingProfile}>
            <AppText style={styles.center}>{t('reveal.profileNeeded')}</AppText>
            <AppButton
              title={t('reveal.editProfile')}
              onPress={onEditProfile}
              disabled={!onEditProfile}
            />
          </View>
        ) : null}
        <Feedback error={error} />
        <View style={styles.actions}>
          {identity ? (
            <AppButton
              title={t('match.continue')}
              style={styles.primaryAction}
              onPress={() => onContinue?.(roomId)}
              disabled={!onContinue || playing}
            />
          ) : (
            <>
              {canReview ? (
                <AppButton
                  title={t(detailsPolicy ? 'reveal.reviewDetails' : 'reveal.review')}
                  style={styles.primaryAction}
                  disabled={busy}
                  onPress={() => {
                    if (canReview && !busy) {
                      setPreview({
                        name: access.ownDisplayName,
                        profile: access.ownProfile,
                        epoch: access.consentEpoch,
                        nameVersion: access.nameVersion,
                      });
                      setAcknowledged(false);
                      setFields([]);
                      setReview(true);
                    }
                  }}
                />
              ) : null}
              {scoped && access.pending && onCancel ? (
                <AppButton
                  title={t('reveal.cancelPending')}
                  variant="secondary"
                  style={styles.secondaryAction}
                  textStyle={styles.secondaryActionText}
                  disabled={busy}
                  onPress={() => onCancel(roomId)}
                />
              ) : null}
              {error || waiting ? (
                <AppButton
                  title={t('reveal.refresh')}
                  variant="text"
                  onPress={() => onRefresh?.(roomId)}
                  disabled={!scoped || !onRefresh || busy}
                />
              ) : null}
            </>
          )}
        </View>
        {review && canReview ? (
          <Modal
            transparent
            visible
            animationType="none"
            onRequestClose={() => {
              if (!busy) setReview(false);
            }}
          >
            <View style={styles.scrim}>
              <View style={styles.sheet} accessibilityViewIsModal>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={styles.sheetContent}
                >
                  <AppText variant="titleLarge">
                    {t('reveal.consentTitle')}
                  </AppText>
                  <AppText>{t(detailsPolicy ? 'reveal.detailsConsent' : 'reveal.permanent')}</AppText>
                  <Fact label={t('reveal.nameLabel')} value={preview?.name} />
                  {detailsPolicy ? optionalFields.map(field => {
                    const value = preview?.profile?.[field];
                    const selected = fields.includes(field);
                    const label = t(`reveal.field.${field}`);
                    if (field === 'profilePhoto' && !value) return null;
                    if (!value) return <Fact key={field} label={label} value={t('reveal.notProvided')} />;
                    return (
                      <Pressable
                        key={field}
                        accessibilityRole="checkbox"
                        accessibilityLabel={field === 'profilePhoto'
                          ? t('reveal.shareOptional', { field: label })
                          : t('reveal.shareField', { field: label, value })}
                        accessibilityState={{ checked: selected, disabled: busy }}
                        disabled={busy}
                        onPress={() => setFields(previous => previous.includes(field)
                          ? previous.filter(key => key !== field)
                          : [...previous, field])}
                        style={[styles.check, styles.fieldCheck, selected && styles.checked]}
                      >
                        <View style={styles.optionalCopy}>
                          <AppText variant="labelSmall" color={colors.textSecondary}>{t('reveal.shareOptional', { field: label })}</AppText>
                          {field === 'profilePhoto'
                            ? <AliasAvatar alias={preview.name} size={44} photo={value} />
                            : <AppText variant="bodyMedium">{value}</AppText>}
                        </View>
                        <View style={[styles.checkBox, selected && styles.selectedBox]}>{selected ? <ReadySeal /> : null}</View>
                      </Pressable>
                    );
                  }) : null}
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityLabel={t('reveal.acknowledge')}
                    accessibilityState={{
                      checked: acknowledged,
                      disabled: busy,
                    }}
                    disabled={busy}
                    onPress={() => setAcknowledged(v => !v)}
                    style={[styles.check, styles.fieldCheck, acknowledged && styles.checked]}
                  >
                    <AppText style={styles.optionalCopy}>{t('reveal.acknowledge')}</AppText>
                    <View style={[styles.checkBox, acknowledged && styles.selectedBox]}>
                      {acknowledged ? <ReadySeal /> : null}
                    </View>
                  </Pressable>
                  <AppButton
                    title={t('reveal.confirm')}
                    disabled={!canSubmit}
                    loading={busy}
                    onPress={() => {
                      if (canSubmit)
                        onConsent(roomId, {
                          nameVersion: preview.nameVersion,
                          epoch: preview.epoch,
                          ...(detailsPolicy ? { fields: ['displayName', ...fields] } : {}),
                        });
                    }}
                  />
                  <AppButton
                    title={t('reveal.keep')}
                    variant="text"
                    disabled={busy}
                    onPress={() => setReview(false)}
                  />
                </ScrollView>
              </View>
            </View>
          </Modal>
        ) : null}
      </ScrollView>
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, padding: 0 },
  content: {
    paddingHorizontal: 20,
    paddingTop: 0,
    paddingBottom: 24,
    gap: 14,
    flexGrow: 1,
  },
  appbar: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: -14,
  },
  barIcon: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
  },
  barPressed: { backgroundColor: colors.lavenderPressed },
  barTitle: { flex: 1, textAlign: 'center', fontSize: 14 },
  heroWrap: { paddingHorizontal: 6, paddingTop: 4, alignItems: 'center' },
  heroTitle: {
    fontSize: 30,
    lineHeight: 34,
    letterSpacing: -0.6,
    maxWidth: 330,
  },
  heroCopy: { maxWidth: 320, lineHeight: 22 },
  stage: {
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 236,
    marginVertical: 2,
  },
  waves: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambientRing: {
    position: 'absolute',
    borderWidth: 1.4,
    borderColor: '#A98FF5',
    backgroundColor: '#EDE7FA26',
  },
  curveWrap: {
    position: 'absolute',
    width: '56%',
    height: 70,
  },
  idleCurve: { opacity: 0.45 },
  threadLight: { position: 'absolute', top: 0, width: 52, height: 70, overflow: 'hidden' },
  threadDuplicate: { position: 'absolute', top: 0, height: 70 },
  idleSpark: { opacity: 0.5 },
  pair: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 28,
    paddingHorizontal: 6,
    paddingVertical: 14,
    width: '100%',
  },
  animal: {
    flex: 1,
    maxWidth: 146,
    minWidth: 0,
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 14,
    paddingHorizontal: 10,
    backgroundColor: '#FFFFFFEB',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#DFD3FA',
    elevation: 3,
    shadowColor: colors.primary,
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
  },
  cardPulse: { borderColor: '#C5AEF7' },
  seal: {
    position: 'absolute',
    right: -7,
    top: -8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  portrait: {
    width: 84,
    height: 84,
    justifyContent: 'center',
    alignItems: 'center',
  },
  aliasPortrait: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardRole: { marginTop: 4, textAlign: 'center' },
  cardCaption: {
    alignSelf: 'stretch',
    justifyContent: 'center',
    marginTop: 2,
    minHeight: 36,
  },
  cardName: { textAlign: 'center', fontWeight: '600' },
  profileDetail: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, marginTop: 6 },
  detailValue: { flexShrink: 1 },
  optionalCopy: { flex: 1, paddingRight: 8 },
  checkBox: { width: 24, height: 24, borderWidth: 1, borderColor: colors.outline, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  selectedBox: { backgroundColor: colors.primary, borderColor: colors.primary },
  connectionCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  wave: {
    position: 'absolute',
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 1.5,
    borderColor: colors.accent,
    backgroundColor: '#9274F414',
  },
  waitingRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: colors.accent,
  },
  statusPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#FFFFFFD9',
    borderWidth: 1,
    borderColor: colors.lavender,
  },
  waitingPill: {
    backgroundColor: '#F7F2FF',
    borderColor: '#D3BDF9',
  },
  waitingDots: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  waitingDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primary,
  },
  confirmedPill: {
    backgroundColor: '#F3EBFF',
    borderColor: '#C5AEF7',
  },
  ownPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    backgroundColor: '#FFFFFFE0',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DFD3FA',
  },
  missingProfile: {
    gap: spacing.sm,
    padding: 14,
    backgroundColor: '#FFFFFFE0',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#DFD3FA',
  },
  previewCopy: { flex: 1, minWidth: 0, gap: 2 },
  actions: {
    marginTop: 'auto',
    paddingTop: 8,
    gap: 8,
  },
  primaryAction: { minHeight: 52, borderRadius: 14 },
  secondaryAction: {
    minHeight: 50,
    borderRadius: 14,
    backgroundColor: '#FFFFFFCC',
    borderColor: 'transparent',
  },
  secondaryActionText: { color: colors.primary },
  center: { textAlign: 'center' },
  scrim: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: colors.surface,
    maxHeight: '90%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  sheetContent: { padding: 24, paddingBottom: 40, gap: 16 },
  check: { minHeight: 48, padding: 12, borderRadius: 12 },
  fieldCheck: { flexDirection: 'row', alignItems: 'center' },
  checked: { backgroundColor: colors.lavender },
});
