import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { IconButton } from '@/components/admin/icon-button';
import { MenuCategoryCard } from '@/components/admin/menu-category-card';
import { MenuDataCard } from '@/components/admin/menu-data-card';
import { MenuProductRow } from '@/components/admin/menu-product-row';
import { MenuProductsSheet } from '@/components/admin/menu-products-sheet';
import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { pageContent, useMeasuredWidth } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { SIDE_PANEL_GAP, masterDetailLayout } from '@/lib/layout-rules';
import {
  deleteMenu,
  listCategories,
  listProducts,
  loadMenuIndex,
  renameMenu,
  saveMenuItems,
  saveMenuStores,
  type Category,
  type MenuDetail,
  type Product,
} from '@/lib/admin-api';
import {
  MAX_MENU_ITEMS,
  addProductsToGroups,
  duplicateCategoryNameMessage,
  filterMenuCandidates,
  groupMenuCandidates,
  groupMenuItems,
  groupsStartExpanded,
  menuCategoryRefs,
  menuErrorMessage,
  menuGroupKey,
  menuItemLimitMessage,
  menuItemsDirty,
  menuOrphanItems,
  moveMenuCategory,
  moveMenuItem,
  removeMenuCategory,
  removeMenuItem,
  removesCategoryWithLastItem,
  resolveSelectedGroup,
  selectionAfterRemoval,
  setCategoryDisplayName,
  storesReassigned,
  storesRemoved,
  toMenuItemsPayload,
  validateMenuCategoryName,
  validateMenuName,
  type MenuGroup,
} from '@/lib/menu-rules';
import { adminHref } from '@/lib/tenant';

type Status = 'idle' | 'saving' | 'saved' | { error: string };

/** Grupos del editor: categorías del menú en su orden, las nuevas al final y sus productos. */
function menuGroupsFrom(
  detail: MenuDetail,
  categories: readonly Category[],
  catalog: readonly Product[],
): MenuGroup[] {
  return groupMenuItems(detail.items, menuCategoryRefs(detail.categories, categories), catalog);
}

