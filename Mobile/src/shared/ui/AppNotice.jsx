import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { colors, radii, spacing } from '../theme';
import AppText from './AppText';

const tones = {
  error: [colors.feedbackText, colors.feedbackSurface],
  info: [colors.info, colors.infoContainer],
  warning: [colors.warning, colors.warningContainer],
  danger: [colors.error, colors.errorContainer],
};

/** Localized feedback that stays beside the relevant field, action, or content. */
export default function AppNotice({
  children,
  tone = 'error',
  inline = false,
  pending = false,
  action,
  style,
}) {
  if (!children) return null;
  const [foreground, backgroundColor] = tones[tone];
  return (
    <View style={[styles.notice, !inline && [styles.surface, { backgroundColor }], style]}>
      <View style={styles.row}>
        <View importantForAccessibility="no-hide-descendants" accessible={false}>
          {pending ? <ActivityIndicator size="small" color={foreground} /> : (
            <Svg width={18} height={18} viewBox="0 0 24 24" accessible={false}>
              <Circle cx={12} cy={12} r={9} fill="none" stroke={foreground} strokeWidth={1.8} />
              <Path
                d={tone === 'info' ? 'M12 11v5M12 8h.01' : 'M12 7.5v6M12 16.5h.01'}
                stroke={foreground}
                strokeWidth={2}
                strokeLinecap="round"
              />
            </Svg>
          )}
        </View>
        <AppText variant="bodyMedium" color={foreground} style={styles.text} accessibilityLiveRegion="polite">
          {children}
        </AppText>
      </View>
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.xs },
  surface: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.control,
  },
  row: { flexBasis: 180, flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  text: { flex: 1, minWidth: 0 },
});
