import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { HeaderCell, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FormPanel } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { PRODUCT_COLUMNS, ProductRow } from '@/components/admin/product-row';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { narrowBlock, useWide, wideGrid } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import { createCategory, listCategories, listProducts, updateProduct, type Category, type Product } from '@/lib/admin-api';
import { categoryErrorMessage, filterAdminProducts, productErrorMessage } from '@/lib/product-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

type Result = { key: string; data?: { categories: Category[]; products: Product[] } };

// Clave de la pestaña "Todas" (sin filtro de categoría).
const ALL = 'all';

export default function CatalogTab() {
  const router = useRouter();
  const wide = useWide();
  const { store, me } = useSession();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  // En pantalla ancha la tabla es la vista inicial; en el celular, las tarjetas.
  const [compact, setCompact] = useState(wide);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [savingIds, setSavingIds] = useState<string[]>([]);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const lock = useRef(createSubmitLock()).current;

  const can = (code: string) => Boolean(me?.permissions.includes(code));
  // Loading is derived from the key; refocusing (after saving a product) refetches.
  const key = `${store?.store_id}:${attempt}:${focused}`;

  useEffect(() => {
    if (!store || !focused) return;
    let active = true;
    Promise.all([listCategories(store.store_id), listProducts(store.store_id)])
      .then(([categories, products]) => active && setResult({ key, data: { categories, products } }))
      .catch(() => active && setResult({ key }));
    return () => {
      active = false;
    };
  }, [store, focused, key]);

  async function addCategory() {
    const name = newName.trim();
    if (!store || !name) return setAddError('Ingresá el nombre.');
    if (!lock.acquire()) return;
    setSending(true);
    setAddError(null);
    try {
      const created = await createCategory(store.store_id, name, result?.data?.categories.length ?? 0);
      setActiveId(created.category_id);
      setAdding(false);
      setNewName('');
      setAttempt((a) => a + 1);
    } catch (e) {
      setAddError(categoryErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  function setAvailableLocally(id: string, isAvailable: boolean) {
    setResult((r) =>
      r?.data
        ? { ...r, data: { ...r.data, products: r.data.products.map((p) => (p.product_id === id ? { ...p, is_available: isAvailable } : p)) } }
        : r,
    );
  }

  // Cambio optimista: se ve al instante y vuelve atrás si el PATCH falla.
  async function toggleAvailable(product: Product, isAvailable: boolean) {
    const id = product.product_id;
    setSavingIds((ids) => [...ids, id]);
    setRowError(null);
    setAvailableLocally(id, isAvailable);
    try {
      await updateProduct(id, { is_available: isAvailable });
    } catch (e) {
      setAvailableLocally(id, !isAvailable);
      setRowError({ id, message: productErrorMessage(e) });
    } finally {
      setSavingIds((ids) => ids.filter((x) => x !== id));
    }
  }

  const loaded = result?.key === key ? result : null;
  const data = loaded?.data;
  const products = data ? filterAdminProducts(data.products, { categoryId: activeId, query, onlyAvailable }) : [];
  const filtering = Boolean(query.trim()) || onlyAvailable;
  const categoryName = new Map(data?.categories.map((c) => [c.category_id, c.name]));
  const total = data?.products.length ?? 0;
  const noun = (n: number) => (n === 1 ? 'producto' : 'productos');
  const count = products.length === total ? `${total} ${noun(total)}` : `${products.length} de ${total} ${noun(total)}`;

  let body;
  if (!loaded) {
    body = <AdminState type="loading" title="Cargando catálogo..." message="Un momento." />;
  } else if (!data) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar el catálogo"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else if (products.length === 0 && filtering) {
    body = <AdminState type="empty" title="Sin resultados" message="Ningún producto coincide con la búsqueda o los filtros." />;
  } else if (products.length === 0) {
    body = (
      <AdminState
        type="empty"
        title="No hay productos"
        message={can('products:create') ? 'Agregá el primero con "Nuevo producto".' : 'Todavía no hay productos en esta categoría.'}
      />
    );
  } else {
    const canEdit = can('products:update');
    const rows = products.map((p) => (
          <ProductRow
            key={p.product_id}
            product={p}
            category={activeId ? undefined : categoryName.get(p.category_id)}
            layout={compact ? 'table' : 'card'}
            showSku={compact && wide}
            onPress={canEdit ? () => router.push(adminHref(`/catalogo/${p.product_id}`)) : undefined}
            onToggleAvailable={canEdit ? (value) => toggleAvailable(p, value) : undefined}
            saving={savingIds.includes(p.product_id)}
            error={rowError?.id === p.product_id ? rowError.message : null}
          />
    ));
    body = compact ? (
      <TableFrame>
        <TableHeader>
          <View style={styles.thumbSpace} />
          <HeaderCell style={styles.headerName}>Producto</HeaderCell>
          {wide ? <HeaderCell style={PRODUCT_COLUMNS.sku}>SKU</HeaderCell> : null}
          <HeaderCell style={PRODUCT_COLUMNS.state}>Estado</HeaderCell>
          <HeaderCell style={PRODUCT_COLUMNS.price} align="right">Precio</HeaderCell>
          {canEdit ? <View style={styles.chevronSpace} /> : null}
        </TableHeader>
        {rows}
      </TableFrame>
    ) : (
      <View style={[styles.cards, wide && wideGrid(340)]}>{rows}</View>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Catálogo" store={store?.name} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {data ? (
          <PageHeader summary={count}>
            {can('categories:create') ? (
              <Button title="Nueva categoría" variant="secondary" size="compact" onPress={() => setAdding((v) => !v)} />
            ) : null}
            {can('products:create') ? (
              <Button title="Nuevo producto" size="compact" onPress={() => router.push(adminHref('/catalogo/nuevo'))} />
            ) : null}
          </PageHeader>
        ) : null}
        {adding ? (
          <FormPanel
            title="Nueva categoría"
            error={addError}
            style={wide && narrowBlock}
            actions={
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setAdding(false)} disabled={sending} />
                <Button title="Agregar categoría" size="compact" onPress={addCategory} loading={sending} />
              </>
            }
          >
            <TextField label="Nombre" value={newName} onChangeText={setNewName} editable={!sending} maxLength={80} onSubmitEditing={addCategory} />
          </FormPanel>
        ) : null}
        {data ? (
          <UnderlineTabs
            items={[{ key: ALL, label: 'Todas' }, ...data.categories.map((c) => ({ key: c.category_id, label: c.name }))]}
            activeKey={activeId ?? ALL}
            onSelect={(k) => setActiveId(k === ALL ? null : k)}
          />
        ) : null}
        {data ? (
          <View style={styles.toolbar}>
            <TextField
              accessibilityLabel="Buscar por nombre o SKU"
              placeholder="Buscar por nombre o SKU"
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              containerStyle={[styles.search, wide && styles.searchWide]}
              inputStyle={styles.searchInput}
            />
            <View style={styles.toolbarEnd}>
              <View style={styles.filter}>
                <Toggle label="Solo disponibles" value={onlyAvailable} onValueChange={setOnlyAvailable} />
                <Text style={styles.filterText}>Solo disponibles</Text>
              </View>
              <View style={styles.viewSwitch}>
                {([
                  [true, 'list-outline', 'Vista de tabla'],
                  [false, 'grid-outline', 'Vista de tarjetas'],
                ] as const).map(([value, icon, label]) => {
                  const selected = compact === value;
                  return (
                    <Pressable
                      key={icon}
                      accessibilityRole="button"
                      accessibilityLabel={label}
                      accessibilityState={{ selected }}
                      onPress={() => setCompact(value)}
                      style={[styles.viewOption, selected && styles.viewOptionActive]}
                    >
                      <Ionicons name={icon} size={18} color={selected ? Colors.ink : Colors.muted} />
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        ) : null}
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  search: { flex: 1, width: 'auto', minWidth: 220 },
  searchWide: { flexGrow: 0, flexBasis: 360 },
  searchInput: { minHeight: 44, paddingVertical: 10, borderRadius: Radius.sm },
  toolbarEnd: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginLeft: 'auto' },
  filter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  filterText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  viewSwitch: {
    flexDirection: 'row',
    padding: 3,
    gap: 2,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  viewOption: { width: 38, height: 36, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  viewOptionActive: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border },
  // Mismo ancho que la miniatura de ProductRow para alinear las columnas.
  thumbSpace: { width: 36 },
  headerName: { flex: 2 },
  chevronSpace: { width: 16 },
  cards: { gap: Spacing.sm },
});
