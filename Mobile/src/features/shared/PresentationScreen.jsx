import React from 'react';
import { ScrollView, StatusBar, StyleSheet, View } from 'react-native';
import { AppText, ScreenContainer } from '../../shared/ui';
import HeroHeading from '../../shared/ui/HeroHeading';
import { colors } from '../../shared/theme';
import ChatPresentationHeader from '../chat/components/ChatPresentationHeader';
import { EntryKeyboardLayout } from '../auth/components/EntryLayout';

/** Unmounted feature presentation. Navigation and all business results remain caller-owned. */
export default function PresentationScreen({
  title,
  body,
  navigationTitle = title,
  showHero = true,
  whiteSurface = false,
  onBack,
  safeAreaEdges,
  keyboard = false,
  children,
}) {
  const content = (
    <ScreenContainer
      edges={safeAreaEdges}
      insetBackgroundColor={whiteSurface ? colors.surface : colors.lavender}
      contentContainerStyle={styles.root}
    >
      {whiteSurface ? <StatusBar barStyle="dark-content" /> : null}
      <ChatPresentationHeader title={navigationTitle} onBack={onBack} whiteSurface={whiteSurface} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        contentContainerStyle={styles.content}
      >
        {showHero ? <HeroHeading title={title} body={body} /> : null}
        {children}
      </ScrollView>
    </ScreenContainer>
  );
  return keyboard ? (
    <EntryKeyboardLayout>{content}</EntryKeyboardLayout>
  ) : (
    content
  );
}
export function Feedback({ error, pending }) {
  return error ? (
    <AppText color={colors.error} accessibilityLiveRegion="polite">
      {error}
    </AppText>
  ) : pending ? (
    <AppText color={colors.textSecondary}>{pending}</AppText>
  ) : null;
}
export function Fact({ label, value }) {
  if (typeof value !== 'string' || !value.trim()) return null;
  return (
    <View style={styles.fact}>
      <AppText variant="labelSmall" color={colors.textSecondary}>
        {label}
      </AppText>
      <AppText>{value}</AppText>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1, padding: 0, backgroundColor: colors.surface },
  content: { padding: 24, gap: 20, paddingBottom: 32, flexGrow: 1 },
  fact: {
    gap: 4,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
});
