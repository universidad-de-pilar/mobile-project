import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

function documentVisible(): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return true;
  return document.visibilityState !== 'hidden';
}

/** Visibilidad real: pestaña del navegador a la vista o app en primer plano (nativo). */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() =>
    Platform.OS === 'web' ? documentVisible() : AppState.currentState === 'active',
  );

  useEffect(() => {
    if (Platform.OS === 'web') {
      if (typeof document === 'undefined') return;
      const update = () => setVisible(documentVisible());
      document.addEventListener('visibilitychange', update);
      return () => document.removeEventListener('visibilitychange', update);
    }
    const subscription = AppState.addEventListener('change', (next) => setVisible(next === 'active'));
    return () => subscription.remove();
  }, []);

  return visible;
}

/**
 * Pantalla enfocada y realmente visible: pestaña del navegador a la vista o app
 * en primer plano. Sondeo y refrescos solo mientras devuelve true.
 */
export function useScreenActive(): boolean {
  const focused = useIsFocused();
  const visible = usePageVisible();
  return focused && visible;
}
