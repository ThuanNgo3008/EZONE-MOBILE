import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppButton, AppText } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';

export default function ChatFeedback({ children, pending = false, onRetry, style }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.notice, style]}>
      {pending ? <ActivityIndicator size="small" color={colors.primary} accessible={false} /> : (
        <Svg width={19} height={19} viewBox="0 0 24 24" accessible={false}>
          <Circle cx={12} cy={12} r={9} fill="none" stroke={colors.primary} strokeWidth={1.8} />
          <Path d="M12 11v5M12 8h.01" stroke={colors.primary} strokeWidth={2} strokeLinecap="round" />
        </Svg>
      )}
      <AppText variant="labelLarge" color={pending ? colors.textSecondary : colors.primary}
        style={styles.text} accessibilityLiveRegion="polite">
        {children}
      </AppText>
      {onRetry ? <AppButton title={t('chat.retry')} variant="text" disabled={pending} onPress={onRetry} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12,
    paddingVertical: 9, borderRadius: 10, backgroundColor: colors.lavender },
  text: { flex: 1, minWidth: 0 },
});
