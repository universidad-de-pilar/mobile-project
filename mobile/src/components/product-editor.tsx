import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { AvailabilitySlotList } from '@/components/admin/availability-slots';
import { SegmentButton } from '@/components/admin/choice';
import { ComboEditorSection, newSlotForm, slotFormFrom, type ComboSlotForm } from '@/components/admin/combo-editor-section';
import { EditorFrame, ScrollPane, SplitPanes } from '@/components/admin/editor-frame';
import { EditorHeader } from '@/components/admin/editor-header';
import { FieldGrid } from '@/components/admin/field-grid';
import { FormSection } from '@/components/admin/form-section';
import { ProductImageSection } from '@/components/admin/product-image-section';
import { ProductOptionsSection } from '@/components/admin/product-options-section';
import { ProductPricesSection } from '@/components/admin/product-prices-section';
import { ProductTagsSection } from '@/components/admin/product-tags-section';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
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
import { toggleOpenKey } from '@/lib/collapse-rules';
import { comboDraftError, type ProductType } from '@/lib/combo-rules';
import {
  checkImage,
  productErrorMessage,
  uploadErrorMessage,
  validateProduct,
  validateTags,
  type ProductErrors,
} from '@/lib/product-rules';
import { MAX_PRICES_PER_PRODUCT } from '@/lib/price-rules';
import { productGroupsError, requiredGroupsWarning, type OptionGroupRef } from '@/lib/option-rules';
import {
  newPriceRowId,
  priceFormErrors,
  productDescription,
  productDraftDirty,
  productFormFrom,
  toProductFields,
  type PriceForm,
  type ProductFormState,
} from '@/lib/product-form-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { SINGLE_COLUMN_MAX, formLayout } from '@/lib/layout-rules';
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
  const title = id ? 'Editar producto' : 'Nuevo producto';
  let body;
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
    // El formulario arma su propia página (EditorFrame) con la barra superior.
    return (
      <Form
        title={title}
        storeName={store?.name}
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
      <TopBar title={title} store={store?.name} onBack={back} />
      <ScrollView contentContainerStyle={pageContent('narrow')} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </View>
  );
}

