import React, { useEffect, useReducer, useRef } from 'react';
import { ROUTES, NAVIGATORS, TABS, SUPPORT_ROUTES } from './routes';
import { navigateChecked } from './integration';
import { revealAccess } from '../../features/chat/integration/revealAccess';
import {
  revealedAccess,
  roomScope,
} from '../../features/chat/components/presentationAccess';
import { useChatUI } from '../../features/chat/integration/ChatUIProvider';
import {
  ChatRoomListContainer,
  AnonymousChatContainer,
  ChatRoomDetailsContainer,
  ChatHistoryContainer,
  RoomMutationContainer,
  IdentityRevealContainer,
} from '../../features/chat/integration/ChatContainers';

function ChatRoute({ route, navigation, tabRoot }) {
  const { integration, scope, isCurrent, mutationsEnabled } = useChatUI();
  const mounted = useRef(true);
  const revealedNavigation = useRef(false);
  const [, onFocusChange] = useReducer(value => value + 1, 0);
  useEffect(() => {
    const focus = navigation.addListener?.('focus', () => {
      revealedNavigation.current = false;
      onFocusChange();
    });
    const blur = navigation.addListener?.('blur', onFocusChange);
    return () => {
      focus?.();
      blur?.();
    };
  }, [navigation]);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const usable = () => mounted.current && isCurrent() && navigation.isFocused();
  const selected = id => {
    const data = integration.store.getSnapshot();
    return (
      data.rooms[id]?.room || data.list.rooms.find(room => room.roomId === id)
    );
  };
  const selector = ({ route: target }) => {
    const room = selected(target.params?.roomId);
    return roomScope(room, target.params?.roomId)
      ? {
          roomId: room.roomId,
          room,
          access: revealAccess(
            room,
            integration.store.getSnapshot().reveals?.[room.roomId],
          ),
        }
      : null;
  };
  const open = (name, roomId, extraParams = {}) => {
    if (!usable()) return false;
    const room = selected(roomId);
    if (
      !roomScope(room, roomId) ||
      (name === ROUTES.CHAT_HISTORY && room.status !== 'Closed') ||
      (name === ROUTES.ANONYMOUS_CHAT && room.status !== 'Active')
    )
      return false;
    if (name === ROUTES.REVEALED_CHAT && revealedNavigation.current)
      return false;
    const accepted = navigateChecked(
      navigation,
      name,
      { roomId, ...extraParams },
      integration.session.getNavigationSession(),
      selector,
    );
    if (accepted && name === ROUTES.REVEALED_CHAT)
      revealedNavigation.current = true;
    return accepted;
  };
  const openConversation = async roomId => {
    if (!usable()) return;
    const store = integration.store;
    if (store.loadReveal) {
      try {
        const receipt = await store.loadRoom(roomId);
        if (!receipt.accepted || !usable()) return;
        if (selected(roomId)?.status === 'Active')
          await store.loadReveal(roomId).catch(() => {});
      } catch {
        return;
      }
    }
    if (!usable()) return;
    const room = selected(roomId);
    if (!roomScope(room, roomId)) return;
    open(
      room.status === 'Closed'
        ? ROUTES.CHAT_HISTORY
        : store.getSnapshot().reveals?.[roomId]?.value?.status === 'Revealed'
        ? ROUTES.REVEALED_CHAT
        : ROUTES.ANONYMOUS_CHAT,
      roomId,
    );
  };
  const back = () => {
    if (usable() && navigation.canGoBack()) navigation.goBack();
  };
  const continueReveal = id => {
    if (!usable() || id !== route.params?.roomId || revealedNavigation.current)
      return;
    const room = selected(id);
    if (
      !revealedAccess(
        room,
        revealAccess(room, integration.store.getSnapshot().reveals?.[id]),
      )
    )
      return;
    const stack = navigation.getState?.();
    if (stack && navigation.pop) {
      for (let index = stack.index - 1; index >= 0; index -= 1) {
        const entry = stack.routes[index];
        if (
          [ROUTES.ANONYMOUS_CHAT, ROUTES.REVEALED_CHAT].includes(entry.name) &&
          entry.params?.roomId === id
        ) {
          revealedNavigation.current = true;
          navigation.pop(stack.index - index);
          return;
        }
      }
    }
    open(ROUTES.REVEALED_CHAT, id);
  };
  if (!scope) return null;
  if (route.name === ROUTES.CHAT_ROOM_LIST)
    return (
      <ChatRoomListContainer
        safeAreaEdges={tabRoot ? ['top', 'left', 'right'] : undefined}
        focused={navigation.isFocused()}
        onOpenRoom={openConversation}
      />
    );
  const roomId = route.params?.roomId;
  if ([ROUTES.REPORT_USER, ROUTES.UNMATCH_CONFIRMATION].includes(route.name))
    return mutationsEnabled ? (
      <RoomMutationContainer
        roomId={roomId}
        messageId={route.params?.messageId}
        kind={route.name === ROUTES.REPORT_USER ? 'report' : 'unmatch'}
        onBack={back}
        isFocused={usable}
        onClosed={id => {
          if (usable() && id === roomId && selected(id)?.status === 'Closed')
            navigation.replace(ROUTES.CHAT_HISTORY, { roomId: id });
        }}
      />
    ) : null;
  if (route.name === ROUTES.AFFINITY_IDENTITY_REVEAL)
    return (
      <IdentityRevealContainer
        roomId={roomId}
        onBack={back}
        onContinue={continueReveal}
        onEditProfile={() => {
          if (usable())
            navigateChecked(
              navigation,
              ROUTES.EDIT_PROFILE,
              undefined,
              integration.session.getNavigationSession(),
            );
        }}
        isFocused={usable}
      />
    );
  if ([ROUTES.ANONYMOUS_CHAT, ROUTES.REVEALED_CHAT].includes(route.name))
    return (
      <AnonymousChatContainer
        isFocused={usable}
        conversationFocused={navigation.isFocused()}
        roomId={roomId}
        onBack={back}
        onOpenDetails={id => open(ROUTES.CHAT_ROOM_DETAILS, id)}
        onModerationDetails={() => {
          if (usable()) navigation.navigate(SUPPORT_ROUTES.SAFETY);
        }}
      />
    );
  if (route.name === ROUTES.CHAT_HISTORY)
    return <ChatHistoryContainer roomId={roomId} onBack={back} />;
  return (
    <ChatRoomDetailsContainer
      roomId={roomId}
      onBack={back}
      onConversation={openConversation}
      onReveal={id => open(ROUTES.AFFINITY_IDENTITY_REVEAL, id)}
      onHistory={id => open(ROUTES.CHAT_HISTORY, id)}
      onReport={id => open(ROUTES.REPORT_USER, id)}
      onUnmatchConfirmation={id => open(ROUTES.UNMATCH_CONFIRMATION, id)}
      onConversations={() => {
        if (usable())
          navigation.navigate(NAVIGATORS.MAIN_TABS, { screen: TABS.CHATS });
      }}
    />
  );
}
export const CHAT_ROUTE_COMPONENTS = Object.freeze(
  Object.fromEntries(
    [
      ROUTES.CHAT_ROOM_LIST,
      ROUTES.ANONYMOUS_CHAT,
      ROUTES.CHAT_ROOM_DETAILS,
      ROUTES.CHAT_HISTORY,
      ROUTES.AFFINITY_IDENTITY_REVEAL,
      ROUTES.REVEALED_CHAT,
      ROUTES.REPORT_USER,
      ROUTES.UNMATCH_CONFIRMATION,
    ].map(name => [name, ChatRoute]),
  ),
);
