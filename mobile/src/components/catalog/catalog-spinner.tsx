import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, Text, View } from 'react-native';

import { NEUTRAL_CATALOG_TOKENS } from '@/context/CatalogThemeContext';
import { shouldAnimateSpinner } from '@/lib/spinner-rules';
import { useReduceMotion } from '@/lib/use-reduce-motion';

// Grises fijos: pinta sincrónico, sin depender del tema, de la fuente ni del provider.
const NEUTRAL = NEUTRAL_CATALOG_TOKENS.colors;
const SIZE = 44;

/**
 * Espera del catálogo público: gris neutro hasta que llegan catálogo, tema y
 * fuente. Con "reducir movimiento" el aro queda quieto.
 */
export function CatalogSpinner() {
  const animate = shouldAnimateSpinner(useReduceMotion());
  const [turn] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!animate) return;
    turn.setValue(0);
    const loop = Animated.loop(
      Animated.timing(turn, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [animate, turn]);

  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });

  return (
    <View
      accessible
      accessibilityState={{ busy: true }}
      accessibilityRole="progressbar"
      accessibilityLabel="Cargando catálogo"
      style={[styles.screen, { backgroundColor: NEUTRAL.bg }]}
    >
      <Animated.View
        style={[
          styles.ring,
          { borderColor: NEUTRAL.border, borderTopColor: NEUTRAL.accent },
          animate && { transform: [{ rotate }] },
        ]}
      />
      <Text style={[styles.text, { color: NEUTRAL.muted }]}>Cargando catálogo...</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  ring: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 4 },
  text: { fontSize: 14, textAlign: 'center' },
});
