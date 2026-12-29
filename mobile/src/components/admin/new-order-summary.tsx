import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DeliveryFields } from '@/components/delivery-fields';
import { Button } from '@/components/ui/mostrador/button';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Colors, Fonts, Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { MAX_QUANTITY, lineKey, lineTotalCents, totalCents, type CartLine } from '@/lib/cart-rules';
import {
  shippingCents,
  shippingDisplay,
  type DeliveryFieldErrors,
  type DeliveryForm,
  type DeliveryMode,
} from '@/lib/delivery-rules';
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
  /** Clave de la línea (producto + configuración). */
  onChangeQuantity: (key: string, quantity: number) => void;
  onRemove: (key: string) => void;
  /** Opciones elegidas de la línea, para mostrarlas bajo el nombre; '' si no tiene. */
  lineLabel: (line: CartLine) => string;
  onConfirm: () => void;
  /** Modalidades que ofrece el local y campos de entrega (mismos del autopedido). */
  offeredModes: DeliveryMode[];
  mode: DeliveryMode | null;
  onSelectMode: (mode: DeliveryMode) => void;
  deliveryForm: DeliveryForm;
  onDeliveryChange: (field: keyof DeliveryForm, value: string) => void;
  deliveryErrors?: DeliveryFieldErrors;
  shippingAmount: string | null;
  /** Acción del encabezado (p. ej. Cerrar en la hoja del teléfono). */
  headerAction?: ReactNode;
};

/** Resumen de la orden: líneas, datos del cliente, entrega, total y Confirmar. Lo usan el panel ancho y la hoja del teléfono. */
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
  lineLabel,
  onConfirm,
  offeredModes,
  mode,
  onSelectMode,
  deliveryForm,
  onDeliveryChange,
  deliveryErrors,
  shippingAmount,
  headerAction,
}: NewOrderSummaryProps) {
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const productsCents = totalCents(lines);
  const shipping = shippingCents(mode, shippingAmount);
  const total = formatCents(productsCents + shipping);
  const shippingLine = shippingDisplay(mode, shippingAmount);
  const showsDelivery = offeredModes.length > 1 || mode === 'en_el_local' || mode === 'envio';
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{`Orden · ${itemCount}`}</Text>
        {headerAction}
      </View>

      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.bodyContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.lines}>
          {lines.length === 0 ? (
            <Text style={styles.empty}>Todavía no cargaste productos.</Text>
          ) : (
            lines.map((line) => {
              const key = lineKey(line);
              const label = lineLabel(line);
              return (
                <View key={key} style={styles.line}>
                  <View style={styles.lineText}>
                    <Text numberOfLines={2} style={styles.name}>{line.name}</Text>
                    {label ? <Text numberOfLines={2} style={styles.options}>{label}</Text> : null}
                    <Text style={styles.subtotal}>{formatCents(lineTotalCents(line))}</Text>
                  </View>
                  <Stepper
                    tone="neutral"
                    value={line.quantity}
                    min={sending ? line.quantity : 1}
                    max={sending ? line.quantity : MAX_QUANTITY}
                    itemLabel={label ? `${line.name} (${label})` : line.name}
                    onChange={(value) => onChangeQuantity(key, value)}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Quitar ${line.name}${label ? ` (${label})` : ''}`}
                    accessibilityState={{ disabled: sending }}
                    disabled={sending}
                    onPress={() => onRemove(key)}
                    hitSlop={(Layout.minTouchTarget - 32) / 2}
                    style={[styles.remove, sending && styles.removeDisabled]}
                  >
                    <Ionicons name="trash-outline" size={18} color={Colors.muted} />
                  </Pressable>
                </View>
              );
            })
          )}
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
          {showsDelivery ? (
            <DeliveryFields
              title="Entrega"
              offered={offeredModes}
              mode={mode}
              onSelectMode={onSelectMode}
              form={deliveryForm}
              onChange={onDeliveryChange}
              errors={deliveryErrors}
              disabled={sending}
            />
          ) : null}
        </View>
      </ScrollView>

      <View style={styles.bottom}>
        {shippingLine ? (
          <>
            <View style={styles.totalRow}>
              <Text style={styles.subLabel}>Productos</Text>
              <Text style={styles.subTotal}>{formatCents(productsCents)}</Text>
            </View>
            <View style={styles.totalRow}>
              <Text style={styles.subLabel}>{shippingLine.label}</Text>
              {shippingLine.amount ? <Text style={styles.subTotal}>{shippingLine.amount}</Text> : null}
            </View>
          </>
        ) : null}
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
  body: { flex: 1, minHeight: 0 },
  bodyContent: { paddingBottom: Spacing.sm },
  fields: { gap: Spacing.sm, padding: Spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  noteInput: { minHeight: 64, textAlignVertical: 'top' },
  lines: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: Colors.border },
  empty: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body, paddingVertical: Spacing.lg, paddingHorizontal: Spacing.lg },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  lineText: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.body },
  options: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption },
  subtotal: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.caption, fontVariant: ['tabular-nums'] },
  remove: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  removeDisabled: { opacity: 0.4 },
  bottom: { gap: Spacing.sm, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  subLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body },
  subTotal: { color: Colors.ink, fontFamily: Fonts.body, fontSize: Typography.body, fontVariant: ['tabular-nums'] },
  totalLabel: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body },
  total: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.heading, fontVariant: ['tabular-nums'] },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
});
