import React from 'react';
import { StyleSheet, View } from 'react-native';
import AppText from './AppText';
import { colors, spacing } from '../theme';

/** Introductory copy only. Keep forms, navigation and long-form content outside.
 * Children preserve an optional presentation accessory, such as a Ready countdown.
 * Text wraps and scales natively; punctuation stays owned by translations.
 */
export default function HeroHeading({
  title,
  body,
  titleStyle,
  bodyStyle,
  bodyVariant = 'bodyLarge',
  accessibilityLabel,
  children,
}) {
  return (
    <View style={styles.hero}>
      <AppText
        variant="headline"
        accessibilityRole="header"
        accessibilityLabel={accessibilityLabel}
        style={[titleStyle, styles.text]}
      >
        {title}
      </AppText>
      {children}
      {body ? (
        <AppText
          variant={bodyVariant}
          color={colors.textSecondary}
          style={[bodyStyle, styles.text]}
        >
          {body}
        </AppText>
      ) : null}
    </View>
  );
}
const styles = StyleSheet.create({
  hero: { alignSelf: 'stretch', gap: spacing.md },
  text: { textAlign: 'center', alignSelf: 'center', width: '100%' },
});
