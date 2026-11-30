import { FontDisplay, loadAsync } from 'expo-font';

import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { Lora_500Medium } from '@expo-google-fonts/lora/500Medium';
import { Lora_600SemiBold } from '@expo-google-fonts/lora/600SemiBold';
import { Lora_700Bold } from '@expo-google-fonts/lora/700Bold';
import { Nunito_400Regular } from '@expo-google-fonts/nunito/400Regular';
import { Nunito_600SemiBold } from '@expo-google-fonts/nunito/600SemiBold';
import { Nunito_700Bold } from '@expo-google-fonts/nunito/700Bold';
import { Nunito_800ExtraBold } from '@expo-google-fonts/nunito/800ExtraBold';

import type { ThemeFont } from '@/lib/theme';

// Solo las familias que se descargan bajo demanda. Los assets se piden en loadAsync,
// no al arrancar: el splash raíz sigue esperando solo a DM Sans y Plus Jakarta.
const SOURCES: Partial<Record<ThemeFont, Record<string, number>>> = {
  serif: {
    Lora_400Regular,
    Lora_500Medium,
    Lora_600SemiBold,
    Lora_700Bold,
  },
  rounded: {
    Nunito_400Regular,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
  },
};

/** Carga las caras de la fuente del tema; en web `font-display: swap`. */
export function loadThemeFont(font: ThemeFont): Promise<void> {
  const files = SOURCES[font];
  if (!files) return Promise.resolve();
  const map = Object.fromEntries(
    Object.entries(files).map(([name, uri]) => [name, { uri, display: FontDisplay.SWAP }]),
  );
  return loadAsync(map);
}

/** Todas las caras ya registradas (vuelta a una fuente ya cargada: sin parpadeo). */
export function isThemeFontLoaded(font: ThemeFont, isLoaded: (name: string) => boolean): boolean {
  const files = SOURCES[font];
  return !files || Object.keys(files).every(isLoaded);
}
