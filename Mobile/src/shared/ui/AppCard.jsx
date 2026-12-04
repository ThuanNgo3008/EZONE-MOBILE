import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, elevation, radii, spacing } from '../theme';

/** Quiet non-interactive content surface. Props: native View props, outlined, style, children. */
export default function AppCard({
  children,
  outlined = false,
  style,
  ...props
}) {
  return (
    <View {...props} style={[styles.card, outlined && styles.outlined, style]}>
      {children}
    </View>
  );
}
const styles = StyleSheet.create({
  card: {
    padding: spacing.lg,
    borderRadius: radii.card,
    backgroundColor: colors.surface,
    elevation: elevation.flat,
  },
  outlined: { borderWidth: 1, borderColor: colors.divider },
});
