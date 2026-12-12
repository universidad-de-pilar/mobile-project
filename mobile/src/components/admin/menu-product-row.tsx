import { StyleSheet, Text, View } from 'react-native';

import { Thumb } from '@/components/admin/product-row';
import { ReorderActions } from '@/components/admin/reorder-actions';
import { RowCard, RowPosition, RowText } from '@/components/admin/row-card';
import { Colors, Fonts, Typography } from '@/components/ui/mostrador/tokens';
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
    <RowCard
      leading={
        <>
          <RowPosition n={position} />
          {showThumb ? <Thumb uri={product?.image_url ?? null} /> : null}
        </>
      }
      trailing={
        <>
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
            <ReorderActions
              label={`${name} en ${groupName}`}
              removeLabel={`Quitar ${name} de ${groupName}`}
              isFirst={isFirst}
              isLast={isLast}
              disabled={busy}
              onMoveUp={onMoveUp}
              onMoveDown={onMoveDown}
              onRemove={onRemove}
            />
          ) : null}
        </>
      }
    >
      <RowText title={name} subtitle={subtitle} />
    </RowCard>
  );
}

const styles = StyleSheet.create({
  priceCell: { width: 96, alignItems: 'flex-end', gap: 1 },
  priceLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.micro },
  price: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body, fontVariant: ['tabular-nums'] },
});
