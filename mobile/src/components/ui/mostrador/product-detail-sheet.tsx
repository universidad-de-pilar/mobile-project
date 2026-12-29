import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useCatalogTokens } from '@/context/CatalogThemeContext';
import type { PublicCombo, PublicSlot, PublicSlotItem } from '@/lib/api';
import { MAX_QUANTITY, comboChildGroups } from '@/lib/cart-rules';
import type { ComboChildAvailability } from '@/lib/catalog-availability';
import {
  comboChildrenCents,
  comboSelectionErrorMessage,
  completeChoiceMinimums,
  defaultComboChildren,
  toggleChoiceItem,
  type ComboChildSelection,
} from '@/lib/combo-rules';
import { formatPrice } from '@/lib/format-price';
import { priceDisplay } from '@/lib/price-rules';
import {
  MAX_OPTION_QUANTITY,
  activeOptions,
  defaultSelections,
  groupHint,
  lineUnitCents,
  requiredGroupsWarning,
  selectionErrorMessage,
  selectionFor,
  setOptionQuantity,
  toggleOption,
  unpickableRequiredGroups,
  type OptionGroupRef,
  type OptionSelection,
} from '@/lib/option-rules';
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
  /** Precio base del producto antes del condicionado; para tachar si el vigente es menor. */
  basePrice?: string;
  imageUrl?: string | null;
  /** Todas las etiquetas del producto (hasta 5), ya resueltas. */
  tags?: ResolvedTag[];
  /** Grupos del producto en el orden del servidor; [] = producto sin opciones (F5). */
  optionGroups?: OptionGroupRef[];
  /** Estructura del combo (F6); null o ausente en un producto simple. */
  combo?: PublicCombo | null;
  /** Hijos del combo que hoy no se pueden pedir (franjas F2 del hijo, D-5). */
  comboAvailability?: ComboChildAvailability;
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

/** Aviso de un combo que hoy no se puede pedir por sus hijos; null si se puede. */
function comboAvailabilityNotice(availability: ComboChildAvailability | undefined): string | null {
  if (!availability) return null;
  const fixed = availability.fixedBlocked[0];
  if (fixed) {
    return `«${fixed.name}» no está disponible ahora${fixed.label ? ` (${fixed.label})` : ''}: el combo no se puede pedir.`;
  }
  const short = availability.shortSlots[0];
  if (short) return `«${short.name}» no tiene suficientes opciones disponibles ahora: el combo no se puede pedir.`;
  return null;
}

/** Texto corto de la regla del slot: incluido u opcional/obligatorio con cuántos admite. */
function slotHint(slot: PublicSlot): string {
  if (slot.kind === 'fixed') return 'Incluido';
  const required = slot.min_select >= 1;
  if (slot.max_select === 1) return required ? 'Elegí uno' : 'Opcional';
  return required ? `Elegí de ${slot.min_select} a ${slot.max_select}` : `Hasta ${slot.max_select}`;
}

type ProductDetailSheetProps = {
  product: DetailProduct | null;
  /** Units that can still be added; 0 disables the add button. */
  maxQuantity: number;
  /** Vista previa del backoffice: el botón Agregar queda deshabilitado. */
  addDisabled?: boolean;
  onClose: () => void;
  onAdd: (quantity: number, options: OptionSelection[], children: ComboChildSelection[]) => void;
};