type FormProps = {
  title: string;
  storeName?: string;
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

function Form({ title, storeName, categories, tags, groups, products, product, timeZone, onCancel }: FormProps) {
  const router = useRouter();
  // Se mide el ancho útil de la página más ancha: el layout de una columna se angosta adentro,
  // así la medición no depende del layout elegido.
  const { width, onLayout } = useMeasuredWidth(Layout.page.formTwoPane);
  const { columns, sidePanel, denseRows } = formLayout(width);
  const { me } = useSession();
  // Estado inicial del formulario (una sola vez: los precios reciben ids locales).
  const [initial] = useState(() => productFormFrom(product));
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [price, setPrice] = useState(initial.price);
  const [categoryId, setCategoryId] = useState(initial.categoryId);
  const [sku, setSku] = useState(initial.sku);
  const [selectedTags, setSelectedTags] = useState<string[]>(initial.selectedTags);
  const [slots, setSlots] = useState<AvailabilitySlot[]>(initial.slots);
  const [prices, setPrices] = useState<PriceForm[]>(initial.prices);
  const [image, setImage] = useState<PickedImage | null>(null);
  // Grupos asignados en el orden del producto; el arreglo es el sort_order (F5).
  const [groupIds, setGroupIds] = useState<string[]>(initial.groupIds);
  // Tipo y estructura del combo (F6); el orden de `comboSlots` es el sort_order.
  const [productType, setProductType] = useState<ProductType>(initial.productType);
  const [comboSlots, setComboSlots] = useState<ComboSlotForm[]>(() => initial.comboSlots.map(slotFormFrom));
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
  // Los precios del error mostrado quedan desplegados aunque se hayan plegado (el solape nombra dos).
  const { priceError, amountErrorIndex, forcedIndexes: forcedPriceIndexes } = priceFormErrors(prices);

  // Uno forzado no se pliega: se guarda abierto para que no se cierre (y pierda el foco) al corregir el error.
  function togglePrice(priceId: string, forced: boolean) {
    setOpenPriceIds((current) => toggleOpenKey(current, priceId, forced));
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

  // Formulario actual como datos puros (lo que se envía al guardar).
  const currentForm = (): ProductFormState => ({
    name,
    description,
    price,
    categoryId,
    sku,
    selectedTags,
    slots,
    prices,
    groupIds,
    productType,
    comboSlots,
  });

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
      const form = currentForm();
      const fields = toProductFields(form, tags);
      if (savedId.current) {
        await updateProduct(savedId.current, { ...fields, description: productDescription(form, 'update') });
      } else {
        const created = await createProduct({ ...fields, description: productDescription(form, 'create') });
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
    <ProductPricesSection
      prices={prices}
      columns={columns}
      sending={sending}
      today={today}
      priceError={priceError}
      amountErrorIndex={amountErrorIndex}
      forcedIndexes={forcedPriceIndexes}
      openIds={openPriceIds}
      onToggle={togglePrice}
      onUpdate={updatePrice}
      onAdd={addPrice}
      onRemove={removePrice}
    />
  );

  const optionsSection = (
    <ProductOptionsSection
      groupIds={groupIds}
      groupById={groupById}
      availableGroups={availableGroups}
      hasTenantGroups={groups.length > 0}
      sending={sending}
      groupsWarning={groupsWarning}
      groupsError={groupsError}
      canManageGroups={canManageGroups}
      onAdd={addGroup}
      onMove={moveGroup}
      onRemove={removeGroup}
      onManage={() => router.push(adminHref('/catalogo/grupos'))}
    />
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
    <ProductImageSection preview={preview} sending={sending} imageError={imageError} onPick={() => void pickImage()} />
  );

  const tagsSection = (
    <ProductTagsSection
      visibleTags={visibleTags}
      selectedTags={selectedTags}
      sending={sending}
      tagsWarning={tagsWarning}
      onToggle={toggleTag}
    />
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

  // Solo en una edición: el alta no tiene un estado guardado contra el cual comparar.
  const dirty = product ? productDraftDirty(currentForm(), product, tags, image !== null) : false;

  const header = (
    // Una columna: el encabezado se alinea con el contenido angosto (el marco se mide al ancho total).
    <View style={sidePanel ? null : styles.narrowHeader}>
      <EditorHeader dirty={dirty} error={error}>
        <Button title="Cancelar" variant="secondary" size="compact" onPress={onCancel} disabled={sending} />
        <Button
          title={product ? 'Guardar cambios' : 'Crear producto'}
          size="compact"
          onPress={submit}
          loading={sending}
          disabled={Boolean(overlap) || Boolean(priceError) || Boolean(groupsError) || Boolean(comboError)}
        />
      </EditorHeader>
    </View>
  );

  return (
    <EditorFrame title={title} store={storeName} onBack={onCancel} maxWidth={Layout.page.formTwoPane} header={header} onLayout={onLayout}>
      {sidePanel ? (
        <SplitPanes
          sidePosition="right"
          sideWidth={Layout.sidePanel}
          main={
            <>
              {infoSection}
              {pricesSection}
              {optionsSection}
              {comboSection}
              {scheduleSection}
            </>
          }
          side={
            <>
              {imageSection}
              {tagsSection}
            </>
          }
        />
      ) : (
        <ScrollPane maxWidth={SINGLE_COLUMN_MAX} availableWidth={width}>
          {infoSection}
          {imageSection}
          {tagsSection}
          {pricesSection}
          {optionsSection}
          {comboSection}
          {scheduleSection}
        </ScrollPane>
      )}
    </EditorFrame>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  // Mismo tope que el contenido de una columna (formLayout calcula las columnas con él).
  narrowHeader: { width: '100%', maxWidth: SINGLE_COLUMN_MAX, alignSelf: 'center' },
  field: { gap: 6 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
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
