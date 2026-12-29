import { activateKeepAwakeAsync, deactivateKeepAwake, isAvailableAsync } from 'expo-keep-awake';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * Mantiene la pantalla encendida mientras el componente está montado; si la plataforma no lo
 * soporta, no hace nada. En web el navegador libera el wake lock al ocultar la pestaña y
 * expo-keep-awake no lo vuelve a pedir solo: se vuelve a pedir al volver a visible.
 */
export function useKeepAwakeWhileOpen(tag: string) {
  useEffect(() => {
    let active = true;
    let available: boolean | null = null;
    let needsReacquire = false;

    const acquire = async () => {
      try {
        if (available === null) available = await isAvailableAsync();
        if (!available || !active) return;
        await activateKeepAwakeAsync(tag);
      } catch {
        // Navegador sin Wake Lock o actividad ya destruida: se sigue sin keep-awake.
      }
    };

    void acquire();

    const onVisibilityChange = () => {
      if (Platform.OS !== 'web' || typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        needsReacquire = true;
        return;
      }
      if (!needsReacquire) return;
      needsReacquire = false;
      void acquire();
    };

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    return () => {
      active = false;
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      try {
        void deactivateKeepAwake(tag).catch(() => {});
      } catch {
        // Nada que liberar.
      }
    };
  }, [tag]);
}
