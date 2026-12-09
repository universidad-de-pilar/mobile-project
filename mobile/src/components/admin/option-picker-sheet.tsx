import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import { MAX_QUANTITY } from '@/lib/cart-rules';
import { formatCents } from '@/lib/format-price';
import {
  activeOptions,
  defaultSelection,
  groupHint,
  lineUnitCents,
  lineUnitPrice,
  optionDeltaCents,
  selectionErrorMessage,
  selectionFor,
  setOptionQuantity,
  toggleOption,
  type OptionSelection,
} from '@/lib/option-rules';

type OptionPickerSheetProps = {
  /** Producto a configurar; null cierra la hoja. */
  product: Product | null;
  /** Precio vigente sin recargos (zona y reloj del local). */
  basePrice: string;
  disabled: boolean;
  onClose: () => void;
  /** `price` es el unitario final (base + recargos), congelado por el alta. */
  onAdd: (product: Product, price: string, quantity: number, options: OptionSelection[]) => void;
};

/**
 * Hoja de selección del alta de órdenes: grupos del producto con los defaults ya marcados,
 * precio recalculado en vivo (base + recargos) y las mismas reglas que valida el servidor.
 */
export function OptionPickerSheet({ product, basePrice, disabled, onClose, onAdd }: OptionPickerSheetProps) {
  if (!product) return null;
  // La hoja se monta por producto (key en el padre): el estado arranca con sus defaults.
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <Picker product={product} basePrice={basePrice} disabled={disabled} onClose={onClose} onAdd={onAdd} />
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Picker({
  product,
  basePrice,
  disabled,
  onClose,
  onAdd,
}: Omit<OptionPickerSheetProps, 'product'> & { product: Product }) {
  const groups = product.option_groups;
  const [selections, setSelections] = useState<OptionSelection[]>(() => groups.flatMap(defaultSelection));
  const [quantity, setQuantity] = useState(1);
  const baseCents = Math.round(Number(basePrice) * 100);
  const error = selectionErrorMessage(groups, selections);
  const total = formatCents(lineUnitCents(baseCents, groups, selections) * quantity);

  function toggle(optionId: string) {
    setSelections((current) => toggleOption(groups, current, optionId));
  }

  return (
    <View style={styles.sheet}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{product.name}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cerrar"
          onPress={onClose}
          hitSlop={(Layout.minTouchTarget - 40) / 2}
          style={styles.close}
        >
          <Ionicons name="close" size={22} color={Colors.ink} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {groups.map((group) => {
          const chosen = selectionFor(selections, group);
          const options = activeOptions(group);
          return (
            <View key={group.group_id} style={styles.group}>
              <View style={styles.groupHead}>
                <Text style={styles.groupName}>{group.name}</Text>
                <Text style={styles.groupHint}>{groupHint(group)}</Text>
              </View>
              {options.length === 0 ? (
                group.min_select >= 1 ? (
                  <Text style={styles.warning}>
                    Este grupo es obligatorio y no tiene opciones disponibles: el producto no se puede pedir.
                  </Text>
                ) : (
                  <Text style={styles.groupHint}>Sin opciones disponibles.</Text>
                )
              ) : null}
              {options.map((option) => {
                const selected = chosen.find((selection) => selection.option_id === option.option_id);
                const delta = optionDeltaCents(option);
                const max = option.max_quantity ?? 1;
                return (
                  <View key={option.option_id} style={[styles.option, selected && styles.optionSelected]}>
                    <Pressable
                      accessibilityRole={group.selection_type === 'single' ? 'radio' : 'checkbox'}
                      accessibilityLabel={option.name}
                      accessibilityState={{ checked: Boolean(selected), disabled }}
                      aria-checked={Boolean(selected)}
                      disabled={disabled}
                      onPress={() => toggle(option.option_id)}
                      style={styles.optionMain}
                    >
                      <Ionicons
                        name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                        size={20}
                        color={selected ? Colors.primary : Colors.muted}
                      />
                      <Text numberOfLines={2} style={styles.optionName}>{option.name}</Text>
                      <Text style={styles.optionPrice}>{delta > 0 ? `+${formatCents(delta)}` : 'Sin cargo'}</Text>
                    </Pressable>
                    {selected && max > 1 ? (
                      <View style={styles.optionQuantity}>
                        <Text style={styles.optionQuantityLabel}>Cantidad</Text>
                        <Stepper
                          tone="neutral"
                          value={selected.quantity}
                          min={disabled ? selected.quantity : 1}
                          max={disabled ? selected.quantity : max}
                          itemLabel={option.name}
                          onChange={(value) => setSelections((current) => setOptionQuantity(groups, current, option.option_id, value))}
                        />
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      <View style={styles.bottom}>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <View style={styles.totalRow}>
          <View style={styles.quantity}>
            <Text style={styles.quantityLabel}>Cantidad</Text>
            <Stepper
              tone="neutral"
              value={quantity}
              min={disabled ? quantity : 1}
              max={disabled ? quantity : MAX_QUANTITY}
              itemLabel={product.name}
              onChange={setQuantity}
            />
          </View>
          <Text accessibilityLiveRegion="polite" style={styles.total}>{total}</Text>
        </View>
        <Button
          title="Agregar a la orden"
          onPress={() => onAdd(product, lineUnitPrice(basePrice, groups, selections), quantity, selections)}
          disabled={Boolean(error) || disabled}
          fullWidth
        />
      </View>
    </View>
  );
}

const CLOSE = 40;

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 25, 23, 0.5)' },
  sheet: {
    height: '90%',
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    overflow: 'hidden',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    minHeight: 44,
  },
  title: { flex: 1, color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.large },
  close: { width: CLOSE, height: CLOSE, alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  group: { gap: Spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  groupName: { flex: 1, color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  groupHint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  option: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
    overflow: 'hidden',
  },
  optionSelected: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  optionMain: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, minHeight: Layout.minTouchTarget, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm },
  optionName: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  optionPrice: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  optionQuantity: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm },
  optionQuantityLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  warning: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.small, backgroundColor: Colors.primarySoft, borderRadius: Radius.sm, padding: Spacing.sm },
  bottom: { gap: Spacing.sm, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  quantity: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  quantityLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body },
  total: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.heading, fontVariant: ['tabular-nums'] },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
