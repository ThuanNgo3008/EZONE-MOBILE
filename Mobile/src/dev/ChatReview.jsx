import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '../shared/ui';
import { useTranslation } from '../shared/i18n';
import { colors, spacing } from '../shared/theme';
import List from '../features/chat/screens/ChatRoomListScreen';
import Chat from '../features/chat/screens/AnonymousChatScreen';
import Details from '../features/chat/screens/ChatRoomDetailsScreen';
import History from '../features/chat/screens/ChatHistoryScreen';
import {
  chatRooms,
  chatMessages,
  conversationNumbersByRoomId,
} from './chatFixtures';
/** Developer-only fixture controls are deliberately outside each real product screen. */
export default function ChatReview({ kind, onBack }) {
  const { language, t } = useTranslation();
  const [view, setView] = useState(kind);
  const [roomId, setRoomId] = useState(
    kind === 'history' ? 'preview-room-c' : 'preview-room-a',
  );
  const [mode, setMode] = useState('ready');
  const [older, setOlder] = useState(false);
  const [roomPage, setRoomPage] = useState(0);
  const roomCursor =
    roomPage < 2 ? 'fixture-room-page-' + (roomPage + 2) : null;
  const loadRoomPage = cursor => {
    if (cursor !== roomCursor || cursor === null) return;
    setRoomPage(value => value + 1);
    setEvent('Local room fixture page appended. No server fetch.');
  };
  const listRooms = [
    ...chatRooms,
    ...(roomPage > 0
      ? [
          { ...chatRooms[0], roomId: 'preview-room-f' },
          { ...chatRooms[2], roomId: 'preview-room-e' },
        ]
      : []),
    ...(roomPage > 1 ? [{ ...chatRooms[1], roomId: 'preview-room-g' }] : []),
  ];
  const privateLabelsByRoomId = Object.fromEntries(
    Object.entries(conversationNumbersByRoomId).map(([id, number]) => [
      id,
      t('chat.conversationLabel', { number }),
    ]),
  );
  const [event, setEvent] = useState('');
  const [expanded, setExpanded] = useState(true);
  const base = listRooms.find(item => item.roomId === roomId) || chatRooms[0];
  const room = mode === 'closed' ? { ...base, status: 'Closed' } : base;
  const messages =
    mode === 'empty'
      ? []
      : chatMessages(room.roomId, { long: mode === 'long', older });
  const loading = mode === 'loading';
  const error = mode === 'error';
  const more = () => {
    setOlder(true);
    setEvent(
      'Older fixture page added. Another fixture cursor remains; no server fetch.',
    );
  };
  const format = timestamp =>
    new Intl.DateTimeFormat(language === 'vi' ? 'vi-VN' : 'en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(timestamp));
  const control = (label, press, selected = false) => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={press}
      style={[styles.control, selected && styles.selected]}
    >
      <AppText variant="labelSmall">{label}</AppText>
    </Pressable>
  );
  const common = {
    room,
    loading,
    error,
    onRetry: () => {
      setMode('ready');
      setEvent('Local recovery fixture only.');
    },
    onBack,
  };
  let content;
  if (view === 'list')
    content = (
      <List
        rooms={mode === 'empty' ? [] : listRooms}
        nextCursor={roomCursor}
        privateLabelsByRoomId={privateLabelsByRoomId}
        loading={loading}
        error={error}
        onRetry={common.onRetry}
        onLoadMore={loadRoomPage}
        onOpenRoom={id => {
          setRoomId(id);
          setView(
            listRooms.find(item => item.roomId === id).status === 'Closed'
              ? 'history'
              : 'chat',
          );
        }}
      />
    );
  if (view === 'chat')
    content = (
      <Chat
        {...common}
        messages={messages}
        connectionStatus={
          mode === 'disconnected' ? 'disconnected' : 'connected'
        }
        nextCursor="fixture-message-page-2"
        onLoadOlder={more}
        formatMessageTime={format}
        onRoomActions={() => setView('details')}
        onSend={() =>
          setEvent(
            'Send intent received. No network, delivery or draft clearing.',
          )
        }
      />
    );
  if (view === 'details')
    content = (
      <Details
        {...common}
        safeAreaEdges={['left', 'right', 'bottom']}
        onConversation={() => setView('chat')}
        onReport={() =>
          setEvent('Report callback only. Room status is unchanged.')
        }
        onUnmatchConfirmation={() =>
          setEvent('Confirmation callback only. Unmatch was not executed.')
        }
        onHistory={() => setView('history')}
        onConversations={() => setView('list')}
      />
    );
  if (view === 'history')
    content = (
      <History
        {...common}
        safeAreaEdges={['left', 'right', 'bottom']}
        roomId={room.roomId}
        messages={messages}
        nextCursor="fixture-history-page-2"
        onLoadOlder={more}
        formatMessageTime={format}
      />
    );
  return (
    <View style={styles.root}>
      <View style={styles.chrome}>
        {control(expanded ? 'Hide chat fixtures' : 'Show chat fixtures', () =>
          setExpanded(value => !value),
        )}
        {expanded ? (
          <>
            <AppText variant="labelSmall">
              Synthetic rooms/messages and fixed UTC times. No sessions or
              delivery.
            </AppText>
            <ScrollView horizontal>
              {view === 'list'
                ? control('Fixture: reset room pages', () => setRoomPage(0))
                : null}
              {[
                'ready',
                'loading',
                'empty',
                'error',
                'long',
                'disconnected',
                'closed',
              ].map(value =>
                control(
                  'Chat fixture: ' + value,
                  () => {
                    setMode(value);
                    setEvent('');
                  },
                  mode === value,
                ),
              )}
            </ScrollView>
            <ScrollView horizontal>
              {chatRooms.map((item, index) =>
                control(
                  'Fixture room ' + String.fromCharCode(65 + index),
                  () => {
                    setRoomId(item.roomId);
                    setOlder(false);
                  },
                  item.roomId === roomId,
                ),
              )}
            </ScrollView>
          </>
        ) : null}
        {event ? (
          <AppText variant="labelSmall" accessibilityLiveRegion="polite">
            {event}
          </AppText>
        ) : null}
      </View>
      <View style={styles.product}>{content}</View>
    </View>
  );
}
const styles = StyleSheet.create({
  root: { flex: 1 },
  chrome: {
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outline,
  },
  control: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
  },
  selected: { backgroundColor: colors.lavender },
  product: { flex: 1 },
});
