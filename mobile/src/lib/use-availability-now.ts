import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

/** Granularidad de la reevaluación: el borde de una franja es por minuto. */
export const AVAILABILITY_REFRESH_MS = 60_000;

/**
 * Reloj de la disponibilidad (F2-D-3 B): al montar, cada 60 s y al volver a la
 * app (AppState `active`) o al enfocar la ventana en web. No re-pide el catálogo.
 * `enabled` false cuando el catálogo no tiene franjas: no hay nada que reevaluar.
 */
export function useAvailabilityNow(enabled = true): Date {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (!enabled) return;
    const tick = () => setNow(new Date());
    const interval = setInterval(tick, AVAILABILITY_REFRESH_MS);
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') tick();
    });
    const onFocus = Platform.OS === 'web' ? tick : undefined;
    if (onFocus) window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      appState.remove();
      if (onFocus) window.removeEventListener('focus', onFocus);
    };
  }, [enabled]);

  return now;
}
