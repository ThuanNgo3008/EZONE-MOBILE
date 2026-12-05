import React, { useMemo } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { AppText, AppButton } from '../../../shared/ui';
import { useTranslation } from '../../../shared/i18n';
import { colors } from '../../../shared/theme';
import ChatMessage from './ChatMessage';
import ChatFeedback from './ChatFeedback';
import { groupChatMessages, messageDayLabel } from './messageGroups';
/** Read-only transcript primitive. Caller owns authorization and chronological page merging. */
export default function ChatTranscript({
  messages = [],
  myRole,
  formatMessageTime,
  nextCursor = null,
  onLoadOlder,
  loading = false,
  error = false,
  paginationHint,
  olderError,
  loadingOlder,
  onMessageActions,
  onOpenSharing,
  mediaPreviews,
  sharingCards,
}) {
  const { t, language } = useTranslation();
  const grouped = useMemo(() => groupChatMessages(messages), [messages]);
  const time = useMemo(() => new Intl.DateTimeFormat(language, {
    hour: '2-digit', minute: '2-digit',
  }), [language]);
  const loadOlder = olderError || loadingOlder ? (
    <ChatFeedback pending={loadingOlder} onRetry={onLoadOlder ? () => onLoadOlder(nextCursor) : undefined}>
      {t(loadingOlder ? 'chat.loadingOlder' : 'chat.olderError')}
    </ChatFeedback>
  ) : (
    <AppButton
      title={t('chat.more')}
      variant="text"
      disabled={!onLoadOlder || loading}
      onPress={() => onLoadOlder?.(nextCursor)}
    />
  );
  return (
    <FlatList
      style={styles.list}
      contentContainerStyle={styles.content}
      data={grouped}
      keyExtractor={item => item.message.messageId}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      renderItem={({ item: { message: item, separator, showTime } }) => {
        const timeLabel = showTime || separator === 'time'
          ? formatMessageTime?.(item.createdAt) ?? time.format(new Date(item.createdAt))
          : undefined;
        return <View>
          {separator ? (
            <AppText variant="labelSmall" color={colors.textSecondary} style={styles.separator}>
              {separator === 'day' ? messageDayLabel(item.createdAt, language, t) : timeLabel}
            </AppText>
          ) : null}
          <ChatMessage
          message={item}
          onOpenSharing={onOpenSharing}
          mediaPreview={mediaPreviews?.[item.messageId]}
          locationStatus={sharingCards?.locations[item.messageId]}
          onStopLive={sharingCards?.liveMessageId === item.messageId ? sharingCards?.stopLive : undefined}
          onMessageActions={onMessageActions}
          myRole={myRole}
          timeLabel={showTime ? timeLabel : undefined}
          />
        </View>;
      }}
      ListHeaderComponent={
        nextCursor ? (
          paginationHint ? (
            <View style={styles.pagination}>
              <AppText variant="labelSmall" color={colors.textSecondary}>
                {paginationHint}
              </AppText>
              {loadOlder}
            </View>
          ) : (
            loadOlder
          )
        ) : null
      }
      ListEmptyComponent={
        !loading && !error ? <AppText>{t('chat.noMessages')}</AppText> : null
      }
    />
  );
}
const styles = StyleSheet.create({
  list: { flex: 1, backgroundColor: colors.surface },
  content: { paddingTop: 18, paddingHorizontal: 17, paddingBottom: 12 },
  pagination: { gap: 4, marginBottom: 8 },
  separator: { alignSelf: 'center', marginTop: 12, marginBottom: 12 },
});
