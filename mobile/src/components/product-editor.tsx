import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { FieldGrid } from '@/components/admin/field-grid';
import { FormSection, SaveBar } from '@/components/admin/form-section';
import { ComboEditorSection, newSlotForm, slotFormFrom, type ComboSlotForm } from '@/components/admin/combo-editor-section';
import { SegmentButton } from '@/components/admin/choice';
import { AvailabilitySlotList } from '@/components/admin/availability-slots';
import { DateField, PARTIAL_DATE } from '@/components/admin/date-field';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  createProduct,
  getProduct,
  getStore,
  listCategories,
  listOptionGroups,
  listProducts,
  listTags,
  updateProduct,
  uploadProductImage,
  type Category,
  type OptionGroup,
  type PickedImage,
  type Product,
  type Tag,
} from '@/lib/admin-api';
import {
  comboDraftError,
  comboDraftFrom,
  toComboStructureInput,
  type ProductType,
} from '@/lib/combo-rules';
import {
  checkImage,
  parsePrice,
  priceToInput,
  productErrorMessage,
  uploadErrorMessage,
  validateProduct,
  validateTags,
  type ProductErrors,
} from '@/lib/product-rules';
import {
  MAX_PRICES_PER_PRODUCT,
  MAX_PRICE_SLOTS,
  isExpiredPrice,
  isValidCalendarDate,
  validatePrices,
  type PriceIssue,
} from '@/lib/price-rules';
import { activeOptions, productGroupsError, requiredGroupsWarning, type OptionGroupRef } from '@/lib/option-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { SIDE_PANEL_GAP, SINGLE_COLUMN_MAX, formLayout } from '@/lib/layout-rules';
import { priceSummary } from '@/lib/price-summary';
import { findOverlap, slotsIntersect, toLocalDate, type AvailabilitySlot } from '@/lib/availability-rules';
import { DEFAULT_TIME_ZONE } from '@/lib/timezones';
import { adminHref } from '@/lib/tenant';

type Loaded = {
  key: string;
  categories?: Category[];
  tags?: Tag[];
  product?: Product;
  groups?: OptionGroup[];
  /** Productos del tenant para elegir hijos del combo. */
  products?: Product[];
  timeZone?: string;
};

