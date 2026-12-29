import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { getPublicPaymentStatus, type ChargeStatus, type PaymentStatus } from '@/lib/api';
import { nextDonePaymentUi, shouldStopPaymentPolling } from '@/lib/checkout-rules';
import {
  DELIVERY_MODE_LABELS,
  orderTotals,
  shippingDisplay,
  type DeliveryMode,
} from '@/lib/delivery-rules';
import { formatCents, formatPrice } from '@/lib/format-price';
import { loadLastOrder } from '@/lib/last-order';
import { whatsappCopy } from '@/lib/order-rules';
import { paymentMethodLabel } from '@/lib/payment-rules';

const POLL_INTERVAL_MS = 3000;
const POLL_TIMEOUT_MS = 60000;

export default function DoneScreen() {
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { colors, fonts, shapes, theme } = useCatalogTokens();
  const [order] = useState(() => loadLastOrder(storeSlug));
  const [opened, setOpened] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [trackingFailed, setTrackingFailed] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | null>(order?.payment?.status ?? null);
  const [chargeStatus, setChargeStatus] = useState<ChargeStatus | null>(null);

  // Al volver del checkout se consulta el estado real: los parámetros de la URL de MP no confirman nada.
  useEffect(() => {
    // Sin checkout_url Mercado Pago no llegó a iniciar el cobro: no hay nada que consultar.
    if (!order || order.payment?.method !== 'mercadopago' || !order.checkout_url) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const startedAt = Date.now();

    const poll = async () => {
      try {
        const current = await getPublicPaymentStatus(order.order_id);
        if (!active) return;
        setPaymentStatus(current.status);
        setChargeStatus(current.charge_status);
        if (shouldStopPaymentPolling(current.status, current.charge_status)) return;
      } catch {
        // Sin conexión se sigue mostrando el último estado y se reintenta mientras haya tiempo.
      }
      if (!active) return;
      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) return;
      timer = setTimeout(() => void poll(), POLL_INTERVAL_MS);
    };

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [order]);

  if (!order) return <Redirect href={`/${tenantSlug}/${storeSlug}`} />;
  const { message, labels } = whatsappCopy(order.whatsapp_parts);
  // Órdenes guardadas antes de esta entrega no traen el pago.
  const payment = paymentMethodLabel(order.payment?.method ?? null);
  const checkoutUnavailable = order.payment?.method === 'mercadopago' && !order.checkout_url;
  const onlinePayment = order.payment?.method === 'mercadopago' && !checkoutUnavailable
    ? nextDonePaymentUi(paymentStatus, chargeStatus)
    : null;
  // Órdenes guardadas antes de la entrega 2 no traen modalidad ni envío: se muestran igual que antes.
  const rawMode = order.delivery_mode;
  const deliveryMode: DeliveryMode | null =
    rawMode === 'en_el_local' || rawMode === 'retiro' || rawMode === 'envio' ? rawMode : null;
  const shippingLine = shippingDisplay(deliveryMode, order.shipping_amount);
  const totals = orderTotals(order.total, deliveryMode, order.shipping_amount);
  const coordinateShipping =
    deliveryMode === 'envio' && (order.shipping_amount === null || order.shipping_amount === undefined);

  // Called straight from the press handler so web popup blockers allow it.
  const open = (index: number) => {
    setFailed(false);
    Linking.openURL(order.whatsapp_parts[index].url).then(
      () => setOpened((cur) => [...new Set([...cur, index])]),
      () => setFailed(true),
    );
  };

  // Órdenes guardadas antes de esta entrega no traen el enlace de seguimiento.
  const trackingUrl = typeof order.tracking_url === 'string' && order.tracking_url ? order.tracking_url : null;

  const openTracking = () => {
    if (!trackingUrl) return;
    setTrackingFailed(false);
    Linking.openURL(trackingUrl).catch(() => setTrackingFailed(true));
  };

  const copyTracking = () => {
    if (!trackingUrl) return;
    Clipboard.setStringAsync(trackingUrl).then(
      () => {
        setLinkCopied(true);
        setTrackingFailed(false);
      },
      () => {
        setLinkCopied(false);
        setTrackingFailed(true);
      },
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <StoreHeader title="¡Listo!" store={order.store.name} logo={theme.images.logo} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={[styles.check, { backgroundColor: colors.successSoft }]}>
            <Ionicons name="checkmark" size={48} color={colors.success} />
          </View>
          <Text style={[styles.heading, { color: colors.ink, fontFamily: fonts.subtitle }]}>Pedido registrado</Text>
          <Text
            accessibilityLabel={`Número de pedido ${order.order_number}`}
            style={[styles.number, { color: colors.cta, fontFamily: fonts.title }]}
          >
            #{order.order_number}
          </Text>
          {deliveryMode ? (
            <View style={styles.delivery}>
              <Text style={[styles.message, { color: colors.ink, fontFamily: fonts.medium }]}>
                {`Modalidad: ${DELIVERY_MODE_LABELS[deliveryMode]}`}
              </Text>
              {deliveryMode === 'en_el_local' && order.table_number ? (
                <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
                  {`Mesa: ${order.table_number}`}
                </Text>
              ) : null}
              {deliveryMode === 'envio' && totals ? (
                <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
                  {`Productos ${formatCents(totals.productsCents)}`}
                </Text>
              ) : null}
              {shippingLine ? (
                <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
                  {shippingLine.amount ? `${shippingLine.label} ${shippingLine.amount}` : shippingLine.label}
                </Text>
              ) : null}
            </View>
          ) : null}
          <Text style={[styles.heading, { color: colors.ink, fontFamily: fonts.subtitle }]}>
            Total {formatPrice(order.total)}
          </Text>
          {coordinateShipping ? (
            <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
              El local te va a contactar para coordinar el envío.
            </Text>
          ) : null}
          {payment ? (
            <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{`Pago: ${payment}`}</Text>
          ) : null}
          {checkoutUnavailable ? (
            <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
              No pudimos iniciar el pago online. Podés pagar en el local.
            </Text>
          ) : null}
          {onlinePayment ? (
            <View style={styles.paymentState}>
              <Text
                accessibilityRole="alert"
                style={[
                  styles.paymentTitle,
                  {
                    color: onlinePayment.tone === 'failed' ? colors.dangerText : colors.ink,
                    fontFamily: fonts.medium,
                  },
                ]}
              >
                {onlinePayment.title}
              </Text>
              {onlinePayment.hint ? (
                <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{onlinePayment.hint}</Text>
              ) : null}
            </View>
          ) : null}
          <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{message}</Text>
          {trackingUrl ? (
            <View
              style={[
                styles.tracking,
                { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: shapes.feedback },
              ]}
            >
              <Text
                accessibilityRole="header"
                style={[styles.trackingTitle, { color: colors.ink, fontFamily: fonts.subtitle }]}
              >
                Seguí tu pedido
              </Text>
              <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>
                Mirá en qué estado está sin tener que escribirnos.
              </Text>
              <View style={styles.trackingActions}>
                <Button title="Abrir seguimiento" fullWidth onPress={openTracking} />
                <Button title="Copiar enlace" variant="secondary" fullWidth onPress={copyTracking} />
              </View>
              {linkCopied ? (
                <Text accessibilityRole="alert" style={[styles.trackingNote, { color: colors.successText, fontFamily: fonts.medium }]}>
                  Enlace copiado
                </Text>
              ) : null}
              {trackingFailed ? (
                <Text accessibilityRole="alert" style={[styles.error, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                  No pudimos completar la acción. Intentá nuevamente.
                </Text>
              ) : null}
            </View>
          ) : null}
          {failed ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.dangerText, fontFamily: fonts.medium }]}>
              No pudimos abrir WhatsApp. Intentá nuevamente.
            </Text>
          ) : null}
        </ScrollView>
        {labels.length > 0 ? (
          <StickyFooter>
            {labels.map((label, i) => (
              <Button
                key={label}
                title={opened.includes(i) ? `${label} · enviado` : label}
                variant="whatsapp"
                fullWidth
                onPress={() => open(i)}
              />
            ))}
          </StickyFooter>
        ) : null}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  content: { flexGrow: 1, alignItems: 'center', gap: Spacing.md, padding: Layout.screenPadding, paddingTop: Spacing.xxl },
  check: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heading: { fontSize: Typography.subtitle },
  number: { fontSize: Typography.display },
  delivery: { alignItems: 'center', gap: 2 },
  message: { fontSize: Typography.bodyLarge, textAlign: 'center' },
  tracking: {
    width: '100%',
    maxWidth: 440,
    alignItems: 'center',
    gap: Spacing.sm,
    marginTop: Spacing.sm,
    padding: Spacing.lg,
    borderWidth: 1,
  },
  trackingTitle: { fontSize: Typography.subtitle, textAlign: 'center' },
  trackingActions: { width: '100%', gap: Spacing.sm, marginTop: Spacing.xs },
  trackingNote: { fontSize: Typography.body, textAlign: 'center' },
  paymentState: { alignItems: 'center', gap: Spacing.xs },
  paymentTitle: { fontSize: Typography.bodyLarge, textAlign: 'center' },
  error: { fontSize: Typography.body, textAlign: 'center' },
});
