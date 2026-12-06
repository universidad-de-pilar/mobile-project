import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { MAX_QUANTITY } from '@/lib/cart-rules';
import { formatPrice } from '@/lib/format-price';
import { SIN_TACC_TAG, type ResolvedTag } from '@/lib/product-tags';

import { Button } from './button';
import { Stepper } from './stepper';
import { Layout, Spacing, Typography } from './tokens';
import { useWide } from './use-wide';

export type DetailProduct = {
  /** Identidad estable: la hoja no reinicia la cantidad cuando solo cambia el estado. */
  productId?: string;
  name: string;
  description?: string | null;
  price: string;
  imageUrl?: string | null;
  /** Todas las etiquetas del producto (hasta 5), ya resueltas. */
  tags?: ResolvedTag[];
  /** Fuera de horario: "Agregar" queda deshabilitado y se listan las franjas. */
  disabled?: boolean;
  /** Texto corto "Disponible de ..." cuando `disabled`. */
  availabilityLabel?: string | null;
  /** Ventana efectiva (producto ∩ categoría) ya formateada, una línea por franja. */
  schedules?: string[];
};

/** Chip de etiqueta en la hoja: mismo par soft/text que la tarjeta, un punto más grande. */
function TagChip({ tag }: { tag: ResolvedTag }) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const tint = colors[tag.color.text];
  return (
    <View
      accessible
      accessibilityLabel={tag.label}
      style={[styles.tag, { backgroundColor: colors[tag.color.soft], borderRadius: shapes.chip }]}
    >
      {tag.icon ? <Ionicons name={tag.icon} size={14} color={tint} /> : null}
      <Text numberOfLines={1} style={[styles.tagText, { color: tint, fontFamily: fonts.medium }]}>
        {tag.label}
      </Text>
    </View>
  );
}

type ProductDetailSheetProps = {
  product: DetailProduct | null;
  /** Units that can still be added; 0 disables the add button. */
  maxQuantity: number;
  /** Vista previa del backoffice: el botón Agregar queda deshabilitado. */
  addDisabled?: boolean;
  onClose: () => void;
  onAdd: (quantity: number) => void;
};

export function ProductDetailSheet({ product, maxQuantity, addDisabled = false, onClose, onAdd }: ProductDetailSheetProps) {
  const { colors, fonts, shapes } = useCatalogTokens();
  const wide = useWide();
  const [quantity, setQuantity] = useState(1);

  // Every opening starts at 1; a minute tick that only refreshes availability keeps the quantity.
  const productId = product?.productId ?? null;
  const [prevId, setPrevId] = useState(productId);
  if (productId !== prevId) {
    setPrevId(productId);
    if (productId) setQuantity(1);
  }

  const atMax = addDisabled || maxQuantity < 1;
  const disabled = Boolean(product?.disabled);
  const total = product ? (Number(product.price) * quantity).toFixed(2) : '0';

  return (
    <Modal
      visible={product !== null}
      transparent
      animationType={wide ? 'fade' : 'slide'}
      onRequestClose={onClose}
    >
      <View style={[styles.overlay, wide && styles.overlayWide]}>
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        {product ? (
          <View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surface,
                borderTopLeftRadius: shapes.sheet,
                borderTopRightRadius: shapes.sheet,
              },
              wide && [styles.sheetWide, { borderRadius: shapes.sheet }],
            ]}
          >
            <ScrollView contentContainerStyle={styles.content}>
              <View style={[styles.image, { backgroundColor: colors.accentSoft, borderRadius: shapes.cardImage }]}>
                {product.imageUrl ? (
                  <Image
                    source={{ uri: product.imageUrl }}
                    accessibilityLabel={product.name}
                    style={styles.fill}
                    contentFit="cover"
                  />
                ) : (
                  <Ionicons name="image-outline" size={48} color={colors.accent} />
                )}
              </View>
              <Text style={[styles.name, { color: colors.ink, fontFamily: fonts.title }]}>{product.name}</Text>
              {product.description ? (
                <Text style={[styles.description, { color: colors.muted, fontFamily: fonts.body }]}>{product.description}</Text>
              ) : null}
              <Text style={[styles.price, { color: colors.cta, fontFamily: fonts.bold }]}>{formatPrice(product.price)}</Text>
              {product.tags && product.tags.length > 0 ? (
                <View style={styles.tags}>
                  {product.tags.map((tag) =>
                    tag.code === SIN_TACC_TAG ? (
                      <Image
                        key={tag.code}
                        source={require('@/assets/images/frontend/sin-tacc.png')}
                        accessible
                        accessibilityLabel={tag.label}
                        style={styles.sinTacc}
                        contentFit="contain"
                      />
                    ) : (
                      <TagChip key={tag.code} tag={tag} />
                    ),
                  )}
                </View>
              ) : null}
              {product.disabled ? (
                <View style={styles.unavailable}>
                  <Text
                    accessibilityRole="alert"
                    style={[styles.unavailableTitle, { color: colors.dangerText, fontFamily: fonts.medium }]}
                  >
                    Fuera de horario{product.availabilityLabel ? ` · ${product.availabilityLabel}` : ''}
                  </Text>
                  {product.schedules?.map((line) => (
                    <Text key={line} style={[styles.unavailableSlot, { color: colors.muted, fontFamily: fonts.body }]}>
                      {line}
                    </Text>
                  ))}
                </View>
              ) : atMax ? (
                <Text style={[styles.max, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                  {addDisabled ? 'Vista previa: el pedido no se modifica.' : `Ya tenés el máximo de este producto (${MAX_QUANTITY}).`}
                </Text>
              ) : null}
            </ScrollView>

            <View style={[styles.footer, { borderTopColor: colors.border }]}>
              <Stepper value={quantity} min={1} max={Math.max(1, maxQuantity)} onChange={setQuantity} />
              <Button
                title={`Agregar · ${formatPrice(total)}`}
                disabled={atMax || disabled}
                onPress={() => onAdd(quantity)}
                style={styles.add}
              />
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              onPress={onClose}
              hitSlop={(Layout.minTouchTarget - CLOSE) / 2}
              style={[styles.close, { backgroundColor: colors.surface, borderRadius: shapes.add }]}
            >
              <Ionicons name="close" size={22} color={colors.ink} />
            </Pressable>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const CLOSE = 40;

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 25, 23, 0.5)' },
  overlayWide: { justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  sheet: {
    maxHeight: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    overflow: 'hidden',
  },
  sheetWide: { maxWidth: 520 },
  content: { padding: Spacing.lg, gap: Spacing.sm },
  image: {
    width: '100%',
    aspectRatio: 4 / 3,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    marginBottom: Spacing.sm,
  },
  fill: { width: '100%', height: '100%' },
  name: { fontSize: Typography.heading },
  description: { fontSize: Typography.bodyLarge, lineHeight: 22 },
  price: { fontSize: Typography.subtitle, marginTop: Spacing.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.xs },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
    maxWidth: '100%',
  },
  tagText: { fontSize: Typography.caption, flexShrink: 1 },
  sinTacc: { width: 29, height: 32 },
  max: { fontSize: Typography.body },
  unavailable: { gap: 2 },
  unavailableTitle: { fontSize: Typography.body },
  unavailableSlot: { fontSize: Typography.caption },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
  add: { flex: 1 },
  close: {
    position: 'absolute',
    top: Spacing.md,
    right: Spacing.md,
    width: CLOSE,
    height: CLOSE,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
