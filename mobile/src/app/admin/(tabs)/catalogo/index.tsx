import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, AppState } from 'react-native';

import { HeaderCell, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FormPanel } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { PRODUCT_COLUMNS, ProductRow } from '@/components/admin/product-row';
import { CategoryEditorSheet } from '@/components/catalog/category-editor-sheet';
import { Button } from '@/components/ui/mostrador/button';
import { AdminState } from '@/components/admin/admin-state';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Toggle } from '@/components/ui/mostrador/toggle';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { narrowBlock, useWide, wideGrid } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  createCategory,
  findStoreMenuId,
  getStore,
  listCategories,
  listProducts,
  setProductSoldOut,
  type Category,
  type Product,
} from '@/lib/admin-api';
import { createAvailabilityCheck } from '@/lib/admin-order-rules';
import { buildAdminCatalog, type CatalogProduct } from '@/lib/menu-rules';
import { categoryErrorMessage, filterAdminProducts, productErrorMessage } from '@/lib/product-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';
import { DEFAULT_TIME_ZONE } from '@/lib/timezones';

type Result = {
  key: string;
  data?: { categories: Category[]; products: CatalogProduct[]; timeZone: string };
};

// Clave de la pestaña "Todas" (sin filtro de categoría).
const ALL = 'all';

