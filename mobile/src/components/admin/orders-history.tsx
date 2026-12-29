import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { HeaderCell, TableFrame, TableHeader } from '@/components/admin/data-table';
import { PageHeader } from '@/components/admin/page-header';
import { AdminState } from '@/components/admin/admin-state';
import { ORDER_COLUMNS, OrderCard } from '@/components/order-card';
import { Button } from '@/components/ui/mostrador/button';
import { UnderlineTabs } from '@/components/ui/mostrador/underline-tabs';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { Layout, Spacing } from '@/components/ui/mostrador/tokens';
import { useSession } from '@/context/SessionContext';
import {
  getOrder,
  listOrders,
  updateOrderStatus,
  confirmCashPayment,
  refundPayment,
  type Order,
  type OrderQuery,
  type OrderSummary,
} from '@/lib/admin-api';
import { orderErrorMessage, todayRange } from '@/lib/admin-order-rules';
import { paymentErrorMessage, type PaymentAction } from '@/lib/payment-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';

export type HistoryFilter = 'hoy' | 'generadas' | 'todas';
const FILTERS: { key: HistoryFilter; label: string }[] = [
  { key: 'hoy', label: 'Hoy' },
  { key: 'generadas', label: 'Generadas' },
  { key: 'todas', label: 'Todas' },
];

type Result = { key: string; orders?: OrderSummary[]; page: number; total: number };

function queryFor(filter: HistoryFilter, page: number): OrderQuery {
  if (filter === 'hoy') return { ...todayRange(new Date()), page };
  return { page, ...(filter === 'generadas' ? { status: 'generada' as const } : {}) };
}

type OrdersHistoryProps = {
  filter: HistoryFilter;
  onFilterChange: (filter: HistoryFilter) => void;
  /** Solo se monta en la vista Historial: su sondeo no convive con el del tablero. */
};

