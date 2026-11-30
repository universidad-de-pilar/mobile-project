import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { BarChart } from '@/components/admin/bar-chart';
import { HeaderCell, TABLE_ROW_PADDING, TableFrame, TableHeader } from '@/components/admin/data-table';
import { MetricCard } from '@/components/admin/metric-card';
import { PageHeader } from '@/components/admin/page-header';
import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { ApiError } from '@/lib/api';
import { getSalesMetrics, type SalesMetrics } from '@/lib/admin-api';
import { formatPrice } from '@/lib/format-price';
import {
  delta,
  deviceTimeZone,
  fillDays,
  fillHours,
  formatDuration,
  formatPercent,
  metricsRange,
  type MetricsPeriod,
} from '@/lib/metrics-rules';
import { paymentMethodLabel } from '@/lib/payment-rules';

const PERIODS: { key: MetricsPeriod; label: string }[] = [
  { key: 'today', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
];

const ORIGIN_LABELS: Record<string, string> = { qr: 'QR', no_qr: 'Sin QR', backoffice: 'Backoffice' };
const ORIGIN_COLUMNS = { origin: { flex: 2 }, orders: { width: 72 }, revenue: { width: 104 } } as const;
const PRODUCT_COLUMNS = { name: { flex: 2 }, quantity: { width: 72 }, revenue: { width: 104 } } as const;
const PAYMENT_COLUMNS = { method: { flex: 2 }, orders: { width: 72 }, revenue: { width: 104 } } as const;

// auto-fit colapsa las columnas vacías: con auto-fill, dos gráficos o tablas
// dejan un tercio (o la mitad) del ancho sin usar en pantallas grandes.
const fitGrid = (minColumn: number): ViewStyle =>
  ({
    display: 'grid',
    gridTemplateColumns: `repeat(auto-fit, minmax(${minColumn}px, 1fr))`,
    alignItems: 'start',
    gap: Spacing.md,
  }) as unknown as ViewStyle;

const dayMonth = (date: Date) =>
  `${String(date.getDate()).padStart(2, '0')}/${String(date.getMonth() + 1).padStart(2, '0')}`;

/** Rango visible del período, en días locales: `"23/11 – 29/11"`. */
function rangeLabel(period: SalesMetrics['period']): string {
  const from = dayMonth(new Date(period.from));
  // `to` es exclusivo: el último día es el instante anterior.
  const to = dayMonth(new Date(new Date(period.to).getTime() - 1));
  return from === to ? from : `${from} – ${to}`;
}

function dayLabel(day: string, period: MetricsPeriod): string {
  const [, month, date] = day.split('-');
  // Con 30 barras solo entra el día del mes.
  return period === '30d' ? String(Number(date)) : `${Number(date)}/${Number(month)}`;
}

type Loaded = { key: string; metrics?: SalesMetrics; forbidden?: boolean };

export default function SalesTab() {
  const { store } = useSession();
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
  // Sin polling: la clave cambia al entrar a la pestaña, al cambiar el período o al pedir "Actualizar".
  const key = `${store?.store_id}:${period}:${attempt}:${focused}`;

  useEffect(() => {
    if (!store || !focused) return;
    let active = true;
    getSalesMetrics(store.store_id, { ...metricsRange(new Date(), period), tz: deviceTimeZone() })
      .then((metrics) => active && setLoaded({ key, metrics }))
      .catch((error) => {
        if (!active) return;
        setLoaded({ key, forbidden: error instanceof ApiError && error.status === 403 });
      });
    return () => {
      active = false;
    };
  }, [store, focused, period, key]);

  const ready = loaded?.key === key ? loaded : null;
  const metrics = ready?.metrics;
  const reload = () => setAttempt((a) => a + 1);

  let body: ReactNode;
  if (!store) {
    body = (
      <AdminState
        type="empty"
        title="No tenés locales asignados."
        message="Pedile a un dueño o administrador que te asigne un local para ver las métricas."
      />
    );
  } else if (!ready) {
    body = <AdminState type="loading" title="Cargando ventas..." message="Un momento." />;
  } else if (!metrics) {
    body = ready.forbidden ? (
      <AdminState
        type="error"
        title="No tenés permiso para ver las métricas."
        message="Pedile a un dueño o administrador que te habilite el acceso."
      />
    ) : (
      <AdminState
        type="error"
        title="No pudimos cargar las ventas"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={reload}
      />
    );
  } else if (metrics.summary.total_orders === 0) {
    body = (
      <AdminState
        type="empty"
        title="Aún no hay ventas en este período"
        message="Cuando se registren pedidos vas a ver las métricas acá."
      />
    );
  } else {
    body = <MetricsBody metrics={metrics} period={period} />;
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Ventas" store={store?.name} />
      <ScrollView contentContainerStyle={styles.content}>
        <PageHeader summary={metrics ? rangeLabel(metrics.period) : undefined}>
          <Button
            title="Actualizar"
            variant="secondary"
            size="compact"
            onPress={reload}
            loading={Boolean(store) && !ready}
            disabled={!store}
          />
        </PageHeader>
        {store ? <UnderlineTabs items={PERIODS} activeKey={period} onSelect={setPeriod} /> : null}
        {body}
      </ScrollView>
    </View>
  );
}

function MetricsBody({ metrics, period }: { metrics: SalesMetrics; period: MetricsPeriod }) {
  const wide = useWide();
  const summary = metrics.summary;
  const previous = metrics.previous;
  const hours = fillHours(metrics.by_hour);
  const days = fillDays(metrics.by_day, metrics.period.from, metrics.period.to, metrics.period.tz);
  const chartHeight = wide ? 180 : 96;

  const dayChart = days.length > 1 ? (
    <Section title="Ventas por día">
      <BarChart
        points={days.map((row) => ({ label: dayLabel(row.day, period), value: row.orders }))}
        labelEvery={period === '30d' ? 5 : 1}
        height={chartHeight}
        accessibilityLabel="Ventas por día"
      />
    </Section>
  ) : null;

  const hourChart = (
    <Section title="Ventas por hora">
      <BarChart
        points={hours.map((row) => ({ label: String(row.hour), value: row.orders }))}
        labelEvery={3}
        height={chartHeight}
        accessibilityLabel="Ventas por hora"
      />
    </Section>
  );

  const originTable = metrics.by_origin.length ? (
    <Section title="Origen de las ventas">
      <TableFrame>
        <TableHeader>
          <HeaderCell style={ORIGIN_COLUMNS.origin}>Origen</HeaderCell>
          <HeaderCell style={ORIGIN_COLUMNS.orders} align="right">Ventas</HeaderCell>
          <HeaderCell style={ORIGIN_COLUMNS.revenue} align="right">Ingresos</HeaderCell>
        </TableHeader>
        {metrics.by_origin.map((row) => (
          <View key={row.origin} style={styles.row}>
            <Text style={[styles.cell, ORIGIN_COLUMNS.origin]}>{ORIGIN_LABELS[row.origin] ?? 'Sin QR'}</Text>
            <Text style={[styles.number, ORIGIN_COLUMNS.orders]}>{row.orders}</Text>
            <Text style={[styles.number, ORIGIN_COLUMNS.revenue]}>{formatPrice(row.revenue)}</Text>
          </View>
        ))}
      </TableFrame>
    </Section>
  ) : null;

  const paymentSection = (
    <Section title="Medios de pago">
      <View style={[styles.cards, wide && fitGrid(200)]}>
        <MetricCard title="Total reembolsado" value={formatPrice(metrics.refunded_total)} />
        <MetricCard title="Pendientes de reembolso" value={String(metrics.pending_refunds)} />
      </View>
      {metrics.by_payment_method.length ? (
        <TableFrame>
          <TableHeader>
            <HeaderCell style={PAYMENT_COLUMNS.method}>Medio</HeaderCell>
            <HeaderCell style={PAYMENT_COLUMNS.orders} align="right">Ventas</HeaderCell>
            <HeaderCell style={PAYMENT_COLUMNS.revenue} align="right">Ingresos</HeaderCell>
          </TableHeader>
          {metrics.by_payment_method.map((row) => (
            <View key={row.method} style={styles.row}>
              <Text style={[styles.cell, PAYMENT_COLUMNS.method]}>{paymentMethodLabel(row.method) ?? row.method}</Text>
              <Text style={[styles.number, PAYMENT_COLUMNS.orders]}>{row.orders}</Text>
              <Text style={[styles.number, PAYMENT_COLUMNS.revenue]}>{formatPrice(row.revenue)}</Text>
            </View>
          ))}
        </TableFrame>
      ) : (
        <Text style={styles.note}>Todavía no hay cobros registrados en el período.</Text>
      )}
    </Section>
  );

  const productsTable = metrics.top_products.length ? (
    <Section title="Productos más vendidos">
      <TableFrame>
        <TableHeader>
          <HeaderCell style={PRODUCT_COLUMNS.name}>Producto</HeaderCell>
          <HeaderCell style={PRODUCT_COLUMNS.quantity} align="right">Cantidad</HeaderCell>
          <HeaderCell style={PRODUCT_COLUMNS.revenue} align="right">Ingresos</HeaderCell>
        </TableHeader>
        {metrics.top_products.map((row) => (
          <View key={row.product_name} style={styles.row}>
            <Text numberOfLines={1} style={[styles.cell, PRODUCT_COLUMNS.name]}>{row.product_name}</Text>
            <Text style={[styles.number, PRODUCT_COLUMNS.quantity]}>{row.quantity}</Text>
            <Text style={[styles.number, PRODUCT_COLUMNS.revenue]}>{formatPrice(row.revenue)}</Text>
          </View>
        ))}
      </TableFrame>
    </Section>
  ) : null;

  return (
    <>
      <View style={[styles.cards, wide && fitGrid(200)]}>
        <MetricCard title="Ventas" value={String(summary.orders)} delta={delta(summary.orders, previous.orders)} />
        <MetricCard title="Ingresos" value={formatPrice(summary.revenue)} delta={delta(summary.revenue, previous.revenue)} />
        <MetricCard
          title="Ticket promedio"
          value={summary.avg_ticket ? formatPrice(summary.avg_ticket) : '—'}
          delta={delta(summary.avg_ticket, previous.avg_ticket)}
        />
        <MetricCard
          title="Cancelación"
          value={formatPercent(summary.cancellation_rate)}
          delta={delta(summary.cancellation_rate, previous.cancellation_rate)}
          inverse
        />
        <MetricCard
          title="Tiempo de entrega"
          value={formatDuration(summary.delivery_seconds_avg)}
          delta={delta(summary.delivery_seconds_avg, previous.delivery_seconds_avg)}
          inverse
        />
      </View>

      {wide && dayChart ? (
        <View style={fitGrid(320)}>
          {dayChart}
          {hourChart}
        </View>
      ) : (
        <>
          {dayChart}
          {hourChart}
        </>
      )}

      {wide && originTable && productsTable ? (
        <View style={fitGrid(320)}>
          {originTable}
          {productsTable}
        </View>
      ) : (
        <>
          {originTable}
          {productsTable}
        </>
      )}

      {paymentSection}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  section: { gap: Spacing.sm },
  sectionTitle: { color: Colors.ink, fontFamily: Fonts.subtitle, fontSize: Typography.regular },
  note: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    ...TABLE_ROW_PADDING,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  cell: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
  number: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.caption, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
