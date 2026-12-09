import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import { MAX_QUANTITY } from '@/lib/cart-rules';
import {
  comboSelectionErrorMessage,
  comboUnitCents,
  defaultComboChildren,
  toggleChoiceItem,
  type ComboChildSelection,
  type ComboSlotRef,
} from '@/lib/combo-rules';
import { formatCents } from '@/lib/format-price';
import {
  activeOptions,
  defaultSelection,
  groupHint,
  lineUnitCents,
  optionDeltaCents,
  selectionErrorMessage,
  selectionFor,
  setOptionQuantity,
  toggleOption,
  type OptionGroupRef,
  type OptionSelection,
} from '@/lib/option-rules';

type ComboPickerSheetProps = {
  /** Combo a configurar; null cierra la hoja. */
  product: Product | null;
  /** Precio vigente sin recargos (zona y reloj del local). */
  basePrice: string;
  /** Productos por id (menú del local más los hijos traídos aparte) para los grupos de cada hijo. */
  productsById: Map<string, Product>;
  disabled: boolean;
  onClose: () => void;
  /** `price` es el unitario final con todos los recargos, congelado por el alta. */
  onAdd: (
    product: Product,
    price: string,
    quantity: number,
    options: OptionSelection[],
    children: ComboChildSelection[],
  ) => void;
};

/**
 * Hoja de configuración de un combo del alta de órdenes: composición fija visible, slots de
 * elección con su incluido pre-seleccionado, modificadores de cada hijo y precio recalculado.
 */
export function ComboPickerSheet({ product, basePrice, productsById, disabled, onClose, onAdd }: ComboPickerSheetProps) {
  const combo = product?.combo ?? null;
  if (!product || !combo) return null;
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        enabled={Platform.OS !== 'web'}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <Pressable accessible={false} style={StyleSheet.absoluteFill} onPress={onClose} />
        <Picker
          product={product}
          combo={combo}
          basePrice={basePrice}
          productsById={productsById}
          disabled={disabled}
          onClose={onClose}
          onAdd={onAdd}
        />
      </KeyboardAvoidingView>
    </Modal>
  );
}

type PickerProps = Omit<ComboPickerSheetProps, 'product'> & { product: Product; combo: NonNullable<Product['combo']> };

