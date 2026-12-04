import React from 'react';
import { Text } from 'react-native';
import { colors, typography } from '../theme';

/** Scalable system text. Props: native Text props, variant, color and style. */
export default function AppText({
  variant = 'bodyLarge',
  color = colors.text,
  style,
  children,
  ...props
}) {
  return (
    <Text
      allowFontScaling
      {...props}
      style={[typography[variant] || typography.bodyLarge, { color }, style]}
    >
      {children}
    </Text>
  );
}
