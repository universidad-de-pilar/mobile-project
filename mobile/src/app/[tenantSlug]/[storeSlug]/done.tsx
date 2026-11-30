import { Ionicons } from '@expo/vector-icons';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Layout, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { formatPrice } from '@/lib/format-price';
import { loadLastOrder } from '@/lib/last-order';
import { whatsappCopy } from '@/lib/order-rules';
import { paymentMethodLabel } from '@/lib/payment-rules';

export default function DoneScreen() {
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { colors, fonts, theme } = useCatalogTokens();
  const [order] = useState(() => loadLastOrder(storeSlug));
  const [opened, setOpened] = useState<number[]>([]);
  const [failed, setFailed] = useState(false);

  if (!order) return <Redirect href={`/${tenantSlug}/${storeSlug}`} />;
  const { message, labels } = whatsappCopy(order.whatsapp_parts);
  // Órdenes guardadas antes de esta entrega no traen el pago.
  const payment = paymentMethodLabel(order.payment?.method ?? null);

  // Called straight from the press handler so web popup blockers allow it.
  const open = (index: number) => {
    setFailed(false);
    Linking.openURL(order.whatsapp_parts[index].url).then(
      () => setOpened((cur) => [...new Set([...cur, index])]),
      () => setFailed(true),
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
          <Text style={[styles.heading, { color: colors.ink, fontFamily: fonts.subtitle }]}>
            Total {formatPrice(order.total)}
          </Text>
          {payment ? (
            <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{`Pago: ${payment}`}</Text>
          ) : null}
          <Text style={[styles.message, { color: colors.muted, fontFamily: fonts.body }]}>{message}</Text>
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
  message: { fontSize: Typography.bodyLarge, textAlign: 'center' },
  error: { fontSize: Typography.body, textAlign: 'center' },
});
