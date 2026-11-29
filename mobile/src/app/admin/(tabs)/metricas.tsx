import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { MetricCard } from '@/components/admin/metric-card';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { getPlatformMetrics, type PlatformMetrics } from '@/lib/admin-api';
import { ApiError } from '@/lib/api';
import { formatPrice } from '@/lib/format-price';
import { metricsRange, type MetricsPeriod } from '@/lib/metrics-rules';
import { daysSinceLabel, platformErrorMessage } from '@/lib/platform-rules';

const PERIODS: { key: MetricsPeriod; label: string }[] = [
  { key: 'today', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
];

const COLUMNS = {
  name: { flex: 2 },
  status: { width: 96 },
  stores: { width: 72 },
  orders: { width: 72 },
  revenue: { width: 104 },
  last: { width: 120 },
} as const;

const dayMonth = (date: Date) =>
  `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;

// auto-fit colapsa las columnas vacías: con auto-fill, seis tarjetas dejan huecos.
const fitGrid = (minColumn: number): ViewStyle =>
  ({
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${minColumn}px, 1fr))`,
    alignItems: 'start',
    gap: Spacing.md,
  }) as unknown as ViewStyle;

/** Rango visible del período, en días locales: `"23/11 – 29/11"`. */
function rangeLabel(period: PlatformMetrics['period']): string {
  const from = dayMonth(new Date(period.from));
  // `to` es exclusivo: el último día es el instante anterior.
  const to = dayMonth(new Date(new Date(period.to).getTime() - 1));
  return from === to ? from : `${from} – ${to}`;
}

type Loaded = { key: string; metrics?: PlatformMetrics; forbidden?: boolean; error?: string };

export default function PlatformMetricsTab() {
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [period, setPeriod] = useState<MetricsPeriod>('today');
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Sin polling: la clave cambia al entrar, al cambiar el período o al pedir "Actualizar".
  const key = `${period}:${attempt}:${focused}`;

  useEffect(() => {
    if (!focused) return;
    let active = true;
    getPlatformMetrics(metricsRange(new Date(), period))
      .then((metrics) => active && setLoaded({ key, metrics }))
      .catch((error) => {
        if (!active) return;
        setLoaded({ key, forbidden: error instanceof ApiError && error.status === 403, error: platformErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [focused, period, key]);

  const ready = loaded?.key === key ? loaded : null;
  const metrics = ready?.metrics;
  const reload = () => setAttempt((a) => a + 1);

  let body: ReactNode;
  if (!ready) {
    body = <AdminState type="loading" title="Cargando métricas..." message="Un momento." />;
  } else if (!metrics) {
    body = ready.forbidden ? (
      <AdminState
        type="error"
        title="No tenés permiso para ver las métricas."
        message="Solo el administrador de la plataforma puede entrar acá."
      />
    ) : (
      <AdminState
        type="error"
        title="No pudimos cargar las métricas"
        message={ready.error ?? 'Revisá la conexión e intentá nuevamente.'}
        actionLabel="Reintentar"
        onAction={reload}
      />
    );
  } else {
    body = <MetricsBody metrics={metrics} />;
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Métricas" />
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeader summary={metrics ? rangeLabel(metrics.period) : undefined}>
          <Button title="Actualizar" variant="secondary" size="compact" onPress={reload} loading={!ready} />
        </PageHeader>
        <UnderlineTabs items={PERIODS} activeKey={period} onSelect={setPeriod} />
        {body}
      </ScrollView>
    </View>
  );
}

function MetricsBody({ metrics }: { metrics: PlatformMetrics }) {
  const wide = useWide();
  const summary = metrics.summary;

  return (
    <>
      <View style={[styles.cards, wide && fitGrid(200)]}>
        <MetricCard title="Comercios activos" value={String(summary.active_tenants)} />
        <MetricCard title="Suspendidos" value={String(summary.suspended_tenants)} />
        <MetricCard title="Locales" value={String(summary.total_stores)} />
        <MetricCard title="Ventas" value={String(summary.orders)} />
        <MetricCard title="Ingresos" value={formatPrice(summary.revenue)} />
        <MetricCard title="Ticket promedio" value={summary.avg_ticket ? formatPrice(summary.avg_ticket) : '—'} />
      </View>

      <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>Comercios</Text>
        <TableFrame>
          {wide ? (
            <TableHeader>
              <HeaderCell style={COLUMNS.name}>Comercio</HeaderCell>
              <HeaderCell style={COLUMNS.status}>Estado</HeaderCell>
              <HeaderCell style={COLUMNS.stores} align="right">Locales</HeaderCell>
              <HeaderCell style={COLUMNS.orders} align="right">Ventas</HeaderCell>
              <HeaderCell style={COLUMNS.revenue} align="right">Ingresos</HeaderCell>
              <HeaderCell style={COLUMNS.last}>Último pedido</HeaderCell>
            </TableHeader>
          ) : null}
          {metrics.tenants.map((t) => (
            <View key={t.tenant_id} style={styles.row}>
              <View style={[styles.nameCell, COLUMNS.name]}>
                <Text numberOfLines={1} style={[styles.title, !t.is_active && styles.inactive]}>{t.name}</Text>
                <Text numberOfLines={1} style={styles.muted}>
                  {wide ? t.slug : `${t.slug} · ${t.is_active ? 'Activo' : 'Suspendido'} · ${t.orders} ventas`}
                </Text>
              </View>
              {wide ? <Text style={[styles.muted, COLUMNS.status]}>{t.is_active ? 'Activo' : 'Suspendido'}</Text> : null}
              {wide ? <Text style={[styles.number, COLUMNS.stores]}>{t.stores}</Text> : null}
              {wide ? <Text style={[styles.number, COLUMNS.orders]}>{t.orders}</Text> : null}
              {wide ? <Text style={[styles.number, COLUMNS.revenue]}>{formatPrice(t.revenue)}</Text> : null}
              <Text style={[styles.muted, wide && COLUMNS.last]}>{daysSinceLabel(t.days_since_last_order)}</Text>
            </View>
          ))}
        </TableFrame>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  section: { gap: Spacing.sm },
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  nameCell: { minWidth: 0, gap: 1 },
  title: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  inactive: { color: Colors.muted },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  number: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
