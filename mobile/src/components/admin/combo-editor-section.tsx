import type { Dispatch, SetStateAction } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Checkbox } from '@/components/admin/checkbox';
import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection } from '@/components/admin/form-section';
import { IconButton } from '@/components/admin/icon-button';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Product } from '@/lib/admin-api';
import {
  MAX_COMBO_SLOTS,
  MAX_ITEMS_PER_SLOT,
  MAX_SLOT_ITEM_QUANTITY,
  emptyComboItem,
  emptyComboSlot,
  intFromInput,
  type ComboKind,
  type ComboSlotDraft,
  type ComboSlotItemDraft,
} from '@/lib/combo-rules';
import { unpickableRequiredGroups } from '@/lib/option-rules';

/** Fila del editor de combo: clave local estable para las listas (nunca se envía). */
export type ComboItemForm = ComboSlotItemDraft & { key: string };
export type ComboSlotForm = Omit<ComboSlotDraft, 'items'> & { key: string; items: ComboItemForm[] };

let comboRowId = 0;
const newComboRowKey = (prefix: string) => `${prefix}-${comboRowId++}`;

export const slotFormFrom = (draft: ComboSlotDraft): ComboSlotForm => ({
  ...draft,
  key: newComboRowKey('slot'),
  items: draft.items.map((item) => ({ ...item, key: newComboRowKey('item') })),
});

export const newSlotForm = (kind: ComboKind): ComboSlotForm => slotFormFrom(emptyComboSlot(kind));