/** Shared by `/{tenant}/admin/catalogo/nuevo` (no id) and `/{tenant}/admin/catalogo/[id]`. */
export function ProductEditor({ id }: { id?: string }) {
  const { store, me } = useSession();
  const router = useRouter();
  // Al entrar por URL directa (web) no hay historial: vuelve al catálogo.
  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo')));
  const allowed = me?.permissions.includes(id ? 'products:update' : 'products:create');
  // Mismo criterio que la pestaña Catálogo: el owner ve las categorías del tenant.
  const tenantView = Boolean(me?.permissions.includes('menus:read'));
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${store?.store_id}:${id}:${attempt}`;

  useEffect(() => {
    if (!store || !allowed) return;
    let active = true;
    Promise.all([
      listCategories(tenantView ? undefined : store.store_id),
      id ? getProduct(id) : undefined,
      listTags(),
      // Zona del local para el badge "Vencido", como el resto del backoffice de F2.
      getStore(store.store_id).catch(() => null),
      // El empleado no tiene option_groups:read: sin grupos del tenant el editor igual abre.
      listOptionGroups().catch(() => [] as OptionGroup[]),
      // Hijos posibles del combo: el editor exige products:create/update, así que siempre
      // se lista el tenant (GET /products sin store_id).
      listProducts().catch(() => [] as Product[]),
    ])
      .then(
        ([categories, product, tags, row, groups, products]) =>
          active &&
          setLoaded({
            key,
            categories,
            product,
            tags,
            timeZone: row?.timezone ?? DEFAULT_TIME_ZONE,
            groups,
            products,
          }),
      )
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [store, id, allowed, key, tenantView]);

  const ready = loaded?.key === key ? loaded : null;
  let body;
  let form;
  if (!allowed) {
    body = <AdminState type="error" title="Sin permiso" message="Tu usuario no puede editar productos." />;
  } else if (!ready) {
    body = <AdminState type="loading" title="Cargando..." message="Un momento." />;
  } else if (!ready.categories) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar el producto"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else {
    form = (
      <Form
        categories={ready.categories}
        tags={ready.tags ?? []}
        groups={ready.groups ?? []}
        products={ready.products ?? []}
        product={ready.product}
        timeZone={ready.timeZone ?? DEFAULT_TIME_ZONE}
        onCancel={back}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title={id ? 'Editar producto' : 'Nuevo producto'} store={store?.name} onBack={back} />
      {form ?? (
        <ScrollView contentContainerStyle={pageContent('narrow')} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      )}
    </View>
  );
}

type FormProps = {
  categories: Category[];
  tags: Tag[];
  /** Grupos del tenant para asignar; el empleado sin permiso la recibe vacía. */
  groups: OptionGroup[];
  /** Productos elegibles como hijos del combo (sin combos ni el propio producto). */
  products: Product[];
  product?: Product;
  /** Zona IANA del local: pinta el badge "Vencido" con la fecha local correcta. */
  timeZone: string;
  onCancel: () => void;
};

/** Precio condicionado en el estado del formulario: el monto se edita como texto (coma decimal). */
type PriceForm = {
  /** Id local solo para la lista (key estable); nunca se envía al backend. */
  id: string;
  amount: string;
  from: string | null;
  to: string | null;
  slots: AvailabilitySlot[];
};

let priceRowId = 0;
const newPriceRowId = () => `price-${priceRowId++}`;

const hasPartialDate = (p: PriceForm) => p.from === PARTIAL_DATE || p.to === PARTIAL_DATE;

// Mensaje en español del aviso local; el backend devuelve los mismos casos como 422.
function priceIssueMessage(issue: PriceIssue, prices: PriceForm[]): string {
  if (issue.type === 'price_overlap') return 'Dos precios se superponen.';
  const prefix = issue.index !== undefined ? `Precio ${issue.index + 1}: ` : '';
  if (issue.type === 'slot') {
    return issue.code === 'invalid_slot'
      ? `${prefix}el fin de cada horario debe ser posterior al inicio.`
      : `${prefix}dos horarios se superponen.`;
  }
  const index = issue.index ?? 0;
  const p = prices[index];
  if (p && p.from !== null && p.to !== null && p.from > p.to) {
    return `Precio ${index + 1}: la fecha de inicio es posterior a la de fin.`;
  }
  return `${prefix}cada precio necesita fechas u horarios.`;
}

/** Fila del editor de combo: clave local estable para las listas (nunca se envía). */
function Form({ categories, tags, groups, products, product, timeZone, onCancel }: FormProps) {
  const router = useRouter();
  // Se mide el ancho útil de la página más ancha: el layout de una columna se angosta adentro,
  // así la medición no depende del layout elegido.
  const { width, onLayout } = useMeasuredWidth(Layout.page.formTwoPane);
  const { columns, sidePanel, denseRows } = formLayout(width);
  const { me } = useSession();
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? priceToInput(product.price) : '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? '');
  const [sku, setSku] = useState(product?.sku ?? '');
  const [selectedTags, setSelectedTags] = useState<string[]>(product?.tags ?? []);
  const [slots, setSlots] = useState<AvailabilitySlot[]>(product?.slots ?? []);
  const [prices, setPrices] = useState<PriceForm[]>(() =>
    (product?.prices ?? []).map((p) => ({
      id: newPriceRowId(),
      amount: priceToInput(p.amount),
      from: p.from,
      to: p.to,
      slots: p.slots,
    })),
  );
  const [image, setImage] = useState<PickedImage | null>(null);
  // Grupos asignados en el orden del producto; el arreglo es el sort_order (F5).
  const [groupIds, setGroupIds] = useState<string[]>(() => (product?.option_groups ?? []).map((group) => group.group_id));
  // Tipo y estructura del combo (F6); el orden de `comboSlots` es el sort_order.
  const [productType, setProductType] = useState<ProductType>(product?.product_type ?? 'simple');
  const [comboSlots, setComboSlots] = useState<ComboSlotForm[]>(() =>
    comboDraftFrom(product?.combo ?? null).slots.map(slotFormFrom),
  );
  // Pasar a simple borra la estructura: se confirma en línea (Alert no funciona en web).
  const [confirmingSimple, setConfirmingSimple] = useState(false);
  // Estado solo de presentación: precios y slots del combo desplegados (los nuevos abren solos).
  const [openPriceIds, setOpenPriceIds] = useState<Set<string>>(() => new Set());
  const [openSlotKeys, setOpenSlotKeys] = useState<Set<string>>(() => new Set());
  const [errors, setErrors] = useState<ProductErrors>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // A new product is created once; a retry after a failed upload patches it instead.
  const savedId = useRef<string | null>(product?.product_id ?? null);
  const lock = useRef(createSubmitLock()).current;

  // Solo se ofrecen las activas; las inactivas ya asignadas se muestran para poder quitarlas
  // y desaparecen de la lista al quitarlas (no se pueden volver a agregar).
  const visibleTags = tags.filter((tag) => tag.is_active || selectedTags.includes(tag.code));
  const tagsWarning = validateTags(selectedTags);
  // Avisos locales: el solape bloquea el envío; el desencuentro con la categoría solo advierte (F2-N1).
  const overlap = findOverlap(slots);
  const category = categories.find((c) => c.category_id === categoryId);
  const categorySlots = category?.slots ?? [];
  const categoryMismatch = slots.length > 0 && categorySlots.length > 0 && !slotsIntersect(slots, categorySlots);

  // Validación local de los condicionados (mismo orden que el backend). Bloquea el guardado.
  const today = toLocalDate(new Date(), timeZone);
  const priceAmounts = prices.map((p) => parsePrice(p.amount));
  const amountErrorIndex = prices.length === 0 ? -1 : priceAmounts.findIndex((v) => v === null);
  const dateErrorIndex = prices.findIndex(
    (p) => (p.from !== null && !isValidCalendarDate(p.from)) || (p.to !== null && !isValidCalendarDate(p.to)),
  );
  const priceIssue =
    prices.length === 0
      ? null
      : validatePrices(
          prices.map((p, i) => ({ amount: priceAmounts[i] ?? '0.00', from: p.from, to: p.to, slots: p.slots })),
        );
  const priceError =
    amountErrorIndex >= 0
      ? `Precio ${amountErrorIndex + 1}: el monto debe ser mayor que 0.`
      : dateErrorIndex >= 0
        ? hasPartialDate(prices[dateErrorIndex])
          ? `Precio ${dateErrorIndex + 1}: completá la fecha o dejala vacía.`
          : `Precio ${dateErrorIndex + 1}: la fecha no es válida.`
        : priceIssue
          ? priceIssueMessage(priceIssue, prices)
          : null;
  // Los precios del error mostrado quedan desplegados aunque se hayan plegado (el solape nombra dos).
  const forcedPriceIndexes =
    amountErrorIndex >= 0
      ? [amountErrorIndex]
      : dateErrorIndex >= 0
        ? [dateErrorIndex]
        : (priceIssue?.pair ?? (priceIssue?.index !== undefined ? [priceIssue.index] : []));

  // Uno forzado no se pliega: se guarda abierto para que no se cierre (y pierda el foco) al corregir el error.
  function togglePrice(priceId: string, forced: boolean) {
    setOpenPriceIds((current) => {
      const next = new Set(current);
      if (forced) next.add(priceId);
      else if (!next.delete(priceId)) next.add(priceId);
      return next;
    });
  }

  function updatePrice(index: number, patch: Partial<PriceForm>) {
    setPrices((current) => current.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function addPrice() {
    const priceId = newPriceRowId();
    setPrices((current) =>
      current.length >= MAX_PRICES_PER_PRODUCT
        ? current
        : [...current, { id: priceId, amount: '', from: null, to: null, slots: [] }],
    );
    setOpenPriceIds((current) => new Set(current).add(priceId));
  }

  function removePrice(index: number) {
    setPrices((current) => current.filter((_, i) => i !== index));
  }

  function toggleTag(code: string) {
    setSelectedTags((current) =>
      current.includes(code) ? current.filter((selected) => selected !== code) : [...current, code],
    );
  }

  // --- Grupos de opciones del producto ---

  // Los grupos asignados que ya no están en el listado del tenant se muestran igual (no se pierden al guardar).
  const groupById = new Map<string, OptionGroupRef>([
    ...(product?.option_groups ?? []).map((group) => [group.group_id, group] as const),
    ...groups.map((group) => [group.group_id, group] as const),
  ]);
  const availableGroups = groups.filter((group) => !groupIds.includes(group.group_id));
  const groupsError = productGroupsError(groupIds, [...groupById.values()]);
  // Aviso no bloqueante: un grupo obligatorio sin opciones activas deja el producto sin poder pedirse.
  const assignedGroups = groupIds
    .map((groupId) => groupById.get(groupId))
    .filter((group): group is OptionGroupRef => Boolean(group));
  const groupsWarning = requiredGroupsWarning(assignedGroups);
  const canManageGroups = Boolean(me?.permissions.includes('option_groups:read'));

  function addGroup(groupId: string | null) {
    if (!groupId || groupIds.includes(groupId)) return;
    setGroupIds((current) => [...current, groupId]);
  }

  function removeGroup(groupId: string) {
    setGroupIds((current) => current.filter((id) => id !== groupId));
  }

  function moveGroup(index: number, direction: -1 | 1) {
    setGroupIds((current) => {
      if (direction < 0 && index === 0) return current;
      if (direction > 0 && index === current.length - 1) return current;
      const next = [...current];
      const target = index + direction;
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  // --- Combo (F6): el tipo manda; el error del borrador bloquea el guardado. ---

  const comboError = productType === 'combo' ? comboDraftError(comboSlots) : null;

  function chooseType(next: ProductType) {
    if (next === productType) return;
    if (next === 'simple' && comboSlots.length > 0) {
      setConfirmingSimple(true);
      return;
    }
    setConfirmingSimple(false);
    setProductType(next);
    if (next === 'combo' && comboSlots.length === 0) {
      const first = newSlotForm('fixed');
      setComboSlots([first]);
      setOpenSlotKeys((current) => new Set(current).add(first.key));
    }
  }

  function confirmSimple() {
    setConfirmingSimple(false);
    setProductType('simple');
    setComboSlots([]);
  }

  async function pickImage() {
    // On web the picker rejects non-image files by throwing.
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] }).catch(() => null);
    if (!result) return setImageError('Elegí una imagen JPG o PNG.');
    if (result.canceled) return;
    const asset = result.assets[0];
    const message = checkImage({
      mimeType: asset.mimeType ?? asset.file?.type,
      fileSize: asset.fileSize ?? asset.file?.size,
    });
    setImageError(message);
    if (!message) setImage(asset);
  }

  function fail(message: string) {
    setError(message);
    lock.release();
    setSending(false);
  }

  async function submit() {
    const found = validateProduct({ name, description, price, categoryId, sku });
    setErrors(found);
    setError(null);
    if (Object.keys(found).length > 0 || tagsWarning) {
      setError(tagsWarning);
      return;
    }
    if (overlap) return;
    if (priceError) {
      setError(priceError);
      return;
    }
    if (groupsError) {
      setError(groupsError);
      return;
    }
    if (comboError) {
      setError(comboError);
      return;
    }
    if (!lock.acquire()) return;
    setSending(true);
    try {
      const fields = {
        category_id: categoryId,
        name: name.trim(),
        price: parsePrice(price)!,
        sku: sku.trim(),
        // Orden canónico por sort_order, como lo devuelve el servidor.
        tags: tags.filter((tag) => selectedTags.includes(tag.code)).map((tag) => tag.code),
        slots,
        // Reemplazo de conjunto: [] quita todos los condicionados.
        prices: prices.map((p) => ({ amount: parsePrice(p.amount)!, from: p.from, to: p.to, slots: p.slots })),
        // Reemplazo de conjunto: el orden del arreglo es el sort_order del producto.
        option_groups: groupIds,
        // F6: pasar a simple viaja con [] y el servidor borra la estructura en la misma transacción.
        product_type: productType,
        combo: productType === 'combo' ? toComboStructureInput(comboSlots) : { slots: [] },
      };
      if (savedId.current) {
        await updateProduct(savedId.current, { ...fields, description: description.trim() || null });
      } else {
        const created = await createProduct({ ...fields, description: description.trim() || undefined });
        savedId.current = created.product_id;
      }
    } catch (e) {
      return fail(productErrorMessage(e));
    }
    if (image) {
      try {
        await uploadProductImage(savedId.current, image);
      } catch (e) {
        return fail(`El producto se guardó, pero la imagen no: ${uploadErrorMessage(e)} Tocá Guardar para reintentar.`);
      }
    }
    router.replace(adminHref('/catalogo'));
  }

  const preview = image?.uri ?? product?.image_url;

  const infoSection = (
    <FormSection wide={false} title="Información" description="Cómo aparece el producto en el menú.">
      <FieldGrid columns={columns}>
        <TextField label="Nombre" value={name} onChangeText={setName} error={errors.name} editable={!sending} />
        <TextField label="SKU" value={sku} onChangeText={setSku} error={errors.sku} autoCapitalize="characters" editable={!sending} />
        <TextField
          label="Precio"
          value={price}
          onChangeText={setPrice}
          error={errors.price}
          keyboardType="decimal-pad"
          editable={!sending}
        />
        <View style={styles.field}>
          <SearchSelect
            label="Categoría"
            value={categoryId || null}
            options={categories.map((c) => ({ id: c.category_id, label: c.name }))}
            onChange={(id) => setCategoryId(id ?? '')}
            disabled={sending}
            error={errors.categoryId}
          />
          {categories.length === 0 ? <Text style={styles.hint}>Creá una categoría desde el catálogo.</Text> : null}
        </View>
      </FieldGrid>
      <View style={styles.field}>
        <Text style={styles.fieldLabel}>Tipo</Text>
        <View style={styles.typeRow}>
          <SegmentButton
            label="Producto simple"
            selected={productType === 'simple'}
            onPress={() => chooseType('simple')}
            disabled={sending}
            minHeight={44}
          />
          <SegmentButton
            label="Combo"
            selected={productType === 'combo'}
            onPress={() => chooseType('combo')}
            disabled={sending}
            minHeight={44}
          />
        </View>
        <Text style={styles.hint}>Un combo agrupa productos hijos y cobra su precio más los recargos.</Text>
      </View>
      {confirmingSimple ? (
        <View style={styles.confirmBox}>
          <Text style={styles.confirmText}>
            Al pasar a producto simple se borra la estructura del combo cuando guardes.
          </Text>
          <View style={styles.confirmActions}>
            <Button title="No, volver" variant="secondary" size="compact" onPress={() => setConfirmingSimple(false)} disabled={sending} />
            <Button title="Sí, quitar el combo" variant="danger" size="compact" onPress={confirmSimple} disabled={sending} />
          </View>
        </View>
      ) : null}
      <TextField
        label="Descripción"
        value={description}
        onChangeText={setDescription}
        error={errors.description}
        editable={!sending}
        multiline
        inputStyle={styles.multiline}
      />
    </FormSection>
  );

  const pricesSection = (
    <FormSection
      wide={false}
      title="Precios"
      description="Precios por fechas u horarios. Si ninguno aplica, se cobra el precio base."
    >
      {prices.length === 0 ? <Text style={styles.hint}>Solo se cobra el precio base.</Text> : null}
      {prices.map((p, index) => {
        const forced = forcedPriceIndexes.includes(index);
        const open = forced || openPriceIds.has(p.id);
        const expired =
          p.to !== null && isValidCalendarDate(p.to) && isExpiredPrice({ amount: '0.00', from: p.from, to: p.to, slots: [] }, today);
        const summary = priceSummary(p);
        return (
          <View key={p.id} style={styles.priceCard}>
            <View style={styles.priceHeader}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Precio ${index + 1}: ${summary}${expired ? ', vencido' : ''}`}
                accessibilityState={{ expanded: open }}
                // RNW 0.21 no traduce accessibilityState.expanded a aria-expanded.
                aria-expanded={open}
                onPress={() => togglePrice(p.id, forced)}
                style={({ hovered }) => [styles.priceToggle, hovered && styles.priceToggleHover]}
              >
                <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={16} color={Colors.muted} />
                <Text style={styles.priceTitle}>{`Precio ${index + 1}`}</Text>
                <Text numberOfLines={1} style={styles.priceSummary}>
                  {summary}
                </Text>
              </Pressable>
              <View style={styles.priceHeaderActions}>
                {expired ? (
                  <View style={styles.expiredBadge}>
                    <Text style={styles.expiredText}>Vencido</Text>
                  </View>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar precio ${index + 1}`}
                  accessibilityState={{ disabled: sending }}
                  disabled={sending}
                  onPress={() => removePrice(index)}
                  hitSlop={8}
                  style={({ hovered }) => [styles.removePrice, hovered && styles.removePriceHover]}
                >
                  <Ionicons name="close" size={18} color={Colors.muted} />
                </Pressable>
              </View>
            </View>
            {open ? (
              <>
                <FieldGrid columns={columns}>
                  <TextField
                    label="Monto"
                    value={p.amount}
                    onChangeText={(amount) => updatePrice(index, { amount })}
                    error={amountErrorIndex === index ? 'El monto debe ser mayor que 0.' : undefined}
                    keyboardType="decimal-pad"
                    editable={!sending}
                    accessibilityLabel={`Monto del precio ${index + 1}`}
                  />
                  <DateField
                    label="Desde (opcional)"
                    value={p.from}
                    onChange={(from) => updatePrice(index, { from })}
                    disabled={sending}
                  />
                  <DateField
                    label="Hasta (opcional)"
                    value={p.to}
                    onChange={(to) => updatePrice(index, { to })}
                    disabled={sending}
                  />
                </FieldGrid>
                <AvailabilitySlotList
                  layout="chips"
                  slots={p.slots}
                  onChange={(next) => updatePrice(index, { slots: next })}
                  disabled={sending}
                  maxSlots={MAX_PRICE_SLOTS}
                  emptyHint="Sin horarios, aplica todo el día."
                />
              </>
            ) : null}
          </View>
        );
      })}
      <Button
        title="Agregar precio"
        variant="secondary"
        size="compact"
        onPress={addPrice}
        disabled={sending || prices.length >= MAX_PRICES_PER_PRODUCT}
        accessibilityLabel="Agregar precio condicionado"
        style={styles.addPrice}
      />
      {prices.length >= MAX_PRICES_PER_PRODUCT ? (
        <Text style={styles.hint}>{`Máximo ${MAX_PRICES_PER_PRODUCT} precios.`}</Text>
      ) : null}
      {priceError ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {priceError}
        </Text>
      ) : null}
    </FormSection>
  );

  const optionsSection = (
    <FormSection
      wide={false}
      title="Opciones"
      description="Grupos de variantes o modificadores que el cliente elige al pedir. El orden es el que ve en el catálogo."
    >
      {groupIds.length === 0 ? (
        <Text style={styles.hint}>Este producto no ofrece opciones.</Text>
      ) : (
        <View style={styles.groupList}>
          {groupIds.map((groupId, index) => {
            const group = groupById.get(groupId);
            const optionCount = group ? activeOptions(group).length : 0;
            return (
              <View key={groupId} style={styles.groupRow}>
                <View style={styles.groupInfo}>
                  <Text numberOfLines={1} style={styles.groupName}>{group?.name ?? 'Grupo no encontrado'}</Text>
                  <Text style={styles.groupMeta}>
                    {`${group?.kind === 'variant' ? 'Variante' : 'Modificador'} · ${optionCount} ${
                      optionCount === 1 ? 'opción activa' : 'opciones activas'
                    }`}
                  </Text>
                </View>
                <View style={styles.groupActions}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Subir el grupo ${group?.name ?? ''}`}
                    accessibilityState={{ disabled: index === 0 || sending }}
                    disabled={index === 0 || sending}
                    onPress={() => moveGroup(index, -1)}
                    hitSlop={4}
                    style={({ hovered }) => [styles.groupIcon, hovered && styles.groupIconHover, (index === 0 || sending) && styles.off]}
                  >
                    <Ionicons name="chevron-up" size={18} color={Colors.ink} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Bajar el grupo ${group?.name ?? ''}`}
                    accessibilityState={{ disabled: index === groupIds.length - 1 || sending }}
                    disabled={index === groupIds.length - 1 || sending}
                    onPress={() => moveGroup(index, 1)}
                    hitSlop={4}
                    style={({ hovered }) => [
                      styles.groupIcon,
                      hovered && styles.groupIconHover,
                      (index === groupIds.length - 1 || sending) && styles.off,
                    ]}
                  >
                    <Ionicons name="chevron-down" size={18} color={Colors.ink} />
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Quitar el grupo ${group?.name ?? ''}`}
                    accessibilityState={{ disabled: sending }}
                    disabled={sending}
                    onPress={() => removeGroup(groupId)}
                    hitSlop={4}
                    style={({ hovered }) => [styles.groupIcon, hovered && styles.groupIconHover, sending && styles.off]}
                  >
                    <Ionicons name="close" size={18} color={Colors.ink} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      )}
      {availableGroups.length > 0 ? (
        <SearchSelect
          label="Agregar grupo"
          value={null}
          placeholder="Elegir grupo"
          options={availableGroups.map((group) => ({ id: group.group_id, label: group.name }))}
          onChange={addGroup}
          disabled={sending || groupIds.length >= 10}
        />
      ) : (
        <Text style={styles.hint}>
          {groups.length === 0 ? 'No hay grupos disponibles para asignar.' : 'Ya asignaste todos los grupos.'}
        </Text>
      )}
      {groupsWarning ? (
        <Text accessibilityRole="alert" style={styles.warning}>{groupsWarning}</Text>
      ) : null}
      {groupIds.length >= 10 ? <Text style={styles.hint}>Un producto admite hasta 10 grupos.</Text> : null}
      {canManageGroups ? (
        <Button
          title="Administrar grupos"
          variant="secondary"
          size="compact"
          onPress={() => router.push(adminHref('/catalogo/grupos'))}
          disabled={sending}
          style={styles.addPrice}
        />
      ) : null}
      {groupIds.length > 0 ? (
        <Text style={styles.warning}>
          Un grupo compartido afecta a todos sus productos: si cambiás sus opciones, cambian en todos.
        </Text>
      ) : null}
      {groupsError ? <Text accessibilityRole="alert" style={styles.error}>{groupsError}</Text> : null}
    </FormSection>
  );

  const comboSection =
    productType === 'combo' ? (
      <ComboEditorSection
        columns={columns}
        denseRows={denseRows}
        sending={sending}
        slots={comboSlots}
        onChange={setComboSlots}
        openKeys={openSlotKeys}
        onOpenKeysChange={setOpenSlotKeys}
        products={products}
        productId={product?.product_id}
        error={comboError}
      />
    ) : null;

  const imageSection = (
    <FormSection wide={false} title="Imagen" description="JPG o PNG, hasta 5 MB.">
      <View style={styles.imageRow}>
        <View style={styles.imageFrame}>
          {preview ? (
            <Image source={{ uri: preview }} style={styles.preview} contentFit="cover" />
          ) : (
            <Ionicons name="image-outline" size={28} color={Colors.muted} />
          )}
        </View>
        <Button
          title={preview ? 'Cambiar imagen' : 'Subir imagen'}
          variant="secondary"
          size="compact"
          onPress={() => void pickImage()}
          disabled={sending}
          accessibilityLabel="Imagen del producto"
        />
      </View>
      {imageError ? <Text accessibilityRole="alert" style={styles.error}>{imageError}</Text> : null}
    </FormSection>
  );

  const tagsSection = (
    <FormSection wide={false} title="Etiquetas" description="Se muestran junto al producto en el menú.">
      {visibleTags.length === 0 ? (
        <Text style={styles.hint}>No hay etiquetas disponibles.</Text>
      ) : (
        <View style={styles.tagRow}>
          {visibleTags.map((tag) => {
            const selected = selectedTags.includes(tag.code);
            return (
              <Pressable
                key={tag.code}
                accessibilityRole="button"
                accessibilityLabel={tag.is_active ? tag.label : `${tag.label} (inactiva)`}
                accessibilityState={{ selected, disabled: sending }}
                disabled={sending}
                onPress={() => toggleTag(tag.code)}
                style={[
                  styles.tag,
                  {
                    backgroundColor: selected ? Colors.primarySoft : Colors.surface,
                    borderColor: selected ? Colors.primary : Colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tagText,
                    { color: selected ? Colors.primary : Colors.ink, fontFamily: selected ? Fonts.medium : Fonts.body },
                  ]}
                >
                  {tag.label}
                </Text>
                {selected ? <Ionicons name="checkmark" size={14} color={Colors.primary} /> : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {tagsWarning ? <Text accessibilityRole="alert" style={styles.error}>{tagsWarning}</Text> : null}
    </FormSection>
  );

  const scheduleSection = (
    <FormSection
      wide={false}
      title="Horarios"
      description="Sin horarios, el producto se puede pedir siempre que no esté agotado en el local."
    >
      <AvailabilitySlotList layout="chips" slots={slots} onChange={setSlots} disabled={sending} />
      {overlap ? (
        <Text accessibilityRole="alert" style={styles.error}>Dos horarios se superponen. Revisalos antes de guardar.</Text>
      ) : null}
      {categoryMismatch && category ? (
        <Text style={styles.warning}>
          {`Los horarios de este producto no coinciden con los de la categoría ${category.name}: no se va a poder pedir.`}
        </Text>
      ) : null}
    </FormSection>
  );

  return (
    <>
      <ScrollView contentContainerStyle={pageContent('formTwoPane')} keyboardShouldPersistTaps="handled">
        {/* Ancho útil de la página: de acá salen columnas y panel lateral. */}
        <View onLayout={onLayout}>
          {sidePanel ? (
            <View style={styles.twoPane}>
              <View style={styles.mainColumn}>
                {infoSection}
                {pricesSection}
                {optionsSection}
                {comboSection}
                {scheduleSection}
              </View>
              <View style={[styles.sideColumn, stickySide]}>
                {imageSection}
                {tagsSection}
              </View>
            </View>
          ) : (
            <View style={styles.singleColumn}>
              {infoSection}
              {imageSection}
              {tagsSection}
              {pricesSection}
              {optionsSection}
              {comboSection}
              {scheduleSection}
            </View>
          )}
        </View>
      </ScrollView>
      <SaveBar message={error} maxWidth={sidePanel ? Layout.page.formTwoPane : Layout.page.form}>
        <Button title="Cancelar" variant="secondary" size="compact" onPress={onCancel} disabled={sending} />
        <Button
          title={product ? 'Guardar cambios' : 'Crear producto'}
          size="compact"
          onPress={submit}
          loading={sending}
          disabled={Boolean(overlap) || Boolean(priceError) || Boolean(groupsError) || Boolean(comboError)}
        />
      </SaveBar>
    </>
  );
}

// Panel lateral fijo al hacer scroll; `sticky` solo existe en web y no está en el tipo de RN.
const stickySide = Platform.OS === 'web' ? ({ position: 'sticky', top: Spacing.md } as unknown as ViewStyle) : null;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  twoPane: { flexDirection: 'row', alignItems: 'flex-start', gap: SIDE_PANEL_GAP },
  mainColumn: { flex: 1, minWidth: 0, gap: Spacing.xl },
  sideColumn: { width: Layout.sidePanel, gap: Spacing.xl },
  // Una columna: el mismo tope con el que formLayout calcula las columnas.
  singleColumn: {
    width: '100%',
    maxWidth: SINGLE_COLUMN_MAX,
    alignSelf: 'center',
    gap: Spacing.xl,
  },
  field: { gap: 6 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  imageFrame: {
    width: 120,
    height: 120,
    borderRadius: Radius.sm,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  preview: { width: '100%', height: '100%' },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.pill,
  },
  tagText: { fontSize: Typography.body },
  priceCard: {
    gap: Spacing.md,
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.bg,
  },
  priceHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  priceHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  priceToggle: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: 36,
    marginLeft: -Spacing.xs,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.sm,
  },
  priceToggleHover: { backgroundColor: Colors.subtle },
  priceTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  priceSummary: { flex: 1, minWidth: 0, color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  fieldLabel: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: 13 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  confirmBox: {
    gap: Spacing.sm,
    padding: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.dangerSoft,
  },
  confirmText: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.small },
  confirmActions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  expiredBadge: { backgroundColor: Colors.dangerSoft, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  expiredText: { color: Colors.danger, fontFamily: Fonts.bold, fontSize: Typography.micro },
  removePrice: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  removePriceHover: { backgroundColor: Colors.dangerSoft },
  addPrice: { alignSelf: 'flex-start' },
  groupList: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  groupRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    padding: Spacing.md,
    backgroundColor: Colors.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  groupInfo: { flex: 1, minWidth: 0, gap: 1 },
  groupName: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  groupMeta: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  groupActions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  groupIcon: { width: Layout.minTouchTarget, height: Layout.minTouchTarget, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  groupIconHover: { backgroundColor: Colors.subtle },
  off: { opacity: 0.3 },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
});
