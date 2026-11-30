import { useMemo, useState } from 'react';
import { Platform, type ViewStyle } from 'react-native';

import { Colors } from './tokens';

// Anillo de foco solo en web; en nativo no hay foco de teclado.
// El offset negativo lo dibuja por dentro para que un ScrollView no lo recorte.
// `color` permite teñirlo con la paleta del catálogo; afuera del provider queda el primario actual.
const ringStyle = (color: string): ViewStyle | undefined =>
  Platform.OS === 'web'
    ? ({ outlineStyle: 'solid', outlineWidth: 2, outlineOffset: -2, outlineColor: color } as unknown as ViewStyle)
    : undefined;

// Solo foco de teclado (:focus-visible); un clic con mouse no muestra el anillo.
const isKeyboardFocus = (e: { target?: unknown }) =>
  Boolean((e.target as { matches?: (s: string) => boolean } | undefined)?.matches?.(':focus-visible'));

export function useFocusRing(color: string = Colors.primary) {
  const [focused, setFocused] = useState(false);
  const ring = useMemo(() => (focused ? ringStyle(color) : undefined), [focused, color]);
  return {
    focusProps: { onFocus: (e: { target?: unknown }) => setFocused(isKeyboardFocus(e)), onBlur: () => setFocused(false) },
    ringStyle: ring,
  };
}
