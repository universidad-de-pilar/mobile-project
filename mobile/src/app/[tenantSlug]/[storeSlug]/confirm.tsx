import { Link, Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Card } from '@/components/ui/mostrador/card';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { useCatalogData } from '@/context/CatalogDataContext';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { useCart } from '@/context/CartContext';
import { ApiError, createOrder, getOfferedPaymentMethods, type PaymentMethod, type PublicOptionGroup } from '@/lib/api';
import { cartAvailability, unavailableOrderMessage } from '@/lib/cart-availability';
import { catalogHasDynamicAvailability } from '@/lib/catalog-availability';
import {
  catalogCombos,
  catalogOptionGroups,
  comboChildNames,
  lineConfigurationLabel,
  lineKey,
  optionNamesById,
} from '@/lib/cart-rules';
import { comboErrorMessage } from '@/lib/combo-rules';
import { formatCents } from '@/lib/format-price';
import { invalidOptionsMessage } from '@/lib/option-rules';
import { saveLastOrder } from '@/lib/last-order';
import { loadSourceScreen } from '@/lib/source-screen';
import { buildOrderInput, MAX_NAME, MAX_NOTE } from '@/lib/order-rules';
import { shouldRedirectToCheckout } from '@/lib/checkout-rules';
import { selectPaymentMethod } from '@/lib/payment-choice';
import { paymentMethodLabel } from '@/lib/payment-rules';
import { isTenantSuspended } from '@/lib/tenant-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { useAvailabilityNow } from '@/lib/use-availability-now';

