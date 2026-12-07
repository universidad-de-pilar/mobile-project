import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { FormPanel } from '@/components/admin/form-panel';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { narrowBlock, useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { createMenu, listMenus, type Menu } from '@/lib/admin-api';
import { menuErrorMessage, validateMenuName } from '@/lib/menu-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

const COUNT_WIDTH = 96;

/** Menús del tenant: qué productos se ofrecen en cada local (F4). */
export default function MenusScreen() {
  const router = useRouter();
  const wide = useWide();
  const { me } = useSession();
  const canRead = Boolean(me?.permissions.includes('menus:read'));
  const canCreate = Boolean(me?.permissions.includes('menus:create'));
  const [items, setItems] = useState<Menu[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo')));

  const load = useCallback(() => {
    if (!canRead) return;
    listMenus()
      .then((list) => {
        setItems(list);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [canRead]);
  useFocusEffect(load);

  async function create() {
    const invalid = validateMenuName(name);
    if (invalid) return setError(invalid);
    if (!lock.acquire()) return;
    setSending(true);
    setError(null);
    try {
      const created = await createMenu(name.trim());
      setName('');
      setAdding(false);
      router.push(adminHref(`/catalogo/menus/${created.menu_id}`));
    } catch (e) {
      setError(menuErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  let body;
  if (!canRead) {
    body = <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar menús." />;
  } else if (failed && !items) {
    body = <AdminState type="error" title="No pudimos cargar los menús" message="Revisá la conexión e intentá nuevamente." actionLabel="Reintentar" onAction={load} />;
  } else if (!items) {
    body = <AdminState type="loading" title="Cargando menús..." message="Un momento." />;
  } else {
    body = (
      <>
        <PageHeader summary={`${items.length} ${items.length === 1 ? 'menú' : 'menús'} · qué productos ofrece cada local`}>
          {canCreate && !adding ? <Button title="Nuevo menú" size="compact" onPress={() => setAdding(true)} /> : null}
        </PageHeader>
        {adding ? (
          <FormPanel
            title="Nuevo menú"
            error={error}
            style={wide && narrowBlock}
            actions={
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setAdding(false)} disabled={sending} />
                <Button title="Crear menú" size="compact" onPress={create} loading={sending} />
              </>
            }
          >
            <TextField label="Nombre" placeholder="Por ejemplo, Menú Palermo" value={name} onChangeText={setName} editable={!sending} maxLength={80} onSubmitEditing={create} />
          </FormPanel>
        ) : null}
        {items.length === 0 ? (
          <AdminState type="empty" title="Todavía no hay menús" message="Creá el primero y asignale un local para que venda." />
        ) : (
          <TableFrame>
            <TableHeader>
              <View style={styles.icon} />
              <HeaderCell style={styles.name}>Nombre</HeaderCell>
              <HeaderCell style={styles.count} align="right">Locales</HeaderCell>
              <HeaderCell style={styles.count} align="right">Productos</HeaderCell>
              <View style={styles.chevron} />
            </TableHeader>
            {items.map((menu) => (
              <MenuLine key={menu.menu_id} menu={menu} onPress={() => router.push(adminHref(`/catalogo/menus/${menu.menu_id}`))} />
            ))}
          </TableFrame>
        )}
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Menús" onBack={back} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </View>
  );
}

function MenuLine({ menu, onPress }: { menu: Menu; onPress: () => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir menú ${menu.name}`}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [styles.row, hovered && styles.hovered, ringStyle]}
    >
      <Ionicons name="restaurant-outline" size={18} color={Colors.muted} />
      <Text numberOfLines={1} style={[styles.title, styles.name]}>{menu.name}</Text>
      <Text style={[styles.muted, styles.count]}>{menu.store_count}</Text>
      <Text style={[styles.muted, styles.count]}>{menu.item_count}</Text>
      <Ionicons name="chevron-forward" size={16} color={Colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  hovered: { backgroundColor: Colors.subtle },
  // Mismo ancho que el ícono de la fila para alinear las columnas.
  icon: { width: 18 },
  name: { flex: 1, minWidth: 0 },
  count: { width: COUNT_WIDTH, textAlign: 'right', fontVariant: ['tabular-nums'] },
  chevron: { width: 16 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
