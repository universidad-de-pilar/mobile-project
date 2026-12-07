import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { Checkbox } from '@/components/admin/checkbox';
import { FormSection, formContent } from '@/components/admin/form-section';
import { PageHeader } from '@/components/admin/page-header';
import { ConfirmPanel } from '@/components/pantallas/confirm-panel';
import { Button } from '@/components/ui/mostrador/button';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import {
  deleteMenu,
  listProducts,
  loadMenuIndex,
  renameMenu,
  saveMenuItems,
  saveMenuStores,
  type MenuDetail,
  type MenuItem,
  type Product,
} from '@/lib/admin-api';
import { moveItem } from '@/lib/content-rules';
import {
  MAX_MENU_ITEMS,
  filterMenuCandidates,
  menuErrorMessage,
  menuItemLimitMessage,
  storesReassigned,
  storesRemoved,
  validateMenuName,
} from '@/lib/menu-rules';
import { adminHref } from '@/lib/tenant';

type Status = 'idle' | 'saving' | 'saved' | { error: string };

const MAX_CANDIDATES = 50;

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
  const [rows, setRows] = useState<MenuItem[]>([]);
  const [selectedStoreIds, setSelectedStoreIds] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<Product[] | null>(null);
  // store_id -> menu_id, para avisar qué locales se reasignan al guardar.
  const [menuByStore, setMenuByStore] = useState<Map<string, string>>(new Map());
  const [menuNames, setMenuNames] = useState<Map<string, string>>(new Map());
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [confirmingStoreRemoval, setConfirmingStoreRemoval] = useState(false);
  const [limitError, setLimitError] = useState<string | null>(null);

  useEffect(() => {
    if (!canRead) return;
    let active = true;
    Promise.all([loadMenuIndex(), listProducts()])
      .then(([index, products]) => {
        if (!active) return;
        const menu = index.details.find((candidate) => candidate.menu_id === id);
        if (!menu) return setFailed(true);
        setDetail(menu);
        setName(menu.name);
        setRows(menu.items);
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

  // El servidor devuelve el detalle completo: se adopta tal cual y se refresca el mapa de locales.
  function applyDetail(menu: MenuDetail) {
    setDetail(menu);
    setName(menu.name);
    setRows(menu.items);
    setLimitError(null);
    setSelectedStoreIds(menu.stores.map((store) => store.store_id));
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
      applyDetail(await saveMenuStores(id, selectedStoreIds));
      setStatus('saved');
    } catch (e) {
      setStatus({ error: menuErrorMessage(e) });
    }
  }

  async function saveItems() {
    setStatus('saving');
    try {
      applyDetail(await saveMenuItems(id, rows.map((row) => row.product_id)));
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

  function addProduct(product: Product) {
    if (rows.length >= MAX_MENU_ITEMS) {
      setLimitError(menuItemLimitMessage(rows.length));
      return;
    }
    setLimitError(null);
    setRows((current) => [
      ...current,
      { product_id: product.product_id, name: product.name, sort_order: current.length },
    ]);
    setQuery('');
  }

  function removeItem(index: number) {
    setLimitError(null);
    setRows((current) => current.filter((_, i) => i !== index));
  }

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo/menus')));
  const busy = status === 'saving';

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
  const limit = menuItemLimitMessage(rows.length);
  const selectedIds = new Set(rows.map((row) => row.product_id));
  const candidates = catalog ? filterMenuCandidates(catalog, [...selectedIds], query) : [];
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
          title="Productos"
          description={`Se ofrecen en este orden. Hasta ${MAX_MENU_ITEMS} productos por menú.`}
        >
          {rows.length === 0 ? <Text style={styles.hint}>Todavía no hay productos en este menú.</Text> : null}
          {rows.length > 0 ? (
            <View style={styles.items}>
              {rows.map((row, index) => (
                <View key={row.product_id} style={[styles.item, index > 0 && styles.itemDivider]}>
                  <Text style={styles.position}>{index + 1}</Text>
                  <View style={styles.info}>
                    <Text numberOfLines={1} style={styles.itemName}>{row.name}</Text>
                  </View>
                  {canUpdate ? (
                    <View style={styles.actions}>
                      <IconButton icon="chevron-up" label={`Subir ${row.name}`} disabled={index === 0 || busy} onPress={() => setRows((current) => moveItem(current, index, -1))} />
                      <IconButton icon="chevron-down" label={`Bajar ${row.name}`} disabled={index === rows.length - 1 || busy} onPress={() => setRows((current) => moveItem(current, index, 1))} />
                      <IconButton icon="close" label={`Quitar ${row.name}`} disabled={busy} onPress={() => removeItem(index)} />
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          ) : null}
          {limit ? <Text style={styles.hint}>{limit}</Text> : null}
          {canUpdate ? (
            <Button title="Guardar productos" variant="secondary" size="compact" onPress={() => void saveItems()} disabled={busy} style={styles.start} />
          ) : null}
        </FormSection>

        {canUpdate ? (
          <FormSection wide={wide} title="Agregar productos" description="Buscá en el catálogo del comercio y sumá los que falten.">
            <TextField
              accessibilityLabel="Buscar producto para agregar"
              placeholder="Buscar por nombre o SKU"
              value={query}
              onChangeText={setQuery}
              editable={!busy}
              autoCapitalize="none"
              autoCorrect={false}
            />
            {limitError ? <Text accessibilityRole="alert" style={styles.error}>{limitError}</Text> : null}
            {candidates.length === 0 ? (
              <Text style={styles.hint}>{catalog ? 'No quedan productos para agregar.' : 'Cargando catálogo...'}</Text>
            ) : (
              <View style={styles.candidates}>
                {candidates.slice(0, MAX_CANDIDATES).map((product) => (
                  <Pressable
                    key={product.product_id}
                    accessibilityRole="button"
                    accessibilityLabel={`Agregar ${product.name}`}
                    disabled={busy}
                    onPress={() => addProduct(product)}
                    style={({ hovered }) => [styles.candidate, hovered && styles.candidateHover]}
                  >
                    <View style={styles.info}>
                      <Text numberOfLines={1} style={styles.itemName}>{product.name}</Text>
                      {product.sku ? <Text style={styles.hint}>{product.sku}</Text> : null}
                    </View>
                    <Ionicons name="add" size={18} color={Colors.muted} />
                  </Pressable>
                ))}
                {candidates.length > MAX_CANDIDATES ? (
                  <Text style={styles.hint}>{`Y ${candidates.length - MAX_CANDIDATES} más. Escribí para acotar la búsqueda.`}</Text>
                ) : null}
              </View>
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

function IconButton({ icon, label, disabled, onPress }: { icon: 'chevron-up' | 'chevron-down' | 'close'; label: string; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ hovered }) => [styles.icon, hovered && !disabled && styles.iconHover, disabled && styles.off]}
    >
      <Ionicons name={icon} size={18} color={Colors.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  start: { alignSelf: 'flex-start' },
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
  candidates: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, backgroundColor: Colors.surface, padding: Spacing.xs },
  candidate: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, minHeight: Layout.minTouchTarget, paddingHorizontal: Spacing.md, borderRadius: 6 },
  candidateHover: { backgroundColor: Colors.subtle },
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