function Picker({ product, combo, basePrice, productsById, disabled, onClose, onAdd }: PickerProps) {
  const groupsOf = (productId: string): readonly OptionGroupRef[] => productsById.get(productId)?.option_groups ?? [];

  // La hoja se monta por producto (key en el padre): el estado arranca con los defaults.
  const initial = defaultComboChildren(combo, groupsOf);
  const [choice, setChoice] = useState<Record<string, string[]>>(() => {
    const selected: Record<string, string[]> = {};
    for (const slot of combo.slots) if (slot.kind === 'choice') selected[slot.slot_id] = [];
    for (const child of initial) {
      if (!child.slot_item_id) continue;
      const slot = combo.slots.find((candidate) => candidate.items.some((item) => item.slot_item_id === child.slot_item_id));
      if (slot) (selected[slot.slot_id] ??= []).push(child.slot_item_id);
    }
    return selected;
  });
  const [childOptions, setChildOptions] = useState<Record<string, OptionSelection[]>>(() => {
    const options: Record<string, OptionSelection[]> = {};
    for (const slot of combo.slots) {
      if (slot.kind === 'fixed') {
        const item = slot.items[0];
        if (item) options[slot.slot_id] = defaultSelectionsOf(groupsOf, item.product_id);
        continue;
      }
      for (const item of slot.items) options[item.slot_item_id] = defaultSelectionsOf(groupsOf, item.product_id);
    }
    for (const child of initial) {
      const key = child.slot_item_id ?? child.slot_id;
      if (key && child.options) options[key] = child.options;
    }
    return options;
  });
  const [own, setOwn] = useState<OptionSelection[]>(() => product.option_groups.flatMap(defaultSelection));
  const [quantity, setQuantity] = useState(1);

  const selectedChildren: ComboChildSelection[] = [];
  for (const slot of combo.slots) {
    if (slot.kind === 'fixed') {
      const item = slot.items[0];
      if (!item) continue;
      const options = childOptions[slot.slot_id] ?? [];
      if (options.length > 0) selectedChildren.push({ slot_id: slot.slot_id, options });
      continue;
    }
    for (const slotItemId of choice[slot.slot_id] ?? []) {
      const options = childOptions[slotItemId] ?? [];
      selectedChildren.push({ slot_item_id: slotItemId, ...(options.length > 0 ? { options } : {}) });
    }
  }

  const baseCents = Math.round(Number(basePrice) * 100);
  const childrenCents = comboUnitCents(0, combo, selectedChildren, groupsOf);
  const unitCents = lineUnitCents(0, product.option_groups, own) + baseCents + childrenCents;
  const error =
    comboSelectionErrorMessage(combo, selectedChildren, groupsOf) ??
    selectionErrorMessage(product.option_groups, own);
  const total = formatCents(unitCents * quantity);

  const toggleChoice = (slot: ComboSlotRef, slotItemId: string) =>
    setChoice((current) => ({
      ...current,
      [slot.slot_id]: toggleChoiceItem(slot, current[slot.slot_id] ?? [], slotItemId),
    }));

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
        <Text style={styles.sectionTitle}>Componentes</Text>
        {combo.slots.map((slot) => (
          <View key={slot.slot_id} style={styles.slot}>
            <View style={styles.slotHead}>
              <Text style={styles.slotName}>{slot.name}</Text>
              <Text style={styles.slotHint}>
                {slot.kind === 'fixed' ? 'Incluido' : slot.max_select === 1 ? 'Elegí uno' : `Elegí hasta ${slot.max_select}`}
              </Text>
            </View>
            {slot.kind === 'fixed' ? (
              <FixedChild slot={slot} options={childOptions[slot.slot_id] ?? []} groupsOf={groupsOf} disabled={disabled} onChange={(next) => setChildOptions((current) => ({ ...current, [slot.slot_id]: next }))} />
            ) : (
              <>
                {slot.items.map((item) => {
                  const selected = (choice[slot.slot_id] ?? []).includes(item.slot_item_id);
                  const delta = Math.round(Number(item.price_delta) * 100);
                  return (
                    <View key={item.slot_item_id} style={styles.childBlock}>
                      <Pressable
                        accessibilityRole={slot.max_select === 1 ? 'radio' : 'checkbox'}
                        accessibilityLabel={item.name}
                        accessibilityState={{ checked: selected, disabled }}
                        aria-checked={selected}
                        disabled={disabled}
                        onPress={() => toggleChoice(slot, item.slot_item_id)}
                        style={[styles.childRow, selected && styles.childRowSelected]}
                      >
                        <Ionicons
                          name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                          size={20}
                          color={selected ? Colors.primary : Colors.muted}
                        />
                        <Text numberOfLines={2} style={styles.childName}>
                          {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
                        </Text>
                        <Text style={styles.childPrice}>{delta > 0 ? `+${formatCents(delta)}` : 'Incluido'}</Text>
                      </Pressable>
                      {selected ? (
                        <View style={styles.childOptions}>
                          <GroupOptions
                            groups={groupsOf(item.product_id)}
                            selections={childOptions[item.slot_item_id] ?? []}
                            disabled={disabled}
                            onChange={(next) => setChildOptions((current) => ({ ...current, [item.slot_item_id]: next }))}
                          />
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </>
            )}
          </View>
        ))}

        {product.option_groups.length > 0 ? (
          <>
            <Text style={styles.sectionTitle}>Opciones del combo</Text>
            <GroupOptions groups={product.option_groups} selections={own} disabled={disabled} onChange={setOwn} />
          </>
        ) : null}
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
          onPress={() => onAdd(product, (unitCents / 100).toFixed(2), quantity, own, selectedChildren)}
          disabled={Boolean(error) || disabled}
          fullWidth
        />
      </View>
    </View>
  );
}

const defaultSelectionsOf = (
  groupsOf: (productId: string) => readonly OptionGroupRef[],
  productId: string,
): OptionSelection[] => groupsOf(productId).flatMap(defaultSelection);

/** Hijo fijo: composición cerrada con sus modificadores configurables (F6-N7). */
function FixedChild({
  slot,
  options,
  groupsOf,
  disabled,
  onChange,
}: {
  slot: ComboSlotRef;
  options: OptionSelection[];
  groupsOf: (productId: string) => readonly OptionGroupRef[];
  disabled: boolean;
  onChange: (next: OptionSelection[]) => void;
}) {
  const item = slot.items[0];
  if (!item) return <Text style={styles.slotHint}>Sin producto asignado.</Text>;
  const delta = Math.round(Number(item.price_delta) * 100);
  const groups = groupsOf(item.product_id);
  return (
    <View style={styles.childBlock}>
      <View style={styles.childRow}>
        <Ionicons name="lock-closed" size={18} color={Colors.muted} />
        <Text numberOfLines={2} style={styles.childName}>
          {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
        </Text>
        <Text style={styles.childPrice}>{delta > 0 ? `+${formatCents(delta)}` : 'Incluido'}</Text>
      </View>
      {groups.length > 0 ? (
        <View style={styles.childOptions}>
          <GroupOptions groups={groups} selections={options} disabled={disabled} onChange={onChange} />
        </View>
      ) : null}
    </View>
  );
}

/** Grupos F5 de un producto (combo o hijo), con los defaults ya marcados por el padre. */
function GroupOptions({
  groups,
  selections,
  disabled,
  onChange,
}: {
  groups: readonly OptionGroupRef[];
  selections: OptionSelection[];
  disabled: boolean;
  onChange: (next: OptionSelection[]) => void;
}) {
  return (
    <>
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
                  Este grupo es obligatorio y no tiene opciones disponibles: el combo no se puede pedir.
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
                    onPress={() => onChange(toggleOption(groups, selections, option.option_id))}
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
                        onChange={(value) => onChange(setOptionQuantity(groups, selections, option.option_id, value))}
                      />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        );
      })}
    </>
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
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  slot: { gap: Spacing.sm },
  slotHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  slotName: { flex: 1, color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  slotHint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  childBlock: { gap: Spacing.sm },
  childRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
  },
  childRowSelected: { borderColor: Colors.primary, backgroundColor: Colors.primarySoft },
  childName: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  childPrice: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  childOptions: { gap: Spacing.md, paddingLeft: Spacing.md },
  group: { gap: Spacing.sm },
  groupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  groupName: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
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
  optionName: { flex: 1, color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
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
