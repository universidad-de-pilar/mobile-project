import { Image } from 'expo-image';
import { StyleSheet } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

/**
 * Imagen de fondo del tema: absoluta detrás del contenido; el texto va sobre
 * superficies sólidas. La única excepción es la portada integrada, que usa su
 * propio velo oscuro sobre el banner.
 */
export function CatalogBackground() {
  const { theme } = useCatalogTokens();
  const url = theme.backgroundType === 'image' ? theme.images.background : null;
  if (!url) return null;
  return (
    <Image
      source={{ uri: url }}
      style={styles.fill}
      contentFit="cover"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

const styles = StyleSheet.create({
  fill: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' },
});
