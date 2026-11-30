import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';

import { useFocusRing } from './focus-ring';
import { Spacing, Typography } from './tokens';

type ProductCardProps = {
  name: string;
  description?: string;
  price: string;
  imageUrl?: string | null;
  glutenFree?: boolean;
  onAdd: () => void;
  onPress?: () => void;
};

// Táctil de 44 dp en todas las variantes (requisito de UX).
const ADD_SIZE = 44;

export function ProductCard({
  name,
  description,
  price,
  imageUrl,
  glutenFree,
  onAdd,
  onPress,
}: ProductCardProps) {
  const { colors, fonts, shapes, theme } = useCatalogTokens();
  const variant = theme.cardVariant;
  const compact = variant === 'compact';
  const large = variant === 'large';
  const grid = variant === 'grid';
  const cardFocus = useFocusRing(colors.accent);
  const addFocus = useFocusRing(colors.accent);

  const sinTacc = glutenFree ? (
    <Image
      source={require('@/assets/images/frontend/sin-tacc.png')}
      accessible
      accessibilityLabel="Sin TACC"
      style={grid ? styles.glutenFreeGrid : styles.glutenFree}
      contentFit="contain"
    />
  ) : null;

  const image = (
    <View
      style={[
        large ? styles.imageLarge : grid ? styles.imageGrid : compact ? styles.imageCompact : styles.imageRow,
        { backgroundColor: colors.accentSoft, borderRadius: shapes.cardImage },
      ]}
    >
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} accessibilityLabel={name} style={styles.fill} contentFit="cover" />
      ) : (
        <Ionicons
          name="image-outline"
          size={large ? 48 : grid ? 40 : compact ? 24 : 32}
          color={colors.accent}
        />
      )}
      {grid && sinTacc ? (
        // Insignia con fondo propio en la esquina: nunca texto suelto sobre la foto.
        <View style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.border }]}>{sinTacc}</View>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.card }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Ver ${name}`}
        onPress={onPress}
        disabled={!onPress}
        {...cardFocus.focusProps}
        style={[large ? styles.contentLarge : grid ? styles.contentGrid : styles.contentRow, cardFocus.ringStyle]}
      >
        {large || grid ? image : null}
        <View style={[styles.info, large && styles.infoLarge]}>
          {grid ? (
            // Grilla: nombre y precio en una línea cada uno, sin descripción.
            <>
              <Text style={[styles.name, { color: colors.ink, fontFamily: fonts.subtitle }]} numberOfLines={1}>
                {name}
              </Text>
              <View style={[styles.row, styles.rowGrid]}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.price, styles.priceGrid, { color: colors.cta, fontFamily: fonts.bold }]}
                >
                  {price}
                </Text>
              </View>
            </>
          ) : (
            <>
              <Text
                style={[styles.name, { color: colors.ink, fontFamily: fonts.subtitle }]}
                numberOfLines={compact ? 1 : description ? 1 : 2}
              >
                {name}
              </Text>
              {description && !compact ? (
                <Text style={[styles.description, { color: colors.muted, fontFamily: fonts.body }]} numberOfLines={2}>
                  {description}
                </Text>
              ) : null}
              <View style={styles.row}>
                <Text style={[styles.price, { color: colors.cta, fontFamily: fonts.bold }]}>{price}</Text>
                {sinTacc}
              </View>
            </>
          )}
        </View>
      </Pressable>

      {/* Sibling, not a child: a <button> cannot nest inside another <button> on web. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Agregar ${name}`}
        onPress={onAdd}
        {...addFocus.focusProps}
        style={[
          styles.add,
          grid && styles.addGrid,
          { backgroundColor: colors.ink, borderRadius: shapes.add },
          addFocus.ringStyle,
        ]}
      >
        <Ionicons name="add" size={24} color={colors.surface} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: 'relative',
    borderWidth: 1,
    width: '100%',
    overflow: 'hidden',
  },
  contentRow: { flexDirection: 'row', gap: 14, padding: Spacing.md },
  contentLarge: { gap: Spacing.sm },
  // Imagen cuadrada inscrita en la celda (aspectRatio 1), con aire alrededor.
  contentGrid: { gap: Spacing.sm, padding: Spacing.sm },
  infoLarge: { paddingHorizontal: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.md + ADD_SIZE },
  imageRow: { width: 88, height: 88 },
  imageCompact: { width: 64, height: 64 },
  imageLarge: { width: '100%', aspectRatio: 4 / 3 },
  imageGrid: {
    width: '100%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: { width: '100%', height: '100%' },
  info: { flex: 1, gap: Spacing.xs, minWidth: 0 },
  name: { fontSize: Typography.regular },
  description: { fontSize: Typography.caption },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: ADD_SIZE,
    marginTop: 'auto',
    // Reserva el espacio del botón absoluto para que no pise el precio.
    paddingRight: ADD_SIZE + Spacing.sm,
  },
  rowGrid: { paddingRight: ADD_SIZE + Spacing.xs },
  price: { fontSize: Typography.regular },
  // Un punto menos que el precio normal: los precios largos entran en la celda de 2 columnas.
  priceGrid: { flexShrink: 1, minWidth: 0, fontSize: Typography.bodyLarge },
  glutenFree: { width: 22, height: 24, marginLeft: Spacing.sm },
  glutenFreeGrid: { width: 20, height: 22 },
  badge: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  add: {
    position: 'absolute',
    right: Spacing.md,
    bottom: Spacing.md,
    width: ADD_SIZE,
    height: ADD_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // En la grilla el botón queda alineado con el padding de la celda.
  addGrid: { right: Spacing.sm, bottom: Spacing.sm },
});
