import React from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, spacing } from '../theme';

/** Requires an ancestor SafeAreaProvider. Exclude edges already owned by a navigator.
 * Props: children, scroll, edges, style (safe-area root), contentContainerStyle,
 * scrollViewProps (scroll mode only), testID and other native safe-area View props.
 * Keyboard avoidance is screen-owned; handled taps preserve form/button access.
 */
export default function ScreenContainer({
  children,
  scroll = false,
  edges = ['top', 'right', 'bottom', 'left'],
  style,
  contentContainerStyle,
  insetBackgroundColor,
  scrollViewProps,
  ...props
}) {
  const contentStyle = [styles.content, contentContainerStyle];
  return (
    <SafeAreaView
      {...props}
      edges={edges}
      style={[
        styles.safe,
        style,
        insetBackgroundColor ? { backgroundColor: insetBackgroundColor } : null,
      ]}
    >
      {scroll ? (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          {...scrollViewProps}
          contentContainerStyle={[
            styles.scroll,
            contentStyle,
            scrollViewProps?.contentContainerStyle,
          ]}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={contentStyle}>{children}</View>
      )}
    </SafeAreaView>
  );
}
const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  content: { flexGrow: 1, padding: spacing.lg },
  scroll: { flexGrow: 1 },
});
