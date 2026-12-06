import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
import { AvailabilitySlotList } from '@/components/admin/availability-slots';
import { DateField, PARTIAL_DATE } from '@/components/admin/date-field';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  createProduct,
  getProduct,
  getStore,
  listCategories,
  listTags,
  updateProduct,
  uploadProductImage,
  type Category,
  type PickedImage,
  type Product,
  type Tag,
} from '@/lib/admin-api';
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
import { createSubmitLock } from '@/lib/submit-lock';
import { findOverlap, slotsIntersect, toLocalDate, type AvailabilitySlot } from '@/lib/availability-rules';
import { DEFAULT_TIME_ZONE } from '@/lib/timezones';
import { adminHref } from '@/lib/tenant';

type Loaded = { key: string; categories?: Category[]; tags?: Tag[]; product?: Product; timeZone?: string };

/** Shared by `/{tenant}/admin/catalogo/nuevo` (no id) and `/{tenant}/admin/catalogo/[id]`. */
export function ProductEditor({ id }: { id?: string }) {
  const { store, me } = useSession();
  const router = useRouter();
  // Al entrar por URL directa (web) no hay historial: vuelve al catálogo.
  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo')));
  const allowed = me?.permissions.includes(id ? 'products:update' : 'products:create');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${store?.store_id}:${id}:${attempt}`;

  useEffect(() => {
    if (!store || !allowed) return;
    let active = true;
    Promise.all([
      listCategories(store.store_id),
      id ? getProduct(id) : undefined,
      listTags(),
      // Zona del local para el badge "Vencido", como el resto del backoffice de F2.
      getStore(store.store_id).catch(() => null),
    ])
      .then(
        ([categories, product, tags, row]) =>
          active && setLoaded({ key, categories, product, tags, timeZone: row?.timezone ?? DEFAULT_TIME_ZONE }),
      )
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [store, id, allowed, key]);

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
        storeId={store!.store_id}
        categories={ready.categories}
        tags={ready.tags ?? []}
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
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {body}
        </ScrollView>
      )}
    </View>
  );
}

type FormProps = {
  storeId: string;
  categories: Category[];
  tags: Tag[];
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

function Form({ storeId, categories, tags, product, timeZone, onCancel }: FormProps) {
  const router = useRouter();
  const wide = useWide();
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? priceToInput(product.price) : '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? '');
  const [sku, setSku] = useState(product?.sku ?? '');
  const [selectedTags, setSelectedTags] = useState<string[]>(product?.tags ?? []);
  const [available, setAvailable] = useState(product?.is_available ?? true);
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

  function updatePrice(index: number, patch: Partial<PriceForm>) {
    setPrices((current) => current.map((p, i) => (i === index ? { ...p, ...patch } : p)));
  }

  function addPrice() {
    setPrices((current) =>
      current.length >= MAX_PRICES_PER_PRODUCT
        ? current
        : [...current, { id: newPriceRowId(), amount: '', from: null, to: null, slots: [] }],
    );
  }

  function removePrice(index: number) {
    setPrices((current) => current.filter((_, i) => i !== index));
  }

  function toggleTag(code: string) {
    setSelectedTags((current) =>
      current.includes(code) ? current.filter((selected) => selected !== code) : [...current, code],
    );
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
    if (!lock.acquire()) return;
    setSending(true);
    try {
      const fields = {
        category_id: categoryId,
        name: name.trim(),
        price: parsePrice(price)!,
        is_available: available,
        sku: sku.trim(),
        // Orden canónico por sort_order, como lo devuelve el servidor.
        tags: tags.filter((tag) => selectedTags.includes(tag.code)).map((tag) => tag.code),
        slots,
        // Reemplazo de conjunto: [] quita todos los condicionados.
        prices: prices.map((p) => ({ amount: parsePrice(p.amount)!, from: p.from, to: p.to, slots: p.slots })),
      };
      if (savedId.current) {
        await updateProduct(savedId.current, { ...fields, description: description.trim() || null });
      } else {
        const created = await createProduct(storeId, { ...fields, description: description.trim() || undefined });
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

  return (
    <>
      <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
        <FormSection wide={wide} title="Información" description="Cómo aparece el producto en el menú.">
          <FieldRow wide={wide}>
            <TextField label="Nombre" value={name} onChangeText={setName} error={errors.name} editable={!sending} containerStyle={wide && fieldInRow} />
            <TextField label="SKU" value={sku} onChangeText={setSku} error={errors.sku} autoCapitalize="characters" editable={!sending} containerStyle={wide && fieldInRow} />
          </FieldRow>
          <TextField
            label="Descripción"
            value={description}
            onChangeText={setDescription}
            error={errors.description}
            editable={!sending}
            multiline
            inputStyle={styles.multiline}
          />
          <FieldRow wide={wide}>
            <TextField
              label="Precio"
              value={price}
              onChangeText={setPrice}
              error={errors.price}
              keyboardType="decimal-pad"
              editable={!sending}
              containerStyle={wide && fieldInRow}
            />
            <View style={[styles.field, wide && fieldInRow]}>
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
          </FieldRow>
        </FormSection>

        <FormSection
          wide={wide}
          title="Precios"
          description="Precios por fechas u horarios. Si ninguno aplica, se cobra el precio base."
        >
          {prices.length === 0 ? <Text style={styles.hint}>Solo se cobra el precio base.</Text> : null}
          {prices.map((p, index) => (
            <View key={p.id} style={styles.priceCard}>
              <View style={styles.priceHeader}>
                <Text style={styles.priceTitle}>{`Precio ${index + 1}`}</Text>
                <View style={styles.priceHeaderActions}>
                  {p.to !== null && isValidCalendarDate(p.to) && isExpiredPrice({ amount: '0.00', from: p.from, to: p.to, slots: [] }, today) ? (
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
              <TextField
                label="Monto"
                value={p.amount}
                onChangeText={(amount) => updatePrice(index, { amount })}
                error={amountErrorIndex === index ? 'El monto debe ser mayor que 0.' : undefined}
                keyboardType="decimal-pad"
                editable={!sending}
                accessibilityLabel={`Monto del precio ${index + 1}`}
              />
              <FieldRow wide={wide}>
                <DateField
                  label="Desde (opcional)"
                  value={p.from}
                  onChange={(from) => updatePrice(index, { from })}
                  disabled={sending}
                  containerStyle={wide && fieldInRow}
                />
                <DateField
                  label="Hasta (opcional)"
                  value={p.to}
                  onChange={(to) => updatePrice(index, { to })}
                  disabled={sending}
                  containerStyle={wide && fieldInRow}
                />
              </FieldRow>
              <AvailabilitySlotList
                slots={p.slots}
                onChange={(next) => updatePrice(index, { slots: next })}
                disabled={sending}
                maxSlots={MAX_PRICE_SLOTS}
                emptyHint="Sin horarios, aplica todo el día."
              />
            </View>
          ))}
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

        <FormSection wide={wide} title="Imagen" description="JPG o PNG, hasta 5 MB.">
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

        <FormSection wide={wide} title="Etiquetas" description="Se muestran junto al producto en el menú.">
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

        <FormSection wide={wide} title="Disponibilidad">
          <SwitchRow label="Disponible para pedir">
            <Toggle label="Disponible para pedir" value={available} onValueChange={setAvailable} disabled={sending} />
          </SwitchRow>
        </FormSection>

        <FormSection
          wide={wide}
          title="Horarios"
          description="Sin horarios, el producto se puede pedir siempre que esté disponible."
        >
          <AvailabilitySlotList slots={slots} onChange={setSlots} disabled={sending} />
          {overlap ? (
            <Text accessibilityRole="alert" style={styles.error}>Dos horarios se superponen. Revisalos antes de guardar.</Text>
          ) : null}
          {categoryMismatch && category ? (
            <Text style={styles.warning}>
              {`Los horarios de este producto no coinciden con los de la categoría ${category.name}: no se va a poder pedir.`}
            </Text>
          ) : null}
        </FormSection>
      </ScrollView>
      <SaveBar message={error}>
        <Button title="Cancelar" variant="secondary" size="compact" onPress={onCancel} disabled={sending} />
        <Button
          title={product ? 'Guardar cambios' : 'Crear producto'}
          size="compact"
          onPress={submit}
          loading={sending}
          disabled={Boolean(overlap) || Boolean(priceError)}
        />
      </SaveBar>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.md, width: '100%', maxWidth: 560 },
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
  priceTitle: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  expiredBadge: { backgroundColor: Colors.dangerSoft, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 2 },
  expiredText: { color: Colors.danger, fontFamily: Fonts.bold, fontSize: Typography.micro },
  removePrice: { width: 36, height: 36, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  removePriceHover: { backgroundColor: Colors.dangerSoft },
  addPrice: { alignSelf: 'flex-start' },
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
