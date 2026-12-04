import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import ScreenShell from '../../../shared/ui/ScreenShell';
import { AppText, AppButton } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
export default function EmailVerificationScreen({
  onResend,
  onRefresh,
  onBack,
  busyAction = null,
  error,
  resendCooldownSeconds = null,
  resendCooldownTotalSeconds = null,
}) {
  const { t } = useTranslation();
  // Caller-owned resend eligibility only. No timer, email delivery or verification inference.
  const known =
    Number.isFinite(resendCooldownSeconds) && resendCooldownSeconds >= 0;
  const seconds = known ? Math.ceil(resendCooldownSeconds) : null;
  const total =
    Number.isFinite(resendCooldownTotalSeconds) &&
    resendCooldownTotalSeconds > 0
      ? resendCooldownTotalSeconds
      : Math.max(seconds || 0, 1);
  const circumference = 2 * Math.PI * 48;
  const cooldownLabel = !known
    ? t('verification.unknown')
    : seconds > 0
    ? t('verification.cooldown', { seconds })
    : t('verification.ready');
  return (
    <ScreenShell
      title={t('verification.title')}
      body={t('verification.body')}
      onBack={onBack}
      compactBack
    >
      <View style={styles.waiting}>
        <View
          style={styles.circle}
          accessible
          accessibilityLabel={cooldownLabel}
        >
          <Svg
            width={120}
            height={120}
            viewBox="0 0 120 120"
            accessible={false}
          >
            <Circle
              cx={60}
              cy={60}
              r={48}
              fill="none"
              stroke={colors.lavender}
              strokeWidth={6}
            />
            {known ? (
              <Circle
                cx={60}
                cy={60}
                r={48}
                fill="none"
                stroke={colors.primary}
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={`${circumference} ${circumference}`}
                strokeDashoffset={
                  circumference * (1 - seconds / Math.max(total, seconds, 1))
                }
                rotation={-90}
                origin="60, 60"
              />
            ) : (
              <Path
                d="M43 49h34v24H43ZM43 49l17 13 17-13"
                fill="none"
                stroke={colors.primary}
                strokeWidth={2}
                strokeLinejoin="round"
              />
            )}
          </Svg>
          {known ? (
            <View
              style={styles.seconds}
              importantForAccessibility="no-hide-descendants"
            >
              <AppText variant="headline">{seconds}</AppText>
            </View>
          ) : null}
        </View>
        <AppText color={colors.textSecondary} style={styles.centered}>
          {cooldownLabel}
        </AppText>
        <View style={styles.pending}>
          <View style={styles.dot} accessible={false} />
          <AppText variant="bodyMedium" style={styles.pendingCopy}>
            {t('verification.pending')}
          </AppText>
        </View>
      </View>
      {error ? (
        <AppText color={colors.error} accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : null}
      <AppButton
        title={t('verification.resend')}
        variant="outlined"
        onPress={() => {
          if (!busyAction && (!known || seconds === 0)) onResend?.();
        }}
        loading={busyAction === 'resend'}
        disabled={!onResend || !!busyAction || (known && seconds > 0)}
      />
      <AppButton
        title={t('verification.refresh')}
        variant="text"
        style={styles.refresh}
        onPress={onRefresh}
        loading={busyAction === 'refresh'}
        disabled={!onRefresh || !!busyAction}
      />
    </ScreenShell>
  );
}
const styles = StyleSheet.create({
  waiting: { alignItems: 'center', gap: 12 },
  circle: {
    width: 120,
    height: 120,
    alignItems: 'center',
    justifyContent: 'center',
  },
  seconds: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  centered: { textAlign: 'center' },
  pending: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: '100%',
  },
  pendingCopy: { flexShrink: 1 },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.secondary,
  },
  refresh: { alignSelf: 'center', maxWidth: '100%' },
});
