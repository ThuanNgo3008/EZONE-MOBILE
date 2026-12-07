import { useEffect } from 'react';
import { AppState, DeviceEventEmitter, PermissionsAndroid, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NAVIGATORS, ROUTES } from '../navigation/routes';
import { revealAccess } from '../../features/chat/integration/revealAccess';

const promptKey = '@ezone/preferences/chat-notification-prompt/v1';

async function notificationPermission(signal) {
  if (Platform.OS !== 'android') return false;
  if (Platform.Version < 33) return true;
  const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
  if (await PermissionsAndroid.check(permission)) return true;
  if ((await AsyncStorage.getItem(promptKey)) || signal.aborted) return false;
  const answer = await PermissionsAndroid.request(permission);
  await AsyncStorage.setItem(promptKey, 'shown');
  return answer === PermissionsAndroid.RESULTS.GRANTED;
}

export async function openVerifiedPushRoom({ chatPush, integration, scope, nav, signal }) {
  const current = () => {
    const state = integration.session.getSnapshot();
    return !signal.aborted && state.status === 'authenticated' && state.accountKey === scope;
  };
  if (!scope || !nav?.isReady() || !current()) return false;
  const roomId = await chatPush.takeRoom();
  if (!current() || !roomId) return false;
  const receipt = await integration.store.loadRoom(roomId);
  if (!current() || !receipt.accepted || !nav.isReady()) return false;
  const data = integration.store.getSnapshot();
  const room = data.rooms[roomId]?.room;
  if (room?.roomId !== roomId) return false;
  const screen = room.status === 'Closed' ? ROUTES.CHAT_HISTORY :
    revealAccess(room, data.reveals?.[roomId])?.revealStatus === 'confirmed'
      ? ROUTES.REVEALED_CHAT : ROUTES.ANONYMOUS_CHAT;
  nav.navigate(NAVIGATORS.APP, { screen, params: { roomId } });
  return true;
}

export async function openVerifiedIncomingCall({ chatPush, integration, scope, signal }) {
  const current = () => {
    const state = integration.session.getSnapshot();
    return !signal.aborted && state.status === 'authenticated' && state.accountKey === scope;
  };
  if (!scope || !current() || typeof chatPush.takeCall !== 'function') return false;
  const invitation = await chatPush.takeCall();
  if (!current() || !/^[a-f0-9]{32}$/.test(invitation?.callId || '')) return false;
  const connection = integration.connection;
  connection.setCallingForeground(true);
  const started = await connection.start();
  if (!current() || !started?.accepted) return false;
  return connection.resumeIncomingCall(invitation.callId);
}

export function useChatPush({ chatPush, integration, scope, status, language, navigation }) {
  useEffect(() => {
    if (!chatPush) return;
    if (status === 'signedOut' || status === 'accountIneligible') chatPush.clear();
    if (!scope || status !== 'authenticated') return;

    const work = new AbortController();
    const { signal } = work;
    const nav = navigation.current;
    let registering = false;
    let tokenChanged = false;
    let registrationKey;
    let registeredAt = 0;
    let failedKey;
    let retryAt = 0;
    let retryDelay = 0;
    const register = async () => {
      if (registering || signal.aborted || AppState.currentState !== 'active') return;
      registering = true;
      try {
        await chatPush.prepareChannel?.(language);
        if (signal.aborted) return;
        if (!(await notificationPermission(signal)) || signal.aborted) return;
        const device = await chatPush.prepare();
        if (signal.aborted || !device) return;
        const key = device.token + device.binding + language;
        if ((registrationKey === key && Date.now() - registeredAt < 86400000) ||
            (failedKey === key && Date.now() < retryAt)) return;
        if (failedKey !== key) retryDelay = 0;
        let accepted = false;
        try { accepted = await chatPush.register({ ...device, language }, signal); }
        catch { /* Wait for the next eligible foreground or token event. */ }
        if (accepted) {
          registrationKey = key;
          registeredAt = Date.now();
          failedKey = undefined;
        } else {
          failedKey = key;
          retryDelay = Math.min(120000, Math.max(30000, retryDelay * 2));
          retryAt = Date.now() + retryDelay;
        }
      } catch {
        // Messaging and sign-in are independent of push availability.
      } finally {
        registering = false;
        if (tokenChanged) {
          tokenChanged = false;
          register();
        }
      }
    };
    const open = () => openVerifiedPushRoom({ chatPush, integration, scope, nav: navigation.current, signal }).catch(() => {});
    const openCall = () => openVerifiedIncomingCall({ chatPush, integration, scope, signal }).catch(() => {});
    const focus = AppState.addEventListener('change', value => {
      if (value !== 'active') return;
      open();
      openCall();
      register();
    });
    const tap = DeviceEventEmitter.addListener('EZonePushOpened', open);
    const callTap = DeviceEventEmitter.addListener('EZoneCallPushOpened', openCall);
    const token = DeviceEventEmitter.addListener('EZonePushTokenChanged', () => {
      if (registering) tokenChanged = true;
      else register();
    });
    const unlistenNavigation = nav?.addListener?.('state', open);
    open();
    openCall();
    register();
    return () => {
      work.abort();
      focus.remove();
      tap.remove();
      callTap.remove();
      token.remove();
      unlistenNavigation?.();
    };
  }, [chatPush, integration, scope, status, language, navigation]);
}