export default function CatalogTab() {
  const router = useRouter();
  const wide = useWide();
  const { store, me } = useSession();
  const [focused, setFocused] = useState(false);
  // El badge "Fuera de horario" se recalcula con el minuto, al enfocar y al volver a la app.
  const [now, setNow] = useState(() => new Date());
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setNow(new Date());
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
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);
  // El menú del local se resuelve recién al tocar la marca de F4-N5, no en cada carga.
  // La carga y el error se atan a un local concreto para no mostrarlos en otro.
  const [menuLoadingFor, setMenuLoadingFor] = useState<string | null>(null);
  const [menuError, setMenuError] = useState<{ storeId: string; message: string } | null>(null);
  // Local del último render: detecta el cambio de local sin efectos.
  const [prevStoreId, setPrevStoreId] = useState(store?.store_id);
  // Último local activo: un await en vuelo no debe navegar ni pintar estado de otro local.
  const activeStoreIdRef = useRef<string | undefined>(store?.store_id);
  // Locales con el menú en vuelo: el ref (no el estado) cierra la carrera de dos toques
  // seguidos sobre el mismo local antes de que React re-renderice.
  const menuRequestsRef = useRef(new Set<string>());
  const lock = useRef(createSubmitLock()).current;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Al volver a la app el badge se recalcula aunque haya pasado menos de un minuto.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') setNow(new Date());
    });
    return () => sub.remove();
  }, []);

  // El local activo se refleja antes de pintar (useLayoutEffect): un await en vuelo compara
  // contra el último local sin esperar a los efectos pasivos.
  useLayoutEffect(() => {
    activeStoreIdRef.current = store?.store_id;
  }, [store?.store_id]);

  // Al cambiar de local se descarta el error del menú anterior (ajuste de estado en el render,
  // igual que ProductDetailSheet).
  if (store?.store_id !== prevStoreId) {
    setPrevStoreId(store?.store_id);
    if (menuError) setMenuError(null);
  }

  const can = (code: string) => Boolean(me?.permissions.includes(code));
  // Owner/root: todos los productos del tenant cruzados con el menú del local (F4-N5).
  const tenantView = can('menus:read');
  // Loading is derived from the key; refocusing (after saving a product) refetches.
  const key = `${store?.store_id}:${attempt}:${focused}`;

  useEffect(() => {
    if (!store || !focused) return;
    let active = true;
    Promise.all([
      // Para el owner las categorías son del tenant: el filtro abarca productos fuera del menú.
      listCategories(tenantView ? undefined : store.store_id),
      tenantView ? listProducts() : listProducts(store.store_id),
      tenantView ? listProducts(store.store_id) : Promise.resolve<Product[]>([]),
      getStore(store.store_id).catch(() => null),
    ])
      .then(([categories, ownProducts, menuProducts, row]) => {
        if (!active) return;
        const products: CatalogProduct[] = tenantView
          ? buildAdminCatalog(ownProducts, menuProducts)
          : ownProducts.map((product) => ({ ...product, in_menu: true }));
        setResult({
          key,
          data: { categories, products, timeZone: row?.timezone ?? DEFAULT_TIME_ZONE },
        });
      })
      .catch(() => active && setResult({ key }));
    return () => {
      active = false;
    };
  }, [store, focused, key, tenantView]);

  async function addCategory() {
    const name = newName.trim();
    if (!store || !name) return setAddError('Ingresá el nombre.');
    if (!lock.acquire()) return;
    setSending(true);
    setAddError(null);
    try {
      const created = await createCategory(name, result?.data?.categories.length ?? 0);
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

  function setSoldOutLocally(id: string, soldOut: boolean) {
    setResult((r) =>
      r?.data
        ? { ...r, data: { ...r.data, products: r.data.products.map((p) => (p.product_id === id ? { ...p, sold_out: soldOut } : p)) } }
        : r,
    );
  }

  // Cambio optimista: se ve al instante y vuelve atrás si el PUT falla.
  async function toggleSoldOut(product: CatalogProduct, available: boolean) {
    if (!store || product.in_menu === false) return;
    const id = product.product_id;
    const soldOut = !available;
    setSavingIds((ids) => [...ids, id]);
    setRowError(null);
    setSoldOutLocally(id, soldOut);
    try {
      await setProductSoldOut(store.store_id, id, soldOut);
    } catch (e) {
      setSoldOutLocally(id, !soldOut);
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
  const activeCategory = activeId ? data?.categories.find((c) => c.category_id === activeId) : undefined;
  // El toggle y el filtro "Solo disponibles" leen el agotado del local; el badge solo informa.
  const availability = data ? createAvailabilityCheck({ categories: data.categories, timeZone: data.timeZone, now }) : null;
  const outOfSchedule = new Set(
    data && availability
      ? data.products
          .filter((p) => p.in_menu && !p.sold_out && !availability(p))
          .map((p) => p.product_id)
      : [],
  );
  const total = data?.products.length ?? 0;
  const outOfMenu = data ? data.products.filter((p) => !p.in_menu).length : 0;
  const noun = (n: number) => (n === 1 ? 'producto' : 'productos');
  let count = products.length === total ? `${total} ${noun(total)}` : `${products.length} de ${total} ${noun(total)}`;
  if (outOfMenu > 0) count += ` · ${outOfMenu} fuera del menú de este local`;

  // La marca de F4-N5 resuelve el menú del local al tocarla; sin menú asignado, abre el listado.
  // El registro en vuelo es por local: un pedido de otro local no bloquea el actual y el mismo
  // local no se pide dos veces aunque se toque de nuevo al volver.
  async function openStoreMenu() {
    const storeId = store?.store_id;
    if (!storeId || menuRequestsRef.current.has(storeId)) return;
    menuRequestsRef.current.add(storeId);
    setMenuLoadingFor(storeId);
    setMenuError(null);
    try {
      const menuId = await findStoreMenuId(storeId);
      // El local cambió mientras se resolvía: no abrir el menú de otro local.
      if (activeStoreIdRef.current !== storeId) return;
      router.push(adminHref(menuId ? `/catalogo/menus/${menuId}` : '/catalogo/menus'));
    } catch {
      if (activeStoreIdRef.current !== storeId) return;
      setMenuError({
        storeId,
        message: 'No pudimos abrir el menú del local. Revisá la conexión e intentá nuevamente.',
      });
    } finally {
      menuRequestsRef.current.delete(storeId);
      setMenuLoadingFor((current) => (current === storeId ? null : current));
    }
  }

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
    const canAvailability = can('products:availability');
    const rows = products.map((p) => (
      <ProductRow
        key={p.product_id}
        product={p}
        category={activeId ? undefined : categoryName.get(p.category_id)}
        layout={compact ? 'table' : 'card'}
        showSku={compact && wide}
        onPress={canEdit ? () => router.push(adminHref(`/catalogo/${p.product_id}`)) : undefined}
        onToggleAvailable={canAvailability && p.in_menu !== false ? (value) => toggleSoldOut(p, value) : undefined}
        onPressNotInMenu={tenantView ? () => void openStoreMenu() : undefined}
        saving={savingIds.includes(p.product_id)}
        error={rowError?.id === p.product_id ? rowError.message : null}
        outOfSchedule={outOfSchedule.has(p.product_id)}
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
            {tenantView ? (
              <Button title="Menús" variant="secondary" size="compact" onPress={() => router.push(adminHref('/catalogo/menus'))} />
            ) : null}
            {can('option_groups:read') ? (
              <Button title="Grupos de opciones" variant="secondary" size="compact" onPress={() => router.push(adminHref('/catalogo/grupos'))} />
            ) : null}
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
            {activeCategory && can('categories:update') ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Editar categoría ${activeCategory.name}`}
                onPress={() => setEditingCategory(activeCategory)}
                style={({ hovered }) => [styles.editCategory, hovered && styles.editCategoryHover]}
              >
                <Ionicons name="pencil-outline" size={16} color={Colors.ink} />
                <Text style={styles.editCategoryText}>Editar categoría</Text>
              </Pressable>
            ) : null}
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
        {menuLoadingFor === store?.store_id ? <Text style={styles.menuStatus}>Buscando el menú del local...</Text> : null}
        {menuError && menuError.storeId === store?.store_id ? (
          <Text accessibilityRole="alert" style={styles.menuError}>{menuError.message}</Text>
        ) : null}
        {body}
      </ScrollView>
      {editingCategory ? (
        <CategoryEditorSheet
          category={editingCategory}
          onSaved={() => {
            setEditingCategory(null);
            setAttempt((a) => a + 1);
          }}
          onClose={() => setEditingCategory(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  menuStatus: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  menuError: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
  search: { flex: 1, width: 'auto', minWidth: 220 },
  searchWide: { flexGrow: 0, flexBasis: 360 },
  searchInput: { minHeight: 44, paddingVertical: 10, borderRadius: Radius.sm },
  toolbarEnd: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg, marginLeft: 'auto' },
  filter: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  filterText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  editCategory: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    backgroundColor: Colors.surface,
  },
  editCategoryHover: { backgroundColor: Colors.subtle },
  editCategoryText: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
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