export function ProductDetailSheet({ product, maxQuantity, addDisabled = false, onClose, onAdd }: ProductDetailSheetProps) {
  const { colors, fonts, shapes, theme } = useCatalogTokens();
  const wide = useWide();
  const [quantity, setQuantity] = useState(1);

  const groups = product?.optionGroups ?? [];
  const combo = product?.combo ?? null;
  const groupsOf = comboChildGroups(combo);
  const [selections, setSelections] = useState<OptionSelection[]>(() => defaultSelections(groups));
  // Hijos del combo elegidos; el default de cada slot y los modificadores del hijo fijo (F6).
  const [children, setChildren] = useState<ComboChildSelection[]>([]);

  /** Defaults del combo sin preseleccionar un item no disponible y cubriendo los mínimos (D-5). */
  const initialChildren = (): ComboChildSelection[] => {
    if (!combo) return [];
    const outOfSchedule = product?.comboAvailability?.outOfSchedule;
    const defaults = defaultComboChildren(combo, groupsOf).filter(
      (child) => !child.slot_item_id || !outOfSchedule?.has(child.slot_item_id),
    );
    return outOfSchedule ? completeChoiceMinimums(combo, defaults, outOfSchedule, groupsOf) : defaults;
  };

  // Every opening starts at 1 and with the defaults; a minute tick that only refreshes availability keeps both.
  const productId = product?.productId ?? null;
  const [prevId, setPrevId] = useState(productId);
  if (productId !== prevId) {
    setPrevId(productId);
    if (productId) {
      setQuantity(1);
      setSelections(defaultSelections(groups));
      setChildren(initialChildren());
    }
  }

  const selectedIds = (slot: PublicSlot): string[] =>
    children.flatMap((child) =>
      child.slot_item_id && slot.items.some((item) => item.slot_item_id === child.slot_item_id)
        ? [child.slot_item_id]
        : [],
    );

  const optionsOf = (item: PublicSlotItem): OptionSelection[] =>
    children.find((child) => child.slot_item_id === item.slot_item_id)?.options ?? [];

  const optionsOfFixed = (slot: PublicSlot): OptionSelection[] =>
    children.find((child) => child.slot_id === slot.slot_id)?.options ?? [];

  /** Guarda los modificadores de un hijo (item de elección o hijo fijo); sin opciones, sin entrada. */
  const setChildOptions = (key: { slot_id: string } | { slot_item_id: string }, options: OptionSelection[]) => {
    setChildren((current) => {
      const matches = (child: ComboChildSelection) =>
        'slot_id' in key ? child.slot_id === key.slot_id : child.slot_item_id === key.slot_item_id;
      const rest = current.filter((child) => !matches(child));
      return options.length > 0 ? [...rest, { ...key, options }] : rest;
    });
  };

  const toggleChoice = (slot: PublicSlot, item: PublicSlotItem) => {
    const current = selectedIds(slot);
    const next = toggleChoiceItem(slot, current, item.slot_item_id);
    setChildren((existing) => {
      const kept = existing.filter((child) =>
        !child.slot_item_id || !slot.items.some((candidate) => candidate.slot_item_id === child.slot_item_id)
          ? true
          : next.includes(child.slot_item_id),
      );
      // Un item que se acaba de elegir arranca con las opciones por defecto de sus grupos.
      const added = next
        .filter((id) => !current.includes(id))
        .map((id) => {
          const chosen = slot.items.find((candidate) => candidate.slot_item_id === id);
          const options = chosen ? defaultSelections(chosen.option_groups ?? []) : [];
          return { slot_item_id: id, ...(options.length > 0 ? { options } : {}) };
        });
      return [...kept, ...added];
    });
  };

  const atMax = addDisabled || maxQuantity < 1;
  const disabled = Boolean(product?.disabled);
  // El precio mostrado es el unitario de la configuración elegida (base + recargos del combo y sus hijos).
  const baseCents = product ? Math.round(Number(product.price) * 100) : 0;
  const unitCents = product
    ? lineUnitCents(baseCents, groups, selections) + (combo ? comboChildrenCents(combo, children, groupsOf) : 0)
    : 0;
  const total = ((unitCents * quantity) / 100).toFixed(2);
  const unitPrice = (unitCents / 100).toFixed(2);
  const shownPrice = priceDisplay({
    basePrice: product?.basePrice ?? product?.price ?? '0',
    effectivePrice: unitPrice,
    showPreviousPrice: theme.showPreviousPrice,
  });
  const selectionError = selectionErrorMessage(groups, selections);
  const comboError = combo ? comboSelectionErrorMessage(combo, children, groupsOf) : null;
  // Un grupo obligatorio sin opciones activas deja el producto imposible de pedir (F5-D-6).
  const requiredWarning = requiredGroupsWarning(groups);
  const blockedGroups = new Set(unpickableRequiredGroups(groups).map((group) => group.group_id));
  // Un componente elegido puede quedar fuera de horario mientras la hoja está abierta.
  const outOfSchedule = product?.comboAvailability?.outOfSchedule;
  const unavailablePick = combo && outOfSchedule
    ? combo.slots
        .flatMap((slot) => slot.items)
        .find((item) => outOfSchedule.has(item.slot_item_id) && children.some((child) => child.slot_item_id === item.slot_item_id))
    : undefined;
  const pickNotice = unavailablePick
    ? `«${unavailablePick.name}» no está disponible ahora: elegí otro componente del combo.`
    : null;
  // El aviso del pie prioriza la causa que no se puede resolver desde la hoja.
  const footerNotice =
    comboAvailabilityNotice(product?.comboAvailability) ??
    pickNotice ??
    requiredWarning ??
    comboError ??
    selectionError;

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
              <View
                accessible
                accessibilityLabel={shownPrice.accessibilityLabel ?? shownPrice.current}
                style={styles.priceRow}
              >
                <Text style={[styles.price, { color: colors.cta, fontFamily: fonts.bold }]}>{shownPrice.current}</Text>
                {shownPrice.previous ? (
                  <Text style={[styles.previousPrice, { color: colors.muted, fontFamily: fonts.body }]}>
                    {shownPrice.previous}
                  </Text>
                ) : null}
              </View>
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

              {combo ? (
                <>
                  <Text
                    accessibilityRole="header"
                    style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.bold }]}
                  >
                    Composición
                  </Text>
                  {combo.slots.map((slot) => (
                    <View key={slot.slot_id} style={styles.group}>
                      <View style={styles.groupHeader}>
                        <Text
                          accessibilityRole="header"
                          style={[styles.groupName, { color: colors.ink, fontFamily: fonts.medium }]}
                        >
                          {slot.name}
                        </Text>
                        <Text style={[styles.groupHint, { color: colors.muted, fontFamily: fonts.body }]}>
                          {slotHint(slot)}
                        </Text>
                      </View>

                      {slot.kind === 'fixed' ? (
                        <FixedChild
                          item={slot.items[0]}
                          options={optionsOfFixed(slot)}
                          onChange={(next) => setChildOptions({ slot_id: slot.slot_id }, next)}
                        />
                      ) : slot.items.length === 0 ? (
                        <Text style={[styles.groupEmpty, { color: colors.dangerText, fontFamily: fonts.body }]}>
                          Sin opciones disponibles: el combo no se puede pedir.
                        </Text>
                      ) : (
                        <View
                          accessibilityRole={slot.max_select === 1 ? 'radiogroup' : undefined}
                          style={styles.options}
                        >
                          {slot.items.map((item) => {
                            const selected = selectedIds(slot).includes(item.slot_item_id);
                            const unavailable = product.comboAvailability?.outOfSchedule.has(item.slot_item_id) ?? false;
                            // Un componente elegido que pasa a no disponible se puede sacar (D-5).
                            const locked = unavailable && !selected;
                            const delta = Math.round(Number(item.price_delta) * 100);
                            return (
                              <View key={item.slot_item_id} style={styles.childBlock}>
                                <Pressable
                                  accessibilityRole={slot.max_select === 1 ? 'radio' : 'checkbox'}
                                  accessibilityState={{ checked: selected, disabled: locked }}
                                  accessibilityLabel={`${item.name}${delta > 0 ? `, +${formatPrice(item.price_delta)}` : ''}${unavailable ? ', no disponible ahora' : ''}`}
                                  disabled={locked}
                                  onPress={() => toggleChoice(slot, item)}
                                  style={({ pressed }) => [styles.optionMain, pressed && styles.pressed]}
                                >
                                  <View
                                    style={[
                                      styles.mark,
                                      slot.max_select === 1 && styles.markRound,
                                      { borderColor: selected ? colors.accent : colors.border },
                                      locked && styles.disabled,
                                    ]}
                                  >
                                    {selected ? (
                                      slot.max_select === 1 ? (
                                        <View style={[styles.markDot, { backgroundColor: colors.accent }]} />
                                      ) : (
                                        <Ionicons name="checkmark" size={15} color={colors.accent} />
                                      )
                                    ) : null}
                                  </View>
                                  <Text
                                    style={[
                                      styles.optionName,
                                      { color: unavailable ? colors.muted : colors.ink, fontFamily: fonts.body },
                                    ]}
                                  >
                                    {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
                                  </Text>
                                  <Text
                                    style={[
                                      styles.optionDelta,
                                      unavailable
                                        ? { color: colors.dangerText, fontFamily: fonts.medium }
                                        : { color: colors.muted, fontFamily: fonts.medium },
                                    ]}
                                  >
                                    {unavailable ? 'No disponible ahora' : delta > 0 ? `+${formatPrice(item.price_delta)}` : 'Incluido'}
                                  </Text>
                                </Pressable>
                                {selected && !unavailable ? (
                                  <ChildGroups
                                    groups={item.option_groups ?? []}
                                    selections={optionsOf(item)}
                                    onChange={(next) => setChildOptions({ slot_item_id: item.slot_item_id }, next)}
                                  />
                                ) : null}
                              </View>
                            );
                          })}
                        </View>
                      )}
                    </View>
                  ))}
                </>
              ) : null}

              {groups.length > 0 ? (
                <>
                  {combo ? (
                    <Text
                      accessibilityRole="header"
                      style={[styles.sectionTitle, { color: colors.ink, fontFamily: fonts.bold }]}
                    >
                      Opciones del combo
                    </Text>
                  ) : null}
                  {groups.map((group) => (
                    <OptionGroupBlock
                      key={group.group_id}
                      group={group}
                      selections={selections}
                      blockedGroupIds={blockedGroups}
                      onChange={(next) => setSelections(next)}
                    />
                  ))}
                </>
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

            <View style={[styles.bottom, { borderTopColor: colors.border }]}>
              {footerNotice ? (
                <Text
                  accessibilityRole="alert"
                  style={[styles.footerNotice, { color: colors.dangerText, fontFamily: fonts.medium }]}
                >
                  {footerNotice}
                </Text>
              ) : null}
              <View style={styles.footerRow}>
                <Stepper value={quantity} min={1} max={Math.max(1, maxQuantity)} onChange={setQuantity} />
                <Button
                  title={`Agregar · ${formatPrice(total)}`}
                  disabled={atMax || disabled || footerNotice !== null}
                  onPress={() => onAdd(quantity, selections, combo ? children : [])}
                  style={styles.add}
                />
              </View>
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

/** Hijo fijo: composición cerrada con sus modificadores configurables (F6-N7). */
function FixedChild({
  item,
  options,
  onChange,
}: {
  item: PublicSlotItem | undefined;
  options: OptionSelection[];
  onChange: (next: OptionSelection[]) => void;
}) {
  const { colors, fonts } = useCatalogTokens();
  if (!item) {
    return <Text style={[styles.groupEmpty, { color: colors.muted, fontFamily: fonts.body }]}>Sin producto asignado.</Text>;
  }
  const delta = Math.round(Number(item.price_delta) * 100);
  return (
    <View style={styles.childBlock}>
      <View style={styles.optionMain}>
        <Ionicons name="lock-closed" size={18} color={colors.muted} />
        <Text style={[styles.optionName, { color: colors.ink, fontFamily: fonts.body }]}>
          {item.quantity > 1 ? `${item.name} ×${item.quantity}` : item.name}
        </Text>
        <Text style={[styles.optionDelta, { color: colors.muted, fontFamily: fonts.medium }]}>
          {delta > 0 ? `+${formatPrice(item.price_delta)}` : 'Incluido'}
        </Text>
      </View>
      <ChildGroups groups={item.option_groups ?? []} selections={options} onChange={onChange} />
    </View>
  );
}

/** Modificadores F5 de un hijo del combo, indentados bajo su fila. */
function ChildGroups({
  groups,
  selections,
  onChange,
}: {
  groups: readonly OptionGroupRef[];
  selections: OptionSelection[];
  onChange: (next: OptionSelection[]) => void;
}) {
  const { colors } = useCatalogTokens();
  if (groups.length === 0) return null;
  const blocked = new Set(unpickableRequiredGroups(groups).map((group) => group.group_id));
  return (
    <View style={[styles.childOptions, { borderLeftColor: colors.border }]}>
      {groups.map((group) => (
        <OptionGroupBlock
          key={group.group_id}
          group={group}
          selections={selections}
          blockedGroupIds={blocked}
          onChange={onChange}
        />
      ))}
    </View>
  );
}

/** Bloque de un grupo F5 (del combo o de un hijo), con sus reglas y cantidades. */
function OptionGroupBlock({
  group,
  selections,
  blockedGroupIds,
  onChange,
}: {
  group: OptionGroupRef;
  selections: OptionSelection[];
  blockedGroupIds: Set<string>;
  onChange: (next: OptionSelection[]) => void;
}) {
  const { colors, fonts } = useCatalogTokens();
  const chosen = selectionFor(selections, group);
  return (
    <View style={styles.group}>
      <View style={styles.groupHeader}>
        <Text accessibilityRole="header" style={[styles.groupName, { color: colors.ink, fontFamily: fonts.medium }]}>
          {group.name}
        </Text>
        <Text style={[styles.groupHint, { color: colors.muted, fontFamily: fonts.body }]}>{groupHint(group)}</Text>
      </View>
      {activeOptions(group).length === 0 ? (
        <Text
          style={[
            styles.groupEmpty,
            {
              color: blockedGroupIds.has(group.group_id) ? colors.dangerText : colors.muted,
              fontFamily: fonts.body,
            },
          ]}
        >
          {blockedGroupIds.has(group.group_id)
            ? 'Sin opciones disponibles: el producto no se puede pedir.'
            : 'Sin opciones disponibles.'}
        </Text>
      ) : null}
      <View
        accessibilityRole={group.selection_type === 'single' ? 'radiogroup' : undefined}
        style={styles.options}
      >
        {activeOptions(group).map((option) => {
          const selected = chosen.find((selection) => selection.option_id === option.option_id);
          const delta = Number(option.price_delta);
          const optionLabel = `${option.name}${delta > 0 ? `, +${formatPrice(option.price_delta)}` : ''}`;
          return (
            <View key={option.option_id} style={styles.optionRow}>
              <Pressable
                accessibilityRole={group.selection_type === 'single' ? 'radio' : 'checkbox'}
                accessibilityState={{ checked: Boolean(selected) }}
                accessibilityLabel={optionLabel}
                onPress={() => onChange(toggleOption([group], selections, option.option_id))}
                style={({ pressed }) => [styles.optionMain, pressed && styles.pressed]}
              >
                <View
                  style={[
                    styles.mark,
                    group.selection_type === 'single' && styles.markRound,
                    { borderColor: selected ? colors.accent : colors.border },
                  ]}
                >
                  {selected ? (
                    group.selection_type === 'single' ? (
                      <View style={[styles.markDot, { backgroundColor: colors.accent }]} />
                    ) : (
                      <Ionicons name="checkmark" size={15} color={colors.accent} />
                    )
                  ) : null}
                </View>
                <Text style={[styles.optionName, { color: colors.ink, fontFamily: fonts.body }]}>{option.name}</Text>
                {delta > 0 ? (
                  <Text style={[styles.optionDelta, { color: colors.muted, fontFamily: fonts.medium }]}>
                    +{formatPrice(option.price_delta)}
                  </Text>
                ) : null}
              </Pressable>
              {selected && (option.max_quantity ?? 1) > 1 ? (
                <Stepper
                  value={selected.quantity}
                  min={1}
                  max={Math.min(option.max_quantity ?? 1, MAX_OPTION_QUANTITY)}
                  itemLabel={option.name}
                  tone="neutral"
                  onChange={(value) => onChange(setOptionQuantity([group], selections, option.option_id, value))}
                />
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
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
  priceRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.xs },
  price: { fontSize: Typography.subtitle },
  previousPrice: { fontSize: Typography.bodyLarge, textDecorationLine: 'line-through' },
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
  sectionTitle: { fontSize: Typography.body, marginTop: Spacing.sm },
  group: { gap: Spacing.xs, marginTop: Spacing.sm },
  groupHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  groupName: { fontSize: Typography.bodyLarge, flexShrink: 1 },
  groupHint: { fontSize: Typography.caption, flexShrink: 1 },
  groupEmpty: { fontSize: Typography.caption },
  options: { gap: Spacing.xs },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  optionMain: { flex: 1, minHeight: Layout.minTouchTarget, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.4 },
  mark: {
    width: 22,
    height: 22,
    borderWidth: 2,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markRound: { borderRadius: 11 },
  markDot: { width: 10, height: 10, borderRadius: 5 },
  optionName: { fontSize: Typography.body, flexShrink: 1 },
  optionDelta: { fontSize: Typography.caption, marginLeft: 'auto' },
  childBlock: { gap: Spacing.xs },
  childOptions: { gap: Spacing.xs, paddingLeft: Spacing.md, borderLeftWidth: 2 },
  max: { fontSize: Typography.body },
  unavailable: { gap: 2 },
  unavailableTitle: { fontSize: Typography.body },
  unavailableSlot: { fontSize: Typography.caption },
  bottom: {
    gap: Spacing.sm,
    padding: Spacing.lg,
    borderTopWidth: 1,
  },
  footerNotice: { fontSize: Typography.caption },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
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
