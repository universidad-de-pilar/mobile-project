import { Platform } from 'react-native';

type WebKeyEvent = {
  nativeEvent?: { key?: string };
  key?: string;
  preventDefault?: () => void;
  stopPropagation?: () => void;
};

/**
 * En web, Pressable solo activa con Espacio los roles de botón. Radios y switches
 * necesitan manejar Space; Enter sigue disparando el press nativo una sola vez.
 */
export function webSpaceActivation(onActivate: () => void) {
  if (Platform.OS !== 'web') return {};
  return {
    onKeyDown: (event: WebKeyEvent) => {
      const key = event.nativeEvent?.key ?? event.key;
      if (key !== ' ' && key !== 'Spacebar') return;
      event.preventDefault?.();
      event.stopPropagation?.();
      onActivate();
    },
  };
}
