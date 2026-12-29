import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { AdminState } from '@/components/admin/admin-state';
import { ComboPickerSheet } from '@/components/admin/combo-picker-sheet';
import { NewOrderCatalog } from '@/components/admin/new-order-catalog';
import { NewOrderSheet } from '@/components/admin/new-order-sheet';
import { NewOrderSummary } from '@/components/admin/new-order-summary';
import { OptionPickerSheet } from '@/components/admin/option-picker-sheet';
import { Button } from '@/components/ui/mostrador/button';
import { StickyFooter } from '@/components/ui/mostrador/sticky-footer';
import { TopBar } from '@/components/ui/mostrador/top-bar';
import { Colors, Fonts, Layout, Typography, Spacing } from '@/components/ui/mostrador/tokens';
import { useWide } from '@/components/ui/mostrador/use-wide';
import { useSession } from '@/context/SessionContext';
import { ApiError } from '@/lib/api';
import {
  confirmCashPayment,
  createOrder,
  getProduct,
  getStore,
  listCategories,
  listProducts,
  type Category,
  type CreatedOrder,
  type Product,
  type Store,
} from '@/lib/admin-api';
import { buildOrderableCatalog, createOrderErrorMessage, createPriceCheck, orderBarLabel } from '@/lib/admin-order-rules';
import { markOwnOrder } from '@/lib/own-orders';
import { paymentErrorMessage } from '@/lib/payment-rules';
import { quantityByProduct, toOrderItems, totalCents, type CartLine } from '@/lib/cart-rules';
import { comboChildrenLabel, type ComboChildSelection } from '@/lib/combo-rules';
import {
  catalogChangeBeforeOrder,
  catalogChangeMessage,
  chooseDeliveryMode,
  deliveryErrorsFromApi,
  EMPTY_DELIVERY_FORM,
  offeredDeliveryModes,
  resolveDelivery,
  REVALIDATE_ERROR_MESSAGE,
  shippingCents,
  type DeliveryField,
  type DeliveryFieldErrors,
  type DeliveryForm,
  type DeliveryMode,
  type DeliverySnapshot,
} from '@/lib/delivery-rules';
import { formatPrice } from '@/lib/format-price';
import { selectionLabel, type OptionSelection } from '@/lib/option-rules';
import { initialNewOrder, newOrderReducer } from '@/lib/new-order-reducer';
import { createSubmitLock } from '@/lib/submit-lock';
import { adminHref } from '@/lib/tenant';
import { DEFAULT_TIME_ZONE } from '@/lib/timezones';

type OrderData = {
  categories: Category[];
  products: Product[];
  /** Hijos de combos que no están en el menú del local: solo para sus grupos y nombres. */
  childProducts: Product[];
  /** Configuración del local para modos de entrega y envío; null si no se pudo leer. */
  store: Store | null;
  timeZone: string;
  now: Date;
};

type Loaded = { key: string; data?: OrderData };

const FORM_TO_ERROR_FIELD: Record<keyof DeliveryForm, DeliveryField> = {
  tableNumber: 'table_number',
  address: 'delivery_address',
  floor: 'delivery_floor',
  phone: 'delivery_phone',
};

const PANEL_WIDTH = 340;
// Entre 900 y 1000 px de ventana el área útil es chica (menú lateral): panel más angosto.
const PANEL_NARROW = 300;

