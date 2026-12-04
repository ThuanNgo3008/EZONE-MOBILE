import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
/** Default static until system preference is known; override is for isolated review. */
export default function useReducedMotion(override) {
  const [system, setSystem] = useState(true);
  useEffect(() => {
    let active = true;
    let changed = false;
    const listener = AccessibilityInfo.addEventListener(
      'reduceMotionChanged',
      value => {
        changed = true;
        if (active) setSystem(value);
      },
    );
    AccessibilityInfo.isReduceMotionEnabled()
      .then(value => {
        if (active && !changed) setSystem(value);
      })
      .catch(() => {});
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  return typeof override === 'boolean' ? override : system;
}
