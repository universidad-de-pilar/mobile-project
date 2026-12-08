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
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { narrowBlock, useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { createOptionGroup, listOptionGroups, listProducts, type OptionGroup } from '@/lib/admin-api';
import { VARIANT_RULES, optionGroupErrorMessage, type OptionKind } from '@/lib/option-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

const COUNT_WIDTH = 96;
const KIND_WIDTH = 96;

const KIND_ITEMS: { key: OptionKind; label: string }[] = [
  { key: 'modifier', label: 'Modificador' },
  { key: 'variant', label: 'Variante' },
];

/** Reglas del grupo en una línea: obligatoriedad, cuántas opciones admite y cuántas tiene. */
function rulesLabel(group: OptionGroup): string {
  const options = `${group.options.length} ${group.options.length === 1 ? 'opción' : 'opciones'}`;
  if (group.kind === 'variant') return `Una obligatoria · ${options}`;
  const count =
    group.selection_type === 'single'
      ? group.min_select >= 1
        ? 'Una obligatoria'
        : 'Una opcional'
      : group.min_select >= 1
        ? `De ${group.min_select} a ${group.max_select}`
        : `Hasta ${group.max_select}`;
  return `${count} · ${options}`;
}

/** Grupos de opciones del tenant: variantes y modificadores reutilizables entre productos (F5). */
export default function OptionGroupsScreen() {
  const router = useRouter();
  const wide = useWide();
  const { me } = useSession();
  const canRead = Boolean(me?.permissions.includes('option_groups:read'));
  const canCreate = Boolean(me?.permissions.includes('option_groups:create'));
  const [groups, setGroups] = useState<OptionGroup[] | null>(null);
  // Productos del tenant: cuántos usan cada grupo (el backend no lo devuelve en el listado).
  const [usage, setUsage] = useState<Map<string, number>>(new Map());
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<OptionKind>('modifier');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lock = useRef(createSubmitLock()).current;

  const back = () => (router.canGoBack() ? router.back() : router.replace(adminHref('/catalogo')));

  const load = useCallback(() => {
    if (!canRead) return;
    Promise.all([listOptionGroups(), listProducts().catch(() => [])])
      .then(([list, products]) => {
        const counts = new Map<string, number>();
        for (const product of products) {
          for (const group of product.option_groups) counts.set(group.group_id, (counts.get(group.group_id) ?? 0) + 1);
        }
        setGroups(list);
        setUsage(counts);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  }, [canRead]);
  useFocusEffect(load);

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) return setError('Ingresá el nombre del grupo.');
    if (trimmed.length > 80) return setError('El nombre admite hasta 80 caracteres.');
    if (!lock.acquire()) return;
    setSending(true);
    setError(null);
    try {
      // Una variante nace con sus reglas fijas; el resto arranca como opcional de a una.
      const created = await createOptionGroup({
        name: trimmed,
        kind,
        ...(kind === 'variant' ? VARIANT_RULES : { selection_type: 'multiple', min_select: 0, max_select: 1 }),
        options: [],
      });
      setName('');
      setAdding(false);
      router.push(adminHref(`/catalogo/grupos/${created.group_id}`));
    } catch (e) {
      setError(optionGroupErrorMessage(e));
    } finally {
      lock.release();
      setSending(false);
    }
  }

  let body;
  if (!canRead) {
    body = <AdminState type="error" title="Sin permiso" message="Tu usuario no puede administrar grupos de opciones." />;
  } else if (failed && !groups) {
    body = <AdminState type="error" title="No pudimos cargar los grupos" message="Revisá la conexión e intentá nuevamente." actionLabel="Reintentar" onAction={load} />;
  } else if (!groups) {
    body = <AdminState type="loading" title="Cargando grupos..." message="Un momento." />;
  } else {
    body = (
      <>
        <PageHeader summary={`${groups.length} ${groups.length === 1 ? 'grupo' : 'grupos'} · variantes y modificadores reutilizables`}>
          {canCreate && !adding ? <Button title="Nuevo grupo" size="compact" onPress={() => setAdding(true)} /> : null}
        </PageHeader>
        {adding ? (
          <FormPanel
            title="Nuevo grupo"
            description="Se crea sin opciones; después le agregás nombre y recargo a cada una."
            error={error}
            style={wide && narrowBlock}
            actions={
              <>
                <Button title="Cancelar" variant="secondary" size="compact" onPress={() => setAdding(false)} disabled={sending} />
                <Button title="Crear grupo" size="compact" onPress={create} loading={sending} />
              </>
            }
          >
            <TextField label="Nombre" placeholder="Por ejemplo, Tamaño" value={name} onChangeText={setName} editable={!sending} maxLength={80} onSubmitEditing={create} />
            <UnderlineTabs items={KIND_ITEMS} activeKey={kind} onSelect={setKind} />
          </FormPanel>
        ) : null}
        {groups.length === 0 ? (
          <AdminState type="empty" title="Todavía no hay grupos" message="Creá uno para ofrecer variantes o modificadores en tus productos." />
        ) : (
          <TableFrame>
            <TableHeader>
              <View style={styles.icon} />
              <HeaderCell style={styles.name}>Nombre</HeaderCell>
              <HeaderCell style={styles.kind}>Tipo</HeaderCell>
              <HeaderCell style={styles.rules}>Reglas</HeaderCell>
              <HeaderCell style={styles.count} align="right">Productos</HeaderCell>
              <View style={styles.chevron} />
            </TableHeader>
            {groups.map((group) => (
              <GroupLine
                key={group.group_id}
                group={group}
                productCount={usage.get(group.group_id) ?? 0}
                onPress={() => router.push(adminHref(`/catalogo/grupos/${group.group_id}`))}
              />
            ))}
          </TableFrame>
        )}
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Grupos de opciones" onBack={back} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {body}
      </ScrollView>
    </View>
  );
}

function GroupLine({ group, productCount, onPress }: { group: OptionGroup; productCount: number; onPress: () => void }) {
  const { focusProps, ringStyle } = useFocusRing();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir grupo ${group.name}`}
      onPress={onPress}
      {...focusProps}
      style={({ hovered }) => [styles.row, hovered && styles.hovered, ringStyle]}
    >
      <Ionicons
        name={group.kind === 'variant' ? 'git-branch-outline' : 'options-outline'}
        size={18}
        color={Colors.muted}
      />
      <Text numberOfLines={1} style={[styles.title, styles.name]}>{group.name}</Text>
      <Text numberOfLines={1} style={[styles.muted, styles.kind]}>
        {group.kind === 'variant' ? 'Variante' : 'Modificador'}
      </Text>
      <Text numberOfLines={1} style={[styles.muted, styles.rules]}>{rulesLabel(group)}</Text>
      <Text style={[styles.muted, styles.count]}>{productCount}</Text>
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
  kind: { width: KIND_WIDTH },
  rules: { flex: 1.4, minWidth: 0 },
  count: { width: COUNT_WIDTH, textAlign: 'right', fontVariant: ['tabular-nums'] },
  chevron: { width: 16 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
});
