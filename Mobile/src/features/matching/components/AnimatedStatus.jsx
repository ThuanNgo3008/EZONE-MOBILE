import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { AppText } from '../../../shared/ui';
import useReducedMotion from './useReducedMotion';
export default function AnimatedStatus({
  text,
  accessibilityLabel = text,
  reducedMotion,
  centered = false,
  variant,
  color,
}) {
  const reduced = useReducedMotion(reducedMotion);
  const [dots, setDots] = useState(1);
  useEffect(() => {
    if (reduced) return;
    const timer = setInterval(() => setDots(value => (value % 3) + 1), 500);
    return () => clearInterval(timer);
  }, [reduced]);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      accessibilityLiveRegion="none"
      style={[styles.status, centered && styles.centered]}
    >
      <View
        testID="ellipsis-measure"
        style={styles.measure}
        importantForAccessibility="no-hide-descendants"
      >
        <AppText variant={variant} color={color} accessible={false}>
          {text + '...'}
        </AppText>
      </View>
      <View
        testID="ellipsis-copy"
        style={styles.copy}
        importantForAccessibility="no-hide-descendants"
      >
        <AppText variant={variant} color={color} accessible={false}>
          {text + '.'.repeat(reduced ? 3 : dots)}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Reserve the complete localized label and three dots. The visible label is a
  // single native Text, avoiding Android baseline/span clipping on language changes.
  status: { alignSelf: 'flex-start', maxWidth: '100%' },
  centered: { alignSelf: 'center' },
  measure: { opacity: 0 },
  copy: { position: 'absolute', top: 0, left: 0, right: 0 },
});
