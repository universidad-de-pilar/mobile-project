import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Colors, Fonts, Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import type { BoardOrder } from '@/lib/admin-api';
import { boardItemRows, boardPrimaryAction, elapsedText, kitchenElapsedText } from '@/lib/board-rules';
import { orderModeLabel } from '@/lib/delivery-rules';
import { formatPrice } from '@/lib/format-price';
import { cancelConfirmText, paymentActions, paymentStatusLabel } from '@/lib/payment-rules';

type BoardCardProps = {
  order: BoardOrder;
  variant: 'board' | 'kitchen';
  canUpdate: boolean;
  pending: boolean;
  error: string | null;
  now: Date;
  onAdvance: (to: 'en_preparacion' | 'lista' | 'entregada' | 'cancelada') => void;
  onPayment: (action: 'cash' | 'refund') => void;
};

/** Tarjeta del tablero y de cocina: misma información, en cocina sin nombre, total, pago ni cancelar. */
export function BoardCard({ order, variant, canUpdate, pending, error, now, onAdvance, onPayment }: BoardCardProps) {
  const kitchen = variant === 'kitchen';
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const primary = canUpdate ? boardPrimaryAction(order.status) : null;
  const payments = canUpdate && !kitchen ? paymentActions(order.payment?.status ?? null, order.status) : [];
  const paymentStatus = kitchen ? null : paymentStatusLabel(order.payment?.status ?? null);
  const modeLabel = orderModeLabel(order);
  const rows = boardItemRows(order.items);
  // Cocina: sin "hace" y en una sola línea; el tablero muestra "Recién" debajo del minuto.
  const elapsed = kitchen ? kitchenElapsedText(order.created_at, now) : elapsedText(order.created_at, now);

  return (
    <View style={[styles.card, kitchen && styles.cardKitchen]}>
      <View style={styles.headRow}>
        <Text accessibilityRole="header" numberOfLines={1} style={[styles.number, kitchen && styles.numberKitchen]}>
          #{order.order_number}
        </Text>
        <Text numberOfLines={1} style={[styles.elapsed, kitchen && styles.elapsedKitchen]}>
          {elapsed}
        </Text>
      </View>

      <View style={styles.metaRow}>
        {modeLabel ? <Text style={[styles.mode, kitchen && styles.modeKitchen]}>{modeLabel}</Text> : null}
        {kitchen ? null : (
          <Text numberOfLines={1} style={[styles.customer, !modeLabel && styles.grow]}>
            {order.customer_name || 'Sin nombre'}
          </Text>
        )}
      </View>

      <View style={styles.items}>
        {rows.map((row) => (
          <Text
            key={row.line_number}
            style={[
              styles.item,
              kitchen && styles.itemKitchen,
              row.depth === 1 && [styles.itemChild, kitchen && styles.itemChildKitchen],
              row.depth === 2 && [styles.itemGrandchild, kitchen && styles.itemGrandchildKitchen],
            ]}
          >
            {`${row.quantity} × ${row.label}`}
          </Text>
        ))}
      </View>

      {order.note ? (
        <Text style={[styles.note, kitchen && styles.noteKitchen]}>
          <Text style={[styles.noteLabel, kitchen && styles.noteLabelKitchen]}>Nota: </Text>
          {order.note}
        </Text>
      ) : null}

      {kitchen ? null : (
        <View style={styles.footRow}>
          <Text style={styles.payment}>{paymentStatus ?? ''}</Text>
          <Text style={styles.total}>{formatPrice(order.total)}</Text>
        </View>
      )}

      {error ? (
        <Text accessibilityRole="alert" style={[styles.error, kitchen && styles.errorKitchen]}>
          {error}
        </Text>
      ) : null}

      {kitchen ? (
        primary ? (
          <Button
            title={primary.label}
            size="md"
            fullWidth
            loading={pending}
            onPress={() => onAdvance(primary.to as 'en_preparacion' | 'lista' | 'entregada')}
            style={styles.kitchenButton}
            textStyle={styles.kitchenButtonText}
          />
        ) : null
      ) : confirmingCancel ? (
        <View style={styles.boardActions}>
          <Text style={styles.confirmText}>{cancelConfirmText(order.total, order.payment?.status ?? null)}</Text>
          <View style={styles.confirmRow}>
            <Button
              title="No, volver"
              variant="secondary"
              size="compact"
              disabled={pending}
              onPress={() => setConfirmingCancel(false)}
              style={[styles.touch, styles.confirmButton]}
              textStyle={styles.secondaryText}
            />
            <Button
              title="Sí, cancelar orden"
              variant="danger"
              size="compact"
              loading={pending}
              onPress={() => onAdvance('cancelada')}
              style={[styles.touch, styles.confirmButton]}
              textStyle={styles.secondaryText}
            />
          </View>
        </View>
      ) : canUpdate ? (
        <View style={styles.boardActions}>
          {primary ? (
            <Button
              title={primary.label}
              variant="primary"
              size="compact"
              fullWidth
              loading={pending}
              onPress={() => onAdvance(primary.to as 'en_preparacion' | 'lista' | 'entregada')}
              style={styles.touch}
            />
          ) : null}
          <View style={styles.secondaryRow}>
            <Button
              title="Cancelar"
              variant="ghostDanger"
              size="compact"
              disabled={pending}
              onPress={() => setConfirmingCancel(true)}
              style={[styles.touch, styles.secondaryButton]}
              textStyle={styles.secondaryText}
            />
            {payments.map((payment) => (
              <Button
                key={payment.key}
                title={payment.label}
                variant="ghost"
                size="compact"
                loading={pending}
                onPress={() => onPayment(payment.key)}
                style={[styles.touch, styles.secondaryButton]}
                textStyle={styles.secondaryText}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  cardKitchen: { padding: Spacing.lg, gap: Spacing.md, borderWidth: 2 },
  headRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  number: {
    flexShrink: 1,
    color: Colors.ink,
    fontFamily: Fonts.title,
    fontSize: Typography.subtitle,
    fontVariant: ['tabular-nums'],
  },
  numberKitchen: { fontSize: 42, lineHeight: 46 },
  elapsed: {
    flexShrink: 0,
    color: Colors.muted,
    fontFamily: Fonts.medium,
    fontSize: Typography.caption,
    fontVariant: ['tabular-nums'],
  },
  elapsedKitchen: { fontSize: 22, color: Colors.ink },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: Spacing.sm },
  mode: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  modeKitchen: { fontSize: 26, lineHeight: 30 },
  customer: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.caption, flexShrink: 1 },
  grow: { flexGrow: 1 },
  items: { gap: 2 },
  item: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body, lineHeight: 20 },
  itemKitchen: { fontSize: 24, lineHeight: 30, fontFamily: Fonts.medium },
  // Opciones bajo su producto; las opciones de un hijo de combo van un nivel más adentro.
  itemChild: { paddingLeft: Spacing.md, color: Colors.muted, fontSize: Typography.caption },
  itemChildKitchen: { paddingLeft: Spacing.lg, fontSize: 21, lineHeight: 26 },
  itemGrandchild: { paddingLeft: Spacing.md * 2, color: Colors.muted, fontSize: Typography.small },
  itemGrandchildKitchen: { paddingLeft: Spacing.xl + Spacing.sm, fontSize: 19, lineHeight: 24 },
  note: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  noteKitchen: { fontSize: 21, lineHeight: 27 },
  noteLabel: { fontFamily: Fonts.bold, color: Colors.warningText },
  noteLabelKitchen: { fontSize: 21 },
  footRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  payment: { color: Colors.muted, fontFamily: Fonts.medium, fontSize: Typography.small },
  total: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.bodyLarge, fontVariant: ['tabular-nums'] },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.small },
  errorKitchen: { fontSize: 19 },
  touch: { minHeight: Layout.minTouchTarget },
  boardActions: { gap: Spacing.sm },
  secondaryRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  secondaryButton: { flex: 1, minWidth: 0, paddingHorizontal: Spacing.xs },
  secondaryText: { fontSize: Typography.small },
  confirmText: { flexBasis: '100%', color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.caption, lineHeight: 18 },
  confirmRow: { flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'flex-end', gap: Spacing.sm },
  confirmButton: { flexShrink: 1, paddingHorizontal: Spacing.md },
  kitchenButton: { minHeight: 64, paddingHorizontal: Spacing.xs },
  kitchenButtonText: { fontSize: 22 },
});
