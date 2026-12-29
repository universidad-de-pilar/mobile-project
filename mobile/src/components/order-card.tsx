import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Badge } from '@/components/ui/mostrador/badge';
import { Button } from '@/components/ui/mostrador/button';
import { useFocusRing } from '@/components/ui/mostrador/focus-ring';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { Order, OrderSummary } from '@/lib/admin-api';
import { nextActions, orderSummary, orderTime } from '@/lib/admin-order-rules';
import {
  DELIVERY_MODE_LABELS,
  orderModeLabel,
  orderTotals,
  shippingDisplay,
} from '@/lib/delivery-rules';
import { formatCents, formatPrice } from '@/lib/format-price';
import { orderRows } from '@/lib/option-rules';
import { cancelConfirmText, paymentActions, paymentStatusLabel, type PaymentAction } from '@/lib/payment-rules';

type OrderCardProps = {
  order: OrderSummary;
  /** `table`: fila de la tabla (web ancho); `card`: tarjeta (celular). */
  layout: 'table' | 'card';
  expanded: boolean;
  /** Loaded detail; undefined while loading or if it failed. */
  detail?: Order;
  detailFailed?: boolean;
  confirmingCancel: boolean;
  sending: boolean;
  error?: string | null;
  canUpdate: boolean;
  onToggle: () => void;
  onAction: (to: Order['status']) => void;
  onPaymentAction: (action: PaymentAction['key']) => void;
  onConfirmCancel: (confirming: boolean) => void;
};

export const ORDER_COLUMNS = {
  number: { width: 64 },
  time: { width: 96 },
  customer: { flex: 2 },
  origin: { flex: 1.5 },
  items: { width: 56 },
  status: { width: 132 },
  total: { width: 104 },
  chevron: { width: 16 },
} as const;

