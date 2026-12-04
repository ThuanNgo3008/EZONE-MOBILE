import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { remainingLocationSeconds } from '../data/locationCountdown';

export default function useLocationCountdown(expiresAt, active) {
  const [, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active || !(remainingLocationSeconds(expiresAt, Date.now()) > 0)) return;
    const tick = () => setNow(Date.now());
    const timer = setInterval(() => {
      tick();
      if (remainingLocationSeconds(expiresAt, Date.now()) === 0) clearInterval(timer);
    }, 1000);
    const foreground = AppState?.addEventListener?.('change', state => {
      if (state === 'active') tick();
    });
    return () => {
      clearInterval(timer);
      foreground?.remove();
    };
  }, [expiresAt, active]);
  return active ? remainingLocationSeconds(expiresAt, Date.now()) : null;
}
