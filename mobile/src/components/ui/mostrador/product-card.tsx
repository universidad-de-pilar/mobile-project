import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { SIN_TACC_TAG, cardAccessibilityLabel, type ResolvedTag } from '@/lib/product-tags';

import { useFocusRing } from './focus-ring';
import { Spacing, Typography } from './tokens';

type ProductCardProps = {
  name: string;
  description?: string;
  /** Precio vigente ya formateado, con "Desde" si el producto tiene variantes (F5-N3). */
  price: string;
  /** Precio base tachado, ya formateado; null si no se muestra. */
  previousPrice?: string | null;
  /** Etiqueta accesible "Antes $X, ahora $Y" cuando hay precio anterior. */
  priceAccessibilityLabel?: string | null;
  /** El producto tiene grupos: el "+" abre la hoja para elegir opciones en vez de agregar. */
  chooseOptions?: boolean;
  imageUrl?: string | null;
  /** Etiquetas ya resueltas y recortadas a `cardTagLimit`. */
  tags?: ResolvedTag[];
  /**
   * Reserva la fila de chips (fija, de una línea) aunque este producto no tenga
   * chips, para que todas las tarjetas del catálogo midan lo mismo.
   */
  reserveTagRow?: boolean;
  /** Fuera de horario: el "+" queda inactivo y la tarjeta anuncia el horario. */
  disabled?: boolean;
  /** Texto corto "Disponible de ..." que se muestra cuando `disabled`. */
  availabilityLabel?: string | null;
  /**
   * Reserva la línea de disponibilidad (fija, de una línea) aunque este producto
   * esté disponible, para que todas las tarjetas del catálogo midan lo mismo.
   */
  reserveAvailabilityRow?: boolean;
  onAdd: () => void;
  onPress?: () => void;
};

// Táctil de 44 dp en todas las variantes (requisito de UX).
const ADD_SIZE = 44;

// Métricas del chip: glifo de 14, texto `Typography.small` (12) con lineHeight
// explícito y 2 dp de padding vertical. La fila de chips mide una línea con el
// escalado de fuente máximo permitido; así ninguna tarjeta crece por etiquetas.
const TAG_ICON_SIZE = 14;
const TAG_TEXT_LINE_HEIGHT = 16;
const TAG_CHIP_PADDING_Y = 2;
const TAG_MAX_FONT_SCALE = 1.2;
const TAG_ROW_HEIGHT =
  Math.ceil(Math.max(TAG_ICON_SIZE, TAG_TEXT_LINE_HEIGHT * TAG_MAX_FONT_SCALE)) + TAG_CHIP_PADDING_Y * 2;

// Línea de disponibilidad: mismo criterio de alto fijo que la fila de chips, para
// que una tarjeta fuera de horario no cambie el alto de su fila a 360 px.
const AVAILABILITY_TEXT_LINE_HEIGHT = 16;
const AVAILABILITY_MAX_FONT_SCALE = 1.2;
const AVAILABILITY_ROW_HEIGHT = Math.ceil(AVAILABILITY_TEXT_LINE_HEIGHT * AVAILABILITY_MAX_FONT_SCALE);

/** Chip compacto: glifo + etiqueta. `sin_tacc` no llega acá (se pinta con su PNG). */
function TagChip({ tag }: { tag: ResolvedTag }) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const tint = colors[tag.color.text];
  return (
    <View
      accessible
      accessibilityLabel={tag.label}
      style={[styles.tag, { backgroundColor: colors[tag.color.soft], borderRadius: shapes.chip }]}
    >
      {tag.icon ? <Ionicons name={tag.icon} size={TAG_ICON_SIZE} color={tint} /> : null}
      {/* Tope de escalado: la fila tiene alto fijo y recortaría un texto más grande. */}
      <Text
        numberOfLines={1}
        maxFontSizeMultiplier={TAG_MAX_FONT_SCALE}
        style={[styles.tagText, { color: tint, fontFamily: fonts.medium }]}
      >
        {tag.label}
      </Text>
    </View>
  );
}

