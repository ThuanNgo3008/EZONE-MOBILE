import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

export function useRoomTyping(connection, roomId, scope, enabled) {
  const [foreground, setForeground] = useState(
    () => !AppState?.currentState || AppState.currentState === 'active',
  );
  const activity = useRef({ last: null, timeout: null });
  useEffect(() => {
    const subscription = AppState?.addEventListener?.('change', state =>
      setForeground(state === 'active'),
    );
    return () => subscription?.remove();
  }, []);
  useEffect(() => {
    const current = activity.current;
    return () => {
      clearTimeout(current.timeout);
      if (current.last !== null) connection.setTyping?.(roomId, false, scope);
      current.last = null;
      current.timeout = null;
    };
  }, [connection, roomId, scope, enabled, foreground]);
  const stop = () => {
    const current = activity.current;
    clearTimeout(current.timeout);
    if (current.last !== null) connection.setTyping?.(roomId, false, scope);
    current.last = null;
    current.timeout = null;
  };
  return {
    foreground,
    stop,
    input(text) {
      if (!enabled || !foreground || !text.trim()) {
        stop();
        return;
      }
      const current = activity.current;
      const now = Date.now();
      if (current.last === null || now - current.last >= 1500) {
        current.last = now;
        connection.setTyping?.(roomId, true, scope);
      }
      clearTimeout(current.timeout);
      current.timeout = setTimeout(stop, 2300);
    },
  };
}