/** Detalle de un menú: nombre, locales asignados y la lista ordenable de productos. */
export default function MenuEditor() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { width, onLayout } = useMeasuredWidth(Layout.page.list);
  const md = masterDetailLayout(width);
  const { me } = useSession();
  const can = (code: string) => Boolean(me?.permissions.includes(code));
  const canRead = can('menus:read');
  const canUpdate = can('menus:update');
  const canDelete = can('menus:delete');

  const [detail, setDetail] = useState<MenuDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  // Estado del editor: categorías del menú con su orden, nombre propio y productos.
  const [groups, setGroups] = useState<MenuGroup[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Product[] | null>(null);
  // store_id -> menu_id, para avisar qué locales se reasignan al guardar.
  const [menuByStore, setMenuByStore] = useState<Map<string, string>>(new Map());
  const [menuNames, setMenuNames] = useState<Map<string, string>>(new Map());
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  // Categoría elegida en el maestro (clave de menuGroupKey); null = la primera.
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  // Celular: lista de categorías o detail de la elegida, dentro de la misma pantalla.
  const [phoneDetail, setPhoneDetail] = useState(false);
  const [wasSplit, setWasSplit] = useState(md.split);
  const [dataOpen, setDataOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  // Plegado manual por grupo de candidatos; sin entrada rige el umbral de MENU_COLLAPSE_AT.
  const [openCandidateGroups, setOpenCandidateGroups] = useState<Record<string, boolean>>({});
  const [status, setStatus] = useState<Status>('idle');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingStoreRemoval, setConfirmingStoreRemoval] = useState(false);
  // Baja pendiente de confirmar: categoría completa (productId null) o su último producto.
  const [pendingRemoval, setPendingRemoval] = useState<{ categoryId: string; productId: string | null } | null>(
    null,
  );
  const [limitError, setLimitError] = useState<string | null>(null);

  const selectedIds = useMemo(
    () => new Set(groups.flatMap((group) => group.items.map((item) => item.product_id))),
    [groups],
  );
  const candidates = useMemo(
    () => (catalog ? filterMenuCandidates(catalog, [...selectedIds], query) : []),
    [catalog, selectedIds, query],
  );
  const candidateGroups = useMemo(() => groupMenuCandidates(candidates, categories), [candidates, categories]);
  const allCandidates = useMemo(
    () => (catalog ? filterMenuCandidates(catalog, [...selectedIds], '') : []),
    [catalog, selectedIds],
  );
  const pickedSet = useMemo(() => new Set(picked), [picked]);
  // La selección sobrevive a la búsqueda; solo cuenta lo que sigue siendo candidato.
  const pendingPicked = useMemo(
    () => allCandidates.filter((product) => pickedSet.has(product.product_id)),
    [allCandidates, pickedSet],
  );
  // Miniatura, SKU y precio base de cada fila salen del catálogo ya cargado (sin pedidos extra).
  const productById = useMemo(
    () => new Map((catalog ?? []).map((product) => [product.product_id, product])),
    [catalog],
  );
  // Último estado guardado: detail se actualiza con cada guardado de productos y categorías.
  const savedGroups = useMemo(
    () => (detail && catalog ? menuGroupsFrom(detail, categories, catalog) : null),
    [detail, categories, catalog],
  );
  const dirty = savedGroups !== null && menuItemsDirty(groups, savedGroups);
  const effectiveKey = resolveSelectedGroup(groups, selectedKey);

  // Al pasar de dos columnas al celular con una categoría elegida, se ve su detalle.
  if (wasSplit !== md.split) {
    setWasSplit(md.split);
    if (!md.split && selectedKey !== null) setPhoneDetail(true);
  }

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    // Categorías del tenant (sin store_id): definen el orden del catálogo público.
    Promise.all([loadMenuIndex(), listProducts(), listCategories()])
      .then(([index, products, tenantCategories]) => {
        if (!active) return;
        const menu = index.details.find((candidate) => candidate.menu_id === id);
        if (!menu) return setFailed(true);
        setDetail(menu);
        setName(menu.name);
        setGroups(menuGroupsFrom(menu, tenantCategories, products));
        setCategories(tenantCategories);
        setSelectedStoreIds(menu.stores.map((store) => store.store_id));
        setCatalog(products);
        setMenuByStore(index.menuByStore);
        setMenuNames(new Map(index.menus.map((candidate) => [candidate.menu_id, candidate.name])));
      })
      .catch(() => active && setFailed(true));
    return () => {
      active = false;
    };
  }, [id, canRead]);

  // Refresca el mapa local→menú sin tocar nombre ni productos.
  function trackStores(menu: MenuDetail) {
    setMenuByStore((current) => {
      const next = new Map(current);
      for (const [storeId, menuId] of next) if (menuId === menu.menu_id) next.delete(storeId);
      for (const store of menu.stores) next.set(store.store_id, menu.menu_id);
      return next;
    });
  }

  async function saveName() {
    const invalid = validateMenuName(name);
    if (invalid) return setStatus({ error: invalid });
    setStatus('saving');
    try {
      const renamed = await renameMenu(id, name.trim());
      setDetail((current) => (current ? { ...current, ...renamed } : current));
      setName(renamed.name);
      setStatus('saved');
    } catch (e) {
      setStatus({ error: menuErrorMessage(e) });
    }
  }

  async function saveStores() {
    setStatus('saving');
    try {
      const saved = await saveMenuStores(id, selectedStoreIds);
      // Solo locales: no pisar el nombre ni los productos que todavía no se guardaron.
      setDetail((current) => (current ? { ...current, ...saved, name: current.name, items: current.items } : saved));
      setSelectedStoreIds(saved.stores.map((store) => store.store_id));
      trackStores(saved);
      setStatus('saved');
    } catch (e) {
      setStatus({ error: menuErrorMessage(e) });
    }
  }

  async function saveItems() {
    const invalidName = groups
      .filter((group) => group.category_id !== null)
      .map((group) => validateMenuCategoryName(group.display_name ?? ''))
      .find((message) => message !== null);
    if (invalidName) return setStatus({ error: invalidName });
    const duplicate = duplicateCategoryNameMessage(groups);
    if (duplicate) return setStatus({ error: duplicate });
    setStatus('saving');
    // Un solo guardado: orden de categorías, nombre propio y productos. Los productos sin
    // categoría no se envían: el menú los quita al guardar.
    const payload = toMenuItemsPayload(groups);
    try {
      const saved = await saveMenuItems(id, payload);
      // Solo productos y categorías: no pisar el nombre ni los locales que todavía no se guardaron.
      setDetail((current) =>
        current
          ? { ...current, items: saved.items, item_count: saved.item_count, categories: saved.categories }
          : saved,
      );
      setGroups(menuGroupsFrom(saved, categories, catalog ?? []));
      setLimitError(null);
      setStatus('saved');
    } catch (e) {
      setStatus({ error: menuErrorMessage(e) });
    }
  }

  async function remove() {
    try {
      await deleteMenu(id);
      router.replace(adminHref('/catalogo/menus'));
    } catch (e) {
      setConfirmingDelete(false);
      setStatus({ error: menuErrorMessage(e) });
    }
  }

  function toggleStore(storeId: string) {
    setConfirmingStoreRemoval(false);
    setSelectedStoreIds((ids) => (ids.includes(storeId) ? ids.filter((id) => id !== storeId) : [...ids, storeId]));
  }

  function moveProduct(categoryId: string | null, productId: string, direction: -1 | 1) {
    setGroups((current) => {
      const group = current.find((candidate) => candidate.category_id === categoryId);
      const index = group ? group.items.findIndex((item) => item.product_id === productId) : -1;
      return index < 0 ? current : moveMenuItem(current, categoryId, index, direction);
    });
  }

  // Si la categoría elegida desaparece, la selección pasa a la vecina (se calcula antes de quitarla).
  function reselectIfRemoved(categoryId: string | null, removesGroup: boolean) {
    const key = menuGroupKey(categoryId);
    if (removesGroup && key === effectiveKey) setSelectedKey(selectionAfterRemoval(groups, key));
  }

  function removeProduct(categoryId: string | null, productId: string) {
    const group = groups.find((candidate) => candidate.category_id === categoryId);
    reselectIfRemoved(categoryId, group?.items.length === 1 && group.items[0].product_id === productId);
    setLimitError(null);
    setGroups((current) => removeMenuItem(current, categoryId, productId));
  }

  // Quitar el último producto deja la categoría sin nombre propio ni posición: confirma igual que la baja completa.
  function requestRemoveProduct(categoryId: string | null, productId: string) {
    if (categoryId !== null && removesCategoryWithLastItem(groups, categoryId, productId)) {
      setPendingRemoval({ categoryId, productId });
      return;
    }
    removeProduct(categoryId, productId);
  }

  function confirmRemoval() {
    if (!pendingRemoval) return;
    const { categoryId, productId } = pendingRemoval;
    setPendingRemoval(null);
    if (productId === null) removeCategory(categoryId);
    else removeProduct(categoryId, productId);
  }

  // Solo se mueve la categoría elegida (desde su detalle): se fija la selección para que
  // el detalle la siga aunque la selección fuera la implícita "primera".
  function moveCategory(categoryId: string, direction: -1 | 1) {
    setSelectedKey(menuGroupKey(categoryId));
    setGroups((current) => moveMenuCategory(current, categoryId, direction));
  }

  function removeCategory(categoryId: string) {
    reselectIfRemoved(categoryId, true);
    setLimitError(null);
    setGroups((current) => removeMenuCategory(current, categoryId));
  }

  function renameCategory(categoryId: string, displayName: string) {
    setGroups((current) => setCategoryDisplayName(current, categoryId, displayName));
  }

  function togglePicked(productId: string, checked: boolean) {
    setPicked((current) =>
      checked ? (current.includes(productId) ? current : [...current, productId]) : current.filter((id) => id !== productId),
    );
  }

  function selectGroup(products: Product[], select: boolean) {
    const ids = new Set(products.map((product) => product.product_id));
    setPicked((current) =>
      select ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.has(id)),
    );
  }

  // Suma en lote con tope: si no entra nada, el error explica cuántos productos más sí entran.
  // Devuelve si sumó algo: la hoja se cierra solo en ese caso.
  function addProducts(products: Product[]): boolean {
    const result = addProductsToGroups(groups, products, categories);
    if (result.error) {
      setLimitError(result.error);
      return false;
    }
    setLimitError(null);
    if (result.added === 0) return false;
    setGroups(result.groups);
    const added = new Set(products.map((product) => product.product_id));
    setPicked((current) => current.filter((id) => !added.has(id)));
    return true;
  }

  function addFromSheet(products: Product[]) {
    if (addProducts(products)) setAdding(false);
  }

  function selectCategory(key: string) {
    setSelectedKey(key);
    if (!md.split) setPhoneDetail(true);
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo/menus')));
  const busy = status === 'saving';

  const totalItems = groups.reduce((count, group) => count + group.items.length, 0);
  // Con muchos candidatos los grupos de la hoja arrancan plegados (ver MENU_COLLAPSE_AT).
  const candidatesExpanded = groupsStartExpanded(candidates.length);

  if (!canRead) {
    return (
      <View style={styles.screen}>
        <TopBar title="Menú" onBack={back} />
        <View style={pageContent('narrow')}>
          <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar menús." />
        </View>
      </View>
    );
  }

  if (failed || !detail) {
    return (
      <View style={styles.screen}>
        <TopBar title="Menú" onBack={back} />
        <View style={pageContent('narrow')}>
          {failed ? (
            <AdminState type="error" title="No pudimos cargar el menú" message="Puede que ya no exista." actionLabel="Volver" onAction={back} />
          ) : (
            <AdminState type="loading" title="Cargando menú..." message="Un momento." />
          )}
        </View>
      </View>
    );
  }

  const stores = me?.stores ?? [];
  const reassigned = storesReassigned(selectedStoreIds, menuByStore, id);
  const removed = storesRemoved(
    selectedStoreIds,
    detail.stores.map((store) => store.store_id),
  );
  const storeNames = new Map<string, string>();
  for (const store of detail.stores) storeNames.set(store.store_id, store.name);
  for (const store of stores) storeNames.set(store.store_id, store.name);
  const reassignedText = reassigned
    .map((storeId) => {
      const otherMenu = menuByStore.get(storeId);
      const menuName = otherMenu ? menuNames.get(otherMenu) : undefined;
      const storeName = storeNames.get(storeId) ?? 'un local';
      return menuName ? `${storeName} (hoy en "${menuName}")` : storeName;
    })
    .join(', ');
  const removedText = removed.map((storeId) => storeNames.get(storeId) ?? 'un local').join(', ');
  const limit = menuItemLimitMessage(totalItems);
  const duplicateName = duplicateCategoryNameMessage(groups);
  const orphanCount = menuOrphanItems(groups).length;
  const statusText =
    status === 'saving'
      ? 'Guardando...'
      : status === 'saved'
        ? 'Guardado'
        : canUpdate
          ? 'Menú del comercio, asignado a uno o más locales.'
          : undefined;
  const statusError = typeof status === 'object' ? status.error : null;

  const selectedNames = selectedStoreIds.map((storeId) => storeNames.get(storeId) ?? 'un local');
  const storesSummary =
    selectedNames.length === 0
      ? 'Sin locales'
      : `${selectedNames.join(', ')} · ${selectedNames.length} ${selectedNames.length === 1 ? 'local' : 'locales'}`;
  const groupIndex = groups.findIndex((group) => menuGroupKey(group.category_id) === effectiveKey);
  const selectedGroup = groupIndex >= 0 ? groups[groupIndex] : undefined;

  // Arriba y fijo: estado del guardado y "Guardar productos" (el resto se guarda en su bloque).
  const header = (
    <View style={styles.header}>
      <PageHeader summary={statusText}>
        {canUpdate ? (
          <>
            {dirty ? <Text style={styles.dirty}>Cambios sin guardar</Text> : null}
            <Button
              title="Guardar productos"
              size="compact"
              onPress={() => void saveItems()}
              disabled={busy || duplicateName !== null}
            />
          </>
        ) : null}
      </PageHeader>
      {statusError ? (
        <View style={styles.errorBox}>
          <Text accessibilityRole="alert" style={styles.error}>{statusError}</Text>
        </View>
      ) : null}
    </View>
  );

  const dataCard = (
    <MenuDataCard
      open={dataOpen}
      onToggle={() => setDataOpen(!dataOpen)}
      storesSummary={storesSummary}
      canUpdate={canUpdate}
      canDelete={canDelete}
      busy={busy}
      name={name}
      onNameChange={setName}
      onSaveName={() => void saveName()}
      stores={stores}
      selectedStoreIds={selectedStoreIds}
      onToggleStore={toggleStore}
      reassignedText={reassigned.length > 0 ? reassignedText : null}
      confirmingStoreRemoval={confirmingStoreRemoval}
      removedText={removedText}
      onConfirmStoreRemoval={() => {
        setConfirmingStoreRemoval(false);
        void saveStores();
      }}
      onCancelStoreRemoval={() => setConfirmingStoreRemoval(false)}
      onSaveStores={() => (removed.length > 0 ? setConfirmingStoreRemoval(true) : void saveStores())}
      menuName={detail.name}
      confirmingDelete={confirmingDelete}
      onRequestDelete={() => setConfirmingDelete(true)}
      onConfirmDelete={() => void remove()}
      onCancelDelete={() => setConfirmingDelete(false)}
    />
  );

  const addButton = canUpdate ? (
    <Button
      title="+ Agregar productos"
      accessibilityLabel="Agregar productos"
      variant="secondary"
      size="compact"
      onPress={() => setAdding(true)}
    />
  ) : null;

  const master = (
    <>
      {dataCard}
      <View style={styles.listHead}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>Categorías</Text>
        <Text
          accessibilityLabel={`${groups.length} categorías, ${totalItems} de ${MAX_MENU_ITEMS} productos`}
          style={styles.count}
        >
          {`${groups.length} · ${totalItems}/${MAX_MENU_ITEMS}`}
        </Text>
      </View>
      {groups.length === 0 ? (
        // Menú vacío: sin categoría que elegir, el alta se ofrece desde acá.
        <View style={styles.block}>
          <Text style={styles.hint}>Todavía no hay productos en este menú.</Text>
          {addButton ? <View style={styles.start}>{addButton}</View> : null}
        </View>
      ) : (
        <View style={styles.categoryList}>
          {groups.map((group, index) => {
            const key = menuGroupKey(group.category_id);
            return (
              <MenuCategoryCard
                key={key}
                position={index + 1}
                name={group.name}
                count={group.items.length}
                selected={key === effectiveKey}
                chevron={!md.split}
                onPress={() => selectCategory(key)}
              />
            );
          })}
        </View>
      )}
    </>
  );

  const detailContent = selectedGroup ? (
    <>
      <View style={styles.detailHead}>
        <Text accessibilityRole="header" numberOfLines={2} style={styles.detailTitle}>{selectedGroup.name}</Text>
        {canUpdate && selectedGroup.category_id !== null ? (
          <View style={styles.actions}>
            <IconButton
              icon="chevron-up"
              label={`Subir la categoría ${selectedGroup.name}`}
              disabled={busy || groupIndex === 0}
              onPress={() => selectedGroup.category_id !== null && moveCategory(selectedGroup.category_id, -1)}
            />
            <IconButton
              icon="chevron-down"
              label={`Bajar la categoría ${selectedGroup.name}`}
              disabled={busy || !(groups[groupIndex + 1] && groups[groupIndex + 1].category_id !== null)}
              onPress={() => selectedGroup.category_id !== null && moveCategory(selectedGroup.category_id, 1)}
            />
            <IconButton
              icon="trash-outline"
              label={`Quitar la categoría ${selectedGroup.name} del menú`}
              disabled={busy}
              onPress={() =>
                selectedGroup.category_id !== null &&
                setPendingRemoval({ categoryId: selectedGroup.category_id, productId: null })
              }
            />
          </View>
        ) : null}
      </View>
      {selectedGroup.category_id === null && selectedGroup.items.length > 0 ? (
        <Text style={styles.hint}>
          Estos productos no tienen una categoría del comercio y se quitan del menú al guardar.
        </Text>
      ) : null}
      {selectedGroup.category_id !== null && canUpdate ? (
        <TextField
          accessibilityLabel={`Nombre de la categoría ${selectedGroup.tenant_name} en este menú`}
          placeholder={`${selectedGroup.tenant_name} (nombre del comercio)`}
          value={selectedGroup.display_name ?? ''}
          onChangeText={(value) => selectedGroup.category_id !== null && renameCategory(selectedGroup.category_id, value)}
          editable={!busy}
          maxLength={80}
        />
      ) : null}
      <View style={styles.productsHead}>
        <Text style={styles.count}>
          {`${selectedGroup.items.length} ${selectedGroup.items.length === 1 ? 'producto' : 'productos'}`}
        </Text>
        {addButton}
      </View>
      {selectedGroup.category_id !== null && pendingRemoval?.categoryId === selectedGroup.category_id ? (
        <ConfirmPanel
          message={
            pendingRemoval.productId
              ? `${selectedGroup.items.find((row) => row.product_id === pendingRemoval.productId)?.name ?? 'Este producto'} es el último producto de ${selectedGroup.name}. Si lo quitás, la categoría sale del menú y se pierden su nombre propio y su posición.`
              : `¿Quitar la categoría "${selectedGroup.name}" del menú? Se quitan también ${
                  selectedGroup.items.length === 1 ? 'su producto' : `sus ${selectedGroup.items.length} productos`
                } y su nombre propio; la categoría del comercio no se borra.`
          }
          confirmLabel={pendingRemoval.productId ? 'Sí, quitar producto' : 'Sí, quitarla del menú'}
          onConfirm={confirmRemoval}
          onCancel={() => setPendingRemoval(null)}
        />
      ) : null}
      <View style={styles.products}>
        {selectedGroup.items.map((row, index) => (
          <MenuProductRow
            key={row.product_id}
            position={index + 1}
            name={row.name}
            groupName={selectedGroup.name}
            // Sin categoría o fuera del catálogo: sin miniatura, SKU ni precio.
            product={selectedGroup.category_id === null ? undefined : productById.get(row.product_id)}
            // En el celular la miniatura se oculta para dejarle ancho al nombre.
            showThumb={md.split}
            priceColumn={md.priceColumn}
            canUpdate={canUpdate}
            busy={busy}
            isFirst={index === 0}
            isLast={index === selectedGroup.items.length - 1}
            onMoveUp={() => moveProduct(selectedGroup.category_id, row.product_id, -1)}
            onMoveDown={() => moveProduct(selectedGroup.category_id, row.product_id, 1)}
            onRemove={() => requestRemoveProduct(selectedGroup.category_id, row.product_id)}
          />
        ))}
      </View>
      {duplicateName ? (
        <Text accessibilityRole="alert" style={styles.error}>{duplicateName}</Text>
      ) : null}
      {orphanCount > 0 ? (
        <Text style={styles.warning}>
          {orphanCount === 1
            ? 'Hay 1 producto sin categoría del comercio: se quita del menú al guardar.'
            : `Hay ${orphanCount} productos sin categoría del comercio: se quitan del menú al guardar.`}
        </Text>
      ) : null}
      {limit ? <Text style={styles.hint}>{limit}</Text> : null}
    </>
  ) : // Menú vacío: el aviso y el alta ya están en el maestro.
  null;

  return (
    <View style={styles.screen}>
      <TopBar title="Menú" onBack={back} />
      {/* Como Apariencia: cuerpo de alto fijo con scroll propio en cada columna. */}
      <View style={styles.body}>
        {header}
        {/* Ancho útil de la página, común a todas las vistas: de acá sale el maestro-detalle. */}
        <View style={styles.measure} onLayout={onLayout} />
        {md.split ? (
          <View style={styles.split}>
            <ScrollView
              style={[styles.master, { width: md.masterWidth }]}
              contentContainerStyle={styles.column}
              keyboardShouldPersistTaps="handled"
            >
              {master}
            </ScrollView>
            <ScrollView style={styles.detail} contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
              {detailContent}
            </ScrollView>
          </View>
        ) : phoneDetail && selectedGroup ? (
          <>
            <Button
              title="‹ Categorías"
              accessibilityLabel="Volver a categorías"
              variant="ghost"
              size="compact"
              onPress={() => setPhoneDetail(false)}
              style={styles.back}
            />
            <ScrollView style={styles.fill} contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
              {detailContent}
            </ScrollView>
          </>
        ) : (
          <ScrollView style={styles.fill} contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled">
            {master}
          </ScrollView>
        )}
      </View>
      {adding ? (
        <MenuProductsSheet
          query={query}
          onQueryChange={setQuery}
          busy={busy}
          limitError={limitError}
          loading={!catalog}
          candidateGroups={candidateGroups}
          openGroups={openCandidateGroups}
          groupsExpanded={candidatesExpanded}
          onToggleGroup={(key, expanded) => setOpenCandidateGroups((current) => ({ ...current, [key]: expanded }))}
          picked={pickedSet}
          onTogglePicked={togglePicked}
          onSelectGroup={selectGroup}
          pendingCount={pendingPicked.length}
          canAddAll={allCandidates.length > 0}
          onAddPicked={() => addFromSheet(pendingPicked)}
          onAddAll={() => addFromSheet(allCandidates)}
          onClose={() => {
            // El error de tope solo se muestra en la hoja: al cerrarla deja de aplicar.
            setLimitError(null);
            setAdding(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  body: {
    flex: 1,
    minHeight: 0,
    width: '100%',
    maxWidth: Layout.page.list,
    alignSelf: 'center',
    paddingHorizontal: Layout.screenPadding,
  },
  header: { paddingTop: Layout.screenPadding, paddingBottom: Spacing.sm, gap: Spacing.sm },
  dirty: { alignSelf: 'center', color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  measure: { height: 0, alignSelf: 'stretch' },
  split: { flex: 1, minHeight: 0, flexDirection: 'row', gap: SIDE_PANEL_GAP },
  // Ancho fijo: el ScrollView de RNW crece por defecto.
  master: { flexGrow: 0, flexShrink: 0 },
  detail: { flex: 1, minWidth: 0 },
  fill: { flex: 1 },
  column: { paddingTop: Spacing.sm, paddingBottom: Layout.screenPadding, gap: Spacing.lg },
  back: { alignSelf: 'flex-start', minHeight: Layout.minTouchTarget },
  start: { alignSelf: 'flex-start' },
  block: { gap: Spacing.sm },
  listHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  count: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  categoryList: { gap: Spacing.xs },
  detailHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  detailTitle: { flex: 1, minWidth: 0, color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  productsHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
  },
  products: { gap: Spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  hint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  errorBox: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md },
  error: { color: Colors.danger, fontFamily: Fonts.medium, fontSize: Typography.caption },
  warning: {
    color: Colors.ink,
    fontFamily: Fonts.body,
    fontSize: Typography.small,
    backgroundColor: Colors.primarySoft,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
  },
});
