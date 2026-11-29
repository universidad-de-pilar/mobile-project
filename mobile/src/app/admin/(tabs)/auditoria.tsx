import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { SearchSelect } from '@/components/admin/search-select';
import { Button } from '@/components/ui/mostrador/button';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { listAudit, listTenants, type AuditEntry, type Tenant } from '@/lib/admin-api';
import { auditActionLabel, formatDateTime } from '@/lib/platform-rules';

const COLUMNS = {
  action: { flex: 2 },
  actor: { flex: 2 },
  tenant: { width: 140 },
  date: { width: 128 },
} as const;

type Result = { key: string; entries?: AuditEntry[]; page: number; total: number };

export default function AuditTab() {
  const wide = useWide();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<string | null>(null);
  const [tenants, setTenants] = useState<Tenant[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const key = `${filter ?? 'todos'}:${attempt}:${focused}`;

  // La lista de comercios alimenta el filtro; si falla, el filtro queda vacío.
  useEffect(() => {
    if (!focused) return;
    let active = true;
    listTenants()
      .then((list) => active && setTenants(list))
      .catch(() => active && setTenants([]));
    return () => {
      active = false;
    };
  }, [focused]);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    listAudit({ page: 1, tenant_id: filter ?? undefined })
      .then((r) => active && setResult({ key, entries: r.data, page: 1, total: r.meta.total }))
      .catch(() => active && setResult({ key, page: 1, total: 0 }));
    return () => {
      active = false;
    };
  }, [focused, filter, key]);

  const ready = result?.key === key ? result : null;
  const entries = ready?.entries;

  async function loadMore() {
    if (!entries || !ready || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const r = await listAudit({ page: ready.page + 1, tenant_id: filter ?? undefined });
      // Como el polling de ordenes: si el filtro cambió mientras cargaba, no pisar el resultado nuevo.
      setResult((current) =>
        current?.key === key && current.entries
          ? { key, entries: [...current.entries, ...r.data], page: current.page + 1, total: r.meta.total }
          : current,
      );
    } catch {
      setMoreError('No se pudieron cargar más acciones.');
    } finally {
      setLoadingMore(false);
    }
  }

  let body;
  if (!ready) {
    body = <AdminState type="loading" title="Cargando auditoría..." message="Un momento." />;
  } else if (!entries) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar la auditoría"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else if (entries.length === 0) {
    body = <AdminState type="empty" title="Todavía no hay acciones registradas" message="Las acciones del panel y del modo soporte van a aparecer acá." />;
  } else {
    body = (
      <View style={styles.list}>
        <TableFrame>
          {wide ? (
            <TableHeader>
              <HeaderCell style={COLUMNS.action}>Acción</HeaderCell>
              <HeaderCell style={COLUMNS.actor}>Usuario</HeaderCell>
              <HeaderCell style={COLUMNS.tenant}>Comercio</HeaderCell>
              <HeaderCell style={COLUMNS.date}>Fecha</HeaderCell>
            </TableHeader>
          ) : null}
          {entries.map((entry) => (
            <View key={entry.audit_id} style={styles.row}>
              <View style={[styles.actionCell, COLUMNS.action]}>
                <Text numberOfLines={1} style={styles.title}>{auditActionLabel(entry.action)}</Text>
                {entry.target && entry.target !== entry.action ? (
                  <Text numberOfLines={1} style={styles.muted}>{entry.target}</Text>
                ) : null}
                {wide ? null : (
                  <Text numberOfLines={1} style={styles.muted}>
                    {entry.actor.email} · {entry.tenant?.slug ?? 'Plataforma'} · {formatDateTime(entry.created_at)}
                  </Text>
                )}
              </View>
              {wide ? <Text numberOfLines={1} style={[styles.muted, COLUMNS.actor]}>{entry.actor.email}</Text> : null}
              {wide ? <Text numberOfLines={1} style={[styles.muted, COLUMNS.tenant]}>{entry.tenant?.slug ?? 'Plataforma'}</Text> : null}
              {wide ? <Text style={[styles.muted, COLUMNS.date]}>{formatDateTime(entry.created_at)}</Text> : null}
            </View>
          ))}
        </TableFrame>
        {entries.length < (ready.total ?? 0) ? (
          <Button title="Ver más" variant="secondary" size="compact" onPress={() => void loadMore()} loading={loadingMore} style={styles.more} />
        ) : null}
        {moreError ? <AdminState type="error" title={moreError} /> : null}
      </View>
    );
  }

  const options = (tenants ?? []).map((t) => ({ id: t.tenant_id, label: t.name }));

  return (
    <View style={styles.screen}>
      <TopBar title="Auditoría" />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <PageHeader summary={ready?.entries ? `${ready.total} ${ready.total === 1 ? 'acción' : 'acciones'}` : undefined} />
        <View style={wide ? styles.filter : undefined}>
          <SearchSelect
            label="Comercio"
            value={filter}
            options={options}
            onChange={setFilter}
            noneLabel="Todos los comercios"
            placeholder="Todos los comercios"
          />
        </View>
        {body}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  filter: { maxWidth: 360 },
  list: { gap: Spacing.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 56,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  actionCell: { minWidth: 0, gap: 1 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  more: { alignSelf: 'center', paddingHorizontal: Spacing.xl },
});
