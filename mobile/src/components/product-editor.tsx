import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { FieldRow, fieldInRow } from '@/components/admin/form-panel';
import { FormSection, SaveBar, SwitchRow, formContent } from '@/components/admin/form-section';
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
  updateProduct,
  uploadProductImage,
  type Category,
  type PickedImage,
  type Product,
} from '@/lib/admin-api';
import {
  checkImage,
  parsePrice,
  priceToInput,
  productErrorMessage,
  uploadErrorMessage,
  validateProduct,
  type ProductErrors,
} from '@/lib/product-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

type Loaded = { key: string; categories?: Category[]; product?: Product };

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
    Promise.all([listCategories(store.store_id), id ? getProduct(id) : undefined])
      .then(([categories, product]) => active && setLoaded({ key, categories, product }))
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
    form = <Form storeId={store!.store_id} categories={ready.categories} product={ready.product} onCancel={back} />;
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

type FormProps = { storeId: string; categories: Category[]; product?: Product; onCancel: () => void };

function Form({ storeId, categories, product, onCancel }: FormProps) {
  const router = useRouter();
  const wide = useWide();
  const [name, setName] = useState(product?.name ?? '');
  const [description, setDescription] = useState(product?.description ?? '');
  const [price, setPrice] = useState(product ? priceToInput(product.price) : '');
  const [categoryId, setCategoryId] = useState(product?.category_id ?? '');
  const [sku, setSku] = useState(product?.sku ?? '');
  const [glutenFree, setGlutenFree] = useState(product?.gluten_free ?? false);
  const [available, setAvailable] = useState(product?.is_available ?? true);
  const [image, setImage] = useState<PickedImage | null>(null);
  const [errors, setErrors] = useState<ProductErrors>({});
  const [imageError, setImageError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  // A new product is created once; a retry after a failed upload patches it instead.
  const savedId = useRef<string | null>(product?.product_id ?? null);
  const lock = useRef(createSubmitLock()).current;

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
    if (Object.keys(found).length > 0 || !lock.acquire()) return;
    setSending(true);
    try {
      const fields = {
        category_id: categoryId,
        name: name.trim(),
        price: parsePrice(price)!,
        is_available: available,
        sku: sku.trim(),
        gluten_free: glutenFree,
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

        <FormSection wide={wide} title="Disponibilidad">
          <SwitchRow label="Disponible para pedir">
            <Toggle label="Disponible para pedir" value={available} onValueChange={setAvailable} disabled={sending} />
          </SwitchRow>
          <View style={styles.divider} />
          <SwitchRow label="Sin TACC" hint="Muestra la etiqueta Sin TACC en el menú.">
            <Toggle label="Sin TACC" value={glutenFree} onValueChange={setGlutenFree} disabled={sending} />
          </SwitchRow>
        </FormSection>
      </ScrollView>
      <SaveBar message={error}>
        <Button title="Cancelar" variant="secondary" size="compact" onPress={onCancel} disabled={sending} />
        <Button title={product ? 'Guardar cambios' : 'Crear producto'} size="compact" onPress={submit} loading={sending} />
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
  divider: { height: 1, backgroundColor: Colors.border },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