/** Historial de órdenes: la lista de siempre (Hoy / Generadas / Todas, detalle, cobros y reembolsos). */
export function OrdersHistory({ filter, onFilterChange }: OrdersHistoryProps) {
  const router = useRouter();
  const { store, me } = useSession();
  const wide = useWide();
  const [focused, setFocused] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  const [result, setResult] = useState<Result | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Order | 'failed'>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<{ id: string; message: string } | null>(null);
  const lock = useRef(createSubmitLock()).current;

  // Loading is derived from the key; refocusing (coming back from another tab) refetches.
  const key = `${store?.store_id}:${filter}:${attempt}:${focused}`;

  useEffect(() => {
    if (!store || !focused) return;
    let active = true;
    listOrders(store.store_id, queryFor(filter, 1))
      .then((r) => active && setResult({ key, orders: r.data, page: 1, total: r.meta.total }))
      .catch(() => active && setResult({ key, page: 1, total: 0 }));
    return () => {
      active = false;
    };
  }, [store, focused, filter, key]);

  // ponytail: polling every 15 s while focused, push updates if order volume makes this costly
  useEffect(() => {
    if (!store || !focused) return;
    const timer = setInterval(() => {
      listOrders(store.store_id, queryFor(filter, 1))
        .then((r) =>
          setResult((current) =>
            current?.key === key && current.page === 1
              ? { key, orders: r.data, page: 1, total: r.meta.total }
              : current,
          ),
        )
        .catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [store, focused, filter, key]);

  const loaded = result?.key === key ? result : null;
  const orders = loaded?.orders;

  // Re-reads page 1 keeping what is on screen; a failure is retried by the next focus or pull.
  async function refetch() {
    if (!store) return;
    try {
      const r = await listOrders(store.store_id, queryFor(filter, 1));
      setResult({ key, orders: r.data, page: 1, total: r.meta.total });
    } catch {
      // see above
    }
  }

  async function onRefresh() {
    setRefreshing(true);
    await refetch();
    setRefreshing(false);
  }

  async function loadMore() {
    if (!store || !orders || !loaded || loadingMore) return;
    setLoadingMore(true);
    setRowError(null);
    try {
      const r = await listOrders(store.store_id, queryFor(filter, loaded.page + 1));
      setResult({ key, orders: [...orders, ...r.data], page: loaded.page + 1, total: r.meta.total });
    } catch {
      setRowError({ id: 'more', message: 'No se pudieron cargar más órdenes.' });
    } finally {
      setLoadingMore(false);
    }
  }

  function toggle(id: string) {
    setConfirmingId(null);
    setRowError(null);
    if (expandedId === id) return setExpandedId(null);
    setExpandedId(id);
    if (details[id] && details[id] !== 'failed') return;
    getOrder(id)
      .then((o) => setDetails((d) => ({ ...d, [id]: o })))
      .catch(() => setDetails((d) => ({ ...d, [id]: 'failed' })));
  }

  async function changeStatus(id: string, to: Order['status']) {
    if (!lock.acquire()) return;
    setSendingId(id);
    setRowError(null);
    try {
      const updated = await updateOrderStatus(id, to);
      setDetails((d) => ({ ...d, [id]: updated }));
    } catch (e) {
      setRowError({ id, message: orderErrorMessage(e) });
    } finally {
      setConfirmingId(null);
      await refetch();
      lock.release();
      setSendingId(null);
    }
  }

  async function changePayment(id: string, action: PaymentAction['key']) {
    if (!lock.acquire()) return;
    setSendingId(id);
    setRowError(null);
    try {
      const updated = action === 'cash' ? await confirmCashPayment(id) : await refundPayment(id);
      setDetails((d) => ({ ...d, [id]: updated }));
    } catch (e) {
      setRowError({ id, message: paymentErrorMessage(e) });
    } finally {
      await refetch();
      lock.release();
      setSendingId(null);
    }
  }

  const canUpdate = Boolean(me?.permissions.includes('orders:update'));
  const canCreate = Boolean(me?.permissions.includes('orders:create'));

  let body;
  if (!loaded) {
    body = <AdminState type="loading" title="Cargando órdenes..." message="Un momento." />;
  } else if (!orders) {
    body = (
      <AdminState
        type="error"
        title="No pudimos cargar las órdenes"
        message="Revisá la conexión e intentá nuevamente."
        actionLabel="Reintentar"
        onAction={() => setAttempt((a) => a + 1)}
      />
    );
  } else if (orders.length === 0) {
    body = <AdminState type="empty" title="Aún no hay órdenes" message="Cuando lleguen pedidos los vas a ver acá." />;
  } else {
    body = (
      <View style={styles.list}>
        <OrdersFrame wide={wide}>
          {orders.map((o) => {
            const d = details[o.order_id];
            return (
              <OrderCard
                key={o.order_id}
                layout={wide ? 'table' : 'card'}
                order={o}
                expanded={expandedId === o.order_id}
                detail={d && d !== 'failed' ? d : undefined}
                detailFailed={d === 'failed'}
                confirmingCancel={confirmingId === o.order_id}
                sending={sendingId === o.order_id}
                error={rowError?.id === o.order_id ? rowError.message : null}
                canUpdate={canUpdate}
                onToggle={() => toggle(o.order_id)}
                onAction={(to) => void changeStatus(o.order_id, to)}
                onPaymentAction={(action) => void changePayment(o.order_id, action)}
                onConfirmCancel={(c) => setConfirmingId(c ? o.order_id : null)}
              />
            );
          })}
        </OrdersFrame>
        {orders.length < (loaded?.total ?? 0) ? (
          <Button title="Ver más" variant="secondary" size="compact" onPress={() => void loadMore()} loading={loadingMore} style={styles.more} />
        ) : null}
        {rowError?.id === 'more' ? <AdminState type="error" title={rowError.message} /> : null}
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} />}
    >
      {orders || canCreate ? (
        <PageHeader summary={orders ? `${loaded?.total ?? 0} ${loaded?.total === 1 ? 'orden' : 'órdenes'}` : undefined}>
          {canCreate ? <Button title="Nueva orden" size="compact" onPress={() => router.push(adminHref('/ordenes/nueva'))} /> : null}
        </PageHeader>
      ) : null}
      <UnderlineTabs
        items={FILTERS}
        activeKey={filter}
        onSelect={(k) => {
          onFilterChange(k);
          setExpandedId(null);
        }}
      />
      {body}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { padding: Layout.screenPadding, gap: Spacing.lg },
  list: { gap: Spacing.md },
  more: { alignSelf: 'center', paddingHorizontal: Spacing.xl },
});

function OrdersFrame({ wide, children }: { wide: boolean; children: ReactNode }) {
  if (!wide) return <View style={styles.list}>{children}</View>;
  return (
    <TableFrame>
      <TableHeader>
        <HeaderCell style={ORDER_COLUMNS.number}>Nº</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.time}>Hora</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.customer}>Cliente</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.origin}>Origen</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.items} align="right">Ítems</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.status}>Estado</HeaderCell>
        <HeaderCell style={ORDER_COLUMNS.total} align="right">Total</HeaderCell>
        <View style={ORDER_COLUMNS.chevron} />
      </TableHeader>
      {children}
    </TableFrame>
  );
}
