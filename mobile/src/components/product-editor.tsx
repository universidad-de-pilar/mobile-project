import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
import { AvailabilitySlotList } from '@/components/admin/availability-slots';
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
import { createSubmitLock } from '@/lib/submit-lock';
import { findOverlap, slotsIntersect, type AvailabilitySlot } from '@/lib/availability-rules';
import { adminHref } from '@/lib/tenant';

type Loaded = { key: string; categories?: Category[]; tags?: Tag[]; product?: Product };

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
    Promise.all([listCategories(store.store_id), id ? getProduct(id) : undefined, listTags()])
      .then(([categories, product, tags]) => active && setLoaded({ key, categories, product, tags }))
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
    form = <Form storeId={store!.store_id} categories={ready.categories} tags={ready.tags ?? []} product={ready.product} onCancel={back} />;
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

type FormProps = { storeId: string; categories: Category[]; tags: Tag[]; product?: Product; onCancel: () => void };

function Form({ storeId, categories, tags, product, onCancel }: FormProps) {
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
          disabled={Boolean(overlap)}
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
