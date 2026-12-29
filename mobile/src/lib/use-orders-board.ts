import { useCallback, useEffect, useRef, useState } from 'react';

import type { OrderStatus } from '@/components/ui/mostrador/badge';
import {
  confirmCashPayment,
  listBoardOrders,
  refundPayment,
  updateOrderStatus,
  type BoardOrder,
  type Order,
} from '@/lib/admin-api';
import { ApiError } from '@/lib/api-error';
import { boardActionError, isBoardStatus } from '@/lib/board-rules';

export const BOARD_POLL_MS = 15000;

export type BoardAction =
  | { kind: 'status'; to: OrderStatus }
  | { kind: 'payment'; action: 'cash' | 'refund' };

export type BoardPhase = 'loading' | 'error' | 'forbidden' | 'ready';

type BoardData = {
  storeId: string;
  orders: BoardOrder[];
  total: number;
  olderActiveCount: number;
  loadedSeq: number;
  forbidden: boolean;
};

/** Pasa la orden actualizada del servidor a la tarjeta; null si ya no es activa y sale del tablero. */
function withUpdated(order: BoardOrder, updated: Order): BoardOrder | null {
  if (!isBoardStatus(updated.status)) return null;
  return {
    ...order,
    status: updated.status,
    customer_name: updated.customer_name ?? null,
    note: updated.note ?? null,
    total: updated.total ?? order.total,
    payment: { method: updated.payment?.method ?? null, status: updated.payment?.status ?? null },
  };
}

type OrdersBoardOptions = {
  /** Pantalla enfocada (para el tablero además solo se monta en la vista Tablero). */
  storeId: string | undefined;
  enabled: boolean;
  /** Visibilidad real de la página: al volver a visible se refresca de inmediato. */
  pageVisible: boolean;
  /**
   * En web con el sonido realmente encendido se sigue sondeando con la pestaña oculta
   * para avisar pedidos nuevos; si es false, oculta equivale a pausar.
   */
  keepPollingHidden: boolean;
};

/**
 * Datos, sondeo y acciones del tablero, compartidos por Órdenes y Cocina.
 * - Sondea cada 15 s con `enabled` y la página visible (o con `keepPollingHidden`); al volver refresca ya.
 * - Una acción completada invalida los sondeos iniciados antes (no reaparece el estado viejo).
 * - Cada tarjeta tiene su propio estado de envío: una acción no bloquea a las demás.
 */