export default function ConfirmScreen() {
  const router = useRouter();
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { lines, totalCents, clearCart, storeName, tenantName } = useCart();
  const { catalog } = useCatalogData();
  const { colors, fonts, theme } = useCatalogTokens();
  // Confirmar no se bloquea por cambio de precio: el reloj reevalúa totales y horarios.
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
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewCart, setReviewCart] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [lock] = useState(createSubmitLock);
  const [offered, setOffered] = useState<PaymentMethod[] | null>(null);
  const [chosen, setChosen] = useState<PaymentMethod | null>(null);
  const [methodsError, setMethodsError] = useState<string | null>(null);
  const [methodsAttempt, setMethodsAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getOfferedPaymentMethods()
      .then((methods) => {
        if (active) setOffered(methods);
      })
      .catch(() => {
        if (active) setMethodsError('No pudimos cargar los medios de pago. Revisá la conexión e intentá nuevamente.');
      });
    return () => {
      active = false;
    };
  }, [methodsAttempt]);

  if (lines.length === 0 && !sent) return <Redirect href={`/${tenantSlug}/${storeSlug}/cart`} />;

  const submit = async () => {
    const choice = selectPaymentMethod(offered ?? [], chosen);
    const { input, error: invalid } = buildOrderInput(
      lines,
      name,
      note,
      loadSourceScreen(storeSlug),
      choice.method,
    );
    setReviewCart(false);
    setError(invalid ?? choice.error);
    // Sin la lista de medios no se puede resolver el pago: se espera a que cargue o se reintenta.
    if (blocked || invalid || choice.error || !offered || !lock.acquire()) return;
    setSending(true);
    try {
      const order = await createOrder(storeSlug, input);
      saveLastOrder(storeSlug, order);
      // Checkout online: solo web, misma pestaña; el retorno de MP cae en done y sessionStorage sobrevive (E3-5).
      if (Platform.OS === 'web' && shouldRedirectToCheckout(order)) {
        setSent(true);
        clearCart();
        window.location.href = order.checkout_url;
        return;
      }
      setSent(true);
      router.replace(`/${tenantSlug}/${storeSlug}/done`);
      clearCart();
    } catch (e) {
      if (isTenantSuspended(e)) {
        setSuspended(true);
      } else if (e instanceof ApiError && e.code === 'INVALID_OPTIONS') {
        // Una razón de slot o hijo del combo nombra el componente (F6).
        setError(
          comboErrorMessage(e, comboChildNames(catalog)) ??
            invalidOptionsMessage(e) ??
            'Revisá las opciones elegidas en el pedido.',
        );
        setReviewCart(true);
      } else if (e instanceof ApiError && e.code === 'PRODUCTS_UNAVAILABLE') {
        // La opción desactivada llega por `option_id`: se nombra cuando el catálogo la conoce.
        const names = optionNamesById(catalog);
        const optionNames = e.details.flatMap((detail) => {
          if (detail.reason !== 'option_unavailable' || !detail.option_id) return [];
          const name = names.get(detail.option_id);
          return name ? [name] : [];
        });
        // Un combo bloqueado llega con `child_unavailable` y el hijo que lo bloquea (F6).
        const comboChildren = e.details.flatMap((detail) =>
          detail.reason === 'child_unavailable'
            ? [{ combo: detail.name ?? null, child: detail.child_name ?? null }]
            : [],
        );
        setError(unavailableOrderMessage(e.unavailableNames, e.unavailableReasons, optionNames, comboChildren));
        setReviewCart(true);
      } else if (e instanceof ApiError && e.status !== 0) {
        setError(e.message);
      } else {
        setError('No pudimos enviar el pedido. Revisá la conexión e intentá nuevamente.');
      }
      setSending(false);
      lock.release();
    }
  };

  if (suspended) {
    return (
      <View style={[styles.screen, { backgroundColor: colors.bg }]}>
        <SafeAreaView edges={['top']} style={styles.safe}>
          <StoreHeader
            title="Mantenimiento"
            tenant={tenantName ?? undefined}
            store={storeName ?? storeSlug}
            logo={theme.images.logo}
          />
          <View style={styles.content}>
            <FeedbackState
              type="error"
              title="Estamos en mantenimiento"
              message="Este local no está disponible por el momento. Volvé a intentar más tarde."
            />
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.bg }]}>
      <SafeAreaView edges={['top']} style={styles.safe}>
        <StoreHeader
          title="Confirmá tu pedido"
          tenant={tenantName ?? undefined}
          store={storeName ?? storeSlug}
          logo={theme.images.logo}
        />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextField
            label="Tu nombre"
            value={name}
            onChangeText={setName}
            maxLength={MAX_NAME + 1}
            editable={!sending}
          />
          <TextField
            label="Nota para el local (opcional)"
            value={note}
            onChangeText={setNote}
            maxLength={MAX_NOTE + 1}
            multiline
            inputStyle={styles.note}
            editable={!sending}
          />

          <Card style={styles.summary}>
            {lines.map((l) => {
              const key = lineKey(l);
              const state = availability.statuses[key];
              const invalid = availability.invalid[key];
              const config = lineConfigurationLabel(l, groups, combos) || null;
              return (
                <View key={key} style={styles.lineGroup}>
                  <View style={styles.row}>
                    <Text style={[styles.item, { color: colors.muted, fontFamily: fonts.body }]}>
                      {l.quantity} × {l.name}
                    </Text>
                    <Text style={[styles.linePrice, { color: colors.ink, fontFamily: fonts.medium }]}>
                      {formatCents(l.priceCents * l.quantity)}
                    </Text>
                  </View>
                  {config ? (
                    <Text style={[styles.lineConfig, { color: colors.muted, fontFamily: fonts.body }]}>{config}</Text>
                  ) : null}
                  {invalid ? (
                    <Text style={[styles.lineWarning, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                      {invalid}
                    </Text>
                  ) : state?.disabled ? (
                    <Text style={[styles.lineWarning, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                      Fuera de horario{state.label ? ` · ${state.label}` : ''}
                    </Text>
                  ) : null}
                </View>
              );
            })}
            <View style={styles.row}>
              <Text style={[styles.totalLabel, { color: colors.ink, fontFamily: fonts.title }]}>Total</Text>
              <Text style={[styles.total, { color: colors.cta, fontFamily: fonts.title }]}>{formatCents(totalCents)}</Text>
            </View>
          </Card>
          <Text style={[styles.hint, { color: colors.muted, fontFamily: fonts.body }]}>
            El precio final lo calcula el local al registrar la orden.
          </Text>

          {blocked ? (
            <Text
              accessibilityRole="alert"
              style={[styles.notice, { backgroundColor: colors.dangerSoft, color: colors.dangerText, fontFamily: fonts.medium }]}
            >
              {availability.linesLimit ?? 'Quitá o corregí las líneas marcadas para confirmar el pedido.'}
            </Text>
          ) : null}

          {offered && offered.length > 1 ? (
            <Card style={styles.paymentCard}>
              <Text style={[styles.paymentTitle, { color: colors.ink, fontFamily: fonts.medium }]}>¿Cómo pagás?</Text>
              <View accessibilityRole="radiogroup" style={styles.paymentOptions}>
                {offered.map((method) => {
                  const selected = chosen === method;
                  return (
                    <Pressable
                      key={method}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      accessibilityLabel={paymentMethodLabel(method) ?? method}
                      onPress={() => setChosen(method)}
                      style={({ pressed }) => [
                        styles.option,
                        { borderColor: selected ? colors.accent : colors.border, backgroundColor: colors.surface },
                        pressed && styles.optionPressed,
                      ]}
                    >
                      <View style={[styles.radio, { borderColor: selected ? colors.accent : colors.border }]}>
                        {selected ? <View style={[styles.radioDot, { backgroundColor: colors.accent }]} /> : null}
                      </View>
                      <Text style={[styles.optionText, { color: colors.ink, fontFamily: fonts.body }]}>
                        {paymentMethodLabel(method) ?? method}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {!offered && !methodsError ? (
            <Text style={[styles.hint, { color: colors.muted, fontFamily: fonts.body }]}>
              Cargando medios de pago…
            </Text>
          ) : null}

          {methodsError ? (
            <View style={[styles.error, { backgroundColor: colors.dangerSoft }]}>
              <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                {methodsError}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setOffered(null);
                  setMethodsError(null);
                  setMethodsAttempt((attempt) => attempt + 1);
                }}
              >
                <Text style={[styles.link, { color: colors.dangerText, fontFamily: fonts.bold }]}>Reintentar</Text>
              </Pressable>
            </View>
          ) : null}

          {error ? (
            <View style={[styles.error, { backgroundColor: colors.dangerSoft }]}>
              <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                {error}
              </Text>
              {reviewCart ? (
                <Link
                  href={`/${tenantSlug}/${storeSlug}/cart`}
                  style={[styles.link, { color: colors.dangerText, fontFamily: fonts.bold }]}
                >
                  Volver al pedido
                </Link>
              ) : null}
            </View>
          ) : null}
        </ScrollView>

        <StickyFooter>
          <Button
            title="Confirmar pedido"
            fullWidth
            loading={sending}
            disabled={!offered || blocked}
            onPress={submit}
          />
        </StickyFooter>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  safe: { flex: 1 },
  content: { gap: Spacing.md, padding: Layout.screenPadding },
  note: { minHeight: 96, textAlignVertical: 'top' },
  summary: { marginTop: Spacing.xl - Spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.md },
  lineGroup: { gap: 2 },
  lineConfig: { fontSize: Typography.caption, paddingLeft: Spacing.md },
  lineWarning: { fontSize: Typography.caption },
  notice: { padding: Spacing.md, borderRadius: Radius.md, fontSize: Typography.body },
  item: { flex: 1, fontSize: Typography.bodyLarge },
  linePrice: { fontSize: Typography.bodyLarge },
  totalLabel: { fontSize: Typography.large },
  total: { fontSize: Typography.large },
  hint: { fontSize: Typography.caption },
  paymentCard: { gap: Spacing.sm },
  paymentTitle: { fontSize: Typography.bodyLarge },
  paymentOptions: { gap: Spacing.sm },
  option: {
    minHeight: Layout.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    borderWidth: 1,
    borderRadius: Radius.md,
  },
  optionPressed: { opacity: 0.85 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  radioDot: { width: 10, height: 10, borderRadius: 5 },
  optionText: { fontSize: Typography.bodyLarge },
  error: { gap: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md },
  errorText: { fontSize: Typography.body },
  link: { fontSize: Typography.body, textDecorationLine: 'underline' },
});
