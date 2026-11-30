import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

/** Preferencia "reducir movimiento" del sistema (en web resuelve prefers-reduced-motion). null = sin resolver. */
export function useReduceMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => active && setReduced(value))
      .catch(() => active && setReduced(false));
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => setReduced(value));
    return () => {
      active = false;
      sub.remove();
    };
  }, []);
  return reduced;
}
