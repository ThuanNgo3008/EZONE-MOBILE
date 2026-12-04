import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AnimalArtwork } from '../shared/artwork';
import { AppText } from '../shared/ui';
import { colors, spacing } from '../shared/theme';
import { EntryLogo } from '../features/auth/components/EntryLayout';

/** Development-only gallery. No animal assignment, room, session or API integration. */
export default function ArtworkReview() {
  const [expression, setExpression] = useState('friendly');
  if (!__DEV__) return null;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <AppText variant="titleMedium">EZone logo size review</AppText>
      <View style={styles.samples}>
        {[36, 55, 120].map(size => (
          <View key={size} style={styles.sample}>
            <View style={{ width: size, height: (size * 48) / 72 }}>
              <View
                style={[
                  styles.logoSample,
                  {
                    left: (size - 72) / 2,
                    top: ((size * 48) / 72 - 48) / 2,
                    transform: [{ scale: size / 72 }],
                  },
                ]}
              >
                <EntryLogo />
              </View>
            </View>
            <AppText variant="labelSmall">{size} dp</AppText>
          </View>
        ))}
      </View>
      <AppText variant="titleMedium">Original SVG artwork review</AppText>
      <AppText variant="bodyMedium">
        Local artwork only. Fox and Panda retain the original 120 × 120
        geometry. Other identifiers use a neutral fallback.
      </AppText>
      <View style={styles.options}>
        {['friendly', 'waiting'].map(value => (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityLabel={'Artwork expression: ' + value}
            accessibilityState={{ selected: expression === value }}
            onPress={() => setExpression(value)}
            style={[styles.option, expression === value && styles.selected]}
          >
            <AppText>{value === 'friendly' ? 'Friendly' : 'Waiting'}</AppText>
          </Pressable>
        ))}
      </View>
      {['Anonymous Fox', 'Anonymous Panda'].map(identifier => (
        <View key={identifier} style={styles.group}>
          <AppText variant="titleSmall">{identifier}</AppText>
          <View style={styles.samples}>
            {[36, 55, 104, 120].map(size => (
              <View key={size} style={styles.sample}>
                <AnimalArtwork
                  identifier={identifier}
                  size={size}
                  expression={expression}
                />
                <AppText variant="labelSmall">{size} dp</AppText>
              </View>
            ))}
          </View>
        </View>
      ))}
      <AppText variant="titleSmall">Transparency on Lavender</AppText>
      <View style={[styles.samples, styles.selected]}>
        <AnimalArtwork
          identifier="Anonymous Fox"
          size={55}
          expression={expression}
        />
        <AnimalArtwork
          identifier="Anonymous Panda"
          size={55}
          expression={expression}
        />
      </View>
      <AppText variant="titleSmall">Unsupported identifier</AppText>
      <AnimalArtwork identifier="unsupported-fixture" size={55} />
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  logoSample: { position: 'absolute', width: 72, height: 48 },
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
    backgroundColor: colors.surface,
    flexGrow: 1,
  },
  group: { gap: spacing.sm },
  samples: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-end',
    gap: spacing.md,
    paddingVertical: spacing.sm,
  },
  sample: { alignItems: 'center', gap: spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  option: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.lavender },
});
