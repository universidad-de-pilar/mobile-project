import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import { formatPrice } from '@/lib/format-price';

type ProductRowProps = {
  product: Product & { in_menu?: boolean };
  category?: string;
  /** `table`: fila de la tabla; `card`: tarjeta suelta. */
  layout: 'table' | 'card';
  /** Muestra la columna de SKU (solo tabla ancha). */
  showSku?: boolean;
  onPress?: () => void;
  /** Sin handler (sin permiso) el estado se muestra como etiqueta. */
  onToggleAvailable?: (value: boolean) => void;
  /** Abre el editor del menú del local; solo para productos fuera del menú (owner/root). */
  onPressNotInMenu?: () => void;
  /** Disponible manualmente pero fuera de su horario ahora (solo informativo). */
  outOfSchedule?: boolean;
  saving?: boolean;
  error?: string | null;
};

export function ProductRow({ product, category, layout, showSku, onPress, onToggleAvailable, onPressNotInMenu, outOfSchedule = false, saving, error }: ProductRowProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const table = layout === 'table';
  // Fuera del menú del local no hay estado de agotado: no se puede pedir (F4-N5).
  const inMenu = product.in_menu !== false;
  const soldOut = product.sold_out === true;
  const available = inMenu && !soldOut;
  const status = available ? 'Disponible' : 'Agotado';
  const meta = [category, !showSku && product.sku].filter(Boolean).join(' · ');
  const label = [
    `Editar ${product.name}`,
    !inMenu ? 'no está en el menú de este local' : soldOut ? 'agotado en este local' : '',
    outOfSchedule ? 'fuera de horario' : '',
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={onPress ? label : undefined}
      disabled={!onPress}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [table ? styles.row : styles.card, hovered && onPress && styles.hovered, ringStyle]}
    >
      <View style={styles.main}>
        <Thumb uri={product.image_url} />
        <View style={styles.nameCell}>
          <Text numberOfLines={1} style={[styles.name, !available && styles.unavailable]}>{product.name}</Text>
          {table ? (
            meta ? <Text numberOfLines={1} style={styles.meta}>{meta}</Text> : null
          ) : (
            // En tarjeta el precio va debajo del nombre para no recortarlo en el celular.
            <Text numberOfLines={1} style={styles.meta}>
              <Text style={[styles.cardPrice, styles.numeric]}>{formatPrice(product.price)}</Text>
              {meta ? ` · ${meta}` : ''}
            </Text>
          )}
        </View>
        {showSku ? <Text numberOfLines={1} style={[styles.sku, styles.numeric]}>{product.sku ?? '—'}</Text> : null}
        <View style={[styles.stateCell, !table && styles.autoWidth]}>
          {!inMenu ? (
            onPressNotInMenu ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`No está en el menú de este local: ${product.name}. Abrir el menú del local`}
                onPress={(event) => {
                  event.stopPropagation();
                  onPressNotInMenu();
                }}
                hitSlop={4}
                style={({ hovered }) => [styles.notInMenu, hovered && styles.notInMenuHover]}
              >
                <Ionicons name="information-circle-outline" size={14} color={Colors.ink} />
                <Text style={styles.notInMenuText}>No está en el menú de este local</Text>
              </Pressable>
            ) : (
              <View style={styles.notInMenu}>
                <Text style={styles.notInMenuText}>No está en el menú de este local</Text>
              </View>
            )
          ) : onToggleAvailable ? (
            <>
              <Toggle
                label={`Disponible: ${product.name}`}
                value={available}
                disabled={saving}
                onValueChange={onToggleAvailable}
              />
              {table && !outOfSchedule ? <Text style={styles.stateText}>{status}</Text> : null}
            </>
          ) : outOfSchedule ? null : (
            <View style={[styles.badge, available ? styles.badgeOn : styles.badgeOff]}>
              <Text style={[styles.badgeText, { color: available ? Colors.success : Colors.muted }]}>{status}</Text>
            </View>
          )}
          {inMenu && outOfSchedule ? (
            <View style={styles.outBadge}>
              <Text style={styles.outBadgeText}>Fuera de horario</Text>
            </View>
          ) : null}
        </View>
        {table ? <Text style={[styles.price, styles.numeric]}>{formatPrice(product.price)}</Text> : null}
        {onPress ? <Ionicons name="chevron-forward" size={16} color={Colors.muted} /> : null}
      </View>
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </Pressable>
  );
}

/** Miniatura de 36 px del producto; sin imagen (o con imagen rota) muestra un ícono. */
export function Thumb({ uri }: { uri: string | null }) {
  const [broken, setBroken] = useState(false);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.thumb}>
      {uri && !broken ? (
        <Image source={{ uri }} style={styles.thumbImage} contentFit="cover" onError={() => setBroken(true)} />
      ) : (
        <Ionicons name="image-outline" size={16} color={Colors.muted} />
      )}
    </View>
  );
}

export const PRODUCT_COLUMNS = {
  sku: { flex: 1 },
  state: { width: 220 },
  price: { width: 96 },
} as const;

const styles = StyleSheet.create({
  row: {
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    gap: Spacing.xs,
  },
  card: {
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
    gap: Spacing.xs,
  },
  hovered: { backgroundColor: Colors.subtle },
  main: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: 40 },
  thumb: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: { width: '100%', height: '100%' },
  nameCell: { flex: 2, minWidth: 0, gap: 1 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  unavailable: { color: Colors.muted },
  meta: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.small },
  sku: { ...PRODUCT_COLUMNS.sku, color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  stateCell: { ...PRODUCT_COLUMNS.state, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm },
  autoWidth: { width: 'auto' },
  stateText: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  badge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.pill },
  badgeOn: { backgroundColor: Colors.successSoft },
  badgeOff: { backgroundColor: Colors.subtle },
  badgeText: { fontFamily: Fonts.bold, fontSize: Typography.micro },
  notInMenu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.subtle,
  },
  notInMenuHover: { backgroundColor: Colors.primarySoft },
  notInMenuText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.micro },
  outBadge: { paddingHorizontal: Spacing.sm, paddingVertical: 2, borderRadius: Radius.pill, backgroundColor: Colors.primarySoft },
  outBadgeText: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.micro },
  price: { ...PRODUCT_COLUMNS.price, textAlign: 'right', color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  cardPrice: { color: Colors.ink, fontFamily: Fonts.bold },
  numeric: { fontVariant: ['tabular-nums'] },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small, paddingLeft: 36 + Spacing.md },
});
