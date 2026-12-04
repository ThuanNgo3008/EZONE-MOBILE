import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { colors, interaction, radii, spacing } from '../theme';
import AppText from './AppText';

const variants = {
  primary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
    foreground: colors.onPrimary,
    pressed: colors.primaryPressed,
  },
  secondary: {
    backgroundColor: colors.lavender,
    borderColor: colors.lavender,
    foreground: colors.primary,
    pressed: colors.lavenderPressed,
  },
  outlined: {
    backgroundColor: colors.surface,
    borderColor: colors.outline,
    foreground: colors.primary,
    pressed: colors.surfacePressed,
  },
  text: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    foreground: colors.primary,
    pressed: colors.lavender,
  },
  danger: {
    backgroundColor: colors.error,
    borderColor: colors.error,
    foreground: colors.onPrimary,
    pressed: colors.errorPressed,
  },
};

/** Labeled action. Native Pressable props plus title, variant, loading, disabled, style, textStyle. */
export default function AppButton({
  title,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
  textStyle,
  accessibilityLabel = title,
  accessibilityState,
  ...props
}) {
  const palette = variants[variant] || variants.primary;
  const blocked = disabled || loading;
  const foreground = disabled ? colors.disabledForeground : palette.foreground;
  return (
    <Pressable
      {...props}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{
        ...accessibilityState,
        disabled: blocked,
        busy: loading,
      }}
      disabled={blocked}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: palette.backgroundColor,
          borderColor: palette.borderColor,
        },
        typeof style === 'function' ? style({ pressed }) : style,
        pressed && !blocked && { backgroundColor: palette.pressed },
        disabled && {
          backgroundColor: colors.disabledContainer,
          borderColor: colors.disabledContainer,
        },
      ]}
    >
      <View style={styles.content} accessible={false} pointerEvents="none">
        {loading ? (
          <ActivityIndicator color={foreground} accessible={false} />
        ) : null}
        <AppText
          variant="labelLarge"
          style={[styles.label, textStyle, { color: foreground }]}
        >
          {title}
        </AppText>
      </View>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  button: {
    minHeight: interaction.buttonHeight,
    minWidth: interaction.touchTarget,
    borderWidth: 1,
    borderRadius: radii.control,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    justifyContent: 'center',
  },
  content: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: { flexShrink: 1, textAlign: 'center' },
});