export function useOrdersBoard({ storeId, enabled, pageVisible, keepPollingHidden }: OrdersBoardOptions) {
  const [data, setData] = useState<BoardData | null>(null);
  const [failed, setFailed] = useState(false);
  const [initialFailed, setInitialFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [lastSuccessAt, setLastSuccessAt] = useState<number | null>(null);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => new Date());

  const storeRef = useRef(storeId);
  // Época del local: sube en cada cambio para descartar respuestas de un local anterior
  // aunque se vuelva al mismo store_id. Los contadores no se reinician nunca (monotónicos).
  const storeEpoch = useRef(0);
  const dataRef = useRef<BoardData | null>(null);
  const mutationVersion = useRef(0);
  const lastAppliedSeq = useRef(0);
  const requestSeq = useRef(0);
  const inFlight = useRef<Set<string>>(new Set());

  useEffect(() => {
    dataRef.current = data;
  }, [data]);

  // Cambio de local: se descarta lo visible del local anterior (tarjetas, errores y envíos en curso).
  useEffect(() => {
    if (storeRef.current === storeId) return;
    storeRef.current = storeId;
    storeEpoch.current += 1;
    inFlight.current.clear();
    setData(null);
    setFailed(false);
    setInitialFailed(false);
    setLastSuccessAt(null);
    setPending({});
    setErrors({});
    setNow(new Date());
  }, [storeId]);

  const fetchOnce = useCallback(async () => {
    const target = storeId;
    if (!target) return;
    const epoch = storeEpoch.current;
    const seq = ++requestSeq.current;
    const startVersion = mutationVersion.current;
    try {
      const result = await listBoardOrders(target);
      if (storeRef.current !== target || storeEpoch.current !== epoch) return;
      // Una acción terminada después de iniciar este sondeo invalida su respuesta vieja.
      if (startVersion !== mutationVersion.current) return;
      if (seq <= lastAppliedSeq.current) return;
      lastAppliedSeq.current = seq;
      setData((prev) => {
        const base = prev && prev.storeId === target && !prev.forbidden ? prev : null;
        return {
          storeId: target,
          orders: result.data,
          total: result.meta.total,
          olderActiveCount: result.meta.older_active_count,
          loadedSeq: (base?.loadedSeq ?? 0) + 1,
          forbidden: false,
        };
      });
      setFailed(false);
      setInitialFailed(false);
      setLastSuccessAt(Date.now());
      setNow(new Date());
    } catch (error) {
      if (storeRef.current !== target || storeEpoch.current !== epoch) return;
      if (error instanceof ApiError && error.status === 403) {
        setData({ storeId: target, orders: [], total: 0, olderActiveCount: 0, loadedSeq: 0, forbidden: true });
        setFailed(false);
        setInitialFailed(false);
        return;
      }
      // Con tarjetas ya cargadas se conservan y se avisa que los datos son viejos.
      const current = dataRef.current;
      setNow(new Date());
      if (current && current.storeId === target && !current.forbidden) setFailed(true);
      else setInitialFailed(true);
    }
  }, [storeId]);

  const active = Boolean(storeId) && enabled;
  const pollAllowed = active && (pageVisible || keepPollingHidden);

  useEffect(() => {
    if (!pollAllowed) return;
    // Primera lectura inmediata (fuera del cuerpo del efecto) y luego cada 15 s.
    const first = setTimeout(() => void fetchOnce(), 0);
    const timer = setInterval(() => void fetchOnce(), BOARD_POLL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [pollAllowed, attempt, fetchOnce]);

  // Si se seguía sondeando oculta (sonido encendido), al volver a visible el efecto de arriba
  // no cambia; este refresca de inmediato una sola vez.
  const visibleRef = useRef(pageVisible);
  useEffect(() => {
    const becameVisible = pageVisible && !visibleRef.current;
    visibleRef.current = pageVisible;
    if (!becameVisible || !active || !keepPollingHidden) return;
    const refresh = setTimeout(() => void fetchOnce(), 0);
    return () => clearTimeout(refresh);
  }, [pageVisible, active, keepPollingHidden, fetchOnce]);

  const runAction = useCallback(
    async (orderId: string, action: BoardAction) => {
      const target = storeId;
      if (!target || inFlight.current.has(orderId)) return;
      const epoch = storeEpoch.current;
      inFlight.current.add(orderId);
      setPending((prev) => ({ ...prev, [orderId]: true }));
      setErrors((prev) => {
        if (!(orderId in prev)) return prev;
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      try {
        const updated =
          action.kind === 'status'
            ? await updateOrderStatus(orderId, action.to)
            : action.action === 'cash'
              ? await confirmCashPayment(orderId)
              : await refundPayment(orderId);
        if (storeRef.current !== target || storeEpoch.current !== epoch) return;
        // Invalida cualquier sondeo iniciado antes de completar la acción.
        mutationVersion.current += 1;
        setData((prev) => {
          if (!prev || prev.storeId !== target || prev.forbidden) return prev;
          const existing = prev.orders.find((order) => order.order_id === orderId);
          if (!existing) return prev;
          const merged = withUpdated(existing, updated);
          const orders = merged
            ? prev.orders.map((order) => (order.order_id === orderId ? merged : order))
            : prev.orders.filter((order) => order.order_id !== orderId);
          return { ...prev, orders, total: merged ? prev.total : Math.max(0, prev.total - 1) };
        });
        setNow(new Date());
        await fetchOnce();
      } catch (error) {
        if (storeRef.current !== target || storeEpoch.current !== epoch) return;
        const outcome = boardActionError(error);
        setErrors((prev) => ({ ...prev, [orderId]: outcome.message }));
        if (outcome.refetch) await fetchOnce();
      } finally {
        inFlight.current.delete(orderId);
        setPending((prev) => {
          if (!prev[orderId]) return prev;
          const next = { ...prev };
          delete next[orderId];
          return next;
        });
      }
    },
    [storeId, fetchOnce],
  );

  const retry = useCallback(() => {
    setInitialFailed(false);
    setAttempt((value) => value + 1);
  }, []);

  const current = data && data.storeId === storeId ? data : null;
  const phase: BoardPhase = current?.forbidden
    ? 'forbidden'
    : current
      ? 'ready'
      : initialFailed
        ? 'error'
        : 'loading';

  return {
    phase,
    orders: current?.orders ?? [],
    total: current?.total ?? 0,
    olderActiveCount: current?.olderActiveCount ?? 0,
    loadedSeq: current?.loadedSeq ?? 0,
    offline: phase === 'ready' && failed,
    lastSuccessAt,
    now,
    pending,
    errors,
    runAction,
    retry,
    refresh: fetchOnce,
  };
}
