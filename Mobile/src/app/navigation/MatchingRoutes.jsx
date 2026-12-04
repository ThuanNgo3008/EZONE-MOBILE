import React, { useEffect, useReducer, useRef, useState } from 'react';
import { usePreventRemove } from '@react-navigation/native';
import { ROUTES, NAVIGATORS, TABS } from './routes';
import { useChatUI } from '../../features/chat/integration/ChatUIProvider';
import { roomScope } from '../../features/chat/components/presentationAccess';
import MatchingExperience from '../../features/matching/integration/MatchingExperience';
import { AppText, ScreenContainer } from '../../shared/ui';
import { useTranslation } from '../../shared/i18n';

function MatchingRoute({ route, navigation, selectedAnimal }) {
  const { integration, scope, isCurrent } = useChatUI();
  const { matching, store } = integration;
  const [, render] = useReducer(x => x + 1, 0);
  const mounted = useRef(true),
    entered = useRef(false),
    redirected = useRef(null),
    exiting = useRef(false),
    handoff = useRef(null),
    opening = useRef(null);
  const [failure, setFailure] = useState(false);
  const { t } = useTranslation();
  useEffect(() => {
    mounted.current = true;
    const remove = matching?.subscribe(render);
    render();
    return () => {
      mounted.current = false;
      remove?.();
    };
  }, [matching]);
  const snapshot = matching?.getSnapshot();
  const usable = () =>
    mounted.current &&
    !!scope &&
    isCurrent() &&
    navigation.isFocused();
  const aligned =
    !!snapshot &&
    (route.name === ROUTES.RANDOM_MATCHING ||
      (route.name === ROUTES.READY_CONFIRMATION &&
        snapshot.reservationId === route.params?.reservationId) ||
      (route.name === ROUTES.MATCH_SUCCESS &&
        (snapshot.room?.roomId === route.params?.roomId ||
          handoff.current?.roomId === route.params?.roomId)));
  const leaseValid = lease =>
    usable() &&
    matching.getSnapshot().attemptId === lease.attemptId &&
    integration.session.getNavigationSession().accountKey === lease.scope;
  const continueToChat = roomId => {
    if (!usable()) return Promise.resolve(false);
    if (opening.current) return opening.current;
    const live = matching.getSnapshot();
    if (
      live.state !== 'matched' ||
      live.room?.roomId !== roomId ||
      route.params?.roomId !== roomId
    )
      return Promise.resolve(false);
    const lease = { roomId, attemptId: live.attemptId, scope };
    opening.current = (async () => {
      try {
        const receipt = await store.loadRoom(roomId);
        if (!receipt.accepted || !leaseValid(lease)) return false;
        const room = store.getSnapshot().rooms[roomId]?.room;
        if (!roomScope(room, roomId) || room.status !== 'Active')
          throw new Error('Room unavailable');
        // Retain a tightly scoped reset lease after consuming local matching
        // state; the reset removes all matching routes from the back stack.
        handoff.current = lease;
        if (!matching.completeHandoff(roomId)) return false;
        store.includeMatchedRoom(roomId);
        navigation.reset({
          index: 1,
          routes: [
            { name: NAVIGATORS.MAIN_TABS, params: { screen: TABS.CHATS } },
            { name: ROUTES.ANONYMOUS_CHAT, params: { roomId } },
          ],
        });
        return true;
      } catch {
        if (usable()) setFailure(true);
        return false;
      } finally {
        opening.current = null;
      }
    })();
    return opening.current;
  };
  const internal = action => {
    const live = matching.getSnapshot(),
      payload = action.payload;
    if (!usable()) return false;
    if (action.type === 'REPLACE')
      return (
        (route.name === ROUTES.RANDOM_MATCHING &&
          payload?.name === ROUTES.READY_CONFIRMATION &&
          live.reservationId === payload.params?.reservationId &&
          !!live.reservationId) ||
        (route.name === ROUTES.READY_CONFIRMATION &&
          payload?.name === ROUTES.MATCH_SUCCESS &&
          live.state === 'matched' &&
          live.room?.roomId === payload.params?.roomId)
      );
    const lease = handoff.current;
    return (
      action.type === 'RESET' &&
      !!lease &&
      leaseValid(lease) &&
      payload?.index === 1 &&
      payload.routes?.length === 2 &&
      payload.routes[0].name === NAVIGATORS.MAIN_TABS &&
      payload.routes[0].params?.screen === TABS.CHATS &&
      payload.routes[1].name === ROUTES.ANONYMOUS_CHAT &&
      payload.routes[1].params?.roomId === lease.roomId
    );
  };
  usePreventRemove(
    !!(
        scope &&
      aligned &&
      navigation.isFocused() &&
      (!!snapshot?.pending ||
        !['idle', 'cancelled', 'expired', 'failed'].includes(snapshot?.state))
    ),
    async ({ data }) => {
      if (!usable()) return;
      if (internal(data.action)) {
        navigation.dispatch(data.action);
        return;
      }
      if (exiting.current) return;
      exiting.current = true;
      setFailure(false);
      const lease = { attemptId: matching.getSnapshot().attemptId, scope };
      try {
        if (
          route.name === ROUTES.MATCH_SUCCESS &&
          snapshot.state === 'matched'
        ) {
          const opened = await continueToChat(snapshot.room.roomId);
          if (!opened && leaseValid(lease)) {
            // A completed room may close/become inaccessible before handoff.
            // Back can dismiss this local result without opening or mutating it.
            matching.completeHandoff(snapshot.room.roomId);
            navigation.dispatch(data.action);
          }
          return;
        }
        const allowed = await matching.requestExit();
        if (allowed && leaseValid(lease)) navigation.dispatch(data.action);
        else if (usable() && matching.getSnapshot().state !== 'matched')
          setFailure(true);
      } catch {
        if (usable()) setFailure(true);
      } finally {
        exiting.current = false;
      }
    },
  );
  useEffect(() => {
    if (!matching || !usable() || !aligned) return;
    const live = matching.getSnapshot();
    if (
      route.name === ROUTES.RANDOM_MATCHING &&
      !entered.current &&
      ['idle', 'expired'].includes(live.state)
    ) {
      entered.current = true;
      matching.start().catch(() => {});
      return;
    }
    if (live.pending) return;
    let name, params;
    if (
      route.name === ROUTES.RANDOM_MATCHING &&
      live.reservationId &&
      !['cancelled', 'expired'].includes(live.state)
    ) {
      name = ROUTES.READY_CONFIRMATION;
      params = { reservationId: live.reservationId };
    } else if (
      route.name === ROUTES.READY_CONFIRMATION &&
      live.state === 'matched'
    ) {
      name = ROUTES.MATCH_SUCCESS;
      params = { roomId: live.room.roomId };
    }
    if (name) {
      const stamp = JSON.stringify([name, params, live.attemptId]);
      if (redirected.current !== stamp) {
        redirected.current = stamp;
        navigation.replace(name, params);
      }
      return;
    }
    if (
      live.state === 'cancelled' &&
      !exiting.current &&
      navigation.canGoBack()
    ) {
      exiting.current = true;
      navigation.goBack();
    }
    // No route mutation follows a timer/animation alone. Only coordinator evidence.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    matching,
    snapshot,
    scope,
    route.name,
    route.params,
    navigation,
    aligned,
  ]);
  if (!matching || !scope || !aligned)
    return (
      <ScreenContainer>
        <AppText>{t('chat.accessUnavailable')}</AppText>
      </ScreenContainer>
    );
  return (
    <>
      <MatchingExperience
        integration={integration}
        selectedAnimal={selectedAnimal}
        onConfirmedRoom={continueToChat}
        onRestart={() => {
          if (usable() && matching.getSnapshot().state === 'expired')
            navigation.replace(matching.getSnapshot().mode === 'Smart' ? ROUTES.SMART_MATCHING : ROUTES.RANDOM_MATCHING);
        }}
      />
      {failure ? (
        <AppText accessibilityLiveRegion="polite">{t('chat.error')}</AppText>
      ) : null}
    </>
  );
}
export const MATCHING_ROUTE_COMPONENTS = Object.freeze(
  Object.fromEntries(
    [
      ROUTES.RANDOM_MATCHING,
      ROUTES.READY_CONFIRMATION,
      ROUTES.MATCH_SUCCESS,
    ].map(name => [name, MatchingRoute]),
  ),
);


