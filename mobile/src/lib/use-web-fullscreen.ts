import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';

/** Pantalla completa del navegador para Cocina; en nativo no existe y queda deshabilitada. */
export function useWebFullscreen() {
  const supported = Platform.OS === 'web' && typeof document !== 'undefined' && Boolean(document.fullscreenEnabled);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!supported) return;
    const update = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', update);
    update();
    return () => document.removeEventListener('fullscreenchange', update);
  }, [supported]);

  const toggle = useCallback(() => {
    if (!supported) return;
    try {
      if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => {});
      else void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {
      // Algunos navegadores lo rechazan fuera de un gesto; el botón vuelve a intentarlo.
    }
  }, [supported]);

  return { supported, isFullscreen, toggle };
}