/** Mueve una fila una posición; fuera de rango devuelve la misma lista. */
function moveRow<T>(list: T[], index: number, direction: -1 | 1): T[] {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

type ComboEditorSectionProps = {
  wide: boolean;
  sending: boolean;
  slots: ComboSlotForm[];
  onChange: Dispatch<SetStateAction<ComboSlotForm[]>>;
  /** Productos del tenant para elegir hijos (incluye combos, que se excluyen acá). */
  products: Product[];
  /** Producto en edición: no puede ser hijo de sí mismo. */
  productId?: string;
  /** Error local del borrador; lo calcula el formulario para bloquear el guardado. */
  error: string | null;
};

/**
 * Sección "Combo" del editor de producto (F6): hijos fijos con nombre autocompletado y
 * grupos de elección con mín/máx, incluido y modificadores; avisos del diseño (hijo
 * compartido, precio del hijo suelto y grupo obligatorio sin opciones activas).
 */
export function ComboEditorSection({
  wide,
  sending,
  slots,
  onChange,
  products,
  productId,
  error,
}: ComboEditorSectionProps) {
  // Hijos posibles: productos simples del tenant, sin el propio producto (F6-D-4).
  const eligibleChildren = products.filter(
    (candidate) => candidate.product_id !== productId && candidate.product_type !== 'combo',
  );
  const childOptions = eligibleChildren.map((candidate) => ({ id: candidate.product_id, label: candidate.name }));
  const childrenById = new Map(products.map((candidate) => [candidate.product_id, candidate]));
  const selectedChildIds = [...new Set(slots.flatMap((slot) => slot.items.map((item) => item.product_id)).filter(Boolean))];
  // Hijo compartido: otros combos del listado que ya lo usan (aviso no bloqueante, F6-D-5).
  const sharedUse = new Map<string, number>();
  for (const other of products) {
    if (!other.combo || other.product_id === productId) continue;
    const used = new Set(other.combo.slots.flatMap((slot) => slot.items.map((item) => item.product_id)));
    for (const childId of used) sharedUse.set(childId, (sharedUse.get(childId) ?? 0) + 1);
  }
  const sharedChildren = selectedChildIds.filter((childId) => (sharedUse.get(childId) ?? 0) > 0);
  const childName = (childId: string) => {
    const known = childrenById.get(childId)?.name;
    if (known) return known;
    for (const slot of slots) {
      const item = slot.items.find((candidate) => candidate.product_id === childId);
      if (item?.name) return item.name;
    }
    return 'Un hijo';
  };
  // Un hijo con grupo obligatorio sin opciones activas deja el combo imposible de pedir (patrón F5).
  const blockedChildren = selectedChildIds
    .map((childId) => childrenById.get(childId))
    .filter((child): child is Product => Boolean(child))
    .filter((child) => unpickableRequiredGroups(child.option_groups).length > 0);

  // Un hijo ya asignado que no vino en el listado se muestra con su nombre guardado.
  const optionsForItem = (item?: ComboItemForm) =>
    item?.product_id && !childOptions.some((option) => option.id === item.product_id)
      ? [{ id: item.product_id, label: item.name || 'Producto no disponible' }, ...childOptions]
      : childOptions;

  function updateSlot(index: number, patch: Partial<Omit<ComboSlotForm, 'key' | 'items'>>) {
    onChange((current) => current.map((slot, i) => (i === index ? { ...slot, ...patch } : slot)));
  }

  function updateItem(slotIndex: number, itemIndex: number, patch: Partial<ComboItemForm>) {
    onChange((current) =>
      current.map((slot, i) =>
        i === slotIndex
          ? { ...slot, items: slot.items.map((item, j) => (j === itemIndex ? { ...item, ...patch } : item)) }
          : slot,
      ),
    );
  }

  function pickChild(slotIndex: number, itemIndex: number, nextProductId: string | null) {
    const chosen = products.find((candidate) => candidate.product_id === nextProductId);
    updateItem(slotIndex, itemIndex, { product_id: nextProductId ?? '', name: chosen?.name ?? '' });
  }

  function addSlot(kind: ComboKind) {
    onChange((current) => (current.length >= MAX_COMBO_SLOTS ? current : [...current, newSlotForm(kind)]));
  }

  function addItem(slotIndex: number) {
    onChange((current) =>
      current.map((slot, i) =>
        i === slotIndex && slot.items.length < MAX_ITEMS_PER_SLOT
          ? { ...slot, items: [...slot.items, { ...emptyComboItem(), key: newComboRowKey('item') }] }
          : slot,
      ),
    );
  }

  function removeItem(slotIndex: number, itemIndex: number) {
    onChange((current) =>
      current.map((slot, i) =>
        i === slotIndex ? { ...slot, items: slot.items.filter((_, j) => j !== itemIndex) } : slot,
      ),
    );
  }

  function removeSlot(slotIndex: number) {
    onChange((current) => current.filter((_, i) => i !== slotIndex));
  }

  function moveSlot(slotIndex: number, direction: -1 | 1) {
    onChange((current) => moveRow(current, slotIndex, direction));
  }

  function moveItem(slotIndex: number, itemIndex: number, direction: -1 | 1) {
    onChange((current) =>
      current.map((slot, i) =>
        i === slotIndex ? { ...slot, items: moveRow(slot.items, itemIndex, direction) } : slot,
      ),
    );
  }

  /** Un solo incluido por grupo de elección (a lo sumo uno, F6-D-3). */
  function toggleDefault(slotIndex: number, itemIndex: number) {
    onChange((current) =>
      current.map((slot, i) =>
        i === slotIndex
          ? {
              ...slot,
              items: slot.items.map((item, j) => ({
                ...item,
                is_default: j === itemIndex ? !item.is_default : false,
              })),
            }
          : slot,
      ),
    );
  }

  return (
    <FormSection
      wide={wide}
      title="Combo"
      description="Hijos fijos (composición cerrada) y grupos de elección. El combo cobra su precio más los recargos de los hijos."
    >
      <Text style={styles.hint}>
        El precio de cada hijo suelto no se cobra ni afecta al combo. Un grupo de elección con una opción
        incluida es el «agrandar»: el cliente parte de esa opción y puede cambiarla por otra con recargo.
      </Text>
      {slots.map((slot, slotIndex) => {
        const fixedItem = slot.kind === 'fixed' ? slot.items[0] : undefined;
        return (
          <View key={slot.key} style={styles.comboCard}>
            <View style={styles.comboHeader}>
              <Text style={styles.comboTitle}>
                {slot.kind === 'fixed' ? `Hijo fijo ${slotIndex + 1}` : `Grupo de elección ${slotIndex + 1}`}
              </Text>
              <View style={styles.comboActions}>
                <IconButton
                  icon="chevron-up"
                  label={`Subir ${slot.kind === 'fixed' ? 'el hijo fijo' : 'el grupo'} ${slotIndex + 1}`}
                  disabled={slotIndex === 0 || sending}
                  onPress={() => moveSlot(slotIndex, -1)}
                />
                <IconButton
                  icon="chevron-down"
                  label={`Bajar ${slot.kind === 'fixed' ? 'el hijo fijo' : 'el grupo'} ${slotIndex + 1}`}
                  disabled={slotIndex === slots.length - 1 || sending}
                  onPress={() => moveSlot(slotIndex, 1)}
                />
                <IconButton
                  icon="close"
                  label={`Quitar ${slot.kind === 'fixed' ? 'el hijo fijo' : 'el grupo'} ${slotIndex + 1}`}
                  disabled={sending}
                  onPress={() => removeSlot(slotIndex)}
                />
              </View>
            </View>

            {slot.kind === 'fixed' ? (
              <>
                <SearchSelect
                  label="Producto hijo"
                  accessibilityLabel={`Producto del hijo fijo ${slotIndex + 1}`}
                  value={fixedItem?.product_id || null}
                  options={optionsForItem(fixedItem)}
                  onChange={(id) => pickChild(slotIndex, 0, id)}
                  disabled={sending || !fixedItem}
                />
                <Text style={styles.hint}>
                  {fixedItem?.name
                    ? `El nombre del slot se completa con el del hijo: ${fixedItem.name}.`
                    : 'Elegí el producto; el nombre del slot se completa solo.'}
                </Text>
                {fixedItem ? (
                  <FieldRow wide={wide}>
                    <View style={[styles.field, wide && fieldInRow]}>
                      <Text style={styles.fieldLabel}>Cantidad</Text>
                      <Stepper
                        tone="neutral"
                        value={fixedItem.quantity}
                        min={sending ? fixedItem.quantity : 1}
                        max={sending ? fixedItem.quantity : MAX_SLOT_ITEM_QUANTITY}
                        itemLabel={fixedItem.name || 'el hijo'}
                        onChange={(value) => updateItem(slotIndex, 0, { quantity: value })}
                      />
                    </View>
                    <TextField
                      label="Recargo"
                      value={fixedItem.amount}
                      onChangeText={(amount) => updateItem(slotIndex, 0, { amount })}
                      keyboardType="decimal-pad"
                      editable={!sending}
                      containerStyle={wide && fieldInRow}
                    />
                  </FieldRow>
                ) : null}
              </>
            ) : (
              <>
                <TextField
                  label="Nombre del grupo"
                  value={slot.name}
                  onChangeText={(text) => updateSlot(slotIndex, { name: text })}
                  editable={!sending}
                  maxLength={80}
                />
                <FieldRow wide={wide}>
                  <TextField
                    label="Mínimo a elegir"
                    value={String(slot.min_select)}
                    onChangeText={(text) => updateSlot(slotIndex, { min_select: intFromInput(text, 0) })}
                    keyboardType="number-pad"
                    editable={!sending}
                    containerStyle={wide && fieldInRow}
                  />
                  <TextField
                    label="Máximo a elegir"
                    value={String(slot.max_select)}
                    onChangeText={(text) => updateSlot(slotIndex, { max_select: intFromInput(text, 1) })}
                    keyboardType="number-pad"
                    editable={!sending}
                    containerStyle={wide && fieldInRow}
                  />
                </FieldRow>
                <View style={styles.comboItems}>
                  {slot.items.map((item, itemIndex) => (
                    <View key={item.key} style={styles.comboItem}>
                      <View style={styles.comboHeader}>
                        <Text style={styles.comboItemTitle}>{`Producto ${itemIndex + 1}`}</Text>
                        <View style={styles.comboActions}>
                          <IconButton
                            icon="chevron-up"
                            label={`Subir el producto ${itemIndex + 1} del grupo ${slotIndex + 1}`}
                            disabled={itemIndex === 0 || sending}
                            size={16}
                            onPress={() => moveItem(slotIndex, itemIndex, -1)}
                          />
                          <IconButton
                            icon="chevron-down"
                            label={`Bajar el producto ${itemIndex + 1} del grupo ${slotIndex + 1}`}
                            disabled={itemIndex === slot.items.length - 1 || sending}
                            size={16}
                            onPress={() => moveItem(slotIndex, itemIndex, 1)}
                          />
                          <IconButton
                            icon="close"
                            label={`Quitar el producto ${itemIndex + 1} del grupo ${slotIndex + 1}`}
                            disabled={sending}
                            size={16}
                            onPress={() => removeItem(slotIndex, itemIndex)}
                          />
                        </View>
                      </View>
                      <SearchSelect
                        label="Producto hijo"
                        accessibilityLabel={`Producto ${itemIndex + 1} del grupo ${slotIndex + 1}`}
                        value={item.product_id || null}
                        options={optionsForItem(item)}
                        onChange={(id) => pickChild(slotIndex, itemIndex, id)}
                        disabled={sending}
                      />
                      <FieldRow wide={wide}>
                        <View style={[styles.field, wide && fieldInRow]}>
                          <Text style={styles.fieldLabel}>Cantidad</Text>
                          <Stepper
                            tone="neutral"
                            value={item.quantity}
                            min={sending ? item.quantity : 1}
                            max={sending ? item.quantity : MAX_SLOT_ITEM_QUANTITY}
                            itemLabel={item.name || 'el hijo'}
                            onChange={(value) => updateItem(slotIndex, itemIndex, { quantity: value })}
                          />
                        </View>
                        <TextField
                          label="Recargo"
                          value={item.amount}
                          onChangeText={(amount) => updateItem(slotIndex, itemIndex, { amount })}
                          keyboardType="decimal-pad"
                          editable={!sending}
                          containerStyle={wide && fieldInRow}
                        />
                      </FieldRow>
                      <View style={styles.defaultRow}>
                        <Checkbox
                          label="Incluido por defecto (desde acá parte el «agrandar»)"
                          checked={item.is_default}
                          onChange={() => toggleDefault(slotIndex, itemIndex)}
                          disabled={sending}
                        />
                      </View>
                    </View>
                  ))}
                  <Button
                    title="Agregar producto al grupo"
                    variant="secondary"
                    size="compact"
                    onPress={() => addItem(slotIndex)}
                    disabled={sending || slot.items.length >= MAX_ITEMS_PER_SLOT}
                    style={styles.start}
                  />
                </View>
              </>
            )}
          </View>
        );
      })}
      <View style={styles.comboAddRow}>
        <Button
          title="Agregar hijo fijo"
          variant="secondary"
          size="compact"
          onPress={() => addSlot('fixed')}
          disabled={sending || slots.length >= MAX_COMBO_SLOTS}
        />
        <Button
          title="Agregar grupo de elección"
          variant="secondary"
          size="compact"
          onPress={() => addSlot('choice')}
          disabled={sending || slots.length >= MAX_COMBO_SLOTS}
        />
      </View>
      <Text style={styles.hint}>
        {`Máximo ${MAX_COMBO_SLOTS} slots; hasta ${MAX_ITEMS_PER_SLOT} productos por slot y cantidad 1 a ${MAX_SLOT_ITEM_QUANTITY}.`}
      </Text>
      {sharedChildren.length > 0 ? (
        <Text style={styles.warning}>
          {`${sharedChildren.map((childId) => `«${childName(childId)}»`).join(', ')} ${
            sharedChildren.length === 1 ? 'también está' : 'también están'
          } en otros combos: si se agota en un local, esos combos dejan de venderse.`}
        </Text>
      ) : null}
      {blockedChildren.length > 0 ? (
        <Text accessibilityRole="alert" style={styles.warning}>
          {`${blockedChildren.map((child) => `«${child.name}»`).join(', ')} ${
            blockedChildren.length === 1 ? 'tiene' : 'tienen'
          } un grupo obligatorio sin opciones activas: el combo no se va a poder pedir.`}
        </Text>
      ) : null}
      {products.length === 0 ? (
        <Text style={styles.hint}>No hay productos disponibles para asignar como hijos.</Text>
      ) : null}
      {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
    </FormSection>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  fieldLabel: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: 13 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
  start: { alignSelf: 'flex-start' },
  comboCard: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
  },
  comboHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  comboTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  comboItemTitle: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.small },
  comboActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  comboItems: { gap: Spacing.md },
  comboItem: {
    gap: Spacing.sm,
    padding: Spacing.sm,
    borderRadius: Radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  defaultRow: { alignItems: 'flex-start' },
  comboAddRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
});
