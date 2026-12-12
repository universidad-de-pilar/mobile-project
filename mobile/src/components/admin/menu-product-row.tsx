import { StyleSheet, Text, View } from 'react-native';

import { IconButton } from '@/components/admin/icon-button';
import { Thumb } from '@/components/admin/product-row';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import { formatPrice } from '@/lib/format-price';

type MenuProductRowProps = {
  position: number;
  name: string;
  /** Nombre de la categoría, para las etiquetas accesibles de las acciones. */
  groupName: string;
  /** Producto del catálogo; sin él (sin categoría o fuera del catálogo) no hay miniatura, SKU ni precio. */
  product?: Product;
  showThumb: boolean;
  /** Precio base en su propia columna; si no, va al final del subtítulo. */
  priceColumn: boolean;
  canUpdate: boolean;
  busy: boolean;
  isFirst: boolean;
  isLast: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
};

/** Fila de un producto en el detalle del editor de menú. */
export function MenuProductRow({
  position,
  name,
  groupName,
  product,
  showThumb,
  priceColumn,
  canUpdate,
  busy,
  isFirst,
  isLast,
  onMoveUp,
  onMoveDown,
  onRemove,
}: MenuProductRowProps) {
  const subtitle = product
    ? [product.sku, product.product_type === 'combo' ? 'Combo' : null, priceColumn ? null : formatPrice(product.price)]
        .filter(Boolean)
        .join(' · ')
    : '';
  return (
    <View style={styles.row}>
      <Text style={styles.position}>{position}</Text>
      {showThumb ? <Thumb uri={product?.image_url ?? null} /> : null}
      <View style={styles.info}>
        <Text numberOfLines={1} style={styles.name}>{name}</Text>
        {subtitle ? <Text numberOfLines={1} style={styles.meta}>{subtitle}</Text> : null}
      </View>
      {priceColumn ? (
        <View style={styles.priceCell}>
          {product ? (
            <>
              <Text style={styles.priceLabel}>Precio base</Text>
              <Text style={styles.price}>{formatPrice(product.price)}</Text>
            </>
          ) : null}
        </View>
      ) : null}
      {canUpdate ? (
        <View style={styles.actions}>
          <IconButton icon="chevron-up" label={`Subir ${name} en ${groupName}`} disabled={isFirst || busy} onPress={onMoveUp} />
          <IconButton icon="chevron-down" label={`Bajar ${name} en ${groupName}`} disabled={isLast || busy} onPress={onMoveDown} />
          <IconButton icon="close" label={`Quitar ${name} de ${groupName}`} disabled={busy} onPress={onRemove} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 60,
    paddingLeft: Spacing.sm,
    paddingRight: Spacing.xs,
    paddingVertical: Spacing.xs,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderLeftWidth: 3,
    borderRadius: Radius.sm,
  },
  position: { width: 20, color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  info: { flex: 1, minWidth: 0, gap: 2 },
  name: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  meta: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  priceCell: { width: 96, alignItems: 'flex-end', gap: 1 },
  priceLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.micro },
  price: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body, fontVariant: ['tabular-nums'] },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
});
