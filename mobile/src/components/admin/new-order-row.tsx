import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { Colors, Fonts, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import { MAX_QUANTITY } from '@/lib/cart-rules';
import { formatPrice } from '@/lib/format-price';

/** Alto fijo (incluye el borde): permite getItemLayout. Entran 2 líneas de nombre + precio. */
export const ROW_HEIGHT = 72;

type NewOrderRowProps = {
  product: Product;
  /** Precio vigente calculado por el alta (zona y reloj del local). */
  price: string;
  quantity: number;
  disabled: boolean;
  /** Solo en "Todas": se muestra junto al precio. */
  categoryName?: string;
  onChange: (product: Product, quantity: number) => void;
  /** Producto con grupos: abre la hoja para elegir la configuración antes de agregar. */
  onConfigure: (product: Product) => void;
};

export const NewOrderRow = memo(function NewOrderRow({
  product,
  price,
  quantity,
  disabled,
  categoryName,
  onChange,
  onConfigure,
}: NewOrderRowProps) {
  const hasOptions = product.combo !== null || product.option_groups.length > 0;
  return (
    <View style={styles.row}>
      <View style={styles.text}>
        <Text numberOfLines={2} style={styles.name}>{product.name}</Text>
        <Text numberOfLines={1} style={styles.price}>
          {categoryName ? `${formatPrice(price)} · ${categoryName}` : formatPrice(price)}
          {hasOptions && quantity > 0 ? ` · en la orden: ${quantity}` : ''}
        </Text>
      </View>
      {hasOptions ? (
        <Button
          title={product.combo ? 'Configurar' : 'Elegir'}
          variant="secondary"
          size="compact"
          disabled={disabled}
          accessibilityLabel={product.combo ? `Configurar ${product.name}` : `Elegir opciones de ${product.name}`}
          onPress={() => onConfigure(product)}
        />
      ) : (
        <Stepper
          tone="neutral"
          value={quantity}
          // Mientras se envía, min = max = valor deshabilita ambos botones.
          min={disabled ? quantity : 0}
          max={disabled ? quantity : MAX_QUANTITY}
          itemLabel={product.name}
          onChange={(value) => onChange(product, value)}
        />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    height: ROW_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  text: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body, lineHeight: 19 },
  price: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 16, fontVariant: ['tabular-nums'] },
});