export function OrderCard({
  order, layout, expanded, detail, detailFailed, confirmingCancel, sending, error, canUpdate, onToggle, onAction, onPaymentAction, onConfirmCancel,
}: OrderCardProps) {
  const { focusProps, ringStyle } = useFocusRing();
  const actions = canUpdate ? nextActions(order.status) : [];
  const payments = canUpdate ? paymentActions(order.payment?.status ?? null, order.status) : [];
  const paymentStatus = paymentStatusLabel(order.payment?.status ?? null);
  const table = layout === 'table';
  const time = orderTime(order.created_at, new Date());
  const modeLabel = orderModeLabel(order);
  const delivery = detail?.delivery ?? null;
  const totals = orderTotals(order.total, order.delivery_mode, order.shipping_amount);
  const shippingLine = shippingDisplay(order.delivery_mode, order.shipping_amount);

  return (
    <View style={table ? styles.row : styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Pedido ${order.order_number}`}
        accessibilityState={{ expanded }}
        onPress={onToggle}
        {...focusProps}
        style={({ hovered }) => [styles.head, table && styles.headTable, hovered && styles.hovered, ringStyle]}
      >
        {table ? (
          <>
            <Text style={[styles.strong, styles.numeric, ORDER_COLUMNS.number]}>#{order.order_number}</Text>
            <Text style={[styles.muted, styles.numeric, ORDER_COLUMNS.time]}>{time}</Text>
            <View style={[ORDER_COLUMNS.customer, styles.customerCell]}>
              <Text numberOfLines={1} style={styles.text}>{order.customer_name || 'Sin nombre'}</Text>
              {modeLabel ? <Text numberOfLines={1} style={[styles.muted, styles.numeric]}>{modeLabel}</Text> : null}
            </View>
            <Text numberOfLines={1} style={[styles.muted, ORDER_COLUMNS.origin]}>
              {order.source_screen ? `QR · ${order.source_screen.name}` : '—'}
            </Text>
            <Text style={[styles.muted, styles.numeric, styles.right, ORDER_COLUMNS.items]}>{order.items_count}</Text>
            <View style={[styles.statusCell, ORDER_COLUMNS.status]}>
              <Badge status={order.status} />
              {paymentStatus ? <Text style={[styles.payment, styles.numeric]}>{paymentStatus}</Text> : null}
            </View>
            <Text style={[styles.strong, styles.numeric, styles.right, ORDER_COLUMNS.total]}>{formatPrice(order.total)}</Text>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={16} color={Colors.muted} />
          </>
        ) : (
          <View style={styles.cardHead}>
            <View style={styles.line}>
              <Text style={styles.strong}>
                Pedido #{order.order_number}
                <Text style={[styles.muted, styles.numeric]}>{`  ${time}`}</Text>
              </Text>
              <Badge status={order.status} />
            </View>
            <View style={styles.line}>
              <Text numberOfLines={1} style={[styles.muted, styles.shrink]}>
                {modeLabel ? `${orderSummary(order)} · ${modeLabel}` : orderSummary(order)}
              </Text>
              <Text style={[styles.strong, styles.numeric]}>{formatPrice(order.total)}</Text>
            </View>
            {paymentStatus ? (
              <Text style={[styles.payment, styles.numeric]}>{paymentStatus}</Text>
            ) : null}
          </View>
        )}
      </Pressable>
      {expanded ? (
        <View style={[styles.body, table && styles.bodyTable]}>
          <View style={styles.items}>
            {detail ? (
              orderRows(detail.items).map((row) => (
                <View
                  key={row.line_number}
                  style={[styles.line, row.depth === 1 && styles.childLine, row.depth === 2 && styles.grandchildLine]}
                >
                  <Text
                    style={[
                      styles.text,
                      styles.shrink,
                      row.depth === 1 && styles.childText,
                      row.depth === 2 && styles.grandchildText,
                    ]}
                  >
                    <Text style={[styles.muted, styles.numeric]}>{row.quantity} × </Text>
                    {row.label}
                  </Text>
                  <Text
                    style={[
                      styles.text,
                      styles.numeric,
                      row.depth === 1 && styles.childText,
                      row.depth === 2 && styles.grandchildText,
                    ]}
                  >
                    {formatPrice(row.line_total)}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={styles.muted}>{detailFailed ? 'No pudimos cargar los ítems.' : 'Cargando ítems...'}</Text>
            )}
            {order.note ? (
              <Text style={styles.muted}>
                <Text style={styles.noteLabel}>Nota: </Text>
                {order.note}
              </Text>
            ) : null}
          </View>
          {order.delivery_mode ? (
            <View style={styles.delivery}>
              <View style={styles.line}>
                <Text style={styles.muted}>Modalidad</Text>
                <Text style={styles.text}>{DELIVERY_MODE_LABELS[order.delivery_mode]}</Text>
              </View>
              {order.delivery_mode === 'en_el_local' && order.table_number ? (
                <View style={styles.line}>
                  <Text style={styles.muted}>Mesa</Text>
                  <Text style={styles.text}>{order.table_number}</Text>
                </View>
              ) : null}
              {order.delivery_mode === 'envio' && delivery ? (
                <>
                  <View style={styles.line}>
                    <Text style={styles.muted}>Dirección</Text>
                    <Text style={[styles.text, styles.value]}>{delivery.address}</Text>
                  </View>
                  {delivery.floor ? (
                    <View style={styles.line}>
                      <Text style={styles.muted}>Piso o referencia</Text>
                      <Text style={[styles.text, styles.value]}>{delivery.floor}</Text>
                    </View>
                  ) : null}
                  <View style={styles.line}>
                    <Text style={styles.muted}>Teléfono</Text>
                    <Pressable
                      accessibilityRole="link"
                      accessibilityLabel={`Llamar al ${delivery.phone}`}
                      onPress={() => void Linking.openURL(`tel:${delivery.phone.replace(/[^\d+]/g, '')}`)}
                      hitSlop={8}
                      style={styles.phoneLink}
                    >
                      <Text style={[styles.text, styles.phone]}>{delivery.phone}</Text>
                    </Pressable>
                  </View>
                </>
              ) : null}
              {totals ? (
                <View style={[styles.breakdown, { borderTopColor: Colors.border }]}>
                  <View style={styles.line}>
                    <Text style={styles.muted}>Productos</Text>
                    <Text style={styles.text}>{formatCents(totals.productsCents)}</Text>
                  </View>
                  {shippingLine ? (
                    <View style={styles.line}>
                      <Text style={styles.muted}>{shippingLine.label}</Text>
                      {shippingLine.amount ? <Text style={styles.text}>{shippingLine.amount}</Text> : null}
                    </View>
                  ) : null}
                  <View style={styles.line}>
                    <Text style={styles.strong}>Total</Text>
                    <Text style={styles.strong}>{formatPrice(order.total)}</Text>
                  </View>
                </View>
              ) : null}
            </View>
          ) : null}
          {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          {confirmingCancel ? (
            <View style={styles.actions}>
              <Text style={[styles.text, styles.confirmText]}>{cancelConfirmText(order.total, order.payment?.status ?? null)}</Text>
              <Button title="No, volver" variant="secondary" size="compact" onPress={() => onConfirmCancel(false)} disabled={sending} />
              <Button title="Sí, cancelar orden" variant="danger" size="compact" onPress={() => onAction('cancelada')} disabled={sending} />
            </View>
          ) : (
            <>
              {payments.length ? (
                <View style={styles.actions}>
                  {payments.map((p) => (
                    <Button
                      key={p.key}
                      title={p.label}
                      variant="primary"
                      size="compact"
                      disabled={sending}
                      onPress={() => onPaymentAction(p.key)}
                    />
                  ))}
                </View>
              ) : null}
              {actions.length ? (
                <View style={styles.actions}>
                  {/* Cancelar primero: la acción principal queda a la derecha. */}
                  {[...actions].reverse().map((a) => (
                    <Button
                      key={a.to}
                      title={a.label}
                      variant={a.to === 'cancelada' ? 'secondary' : 'primary'}
                      size="compact"
                      disabled={sending}
                      onPress={() => (a.to === 'cancelada' ? onConfirmCancel(true) : onAction(a.to))}
                    />
                  ))}
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { backgroundColor: Colors.surface, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: Colors.border },
  card: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, overflow: 'hidden' },
  head: { padding: Spacing.md },
  headTable: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    minHeight: 52,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.lg,
  },
  hovered: { backgroundColor: Colors.subtle },
  cardHead: { gap: Spacing.xs },
  customerCell: { minWidth: 0 },
  line: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  delivery: { gap: Spacing.xs, maxWidth: 480 },
  value: { flexShrink: 1, textAlign: 'right' },
  phoneLink: { minHeight: Layout.minTouchTarget, minWidth: Layout.minTouchTarget, justifyContent: 'center' },
  phone: { textDecorationLine: 'underline' },
  breakdown: {
    marginTop: Spacing.xs,
    paddingTop: Spacing.xs,
    gap: Spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  // Las opciones del producto van indentadas bajo su línea.
  childLine: { paddingLeft: Spacing.md },
  childText: { color: Colors.muted, fontSize: Typography.small },
  // Las opciones de un hijo de combo van un nivel más adentro (combo -> hijo -> opción).
  grandchildLine: { paddingLeft: Spacing.md * 2 },
  grandchildText: { color: Colors.muted, fontSize: Typography.caption },
  statusCell: { alignItems: 'flex-start' },
  text: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body },
  strong: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  muted: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  payment: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.small },
  shrink: { flexShrink: 1 },
  right: { textAlign: 'right' },
  numeric: { fontVariant: ['tabular-nums'] },
  body: { padding: Spacing.md, gap: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, backgroundColor: Colors.subtle },
  // Alinea el detalle con la columna Cliente (Nº + Hora + separaciones).
  bodyTable: { paddingHorizontal: Spacing.lg, paddingLeft: Spacing.lg + 64 + 96 + Spacing.md * 2 },
  items: { gap: Spacing.xs, maxWidth: 480 },
  noteLabel: { color: Colors.ink, fontFamily: Fonts.medium },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: Spacing.sm },
  confirmText: { flexGrow: 1 },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
});
