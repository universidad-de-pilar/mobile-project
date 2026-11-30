import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { MAX_QUANTITY, lineTotalCents, totalCents, type CartLine } from '@/lib/cart-rules';
import { formatCents } from '@/lib/format-price';

export const MAX_NAME = 50;
export const MAX_NOTE = 200;

export type NewOrderSummaryProps = {
  lines: CartLine[];
  customerName: string;
  note: string;
  sending: boolean;
  error: string | null;
  onCustomerName: (text: string) => void;
  onNote: (text: string) => void;
  onChangeQuantity: (productId: string, quantity: number) => void;
  onRemove: (productId: string) => void;
  onConfirm: () => void;
  /** Acción del encabezado (p. ej. Cerrar en la hoja del teléfono). */
  headerAction?: ReactNode;
};

/** Resumen de la orden: líneas, datos del cliente, total y Confirmar. Lo usan el panel ancho y la hoja del teléfono. */
export function NewOrderSummary({
  lines,
  customerName,
  note,
  sending,
  error,
  onCustomerName,
  onNote,
  onChangeQuantity,
  onRemove,
  onConfirm,
  headerAction,
}: NewOrderSummaryProps) {
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const total = formatCents(totalCents(lines));
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{`Orden · ${itemCount}`}</Text>
        {headerAction}
      </View>

      <View style={styles.fields}>
        <TextField
          accessibilityLabel="Nombre del cliente (opcional)"
          placeholder="Nombre del cliente (opcional)"
          value={customerName}
          onChangeText={onCustomerName}
          maxLength={MAX_NAME}
          editable={!sending}
        />
        <TextField
          accessibilityLabel="Nota (opcional)"
          placeholder="Nota (opcional)"
          value={note}
          onChangeText={onNote}
          maxLength={MAX_NOTE}
          editable={!sending}
          multiline
          inputStyle={styles.noteInput}
        />
      </View>

      <ScrollView style={styles.lines} contentContainerStyle={styles.linesContent} keyboardShouldPersistTaps="handled">
        {lines.length === 0 ? (
          <Text style={styles.empty}>Todavía no cargaste productos.</Text>
        ) : (
          lines.map((line) => (
            <View key={line.productId} style={styles.line}>
              <View style={styles.lineText}>
                <Text numberOfLines={2} style={styles.name}>{line.name}</Text>
                <Text style={styles.subtotal}>{formatCents(lineTotalCents(line))}</Text>
              </View>
              <Stepper
                tone="neutral"
                value={line.quantity}
                min={sending ? line.quantity : 1}
                max={sending ? line.quantity : MAX_QUANTITY}
                itemLabel={line.name}
                onChange={(value) => onChangeQuantity(line.productId, value)}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${line.name}`}
                accessibilityState={{ disabled: sending }}
                disabled={sending}
                onPress={() => onRemove(line.productId)}
                hitSlop={(Layout.minTouchTarget - 32) / 2}
                style={[styles.remove, sending && styles.removeDisabled]}
              >
                <Ionicons name="trash-outline" size={18} color={Colors.muted} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>

      <View style={styles.bottom}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text accessibilityLiveRegion="polite" accessibilityLabel={`Total ${total}`} style={styles.total}>
            {total}
          </Text>
        </View>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        <Button
          title="Confirmar"
          accessibilityLabel="Confirmar orden"
          onPress={onConfirm}
          disabled={lines.length === 0}
          loading={sending}
          fullWidth
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    minHeight: 44,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  title: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.large },
  fields: { gap: Spacing.sm, padding: Spacing.lg },
  noteInput: { minHeight: 64, textAlignVertical: 'top' },
  lines: { flex: 1, minHeight: 0, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  linesContent: { paddingHorizontal: Spacing.lg },
  empty: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body, paddingVertical: Spacing.lg },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  lineText: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  subtotal: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  removeDisabled: { opacity: 0.4 },
  bottom: { gap: Spacing.sm, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  totalLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body },
  total: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.heading, fontVariant: ['tabular-nums'] },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
