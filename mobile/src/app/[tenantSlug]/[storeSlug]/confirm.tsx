import { Link, Redirect, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DeliveryFields } from '@/components/delivery-fields';
import { StoreHeader } from '@/components/store-header';
import { Button } from '@/components/ui/mostrador/button';
import { FeedbackState } from '@/components/ui/mostrador/feedback-state';
import { Card } from '@/components/ui/mostrador/card';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { TextField } from '@/components/ui/mostrador/text-field';
import { Layout, Radius, Spacing, Typography } from '@/components/ui/mostrador/tokens';
import { webSpaceActivation } from '@/components/ui/mostrador/web-space';
import { useCatalogData } from '@/context/CatalogDataContext';
import { useCatalogTokens } from '@/context/CatalogThemeContext';
import { useCart } from '@/context/CartContext';
import {
  ApiError,
  createOrder,
  DEFAULT_STORE_TIME_ZONE,
  getOfferedPaymentMethods,
  type PaymentMethod,
  type PublicCatalog,
  type PublicOptionGroup,
} from '@/lib/api';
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
import {
  catalogChangeBeforeOrder,
  catalogChangeMessage,
  chooseDeliveryMode,
  closedNowMessage,
  deliveryErrorsFromApi,
  EMPTY_DELIVERY_FORM,
  isStoreOpen,
  resolveDelivery,
  REVALIDATE_ERROR_MESSAGE,
  shippingCents,
  shippingDisplay,
  storeClosedErrorMessage,
  type DeliveryField,
  type DeliveryFieldErrors,
  type DeliveryForm,
  type DeliveryMode,
  type DeliverySnapshot,
} from '@/lib/delivery-rules';
import { formatCents } from '@/lib/format-price';
import { invalidOptionsMessage } from '@/lib/option-rules';
import { saveLastOrder } from '@/lib/last-order';
import { markOwnOrder } from '@/lib/own-orders';
import { loadSourceScreen } from '@/lib/source-screen';
import { buildOrderInput, MAX_NAME, MAX_NOTE } from '@/lib/order-rules';
import { shouldRedirectToCheckout } from '@/lib/checkout-rules';
import { selectPaymentMethod } from '@/lib/payment-choice';
import { paymentMethodLabel } from '@/lib/payment-rules';
import { isTenantSuspended } from '@/lib/tenant-rules';
import { createSubmitLock } from '@/lib/submit-lock';
import { useAvailabilityNow } from '@/lib/use-availability-now';

const FORM_TO_ERROR_FIELD: Record<keyof DeliveryForm, DeliveryField> = {
  tableNumber: 'table_number',
  address: 'delivery_address',
  floor: 'delivery_floor',
  phone: 'delivery_phone',
};

