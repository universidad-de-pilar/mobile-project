import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { Card } from '@/components/ui/mostrador/card';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Stepper } from '@/components/ui/mostrador/stepper';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogData } from '@/context/CatalogDataContext';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { useCart } from '@/context/CartContext';
import type { PublicOptionGroup } from '@/lib/api';
import { cartAvailability } from '@/lib/cart-availability';
import { catalogHasDynamicAvailability } from '@/lib/catalog-availability';
import { MAX_QUANTITY, catalogCombos, catalogOptionGroups, lineConfigurationLabel, lineKey } from '@/lib/cart-rules';
import { formatCents } from '@/lib/format-price';
import { useAvailabilityNow } from '@/lib/use-availability-now';

export default function CartScreen() {
  const router = useRouter();
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { lines, totalCents, setQuantity, storeName, tenantName } = useCart();
  const { catalog } = useCatalogData();
  const { colors, fonts, theme } = useCatalogTokens();
  const hasDynamic = useMemo(
    () => (catalog ? catalogHasDynamicAvailability(catalog) : false),
    [catalog],
  );
  const now = useAvailabilityNow(hasDynamic);
  const availability = useMemo(() => cartAvailability(catalog, lines, now), [catalog, lines, now]);
  const groups = useMemo<Map<string, PublicOptionGroup[]>>(
    () => (catalog ? catalogOptionGroups(catalog) : new Map()),
    [catalog],
  );
  const combos = useMemo(() => (catalog ? catalogCombos(catalog) : new Map()), [catalog]);
  const blocked = availability.blocked.size > 0 || availability.linesLimit !== null;
  const offersShipping = Boolean(catalog?.store.delivery_modes.includes('envio'));
  const toCatalog = () => router.replace(`/${tenantSlug}/${storeSlug}`);

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <StoreHeader
          title="Tu pedido"
          tenant={tenantName ?? undefined}
          store={storeName ?? storeSlug}
          logo={theme.images.logo}
        />

        {lines.length === 0 ? (
          <View style={styles.empty}>
            <FeedbackState
              type="empty"
              title="Tu pedido está vacío"
              message="Agregá productos desde el catálogo para continuar."
              actionLabel="Volver al catálogo"
              onAction={toCatalog}
            />
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={styles.list}>
              {lines.map((l) => {
                const key = lineKey(l);
                const state = availability.statuses[key];
                const invalid = availability.invalid[key];
                const outOfSchedule = Boolean(state?.disabled);
                // La configuración bajo el nombre distingue dos líneas del mismo producto (F5/F6).
                const config = lineConfigurationLabel(l, groups, combos) || null;
                return (
                  <Card key={key}>
                    <View style={styles.row}>
                      <View style={styles.nameBlock}>
                        <Text
                          accessibilityLabel={config ? `${l.name}, ${config}` : l.name}
                          style={[styles.name, { color: colors.ink, fontFamily: fonts.subtitle }]}
                        >
                          {l.name}
                        </Text>
                        {config ? (
                          <Text style={[styles.config, { color: colors.muted, fontFamily: fonts.body }]}>{config}</Text>
                        ) : null}
                      </View>
                      <Text style={[styles.price, { color: colors.ink, fontFamily: fonts.bold }]}>
                        {formatCents(l.priceCents * l.quantity)}
                      </Text>
                    </View>
                    {invalid ? (
                      <Text
                        accessibilityRole="alert"
                        style={[styles.warning, { color: colors.dangerText, fontFamily: fonts.medium }]}
                      >
                        {invalid}
                      </Text>
                    ) : outOfSchedule ? (
                      <Text
                        style={[styles.warning, { color: colors.dangerText, fontFamily: fonts.medium }]}
                      >
                        Fuera de horario{state.label ? ` · ${state.label}` : ''}
                      </Text>
                    ) : null}
                    <View style={styles.row}>
                      <Text style={[styles.label, { color: colors.muted, fontFamily: fonts.medium }]}>
                        Cantidad (1 a {MAX_QUANTITY})
                      </Text>
                      <Stepper
                        value={l.quantity}
                        max={MAX_QUANTITY}
                        removeLabel={config ? `Quitar ${l.name}, ${config}` : `Quitar ${l.name}`}
                        itemLabel={config ? `${l.name}, ${config}` : l.name}
                        onChange={(q) => setQuantity(key, q)}
                      />
                    </View>
                  </Card>
                );
              })}
              <View style={styles.row}>
                <Text style={[styles.label, { color: colors.muted, fontFamily: fonts.medium }]}>Subtotal</Text>
                <Text style={[styles.price, { color: colors.ink, fontFamily: fonts.bold }]}>
                  {formatCents(totalCents)}
                </Text>
              </View>
              <View style={[styles.row, styles.totalRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.totalLabel, { color: colors.ink, fontFamily: fonts.title }]}>
                  {offersShipping ? 'Total de productos' : 'Total'}
                </Text>
                <Text style={[styles.total, { color: colors.cta, fontFamily: fonts.title }]}>{formatCents(totalCents)}</Text>
              </View>
              {offersShipping ? (
                <Text style={[styles.label, { color: colors.muted, fontFamily: fonts.body }]}>
                  El envío se agrega al confirmar el pedido.
                </Text>
              ) : null}
              {blocked ? (
                <Text
                  accessibilityRole="alert"
                  style={[styles.notice, { backgroundColor: colors.dangerSoft, color: colors.dangerText, fontFamily: fonts.medium }]}
                >
                  {availability.linesLimit ?? 'Quitá las líneas marcadas para continuar.'}
                </Text>
              ) : null}
            </ScrollView>

            <StickyFooter>
              <Button
                title="Continuar"
                fullWidth
                disabled={blocked}
                onPress={() => router.push(`/${tenantSlug}/${storeSlug}/confirm`)}
              />
              <Button title="Seguir pidiendo" variant="secondary" fullWidth onPress={toCatalog} />
            </StickyFooter>
          </>
        )}
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  empty: { flex: 1, paddingHorizontal: Layout.screenPadding },
  list: { gap: Spacing.md, padding: Layout.screenPadding },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  nameBlock: { flex: 1, gap: 2, minWidth: 0 },
  name: { fontSize: Typography.regular },
  config: { fontSize: Typography.caption },
  price: { fontSize: Typography.regular },
  label: { fontSize: Typography.caption },
  warning: { fontSize: Typography.caption },
  notice: {
    marginTop: Spacing.md,
    padding: Spacing.md,
    borderRadius: Radius.md,
    fontSize: Typography.body,
  },
  totalRow: {
    marginTop: Spacing.md,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
  },
  totalLabel: { fontSize: Typography.title },
  total: { fontSize: Typography.title },
});
