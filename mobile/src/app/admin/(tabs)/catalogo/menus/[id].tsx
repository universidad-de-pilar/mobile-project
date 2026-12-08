import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { Checkbox } from '@/components/admin/checkbox';
import { FormSection, formContent } from '@/components/admin/form-section';
import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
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
  menuItemLimitMessage,
  menuOrphanItems,
  moveMenuCategory,
  moveMenuItem,
  removeMenuCategory,
  removeMenuItem,
  removesCategoryWithLastItem,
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

/** Clave estable de un grupo: la categoría desconocida usa un id propio. */
const groupKey = (categoryId: string | null) => categoryId ?? 'sin-categoria';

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
  const wide = useWide();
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
  // Plegado manual por categoría; sin entrada rige el umbral de MENU_COLLAPSE_AT.
  const [openMenuGroups, setOpenMenuGroups] = useState<Record<string, boolean>>({});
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

  function removeProduct(categoryId: string | null, productId: string) {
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

  function moveCategory(categoryId: string, direction: -1 | 1) {
    setGroups((current) => moveMenuCategory(current, categoryId, direction));
  }

  function removeCategory(categoryId: string) {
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
  function addProducts(products: Product[]) {
    const result = addProductsToGroups(groups, products, categories);
    if (result.error) return setLimitError(result.error);
    setLimitError(null);
    if (result.added === 0) return;
    setGroups(result.groups);
    const added = new Set(products.map((product) => product.product_id));
    setPicked((current) => current.filter((id) => !added.has(id)));
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo/menus')));
  const busy = status === 'saving';

  // Con listas grandes las categorías arrancan plegadas (ver MENU_COLLAPSE_AT).
  const totalItems = groups.reduce((count, group) => count + group.items.length, 0);
  const menuExpanded = groupsStartExpanded(totalItems);
  const candidatesExpanded = groupsStartExpanded(candidates.length);

  if (!canRead) {
    return (
      <View style={styles.screen}>
        <TopBar title="Menú" onBack={back} />
        <View style={formContent}>
          <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar menús." />
        </View>
      </View>
    );
  }

  if (failed || !detail) {
    return (
      <View style={styles.screen}>
        <TopBar title="Menú" onBack={back} />
        <View style={formContent}>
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

  return (
    <View style={styles.screen}>
      <TopBar title="Menú" onBack={back} />
      <ScrollView contentContainerStyle={formContent} keyboardShouldPersistTaps="handled">
        <PageHeader summary={statusText} />
        {statusError ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.error}>{statusError}</Text>
          </View>
        ) : null}

        <FormSection wide={wide} title="Nombre">
          <TextField label="Nombre del menú" value={name} onChangeText={setName} editable={canUpdate && !busy} maxLength={80} />
          {canUpdate ? (
            <Button title="Guardar nombre" variant="secondary" size="compact" onPress={() => void saveName()} disabled={busy} style={styles.start} />
          ) : null}
        </FormSection>

        <FormSection
          wide={wide}
          title="Locales"
          description="Un local tiene a lo sumo un menú. Si ya tiene otro, al guardar pasa a este; los locales sin menú no venden."
        >
          {stores.length === 0 ? (
            <Text style={styles.hint}>No hay locales para asignar.</Text>
          ) : (
            <View style={styles.checks}>
              {stores.map((store) => (
                <Checkbox
                  key={store.store_id}
                  label={store.name}
                  checked={selectedStoreIds.includes(store.store_id)}
                  onChange={() => toggleStore(store.store_id)}
                  disabled={!canUpdate || busy}
                />
              ))}
            </View>
          )}
          {reassigned.length > 0 ? (
            <Text style={styles.warning}>
              {`Al guardar, estos locales pasan a este menú y el que tenían deja de mostrarlos: ${reassignedText}.`}
            </Text>
          ) : null}
          {confirmingStoreRemoval ? (
            <ConfirmPanel
              message={`Al guardar, estos locales quedan sin catálogo hasta que les asignes otro menú: ${removedText}.`}
              confirmLabel="Sí, guardar locales"
              onConfirm={() => {
                setConfirmingStoreRemoval(false);
                void saveStores();
              }}
              onCancel={() => setConfirmingStoreRemoval(false)}
            />
          ) : canUpdate ? (
            <Button
              title="Guardar locales"
              variant="secondary"
              size="compact"
              onPress={() => (removed.length > 0 ? setConfirmingStoreRemoval(true) : void saveStores())}
              disabled={busy}
              style={styles.start}
            />
          ) : null}
        </FormSection>

        <FormSection
          wide={wide}
          title="Categorías y productos"
          description={`Ordená las categorías del menú, poné un nombre propio o quitá las que no van. Hasta ${MAX_MENU_ITEMS} productos.`}
        >
          {groups.length === 0 ? <Text style={styles.hint}>Todavía no hay productos en este menú.</Text> : null}
          {groups.map((group, groupIndex) => {
            const key = groupKey(group.category_id);
            const expanded = openMenuGroups[key] ?? menuExpanded;
            const next = groups[groupIndex + 1];
            const removing = group.category_id !== null && pendingRemoval?.categoryId === group.category_id;
            const lastProduct = pendingRemoval?.productId
              ? group.items.find((row) => row.product_id === pendingRemoval.productId)
              : undefined;
            return (
              <View key={key} style={styles.group}>
                <MenuCategoryHeader
                  name={group.name}
                  count={group.items.length}
                  expanded={expanded}
                  canUpdate={canUpdate}
                  busy={busy}
                  editable={group.category_id !== null}
                  canMoveUp={groupIndex > 0}
                  canMoveDown={Boolean(next && next.category_id !== null)}
                  onToggle={() => setOpenMenuGroups((current) => ({ ...current, [key]: !expanded }))}
                  onMoveUp={() => group.category_id !== null && moveCategory(group.category_id, -1)}
                  onMoveDown={() => group.category_id !== null && moveCategory(group.category_id, 1)}
                  onRemove={() =>
                    group.category_id !== null &&
                    setPendingRemoval({ categoryId: group.category_id, productId: null })
                  }
                />
                {group.category_id === null && group.items.length > 0 ? (
                  <Text style={styles.hint}>
                    Estos productos no tienen una categoría del comercio y se quitan del menú al guardar.
                  </Text>
                ) : null}
                {removing ? (
                  <ConfirmPanel
                    message={
                      pendingRemoval?.productId
                        ? `${lastProduct?.name ?? 'Este producto'} es el último producto de ${group.name}. Si lo quitás, la categoría sale del menú y se pierden su nombre propio y su posición.`
                        : `¿Quitar la categoría "${group.name}" del menú? Se quitan también ${
                            group.items.length === 1 ? 'su producto' : `sus ${group.items.length} productos`
                          } y su nombre propio; la categoría del comercio no se borra.`
                    }
                    confirmLabel={pendingRemoval?.productId ? 'Sí, quitar producto' : 'Sí, quitarla del menú'}
                    onConfirm={confirmRemoval}
                    onCancel={() => setPendingRemoval(null)}
                  />
                ) : null}
                {expanded ? (
                  <>
                    {group.category_id !== null && canUpdate ? (
                      <TextField
                        accessibilityLabel={`Nombre de la categoría ${group.tenant_name} en este menú`}
                        placeholder={`${group.tenant_name} (nombre del comercio)`}
                        value={group.display_name ?? ''}
                        onChangeText={(value) => group.category_id !== null && renameCategory(group.category_id, value)}
                        editable={!busy}
                        maxLength={80}
                      />
                    ) : null}
                    <View style={styles.items}>
                      {group.items.map((row, index) => (
                        <View key={row.product_id} style={[styles.item, index > 0 && styles.itemDivider]}>
                          <Text style={styles.position}>{index + 1}</Text>
                          <View style={styles.info}>
                            <Text numberOfLines={1} style={styles.itemName}>{row.name}</Text>
                          </View>
                          {canUpdate ? (
                            <View style={styles.actions}>
                              <IconButton
                                icon="chevron-up"
                                label={`Subir ${row.name} en ${group.name}`}
                                disabled={index === 0 || busy}
                                onPress={() => moveProduct(group.category_id, row.product_id, -1)}
                              />
                              <IconButton
                                icon="chevron-down"
                                label={`Bajar ${row.name} en ${group.name}`}
                                disabled={index === group.items.length - 1 || busy}
                                onPress={() => moveProduct(group.category_id, row.product_id, 1)}
                              />
                              <IconButton
                                icon="close"
                                label={`Quitar ${row.name} de ${group.name}`}
                                disabled={busy}
                                onPress={() => requestRemoveProduct(group.category_id, row.product_id)}
                              />
                            </View>
                          ) : null}
                        </View>
                      ))}
                    </View>
                  </>
                ) : null}
              </View>
            );
          })}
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
          {canUpdate ? (
            <Button
              title="Guardar productos"
              variant="secondary"
              size="compact"
              onPress={() => void saveItems()}
              disabled={busy || duplicateName !== null}
              style={styles.start}
            />
          ) : null}
        </FormSection>

        {canUpdate ? (
          <FormSection
            wide={wide}
            title="Agregar productos"
            description="Elegí productos del catálogo del comercio; se suman al final de su categoría."
          >
            <TextField
              accessibilityLabel="Buscar producto para agregar"
              placeholder="Buscar por nombre o SKU"
              value={query}
              onChangeText={setQuery}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
            />
            <View style={styles.addBar}>
              <Button
                title={`Agregar seleccionados (${pendingPicked.length})`}
                size="compact"
                disabled={busy || pendingPicked.length === 0}
                onPress={() => addProducts(pendingPicked)}
              />
              {allCandidates.length > 0 ? (
                <Button
                  title="Agregar todo el catálogo"
                  variant="secondary"
                  size="compact"
                  disabled={busy}
                  onPress={() => addProducts(allCandidates)}
                />
              ) : null}
            </View>
            {limitError ? <Text accessibilityRole="alert" style={styles.error}>{limitError}</Text> : null}
            {!catalog ? (
              <Text style={styles.hint}>Cargando catálogo...</Text>
            ) : candidateGroups.length === 0 ? (
              <Text style={styles.hint}>
                {query.trim() ? 'Ningún producto coincide con la búsqueda.' : 'No quedan productos para agregar.'}
              </Text>
            ) : (
              candidateGroups.map((group) => {
                const key = groupKey(group.category_id);
                const expanded = openCandidateGroups[key] ?? candidatesExpanded;
                const allPicked = group.products.every((product) => pickedSet.has(product.product_id));
                return (
                  <View key={key} style={styles.group}>
                    <GroupHeader
                      name={group.name}
                      count={group.products.length}
                      expanded={expanded}
                      onToggle={() => setOpenCandidateGroups((current) => ({ ...current, [key]: !expanded }))}
                    />
                    {expanded ? (
                      <View style={styles.candidates}>
                        <Button
                          title={allPicked ? 'Quitar selección' : 'Seleccionar todos'}
                          accessibilityLabel={
                            allPicked
                              ? `Quitar selección de ${group.name}`
                              : `Seleccionar todos los productos de ${group.name}`
                          }
                          variant="ghost"
                          size="compact"
                          disabled={busy}
                          onPress={() => selectGroup(group.products, !allPicked)}
                          style={styles.start}
                        />
                        {group.products.map((product) => (
                          <Checkbox
                            key={product.product_id}
                            label={product.sku ? `${product.name} · ${product.sku}` : product.name}
                            checked={pickedSet.has(product.product_id)}
                            onChange={(checked) => togglePicked(product.product_id, checked)}
                            disabled={busy}
                          />
                        ))}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </FormSection>
        ) : null}

        {canDelete ? (
          <FormSection wide={wide} title="Eliminar menú" description="El menú se quita de sus locales y ellos quedan sin catálogo.">
            {confirmingDelete ? (
              <ConfirmPanel
                message={`¿Eliminar "${detail.name}"? Los locales asignados quedan sin catálogo hasta que les asignes otro menú.`}
                confirmLabel="Sí, eliminar menú"
                onConfirm={() => void remove()}
                onCancel={() => setConfirmingDelete(false)}
              />
            ) : (
              <Button title="Eliminar menú" variant="secondary" size="compact" onPress={() => setConfirmingDelete(true)} style={styles.start} textStyle={styles.dangerText} />
            )}
          </FormSection>
        ) : null}
      </ScrollView>
    </View>
  );
}

function IconButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'chevron-up' | 'chevron-down' | 'close' | 'trash-outline';
  label: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      {...focusProps}
      style={({ hovered }) => [styles.icon, hovered && !disabled && styles.iconHover, ringStyle, disabled && styles.off]}
    >
      <Ionicons name={icon} size={18} color={Colors.ink} />
    </Pressable>
  );
}

/** Encabezado de una categoría del menú: plegado, flechas de orden y quitar. */
function MenuCategoryHeader({
  name,
  count,
  expanded,
  canUpdate,
  busy,
  editable,
  canMoveUp,
  canMoveDown,
  onToggle,
  onMoveUp,
  onMoveDown,
  onRemove,
}: {
  name: string;
  count: number;
  expanded: boolean;
  canUpdate: boolean;
  busy: boolean;
  /** Falso en "Sin categoría": no se ordena, no se renombra ni se quita. */
  editable: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onToggle: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}) {
  const { focusProps, ringStyle } = useFocusRing();
  const noun = count === 1 ? 'producto' : 'productos';
  return (
    <View style={styles.groupBar}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${count} ${noun}`}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        {...focusProps}
        style={({ hovered }) => [styles.groupToggle, hovered && styles.groupHeadHover, ringStyle]}
      >
        <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={Colors.muted} />
        <Text style={styles.groupName}>{name}</Text>
        <Text style={styles.groupCount}>{`${count} ${noun}`}</Text>
      </Pressable>
      {canUpdate && editable ? (
        <View style={styles.actions}>
          <IconButton icon="chevron-up" label={`Subir la categoría ${name}`} disabled={busy || !canMoveUp} onPress={onMoveUp} />
          <IconButton
            icon="chevron-down"
            label={`Bajar la categoría ${name}`}
            disabled={busy || !canMoveDown}
            onPress={onMoveDown}
          />
          <IconButton
            icon="trash-outline"
            label={`Quitar la categoría ${name} del menú`}
            disabled={busy}
            onPress={onRemove}
          />
        </View>
      ) : null}
    </View>
  );
}

/** Encabezado plegable de una categoría: nombre, contador y flecha. */
function GroupHeader({ name, count, expanded, onToggle }: { name: string; count: number; expanded: boolean; onToggle: () => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  const noun = count === 1 ? 'producto' : 'productos';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${count} ${noun}`}
      accessibilityState={{ expanded }}
      onPress={onToggle}
      {...focusProps}
      style={({ hovered }) => [styles.groupHead, hovered && styles.groupHeadHover, ringStyle]}
    >
      <Ionicons name={expanded ? 'chevron-down' : 'chevron-forward'} size={16} color={Colors.muted} />
      <Text style={styles.groupName}>{name}</Text>
      <Text style={styles.groupCount}>{`${count} ${noun}`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  start: { alignSelf: 'flex-start' },
  group: { gap: Spacing.sm },
  groupBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.xs,
    minHeight: Layout.minTouchTarget,
    paddingRight: Spacing.xs,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
  },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
    backgroundColor: Colors.subtle,
  },
  groupToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    minHeight: Layout.minTouchTarget,
    paddingHorizontal: Spacing.md,
    borderRadius: Radius.sm,
  },
  groupHeadHover: { backgroundColor: Colors.border },
  groupName: { flex: 1, color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  groupCount: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  addBar: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  items: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  item: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, backgroundColor: Colors.surface },
  itemDivider: { borderTopWidth: 1, borderTopColor: Colors.border },
  position: { width: 20, color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
  info: { flex: 1, minWidth: 140, gap: 2 },
  itemName: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  icon: { width: Layout.minTouchTarget, height: Layout.minTouchTarget, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  iconHover: { backgroundColor: Colors.subtle },
  off: { opacity: 0.3 },
  checks: { gap: Spacing.xs },
  candidates: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, padding: Spacing.xs, gap: 2 },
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
  dangerText: { color: Colors.danger },
});
