import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AppText, AppButton, ScreenContainer } from '../../../shared/ui';
import { colors, spacing } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import ChatTranscript from '../components/ChatTranscript';
import { validId, validRole, nicknameKey } from '../components/presentation';
import ChatPresentationHeader from '../components/ChatPresentationHeader';
/** A route ID is not permission. Only a future authorized adapter supplies room/messages.
 * Never relabel an Active room Closed to enter this screen; never offer write actions.
 */
export default function ChatHistoryScreen({
  roomId,
  room,
  messages = [],
  loading = false,
  error = false,
  nextCursor = null,
  onLoadOlder,
  olderError,
  loadingOlder,
  onRetry,
  onBack,
  formatMessageTime,
  safeAreaEdges,
}) {
  const { t } = useTranslation();
  const usable =
    validId(roomId) &&
    room?.roomId === roomId &&
    room.status === 'Closed' &&
    validRole(room.myRole);
  return (
    <ScreenContainer
      edges={safeAreaEdges}
      style={styles.surface}
      contentContainerStyle={styles.content}
    >
      <ChatPresentationHeader
        title={
          usable ? t(nicknameKey(room.partnerNickname)) : t('history.title')
        }
        subtitle={usable ? t('chat.closed') : undefined}
        showAvatar={usable}
        animalIdentifier={usable ? room.partnerNickname : undefined}
        onBack={onBack}
      />
      {loading || error || !usable ? (
        <View style={styles.feedback}>
          {loading ? (
            <View>
              <ActivityIndicator color={colors.primary} />
              <AppText>{t('chat.loading')}</AppText>
            </View>
          ) : null}
          {error ? (
            <AppText color={colors.error} accessibilityLiveRegion="polite">
              {typeof error === 'string' ? error : t('chat.error')}
            </AppText>
          ) : null}
          {!usable && !loading && !error ? (
            <AppText>{t('history.unavailable')}</AppText>
          ) : null}
          {(error || !usable) && onRetry ? (
            <AppButton
              title={t('chat.retry')}
              variant="text"
              onPress={onRetry}
              disabled={loading}
            />
          ) : null}
        </View>
      ) : null}
      {usable ? (
        <>
          <ChatTranscript
            messages={messages}
            myRole={room.myRole}
            formatMessageTime={formatMessageTime}
            nextCursor={nextCursor}
            onLoadOlder={onLoadOlder}
            olderError={olderError}
            loadingOlder={loadingOlder}
            loading={loading}
            error={error}
            paginationHint={nextCursor ? t('history.more') : undefined}
          />
          <View style={styles.readOnlyNotice}>
            <AppText
              variant="labelSmall"
              color={colors.textSecondary}
              style={styles.noticeCopy}
            >
              {t('chat.readOnly')}
            </AppText>
          </View>
        </>
      ) : null}
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface },
  content: { flex: 1, padding: 0 },
  feedback: { padding: spacing.lg, gap: spacing.sm },
  readOnlyNotice: {
    backgroundColor: colors.lavender,
    paddingHorizontal: 22,
    paddingVertical: 12,
  },
  noticeCopy: { lineHeight: 18 },
});
