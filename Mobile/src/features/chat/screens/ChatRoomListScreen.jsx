import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { AppText, ScreenContainer } from '../../../shared/ui';
import { colors } from '../../../shared/theme';
import { useTranslation } from '../../../shared/i18n';
import ChatRoomRow from '../components/ChatRoomRow';
import ChatFeedback from '../components/ChatFeedback';
import { uniqueById } from '../components/presentation';
import { revealAccess } from '../integration/revealAccess';
/** Caller accumulates pages. Only near-end list events request the next opaque cursor. */
export default function ChatRoomListScreen({
  rooms = [],
  reveals = {},
  nextCursor = null,
  loading = false,
  error = false,
  onLoadMore,
  onRetry,
  onOpenRoom,
  summariesByRoomId = {},
  privateLabelsByRoomId = {},
  safeAreaEdges,
  filter: suppliedFilter,
  onFilterChange,
  paginationHint,
}) {
  const { t } = useTranslation();
  const [localFilter, setFilter] = useState('All');
  const filter = ['All', 'Active', 'Closed'].includes(suppliedFilter)
    ? suppliedFilter
    : localFilter;
  const [pageError, setPageError] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const requestedCursor = useRef(null);
  const inFlight = useRef(false);
  const canRequest = useRef(true);
  const scrollMetrics = useRef({ y: 0, height: 0, contentHeight: 0 });
  const nearEnd = () => {
    const { y, height, contentHeight } = scrollMetrics.current;
    return height > 0 && contentHeight - y - height <= height * 0.35;
  };
  useEffect(() => {
    requestedCursor.current = null;
    setPageError(false);
  }, [nextCursor, filter]);
  const startPage = () => {
    if (!more || !onLoadMore || loading || inFlight.current) return;
    setPageError(false);
    setPageLoading(true);
    requestedCursor.current = nextCursor;
    canRequest.current = false;
    inFlight.current = true;
    // Callbacks may be synchronous intents or promises. Never retry in a loop.
    try {
      Promise.resolve(onLoadMore(nextCursor))
        .catch(() => setPageError(true))
        .finally(() => {
          inFlight.current = false;
          setPageLoading(false);
        });
    } catch {
      inFlight.current = false;
      setPageLoading(false);
      setPageError(true);
    }
  };
  const requestNextPage = () => {
    if (
      error ||
      pageError ||
      !canRequest.current ||
      requestedCursor.current === nextCursor
    )
      return;
    startPage();
  };
  const retry = () => {
    if (pageError) startPage();
    else {
      requestedCursor.current = null;
      canRequest.current = true;
      if (retrying || !onRetry) return;
      setRetrying(true);
      Promise.resolve().then(onRetry).catch(() => {}).finally(() => setRetrying(false));
    }
  };
  const visible = uniqueById(rooms, 'roomId').filter(
    room => filter === 'All' || room.status === filter,
  );
  const more = typeof nextCursor === 'string' && nextCursor.length > 0;
  return (
    <ScreenContainer
      edges={safeAreaEdges}
      insetBackgroundColor={colors.surface}
      style={styles.surface}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <AppText
          variant="display"
          accessibilityRole="header"
          style={styles.title}
        >
          {t('chat.title')}
        </AppText>
        <View style={styles.filters}>
          {['All', 'Active', 'Closed'].map(value => (
            <Pressable
              key={value}
              accessibilityRole="button"
              accessibilityLabel={t('chat.' + value.toLowerCase())}
              accessibilityState={{ selected: filter === value }}
              onPress={() => {
                canRequest.current = true;
                setFilter(value);
                onFilterChange?.(value);
              }}
              style={({ pressed }) => [
                styles.filter,
                filter === value && styles.selected,
                pressed && styles.filterPressed,
              ]}
            >
              <AppText
                variant="labelLarge"
                color={filter === value ? colors.primary : colors.textSecondary}
                style={styles.filterLabel}
              >
                {t('chat.' + value.toLowerCase())}
              </AppText>
            </Pressable>
          ))}
        </View>
        {paginationHint ? (
          <AppText variant="labelSmall" color={colors.textSecondary}>
            {paginationHint}
          </AppText>
        ) : null}
      </View>
      {error || pageError || retrying ? (
        <ChatFeedback style={styles.notice} pending={retrying || loading || pageLoading}
          onRetry={(pageError ? onLoadMore : onRetry) ? retry : undefined}>
          {retrying ? t('chat.loading') : pageError ? t('chat.inboxMoreError')
            : typeof error === 'string' && error !== t('chat.error') ? error : t('chat.inboxError')}
        </ChatFeedback>
      ) : null}
      {loading && !rooms.length && !retrying && !error && !pageError ? (
        <View style={styles.feedback}>
          <ActivityIndicator color={colors.primary} />
          <AppText color={colors.textSecondary} style={styles.empty}>
            {t('chat.loading')}
          </AppText>
        </View>
      ) : null}
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.rows}
        data={visible}
        extraData={reveals}
        onScrollBeginDrag={() => {
          canRequest.current = true;
          // Also works when a short/filtered page cannot scroll out of FlatList's end threshold.
          if (nearEnd()) requestNextPage();
        }}
        onLayout={event => {
          scrollMetrics.current.height = event.nativeEvent.layout.height;
        }}
        onContentSizeChange={(_width, height) => {
          scrollMetrics.current.contentHeight = height;
        }}
        onScroll={event => {
          const { contentOffset, layoutMeasurement, contentSize } =
            event.nativeEvent;
          // Includes accessibility-driven scrolling; appended data alone does not re-arm a request.
          const moved = Math.abs(contentOffset.y - scrollMetrics.current.y) > 1;
          scrollMetrics.current = {
            y: contentOffset.y,
            height: layoutMeasurement.height,
            contentHeight: contentSize.height,
          };
          if (moved) {
            canRequest.current = true;
            if (nearEnd()) requestNextPage();
          }
        }}
        scrollEventThrottle={100}
        onEndReached={requestNextPage}
        onEndReachedThreshold={0.35}
        keyExtractor={item => item.roomId}
        renderItem={({ item }) => (
          <ChatRoomRow
            room={item}
            access={revealAccess(item, Object.hasOwn(reveals, item.roomId) ? reveals[item.roomId] : undefined)}
            privateDisplayLabel={
              privateLabelsByRoomId &&
              Object.hasOwn(privateLabelsByRoomId, item.roomId)
                ? privateLabelsByRoomId[item.roomId]
                : undefined
            }
            summary={
              Object.hasOwn(summariesByRoomId, item.roomId)
                ? summariesByRoomId[item.roomId]
                : undefined
            }
            onOpen={onOpenRoom}
          />
        )}
        ListEmptyComponent={
          !loading && !error && !pageError ? (
            <AppText color={colors.textSecondary} style={styles.empty}>
              {t(
                more || filter !== 'All' ? 'chat.filteredEmpty' : 'chat.empty',
              )}
            </AppText>
          ) : null
        }
        ListFooterComponent={
          more && (loading || pageLoading) ? (
            <ActivityIndicator
              color={colors.primary}
              accessibilityLabel={t('chat.loading')}
            />
          ) : null
        }
      />
    </ScreenContainer>
  );
}
const styles = StyleSheet.create({
  surface: { backgroundColor: colors.surface },
  content: { flex: 1, padding: 0 },
  header: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 16,
    gap: 14,
    backgroundColor: colors.surface,
  },
  title: { letterSpacing: -0.55 },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filter: {
    minWidth: 48,
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    backgroundColor: colors.background,
  },
  selected: { backgroundColor: colors.lavender },
  filterLabel: {
    textAlign: 'center',
  },
  filterPressed: { backgroundColor: colors.lavenderPressed },
  list: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  rows: { paddingHorizontal: 24, paddingBottom: 16 },
  feedback: { paddingTop: 16, paddingHorizontal: 24 },
  notice: { marginHorizontal: 24, marginBottom: 8 },
  empty: { paddingVertical: 16, textAlign: 'center' },
});