export default function ConfirmScreen() {
  const router = useRouter();
  const { tenantSlug, storeSlug } = useLocalSearchParams<{ tenantSlug: string; storeSlug: string }>();
  const { lines, totalCents, clearCart, storeName, tenantName } = useCart();
  const { catalog, refresh, reload, status } = useCatalogData();
  const { colors, fonts, theme } = useCatalogTokens();
  // Confirmar no se bloquea por cambio de precio: el reloj reevalúa totales, horarios y apertura.
  const hasDynamic = useMemo(
    () => (catalog ? catalogHasDynamicAvailability(catalog) : false),
    [catalog],
  );
  const openingHours = catalog?.store.opening_hours ?? [];
  const now = useAvailabilityNow(hasDynamic || openingHours.length > 0);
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
  const [chosenMode, setChosenMode] = useState<DeliveryMode | null>(null);
  const [deliveryForm, setDeliveryForm] = useState<DeliveryForm>(EMPTY_DELIVERY_FORM);
  const [deliveryErrors, setDeliveryErrors] = useState<DeliveryFieldErrors>({});

  // Modos, costo de envío y horario pueden cambiar con la página abierta: se relee el catálogo al entrar.
  useFocusEffect(
    useCallback(() => {
      void refresh().catch(() => {});
    }, [refresh]),
  );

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

  const offeredModes = catalog?.store.delivery_modes ?? null;
  const modeInfo = offeredModes ? chooseDeliveryMode(offeredModes, chosenMode) : { mode: null, error: null };
  const mode = modeInfo.mode;
  const timeZone = catalog?.store.timezone ?? DEFAULT_STORE_TIME_ZONE;
  const shippingAmount = catalog?.store.shipping_amount ?? null;
  const shippingLine = shippingDisplay(mode, shippingAmount);
  const total = totalCents + shippingCents(mode, shippingAmount);
  const closed = Boolean(catalog) && !isStoreOpen(openingHours, now, timeZone);
  const closedReason = catalog ? closedNowMessage(openingHours, now, timeZone) : null;
  const showsDelivery =
    Boolean(offeredModes) &&
    (offeredModes!.length > 1 || mode === 'en_el_local' || mode === 'envio');

  const selectMode = (next: DeliveryMode) => {
    setChosenMode(next);
    setError(null);
    setDeliveryErrors((prev) => {
      if (!prev.delivery_mode) return prev;
      const copy = { ...prev };
      delete copy.delivery_mode;
      return copy;
    });
  };

  const changeDelivery = (field: keyof DeliveryForm, value: string) => {
    setDeliveryForm((prev) => ({ ...prev, [field]: value }));
    const errorField = FORM_TO_ERROR_FIELD[field];
    if (Object.keys(deliveryErrors).length > 0) setError(null);
    setDeliveryErrors((prev) => {
      if (!prev[errorField]) return prev;
      const copy = { ...prev };
      delete copy[errorField];
      return copy;
    });
  };

  const submit = async () => {
    const choice = selectPaymentMethod(offered ?? [], chosen);
    const delivery = resolveDelivery(offeredModes ?? [], chosenMode, deliveryForm);
    const { input, error: invalid } = buildOrderInput(
      lines,
      name,
      note,
      loadSourceScreen(storeSlug),
      choice.method,
    );
    setReviewCart(false);
    setDeliveryErrors(delivery.fieldErrors);
    const hasFieldErrors = Object.keys(delivery.fieldErrors).length > 0;
    // Con errores por campo el aviso vive junto al campo y el pie muestra el recordatorio genérico.
    const localError = invalid ?? (hasFieldErrors ? null : (delivery.error ?? choice.error));
    setError(localError);
    // Sin catálogo no se conocen modos ni envío; cerrado o sin medio de pago tampoco se confirma.
    if (
      blocked ||
      closed ||
      !catalog ||
      !offeredModes ||
      invalid ||
      delivery.error ||
      !delivery.payload ||
      choice.error ||
      !offered ||
      !lock.acquire()
    ) {
      return;
    }
    setSending(true);
    try {
      let fresh: PublicCatalog;
      try {
        // Relee el catálogo sin caché vieja, dentro del lock, para no crear la orden con un total desactualizado.
        fresh = await refresh();
      } catch {
        setError(REVALIDATE_ERROR_MESSAGE);
        return;
      }
      const checkedAt = new Date();
      const shown: DeliverySnapshot = {
        delivery_modes: offeredModes,
        shipping_amount: shippingAmount,
        opening_hours: openingHours,
        timezone: timeZone,
      };
      const freshSnapshot: DeliverySnapshot = {
        delivery_modes: fresh.store.delivery_modes,
        shipping_amount: fresh.store.shipping_amount,
        opening_hours: fresh.store.opening_hours,
        timezone: fresh.store.timezone,
      };
      const change = catalogChangeBeforeOrder({
        mode: delivery.mode!,
        shown,
        fresh: freshSnapshot,
        now: checkedAt,
      });
      if (change) {
        setError(catalogChangeMessage(change, freshSnapshot, checkedAt));
        if (change === 'mode_not_offered') setDeliveryErrors({});
        return;
      }
      const order = await createOrder(storeSlug, { ...input, ...delivery.payload });
      markOwnOrder(order.order_id);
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
      } else if (e instanceof ApiError && e.code === 'INVALID_DELIVERY') {
        const fields = deliveryErrorsFromApi(e);
        setDeliveryErrors(fields);
        setError(Object.keys(fields).length > 0 ? null : 'Revisá los datos de entrega.');
      } else if (e instanceof ApiError && e.code === 'DELIVERY_MODE_NOT_OFFERED') {
        setError('El local ya no ofrece ese modo de entrega. Elegí otro.');
        void refresh().catch(() => {});
      } else if (e instanceof ApiError && e.code === 'STORE_CLOSED') {
        const opensAt = typeof e.detailsObject.opens_at === 'string' ? e.detailsObject.opens_at : null;
        setError(storeClosedErrorMessage(opensAt, now, timeZone));
        void refresh().catch(() => {});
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
    } finally {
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
              <Text style={[styles.breakdownLabel, { color: colors.muted, fontFamily: fonts.body }]}>Productos</Text>
              <Text style={[styles.breakdownAmount, { color: colors.ink, fontFamily: fonts.medium }]}>
                {formatCents(totalCents)}
              </Text>
            </View>
            {shippingLine ? (
              <View style={styles.row}>
                <Text style={[styles.breakdownLabel, { color: colors.muted, fontFamily: fonts.body }]}>
                  {shippingLine.label}
                </Text>
                {shippingLine.amount ? (
                  <Text style={[styles.breakdownAmount, { color: colors.ink, fontFamily: fonts.medium }]}>
                    {shippingLine.amount}
                  </Text>
                ) : null}
              </View>
            ) : null}
            <View style={[styles.row, styles.totalRow, { borderTopColor: colors.border }]}>
              <Text style={[styles.totalLabel, { color: colors.ink, fontFamily: fonts.title }]}>Total</Text>
              <Text style={[styles.total, { color: colors.cta, fontFamily: fonts.title }]}>{formatCents(total)}</Text>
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

          {showsDelivery && offeredModes ? (
            <Card>
              <DeliveryFields
                offered={offeredModes}
                mode={mode}
                onSelectMode={selectMode}
                form={deliveryForm}
                onChange={changeDelivery}
                errors={deliveryErrors}
                disabled={sending}
              />
            </Card>
          ) : null}

          {!catalog && status === 'error' ? (
            <View style={[styles.error, { backgroundColor: colors.dangerSoft }]}>
              <Text accessibilityRole="alert" style={[styles.errorText, { color: colors.dangerText, fontFamily: fonts.medium }]}>
                No pudimos cargar el catálogo. Revisá la conexión e intentá nuevamente.
              </Text>
              <Pressable accessibilityRole="button" onPress={reload}>
                <Text style={[styles.link, { color: colors.dangerText, fontFamily: fonts.bold }]}>Reintentar</Text>
              </Pressable>
            </View>
          ) : !catalog ? (
            <Text style={[styles.hint, { color: colors.muted, fontFamily: fonts.body }]}>
              Cargando formas de entrega…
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
                      aria-checked={selected}
                      accessibilityLabel={paymentMethodLabel(method) ?? method}
                      onPress={() => setChosen(method)}
                      {...webSpaceActivation(() => setChosen(method))}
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
          {closedReason ? (
            <Text accessibilityRole="alert" style={[styles.footerNotice, { color: colors.dangerText, fontFamily: fonts.medium }]}>
              {closedReason}
            </Text>
          ) : null}
          {Object.keys(deliveryErrors).length > 0 ? (
            <Text accessibilityRole="alert" style={[styles.footerNotice, { color: colors.dangerText, fontFamily: fonts.medium }]}>
              Revisá los datos marcados.
            </Text>
          ) : null}
          <Button
            title="Confirmar pedido"
            fullWidth
            loading={sending}
            disabled={!offered || blocked || !catalog || closed}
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
  breakdownLabel: { flex: 1, fontSize: Typography.body },
  breakdownAmount: { fontSize: Typography.body },
  totalRow: {
    marginTop: Spacing.md,
    paddingTop: Spacing.lg,
    borderTopWidth: 1,
  },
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
  footerNotice: { fontSize: Typography.body },
});
