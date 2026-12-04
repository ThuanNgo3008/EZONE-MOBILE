import React, { forwardRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { colors, interaction, radii, spacing, typography } from '../theme';
import AppText from './AppText';

/** Native props/ref plus label, helper/error copy and an optional in-field trailingAction. */
const AppTextInput = forwardRef(function AppTextInput(
  {
    label,
    helperText,
    error,
    disabled = false,
    editable = true,
    readOnly = false,
    multiline = false,
    style,
    inputStyle,
    trailingAction,
    accessibilityLabel = label,
    accessibilityHint,
    accessibilityState,
    onFocus,
    onBlur,
    ...props
  },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const blocked = disabled || !editable || readOnly;
  const hint = [accessibilityHint, error || helperText]
    .filter(Boolean)
    .join('. ');
  const input = (
    <TextInput
      ref={ref}
      allowFontScaling
      placeholderTextColor={colors.textSecondary}
      selectionColor={colors.primary}
      underlineColorAndroid="transparent"
      {...props}
      multiline={multiline}
      editable={!blocked}
      readOnly={blocked}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={hint || undefined}
      accessibilityState={{ ...accessibilityState, disabled: blocked }}
      onFocus={event => {
        setFocused(true);
        onFocus?.(event);
      }}
      onBlur={event => {
        setFocused(false);
        onBlur?.(event);
      }}
      style={[
        styles.input,
        multiline && styles.multiline,
        inputStyle,
        trailingAction && styles.withAction,
        focused && !blocked && { borderColor: colors.focusRing },
        error && { borderColor: colors.error },
        blocked && {
          backgroundColor: colors.disabledContainer,
          color: colors.disabledForeground,
        },
      ]}
    />
  );
  return (
    <View style={[styles.wrapper, style]}>
      {label ? <AppText variant="labelLarge">{label}</AppText> : null}
      {trailingAction ? (
        <View style={styles.field}>
          {input}
          <View style={styles.trailingAction}>{trailingAction}</View>
        </View>
      ) : (
        input
      )}
      {error ? (
        <AppText
          variant="bodyMedium"
          color={colors.error}
          accessibilityLiveRegion="polite"
        >
          {error}
        </AppText>
      ) : helperText ? (
        <AppText variant="bodyMedium" color={colors.textSecondary}>
          {helperText}
        </AppText>
      ) : null}
    </View>
  );
});
export default AppTextInput;
const styles = StyleSheet.create({
  wrapper: { gap: spacing.sm },
  field: { position: 'relative' },
  withAction: { paddingRight: 60 },
  trailingAction: {
    position: 'absolute',
    right: 4,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
  },
  input: {
    ...typography.bodyLarge,
    minHeight: interaction.inputHeight,
    borderWidth: interaction.focusBorder,
    borderColor: colors.outline,
    borderRadius: radii.control,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  multiline: { textAlignVertical: 'top' },
});