export function ProductCard({
  name,
  description,
  price,
  previousPrice = null,
  priceAccessibilityLabel = null,
  chooseOptions = false,
  imageUrl,
  tags,
  reserveTagRow = false,
  disabled = false,
  availabilityLabel = null,
  reserveAvailabilityRow = false,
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

  const sinTacc = tags?.find((tag) => tag.code === SIN_TACC_TAG);
  // La fila de chips no incluye sin_tacc: esa insignia va junto al precio o sobre la imagen.
  const chips = tags?.filter((tag) => tag.code !== SIN_TACC_TAG) ?? [];
  const sinTaccBadge = sinTacc ? (
    <Image
      source={require('@/assets/images/frontend/sin-tacc.png')}
      accessible
      accessibilityLabel={sinTacc.label}
      style={grid ? styles.sinTaccGrid : styles.sinTacc}
      contentFit="contain"
    />
  ) : null;
  const chipRow = chips.length > 0 || reserveTagRow ? (
    <View style={[styles.tags, grid && styles.tagsGrid]}>
      {chips.map((tag) => (
        <TagChip key={tag.code} tag={tag} />
      ))}
    </View>
  ) : null;
  const availabilityRow = reserveAvailabilityRow || (disabled && availabilityLabel) ? (
    <Text
      numberOfLines={1}
      maxFontSizeMultiplier={AVAILABILITY_MAX_FONT_SCALE}
      style={[styles.availability, grid && styles.availabilityGrid, { color: colors.muted, fontFamily: fonts.medium }]}
    >
      {/* El espacio mantiene el alto de la línea reservada en las tarjetas disponibles. */}
      {disabled && availabilityLabel ? availabilityLabel : ' '}
    </Text>
  ) : null;
  const cardLabel = cardAccessibilityLabel(
    name,
    tags ?? [],
    disabled ? availabilityLabel : null,
    priceAccessibilityLabel,
  );
  const priceLabel = price;
  const previousPriceNode = previousPrice ? (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      style={[styles.previousPrice, grid && styles.previousPriceGrid, { color: colors.muted, fontFamily: fonts.body }]}
    >
      {previousPrice}
    </Text>
  ) : null;
  // El "+" de un producto con grupos abre la hoja: el label dice qué va a pasar.
  const addLabel = disabled
    ? `No disponible ahora: ${name}`
    : chooseOptions
      ? `Elegir opciones de ${name}`
      : `Agregar ${name}`;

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
      {grid && sinTaccBadge ? (
        // Insignia con fondo propio en la esquina: nunca texto suelto sobre la foto.
        <View style={[styles.badge, { backgroundColor: colors.surface, borderColor: colors.border }]}>{sinTaccBadge}</View>
      ) : null}
    </View>
  );

  return (
    <View
      style={[
        styles.card,
        styles.cardFill,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.card },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cardLabel}
        onPress={onPress}
        disabled={!onPress}
        {...cardFocus.focusProps}
        style={[
          large ? styles.contentLarge : grid ? styles.contentGrid : styles.contentRow,
          styles.contentFill,
          cardFocus.ringStyle,
        ]}
      >
        {large || grid ? image : null}
        <View style={[styles.info, large && styles.infoLarge]}>
          {grid ? (
            // Grilla: nombre y precio en una línea cada uno, sin descripción; chips debajo del precio.
            <>
              <Text style={[styles.name, { color: colors.ink, fontFamily: fonts.subtitle }]} numberOfLines={1}>
                {name}
              </Text>
              <View
                accessible={Boolean(priceAccessibilityLabel)}
                accessibilityLabel={priceAccessibilityLabel ?? undefined}
                style={[styles.row, styles.rowGrid]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  style={[styles.price, styles.priceGrid, { color: colors.cta, fontFamily: fonts.bold }]}
                >
                  {priceLabel}
                </Text>
                {previousPriceNode}
              </View>
              {chipRow}
              {availabilityRow}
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
              {chipRow}
              {availabilityRow}
              <View
                accessible={Boolean(priceAccessibilityLabel)}
                accessibilityLabel={priceAccessibilityLabel ?? undefined}
                style={styles.row}
              >
                <Text style={[styles.price, { color: colors.cta, fontFamily: fonts.bold }]}>{priceLabel}</Text>
                {previousPriceNode}
                {sinTaccBadge}
              </View>
            </>
          )}
        </View>
      </Pressable>

      {/* Sibling, not a child: a <button> cannot nest inside another <button> on web. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={addLabel}
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPress={onAdd}
        {...addFocus.focusProps}
        style={[
          styles.add,
          grid && styles.addGrid,
          { backgroundColor: disabled ? colors.border : colors.ink, borderRadius: shapes.add },
          addFocus.ringStyle,
        ]}
      >
        <Ionicons name="add" size={24} color={disabled ? colors.muted : colors.surface} />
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
  // La grilla estira la celda al alto de la fila; el card y su contenido llenan
  // esa celda para que todas las tarjetas de una fila midan lo mismo. El
  // porcentaje se ignora mientras la celda mide su contenido y se resuelve al
  // alto definitivo en el layout final (no colapsa como `flex: 1`).
  cardFill: { height: '100%' },
  contentFill: { height: '100%' },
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
    minHeight: ADD_SIZE,
    marginTop: 'auto',
    // Reserva el espacio del botón absoluto para que no pise el precio.
    paddingRight: ADD_SIZE + Spacing.sm,
  },
  // En la grilla, si el precio anterior no entra al lado, baja a la línea siguiente.
  rowGrid: { paddingRight: ADD_SIZE + Spacing.xs, flexWrap: 'wrap', columnGap: Spacing.xs },
  price: { fontSize: Typography.regular },
  priceGrid: { fontSize: Typography.body, flexShrink: 0 },
  previousPrice: {
    fontSize: Typography.small,
    marginLeft: Spacing.xs,
    textDecorationLine: 'line-through',
    flexShrink: 1,
  },
  previousPriceGrid: { marginLeft: 0, fontSize: Typography.micro, flexShrink: 0 },
  // Fila fija de una sola línea: nunca crece por etiquetas. `overflow: hidden`
  // recorta cualquier excedente; los chips se encogen y el texto corta con elipsis.
  tags: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    gap: Spacing.xs,
    height: TAG_ROW_HEIGHT,
    overflow: 'hidden',
  },
  // En la grilla la fila va debajo del precio y reserva la esquina del botón absoluto.
  tagsGrid: { paddingRight: ADD_SIZE + Spacing.xs },
  availability: {
    fontSize: Typography.small,
    lineHeight: AVAILABILITY_TEXT_LINE_HEIGHT,
    height: AVAILABILITY_ROW_HEIGHT,
    includeFontPadding: false,
    flexShrink: 1,
    minWidth: 0,
  },
  availabilityGrid: { paddingRight: ADD_SIZE + Spacing.xs },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: TAG_CHIP_PADDING_Y,
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
  },
  // lineHeight explícito para que el texto entre sin recortarse en la fila fija;
  // sin el padding de fuente de Android el centrado vertical es exacto.
  tagText: {
    fontSize: Typography.small,
    lineHeight: TAG_TEXT_LINE_HEIGHT,
    includeFontPadding: false,
    flexShrink: 1,
    minWidth: 0,
  },
  sinTacc: { width: 22, height: 24, marginLeft: Spacing.sm },
  sinTaccGrid: { width: 20, height: 22 },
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