/** Alta de una orden desde el backoffice: catálogo virtualizado, resumen de la orden y pantalla con el número de pedido. */
export function NewOrderForm() {
  const router = useRouter();
  const wide = useWide();
  const { width: windowWidth } = useWindowDimensions();
  const { store, me } = useSession();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [{ lines, error }, dispatch] = useReducer(newOrderReducer, initialNewOrder);
  const [customerName, setCustomerName] = useState('');
  const [note, setNote] = useState('');
  const [chosenMode, setChosenMode] = useState<DeliveryMode | null>(null);
  const [deliveryForm, setDeliveryForm] = useState<DeliveryForm>(EMPTY_DELIVERY_FORM);
  const [deliveryErrors, setDeliveryErrors] = useState<DeliveryFieldErrors>({});
  const [sending, setSending] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Producto con grupos elegido en el catálogo: abre la hoja de opciones.
  const [configuring, setConfiguring] = useState<Product | null>(null);
  const [created, setCreated] = useState<CreatedOrder | null>(null);
  // Cobro del alta: la orden nace pendiente y se puede confirmar en efectivo desde acá.
  const [cashConfirmed, setCashConfirmed] = useState(false);
  const [cashBusy, setCashBusy] = useState(false);
  const [cashError, setCashError] = useState<string | null>(null);
  const lock = useRef(createSubmitLock()).current;
  const previousStoreId = useRef<string | null>(null);
  const key = `${store?.store_id}:${attempt}`;

  useEffect(() => {
    if (!store) return;
    // Cambiar de local invalida el carrito: el catálogo y los precios son del local.
    if (previousStoreId.current !== null && previousStoreId.current !== store.store_id) {
      dispatch({ type: 'reset' });
    }
    previousStoreId.current = store.store_id;
    let active = true;
    Promise.all([listCategories(store.store_id), listProducts(store.store_id), getStore(store.store_id).catch(() => null)])
      .then(async ([categories, products, row]) => {
        // Los hijos de un combo pueden no estar en el menú del local: se traen aparte para
        // ofrecer sus modificadores y calcular el precio congelado (F6-N7).
        const known = new Set(products.map((product) => product.product_id));
        const childIds = [
          ...new Set(
            products.flatMap((product) => product.combo?.slots.flatMap((slot) => slot.items.map((item) => item.product_id)) ?? []),
          ),
        ].filter((id) => !known.has(id));
        const fetched = (await Promise.all(childIds.map((id) => getProduct(id).catch(() => null)))).filter(
          (product): product is Product => product !== null,
        );
        if (!active) return;
        setLoaded({
          key,
          data: {
            categories,
            products,
            childProducts: fetched,
            store: row,
            timeZone: row?.timezone ?? DEFAULT_TIME_ZONE,
            now: new Date(),
          },
        });
      })
      .catch(() => active && setLoaded({ key }));
    return () => {
      active = false;
    };
  }, [store, key]);

  const goToOrders = () => router.replace(adminHref('/ordenes'));
  const ready = loaded?.key === key;
  const data = ready ? loaded.data : undefined;
  const catalog = useMemo(
    () =>
      data
        ? buildOrderableCatalog(data.products, data.categories, { timeZone: data.timeZone, now: data.now })
        : [],
    [data],
  );
  const quantities = useMemo(() => quantityByProduct(lines), [lines]);
  // Precio vigente con la zona y el reloj del local que ya usa la disponibilidad (el servidor recalcula igual).
  const priceOf = useMemo<(product: Product) => string>(
    () => (data ? createPriceCheck({ timeZone: data.timeZone, now: data.now }) : () => ''),
    [data],
  );
  const itemCount = lines.reduce((sum, l) => sum + l.quantity, 0);
  const offeredModes = data ? offeredDeliveryModes(data.store ?? {}) : ['en_el_local' as DeliveryMode];
  const modeInfo = chooseDeliveryMode(offeredModes, chosenMode);
  const mode = modeInfo.mode;
  const shippingAmount = data?.store?.shipping_amount ?? null;
  const totalWithShipping = totalCents(lines) + shippingCents(mode, shippingAmount);
  // Grupos por producto (menú + hijos de combos) para la etiqueta y las hojas de configuración.
  const productsById = useMemo(
    () => new Map([...(data?.products ?? []), ...(data?.childProducts ?? [])].map((product) => [product.product_id, product])),
    [data],
  );
  const groupsOf = useCallback(
    (productId: string) => productsById.get(productId)?.option_groups ?? [],
    [productsById],
  );
  // Nombres de los hijos para los mensajes de 400/409 de combos (child_product_id -> nombre).
  const childNames = useMemo(
    () => new Map([...productsById].map(([productId, product]) => [productId, product.name])),
    [productsById],
  );

  const setQuantity = useCallback(
    (product: Product, quantity: number) =>
      dispatch({ type: 'setQuantity', product, price: priceOf(product), quantity }),
    [priceOf],
  );
  const changeQuantity = useCallback(
    (key: string, quantity: number) => dispatch({ type: 'changeQuantity', key, quantity }),
    [],
  );
  const remove = useCallback((key: string) => dispatch({ type: 'remove', key }), []);
  const configure = useCallback((product: Product) => setConfiguring(product), []);
  // La línea congela el unitario con todos los recargos; el servidor recalcula igual (RNF-001).
  const addConfigured = useCallback(
    (product: Product, price: string, quantity: number, options: OptionSelection[], children: ComboChildSelection[] = []) => {
      dispatch({ type: 'addConfigured', product, price, quantity, options, children });
      setConfiguring(null);
    },
    [],
  );
  const lineLabel = useCallback(
    (line: CartLine) => {
      const product = productsById.get(line.productId);
      const combo = product?.combo ? comboChildrenLabel(product.combo, line.children, groupsOf) : '';
      const own = selectionLabel(product?.option_groups ?? [], line.options);
      return [combo, own].filter(Boolean).join(' · ');
    },
    [productsById, groupsOf],
  );

  // Tras un 409 se relee el catálogo, se quitan los productos que ya no se pueden pedir y
  // las configuraciones con una opción desactivada o un grupo desasignado (F5).
  async function dropUnavailable() {
    if (!store) return;
    try {
      const [categories, products, row] = await Promise.all([
        listCategories(store.store_id),
        listProducts(store.store_id),
        getStore(store.store_id).catch(() => null),
      ]);
      const now = new Date();
      const timeZone = row?.timezone ?? DEFAULT_TIME_ZONE;
      setLoaded({
        key,
        data: { categories, products, childProducts: data?.childProducts ?? [], store: row, timeZone, now },
      });
      dispatch({ type: 'keepOrderable', products, availability: { categories, timeZone, now } });
      dispatch({ type: 'keepValid', products });
    } catch {
      // Sin red no se puede depurar el carrito: el mensaje de error ya quedó a la vista.
    }
  }

  async function confirm() {
    if (!store || lines.length === 0) return;
    const delivery = resolveDelivery(offeredModes, chosenMode, deliveryForm);
    setDeliveryErrors(delivery.fieldErrors);
    if (delivery.error || !delivery.payload) {
      dispatch({ type: 'setError', error: delivery.error });
      return;
    }
    if (!lock.acquire()) return;
    setSending(true);
    dispatch({ type: 'setError', error: null });
    try {
      let freshStore: Store;
      try {
        // El alta del personal también relee el local dentro del lock para no cobrar un envío viejo.
        freshStore = await getStore(store.store_id);
      } catch {
        dispatch({ type: 'setError', error: REVALIDATE_ERROR_MESSAGE });
        return;
      }
      const shown: DeliverySnapshot = {
        delivery_modes: offeredModes,
        shipping_amount: shippingAmount,
        opening_hours: data?.store?.opening_hours ?? [],
        timezone: data?.store?.timezone ?? data?.timeZone ?? DEFAULT_TIME_ZONE,
      };
      const fresh: DeliverySnapshot = {
        delivery_modes: offeredDeliveryModes(freshStore),
        shipping_amount: freshStore.shipping_amount,
        opening_hours: freshStore.opening_hours,
        timezone: freshStore.timezone,
      };
      const checkedAt = new Date();
      const change = catalogChangeBeforeOrder({
        mode: delivery.mode!,
        shown,
        fresh,
        now: checkedAt,
        enforceOpeningHours: false,
      });
      setLoaded((current) =>
        current?.data
          ? { ...current, data: { ...current.data, store: freshStore, timeZone: freshStore.timezone } }
          : current,
      );
      if (change) {
        dispatch({ type: 'setError', error: catalogChangeMessage(change, fresh, checkedAt) });
        if (change === 'mode_not_offered') setDeliveryErrors({});
        return;
      }
      const name = customerName.trim();
      const text = note.trim();
      const created = await createOrder(store.store_id, {
        items: toOrderItems(lines),
        ...(name ? { customer_name: name } : {}),
        ...(text ? { note: text } : {}),
        ...delivery.payload,
      });
      markOwnOrder(created.order_id);
      setCreated(created);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'INVALID_DELIVERY') {
        const fields = deliveryErrorsFromApi(e);
        setDeliveryErrors(fields);
        dispatch({
          type: 'setError',
          error: (Object.values(fields)[0] as string | undefined) ?? 'Revisá los datos de entrega.',
        });
      } else {
        dispatch({ type: 'setError', error: createOrderErrorMessage(e, childNames) });
        if ((e as { code?: string }).code === 'PRODUCTS_UNAVAILABLE') await dropUnavailable();
      }
    } finally {
      lock.release();
      setSending(false);
    }
  }

  function reset() {
    setCreated(null);
    setSheetOpen(false);
    setConfiguring(null);
    setCashConfirmed(false);
    setCashError(null);
    dispatch({ type: 'reset' });
    setCustomerName('');
    setNote('');
    setChosenMode(null);
    setDeliveryForm(EMPTY_DELIVERY_FORM);
    setDeliveryErrors({});
  }

  const selectMode = (next: DeliveryMode) => {
    setChosenMode(next);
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
    setDeliveryErrors((prev) => {
      if (!prev[errorField]) return prev;
      const copy = { ...prev };
      delete copy[errorField];
      return copy;
    });
  };

  // Solo efectivo en esta entrega: "Cobrar después" deja el pago pendiente en el listado.
  async function payCash() {
    if (!created || !lock.acquire()) return;
    setCashBusy(true);
    setCashError(null);
    try {
      await confirmCashPayment(created.order_id);
      setCashConfirmed(true);
    } catch (e) {
      setCashError(paymentErrorMessage(e));
    } finally {
      lock.release();
      setCashBusy(false);
    }
  }

  const canUpdate = Boolean(me?.permissions.includes('orders:update'));

  if (created) {
    return (
      <View style={styles.screen}>
        <TopBar title="Nueva orden" store={store?.name} />
        <ScrollView contentContainerStyle={styles.successContent}>
          <View style={styles.success}>
            <Text style={styles.successLabel}>Orden creada</Text>
            <Text accessibilityRole="header" style={styles.orderNumber}>{`Pedido #${created.order_number}`}</Text>
            <Text style={styles.successTotal}>{`Total ${formatPrice(created.total)}`}</Text>
            <Text style={styles.successHint}>Avisale el número de pedido al cliente.</Text>
            {canUpdate && !cashConfirmed ? (
              <View style={styles.payPanel}>
                <Text style={styles.payLabel}>¿Ya está cobrado?</Text>
                <View style={styles.successActions}>
                  <Button title="Cobrado en efectivo" size="compact" loading={cashBusy} onPress={() => void payCash()} />
                  <Button title="Cobrar después" variant="secondary" size="compact" disabled={cashBusy} onPress={goToOrders} />
                </View>
              </View>
            ) : null}
            {cashConfirmed ? <Text style={styles.successPaid}>Cobrado en efectivo.</Text> : null}
            {cashError ? (
              <Text accessibilityRole="alert" style={styles.error}>{cashError}</Text>
            ) : null}
            <View style={styles.successActions}>
              <Button title="Ver órdenes" variant="secondary" size="compact" onPress={goToOrders} />
              <Button title="Nueva orden" size="compact" onPress={reset} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const summaryProps = {
    lines,
    customerName,
    note,
    sending,
    error,
    onCustomerName: setCustomerName,
    onNote: setNote,
    onChangeQuantity: changeQuantity,
    onRemove: remove,
    lineLabel,
    onConfirm: () => void confirm(),
    offeredModes,
    mode,
    onSelectMode: selectMode,
    deliveryForm,
    onDeliveryChange: changeDelivery,
    deliveryErrors,
    shippingAmount,
  };

  let body;
  if (!ready) {
    body = (
      <View style={styles.state}>
        <AdminState type="loading" title="Cargando catálogo..." message="Un momento." />
      </View>
    );
  } else if (!data) {
    body = (
      <View style={styles.state}>
        <AdminState
          type="error"
          title="No pudimos cargar el catálogo"
          message="Revisá la conexión e intentá nuevamente."
          actionLabel="Reintentar"
          onAction={() => setAttempt((a) => a + 1)}
        />
      </View>
    );
  } else {
    const list = (
      <NewOrderCatalog
        catalog={catalog}
        categories={data.categories}
        quantities={quantities}
        disabled={sending}
        priceOf={priceOf}
        onChange={setQuantity}
        onConfigure={configure}
      />
    );
    body = wide ? (
      <View style={styles.wide}>
        <View style={styles.left}>{list}</View>
        <View style={[styles.panel, { width: windowWidth < 1000 ? PANEL_NARROW : PANEL_WIDTH }]}>
          <NewOrderSummary {...summaryProps} />
        </View>
      </View>
    ) : (
      <>
        {list}
        <StickyFooter safeArea={false}>
          {error && !sheetOpen ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
          <Button
            title={orderBarLabel(itemCount, totalWithShipping)}
            disabled={lines.length === 0}
            onPress={() => setSheetOpen(true)}
            fullWidth
          />
        </StickyFooter>
        <NewOrderSheet {...summaryProps} visible={sheetOpen} onClose={() => setSheetOpen(false)} />
      </>
    );
  }

  return (
    <View style={styles.screen}>
      <TopBar title="Nueva orden" store={store?.name} onBack={goToOrders} />
      {body}
      <OptionPickerSheet
        key={configuring && !configuring.combo ? configuring.product_id : 'closed'}
        product={configuring && !configuring.combo ? configuring : null}
        basePrice={configuring ? priceOf(configuring) : ''}
        disabled={sending}
        onClose={() => setConfiguring(null)}
        onAdd={addConfigured}
      />
      <ComboPickerSheet
        key={configuring?.combo ? configuring.product_id : 'closed-combo'}
        product={configuring?.combo ? configuring : null}
        basePrice={configuring ? priceOf(configuring) : ''}
        productsById={productsById}
        disabled={sending}
        onClose={() => setConfiguring(null)}
        onAdd={addConfigured}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  state: { padding: Layout.screenPadding },
  wide: { flex: 1, minHeight: 0, flexDirection: 'row' },
  left: { flex: 1, minWidth: 0, minHeight: 0 },
  panel: { minHeight: 0, borderLeftWidth: 1, borderLeftColor: Colors.border, backgroundColor: Colors.surface },
  error: { color: Colors.danger, fontFamily: Fonts.body, fontSize: Typography.caption },
  successContent: { flexGrow: 1, padding: Layout.screenPadding, justifyContent: 'center' },
  success: { alignItems: 'center', gap: Spacing.md, padding: Spacing.xl },
  successLabel: { color: Colors.success, fontFamily: Fonts.bold, fontSize: Typography.regular },
  orderNumber: { color: Colors.ink, fontFamily: Fonts.title, fontSize: Typography.display, textAlign: 'center' },
  successTotal: { color: Colors.ink, fontFamily: Fonts.bold, fontSize: Typography.subtitle },
  successHint: { color: Colors.muted, fontFamily: Fonts.body, fontSize: Typography.body, textAlign: 'center' },
  payPanel: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.sm },
  payLabel: { color: Colors.ink, fontFamily: Fonts.medium, fontSize: Typography.body },
  successPaid: { color: Colors.success, fontFamily: Fonts.bold, fontSize: Typography.body },
  successActions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm, marginTop: Spacing.lg },
});
