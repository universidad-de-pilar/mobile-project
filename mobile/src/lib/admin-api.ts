import { Platform } from 'react-native';

import type { OrderStatus } from '@/components/ui/mostrador/badge';
import {
  authRequest,
  resolveImageUrl,
  type DeliveryMode,
  type OrderPayment,
  type PaymentMethod,
  type PaymentStatus,
  type TagMeta,
} from '@/lib/api';
import type { AvailabilitySlot } from '@/lib/availability-rules';
import { isBoardStatus, type BoardItem, type BoardOrder } from '@/lib/board-rules';
import { normalizeOpeningHours, normalizeShippingAmount, type DeliveryPayload } from '@/lib/delivery-rules';
import {
  normalizeCombo,
  type ComboChildSelection,
  type ComboStructureInput,
  type ComboStructureRef,
  type ProductType,
} from '@/lib/combo-rules';
import type { ConditionalPrice } from '@/lib/price-rules';
import type { OptionGroupInput, OptionKind, OptionSelection, OptionSelectionType } from '@/lib/option-rules';
import type { ScheduleInput, SlotInput } from '@/lib/schedule-rules';
import type { EmployeeRole, NewEmployeeInput } from '@/lib/employee-rules';
import type { LicenseType } from '@/lib/license-rules';
import type { NewTenantInput } from '@/lib/tenant-rules';
import { resolveTheme, type ThemeDraftValues, type ThemePlace, type ThemeSpec } from '@/lib/theme';

export type { AvailabilitySlot };

export type Category = { category_id: string; name: string; sort_order: number; /** [] = siempre disponible. */ slots: AvailabilitySlot[] };

/** Etiqueta de plataforma tal como la devuelve `GET /tags` (incluye inactivas). */
export type Tag = TagMeta & { code: string; sort_order: number; is_active: boolean };

/** Opción de un grupo tal como la devuelve el backoffice (incluye las inactivas y el orden). */
export type Option = {
  option_id: string;
  name: string;
  price_delta: string;
  is_default: boolean;
  max_quantity: number;
  is_active: boolean;
  sort_order: number;
};

/** Grupo de opciones asignado a un producto; mismos datos que el listado, sin timestamps. */
export type ProductOptionGroup = {
  group_id: string;
  name: string;
  kind: OptionKind;
  selection_type: OptionSelectionType;
  min_select: number;
  max_select: number;
  /** Orden del servidor: `sort_order` y `option_id`. */
  options: Option[];
};

export type OptionGroup = ProductOptionGroup & { created_at: string; updated_at: string };

export type Product = {
  product_id: string;
  category_id: string;
  name: string;
  description: string | null;
  price: string;
  image_url: string | null;
  sku: string | null;
  /** simple = producto común; combo = compuesto por hijos (F6). */
  product_type: ProductType;
  /** Códigos de etiqueta ordenados por sort_order. */
  tags: string[];
  /** Franjas ordenadas por days, start y end; [] = siempre disponible. */
  slots: AvailabilitySlot[];
  /** Precios condicionados en orden canónico; [] = solo el precio base. */
  prices: ConditionalPrice[];
  /** Grupos asignados en el orden del producto; [] = sin grupos (F5). */
  option_groups: ProductOptionGroup[];
  /** Estructura del combo; null en simples (F6). */
  combo: ComboStructureRef | null;
  /** Solo en listados por local: agotado en ese local. */
  sold_out?: boolean;
};

export type ProductInput = {
  category_id: string;
  name: string;
  description?: string | null;
  price: string;
  sku: string;
  tags: string[];
  slots: AvailabilitySlot[];
  /** Reemplazo de conjunto: [] quita todos los condicionados. */
  prices: ConditionalPrice[];
  /** Ids de grupos en el orden del producto; undefined = sin cambios, [] = quitar todos. */
  option_groups?: string[];
  /** Ausente en el alta = simple sin estructura; con slots = combo (F6). */
  product_type?: ProductType;
  /** Estructura con reemplazo bajo el lock; slot_id/slot_item_id conservan la identidad (F6-N5). */
  combo?: ComboStructureInput;
};

export type PickedImage = {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  /** Dimensiones en px; las usa el recortador del tema. */
  width?: number;
  height?: number;
  file?: File;
};

// Un servidor sin franjas en la respuesta no rompe los editores: [] = siempre disponible.
const withSlots = <T extends { slots?: AvailabilitySlot[] }>(row: T): T & { slots: AvailabilitySlot[] } => ({
  ...row,
  slots: row.slots ?? [],
});
// Mismo criterio para precios condicionados: sin `prices` queda [] (solo el base).
const withPrices = <T extends { prices?: ConditionalPrice[] }>(row: T): T & { prices: ConditionalPrice[] } => ({
  ...row,
  prices: (row.prices ?? []).map((p) => ({ ...p, from: p.from ?? null, to: p.to ?? null, slots: p.slots ?? [] })),
});
// Y para grupos de opciones: un producto sin `option_groups` queda [] (F5).
const withOptionGroups = <T extends { option_groups?: ProductOptionGroup[] }>(row: T): T & { option_groups: ProductOptionGroup[] } => ({
  ...row,
  option_groups: row.option_groups ?? [],
});
// Estructura del combo: ausente o malformada queda null y product_type se resuelve a simple.
const withCombo = <T extends { product_type?: unknown; combo?: unknown }>(row: T) => ({
  ...row,
  product_type: (row.product_type === 'combo' ? 'combo' : 'simple') as ProductType,
  combo: normalizeCombo(row.combo),
});
const withImage = (p: Product): Product => ({
  ...withCombo(withOptionGroups(withSlots(withPrices(p)))),
  image_url: resolveImageUrl(p.image_url),
});
const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) });

/** Sin `storeId` lista todas las del tenant (owner/root); con `storeId`, las del menú del local. */
export const listCategories = async (storeId?: string) =>
  (await authRequest<Category[]>(`/categories${storeId ? `?store_id=${storeId}` : ''}`)).map(withSlots);

export const createCategory = async (name: string, sortOrder: number) =>
  withSlots(await authRequest<Category>('/categories', json('POST', { name, sort_order: sortOrder })));

/** `undefined` deja el valor actual; `slots: []` quita todas las franjas. */
export const updateCategory = async (
  id: string,
  input: { name?: string; sort_order?: number; slots?: AvailabilitySlot[] },
) => withSlots(await authRequest<Category>(`/categories/${id}`, json('PATCH', input)));

/** Sin `storeId` lista todos los productos del tenant; con `storeId`, los del menú del local con `sold_out`. */
export const listProducts = async (storeId?: string, categoryId?: string) => {
  const params = new URLSearchParams();
  if (storeId) params.set('store_id', storeId);
  if (categoryId) params.set('category_id', categoryId);
  const query = params.toString();
  return (await authRequest<Product[]>(`/products${query ? `?${query}` : ''}`)).map(withImage);
};

export const getProduct = async (id: string) => withImage(await authRequest<Product>(`/products/${id}`));

/** Lista completa de etiquetas (activas e inactivas), ordenada por sort_order. */
export const listTags = () => authRequest<Tag[]>('/tags');

export const createProduct = (input: ProductInput) => authRequest<Product>('/products', json('POST', input));

export const updateProduct = (id: string, input: Partial<ProductInput>) =>
  authRequest<Product>(`/products/${id}`, json('PATCH', input));

/** Marca o desmarca agotado en un local (idempotente; requiere products:availability). */
export const setProductSoldOut = (storeId: string, productId: string, soldOut: boolean) =>
  authRequest<{ product_id: string; store_id: string; sold_out: boolean }>(
    `/products/${productId}/stores/${storeId}/availability`,
    json('PUT', { sold_out: soldOut }),
  );

// --- Grupos de opciones por tenant (F5) ---

/** Listado con sus opciones en el orden del contrato (nombre y group_id). */
export const listOptionGroups = () => authRequest<OptionGroup[]>('/option-groups');

export const getOptionGroup = (id: string) => authRequest<OptionGroup>(`/option-groups/${id}`);

/** El alta siempre crea opciones nuevas: un `option_id` enviado se ignora. */
export const createOptionGroup = (input: OptionGroupInput) =>
  authRequest<OptionGroup>('/option-groups', json('POST', input));

/**
 * Reemplazo completo: cada opción con `option_id` se actualiza, sin id se crea y la que no
 * se envía se borra (F5-N6). `is_active` viaja siempre para no reactivar sin querer.
 */
export const updateOptionGroup = (id: string, input: OptionGroupInput) =>
  authRequest<OptionGroup>(`/option-groups/${id}`, json('PATCH', input));

/** 409 `OPTION_GROUP_IN_USE` si algún producto lo tiene asignado (F5-N1). */
export const deleteOptionGroup = (id: string) =>
  authRequest<unknown>(`/option-groups/${id}`, { method: 'DELETE' });

// --- Menús por tenant ---

export type Menu = {
  menu_id: string;
  name: string;
  store_count: number;
  item_count: number;
  created_at: string;
  updated_at: string;
};

export type MenuItem = { product_id: string; name: string; sort_order: number };

export type MenuStore = { store_id: string; name: string; slug: string };

/** Categoría dentro de un menú: nombre del tenant, override y orden propios del menú. */
export type MenuCategory = {
  category_id: string;
  /** Nombre del tenant; referencia cuando hay `display_name`. */
  name: string;
  /** Nombre propio del menú; `null` = usar el del tenant. */
  display_name: string | null;
  sort_order: number;
};

/** Grupo del PUT de items: orden del arreglo = orden de categorías del menú. */
export type MenuCategoryInput = {
  category_id: string;
  display_name?: string | null;
  product_ids: string[];
};

export type MenuDetail = Menu & { items: MenuItem[]; stores: MenuStore[]; categories: MenuCategory[] };

export const listMenus = () => authRequest<Menu[]>('/menus');

export const createMenu = (name: string) => authRequest<Menu>('/menus', json('POST', { name }));

export const getMenu = (id: string) => authRequest<MenuDetail>(`/menus/${id}`);

export const renameMenu = (id: string, name: string) => authRequest<Menu>(`/menus/${id}`, json('PATCH', { name }));

export const deleteMenu = (id: string) => authRequest<unknown>(`/menus/${id}`, { method: 'DELETE' });

/** El orden del arreglo es el sort_order de las categorías; el backend rechaza más de 200 en total. */
export const saveMenuItems = (id: string, categories: MenuCategoryInput[]) =>
  authRequest<MenuDetail>(`/menus/${id}/items`, json('PUT', { categories }));

/** Reemplaza los locales asignados; un local que ya tenía otro menú se reasigna. */
export const saveMenuStores = (id: string, storeIds: string[]) =>
  authRequest<MenuDetail>(`/menus/${id}/stores`, json('PUT', { store_ids: storeIds }));

/** Listado + detalles de los menús en paralelo: única forma de resolver local→menú. */
export type MenuIndex = {
  menus: Menu[];
  details: MenuDetail[];
  /** store_id -> menu_id; un local tiene a lo sumo un menú. */
  menuByStore: Map<string, string>;
};

export async function loadMenuIndex(): Promise<MenuIndex> {
  const menus = await listMenus();
  const details = (await Promise.all(menus.map((menu) => getMenu(menu.menu_id).catch(() => null)))).filter(
    (detail): detail is MenuDetail => detail !== null,
  );
  const menuByStore = new Map<string, string>();
  for (const detail of details) {
    for (const store of detail.stores) menuByStore.set(store.store_id, detail.menu_id);
  }
  return { menus, details, menuByStore };
}

/** No hay ruta directa: el menú de un local se resuelve desde el índice. */
export async function findStoreMenuId(storeId: string): Promise<string | null> {
  return (await loadMenuIndex()).menuByStore.get(storeId) ?? null;
}

/** Web sends the File the picker gives; native sends the `{uri, name, type}` shape React Native understands. */
export async function buildImageForm(image: PickedImage): Promise<FormData> {
  const form = new FormData();
  const type = image.mimeType ?? 'image/jpeg';
  if (Platform.OS === 'web') {
    form.append('file', image.file ?? (await (await fetch(image.uri)).blob()), image.fileName ?? 'image');
  } else {
    form.append('file', { uri: image.uri, name: image.fileName ?? 'image', type } as unknown as Blob);
  }
  return form;
}

export async function uploadProductImage(id: string, image: PickedImage) {
  return withImage(await authRequest<Product>(`/products/${id}/image`, { method: 'PUT', body: await buildImageForm(image) }));
}

export type OrderDelivery = { address: string; floor: string | null; phone: string };

export type OrderSummary = {
  order_id: string;
  order_number: number;
  status: OrderStatus;
  customer_name: string | null;
  note: string | null;
  /** `null` en órdenes anteriores a la entrega 2. */
  delivery_mode: DeliveryMode | null;
  table_number: string | null;
  /** Snapshot del envío; `null` en modos distintos de envío y en órdenes anteriores. */
  shipping_amount: string | null;
  total: string;
  items_count: number;
  source_screen: { screen_id: string; name: string } | null;
  created_at: string;
  payment: OrderPayment;
};

const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);

const normalizeDeliveryMode = (value: unknown): DeliveryMode | null =>
  value === 'en_el_local' || value === 'retiro' || value === 'envio' ? value : null;

function withOrderSummary<T extends { delivery_mode?: unknown; table_number?: unknown; shipping_amount?: unknown }>(
  order: T,
): T & { delivery_mode: DeliveryMode | null; table_number: string | null; shipping_amount: string | null } {
  return {
    ...order,
    delivery_mode: normalizeDeliveryMode(order.delivery_mode),
    table_number: textOrNull(order.table_number),
    shipping_amount: normalizeShippingAmount(order.shipping_amount),
  };
}

function withOrderDelivery(raw: unknown): OrderDelivery | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.address !== 'string' || !obj.address || typeof obj.phone !== 'string' || !obj.phone) return null;
  return { address: obj.address, floor: textOrNull(obj.floor), phone: obj.phone };
}

function withOrderDeliveryFields<T extends OrderSummary & { delivery?: unknown }>(
  order: T,
): T & { delivery: OrderDelivery | null } {
  return { ...withOrderSummary(order), delivery: withOrderDelivery(order.delivery) };
}

export type OrderLineType = 'product' | 'option' | 'combo_child';

/** Línea del detalle: la opción es hija de su producto (`parent_line_number`). */
export type OrderItem = {
  line_number: number;
  line_type: OrderLineType;
  parent_line_number: number | null;
  group_name: string | null;
  option_id: string | null;
  product_name: string;
  quantity: number;
  line_total: string;
};

export type Order = OrderSummary & { items: OrderItem[]; delivery: OrderDelivery | null };

export type OrderQuery = { status?: OrderStatus; payment_status?: PaymentStatus; from?: string; to?: string; page: number };

export const ORDERS_PAGE_SIZE = 20;

export async function listOrders(storeId: string, { status, payment_status, from, to, page }: OrderQuery) {
  const params = new URLSearchParams({ store_id: storeId, page: String(page), limit: String(ORDERS_PAGE_SIZE) });
  if (status) params.set('status', status);
  if (payment_status) params.set('payment_status', payment_status);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const result = await authRequest<{ data: OrderSummary[]; meta: { page: number; limit: number; total: number } }>(`/orders?${params}`);
  return { ...result, data: result.data.map(withOrderSummary) };
}

export type { BoardItem, BoardOrder };

const PAYMENT_METHODS: readonly unknown[] = ['cash', 'mercadopago'];
const PAYMENT_STATUSES: readonly unknown[] = ['pendiente', 'confirmado', 'a_reembolsar', 'reembolsado'];
const BOARD_LINE_TYPES: readonly OrderLineType[] = ['product', 'option', 'combo_child'];

function withBoardOrder(raw: BoardOrder): BoardOrder | null {
  if (typeof raw !== 'object' || raw === null || !isBoardStatus(raw.status)) return null;
  const payment = (typeof raw.payment === 'object' && raw.payment !== null ? raw.payment : {}) as Record<string, unknown>;
  const items: BoardItem[] = (Array.isArray(raw.items) ? raw.items : []).map((item, index) => ({
    line_number: typeof item?.line_number === 'number' ? item.line_number : index + 1,
    line_type: BOARD_LINE_TYPES.includes(item?.line_type) ? item.line_type : 'product',
    parent_line_number: typeof item?.parent_line_number === 'number' ? item.parent_line_number : null,
    group_name: textOrNull(item?.group_name),
    product_name: typeof item?.product_name === 'string' ? item.product_name : '',
    quantity: typeof item?.quantity === 'number' ? item.quantity : 1,
  }));
  return {
    order_id: String(raw.order_id ?? ''),
    order_number: typeof raw.order_number === 'number' ? raw.order_number : 0,
    store_id: typeof raw.store_id === 'string' ? raw.store_id : '',
    status: raw.status,
    customer_name: textOrNull(raw.customer_name),
    note: textOrNull(raw.note),
    total: typeof raw.total === 'string' ? raw.total : '0.00',
    delivery_mode: normalizeDeliveryMode(raw.delivery_mode),
    table_number: textOrNull(raw.table_number),
    payment: {
      method: PAYMENT_METHODS.includes(payment.method) ? (payment.method as PaymentMethod) : null,
      status: PAYMENT_STATUSES.includes(payment.status) ? (payment.status as PaymentStatus) : null,
    },
    created_at: typeof raw.created_at === 'string' ? raw.created_at : '',
    status_changed_at: typeof raw.status_changed_at === 'string' ? raw.status_changed_at : typeof raw.created_at === 'string' ? raw.created_at : '',
    items,
  };
}

export type BoardResult = { data: BoardOrder[]; meta: { total: number; older_active_count: number } };

/** Tablero: órdenes activas de las últimas 24 h, de la más vieja a la más nueva, con sus ítems. */
export async function listBoardOrders(storeId: string): Promise<BoardResult> {
  const params = new URLSearchParams({ store_id: storeId, view: 'board' });
  const result = await authRequest<{
    data?: BoardOrder[];
    meta?: { total?: unknown; older_active_count?: unknown };
  }>(`/orders?${params}`);
  const data = (Array.isArray(result.data) ? result.data : []).flatMap((order) => {
    const normalized = withBoardOrder(order);
    return normalized ? [normalized] : [];
  });
  return {
    data,
    meta: {
      total: typeof result.meta?.total === 'number' ? result.meta.total : data.length,
      older_active_count: typeof result.meta?.older_active_count === 'number' ? result.meta.older_active_count : 0,
    },
  };
}

export type CreateOrderInput = {
  items: {
    product_id: string;
    quantity: number;
    options?: OptionSelection[];
    /** Hijos de un combo: items de elección (`slot_item_id`) y entradas de hijo fijo (`slot_id`). */
    children?: ComboChildSelection[];
  }[];
  customer_name?: string;
  note?: string;
} & Partial<DeliveryPayload>;

export type CreatedOrder = {
  order_id: string;
  order_number: number;
  status: OrderStatus;
  store: { name: string; slug: string };
  customer_name: string | null;
  note: string | null;
  delivery_mode: DeliveryMode | null;
  table_number: string | null;
  shipping_amount: string | null;
  /** Total calculado por el servidor. */
  total: string;
  created_at: string;
  items: {
    line_number: number;
    line_type: OrderLineType;
    parent_line_number: number | null;
    group_name: string | null;
    group_id?: string | null;
    option_id: string | null;
    product_id: string | null;
    product_name: string;
    unit_price: string;
    quantity: number;
    line_total: string;
  }[];
  /** El alta del backoffice crea la orden sin medio y con el pago pendiente. */
  payment: Pick<OrderPayment, 'method' | 'status'>;
};

export async function createOrder(storeId: string, input: CreateOrderInput) {
  const created = await authRequest<CreatedOrder>('/orders', json('POST', { store_id: storeId, ...input }));
  return withOrderSummary(created);
}

export const getOrder = async (id: string) => withOrderDeliveryFields(await authRequest<Order>(`/orders/${id}`));

/** Al cancelar una orden cobrada, el servidor suma el monto a devolver. */
export type CancelledOrder = Order & { refund_amount?: string | null };

export const updateOrderStatus = async (id: string, status: OrderStatus) =>
  withOrderDeliveryFields(await authRequest<CancelledOrder>(`/orders/${id}/status`, json('PATCH', { status })));

/** Cobro en efectivo: `pendiente` -> `confirmado`. */
export const confirmCashPayment = async (orderId: string) =>
  withOrderDeliveryFields(await authRequest<Order>(`/orders/${orderId}/payment/cash`, { method: 'POST' }));

/** Reembolso manual: `a_reembolsar` -> `reembolsado`. */
export const refundPayment = async (orderId: string) =>
  withOrderDeliveryFields(await authRequest<Order>(`/orders/${orderId}/payment/refund`, { method: 'POST' }));

export type PaymentMethodsConfig = {
  cash: { active: boolean };
  mercadopago: {
    active: boolean;
    connection: 'none' | 'connected' | 'disconnected';
    /** Cuenta conectada; null si todavía no hay credenciales cargadas. */
    account: { nickname: string | null; site_id: string | null } | null;
    /** Solo indica si hay secreto de webhook guardado; nunca su valor. */
    webhook_secret_loaded: boolean;
    /** URL que el comercio pega en el panel de su app de Mercado Pago. */
    webhook_url: string;
  };
};

export const getPaymentMethods = () => authRequest<PaymentMethodsConfig>('/payment-methods');

/** `mercadopago` solo acepta `false`: activarlo exige cargar las credenciales de la cuenta. */
export const updatePaymentMethods = (input: { cash: boolean; mercadopago?: boolean }) =>
  authRequest<PaymentMethodsConfig>('/payment-methods', json('PATCH', input));

/** Guarda o reemplaza las credenciales propias del comercio; el backend las valida contra Mercado Pago. */
export const putMercadoPagoCredentials = (input: { access_token: string; webhook_secret?: string }) =>
  authRequest<PaymentMethodsConfig>('/payment-methods/mercadopago/credentials', json('PUT', input));

export type SalesMetricsSummary = {
  orders: number;
  revenue: string;
  avg_ticket: string | null;
  cancelled: number;
  total_orders: number;
  cancellation_rate: string | null;
  delivery_seconds_avg: number | null;
};

export type SalesMetrics = {
  period: { from: string; to: string; tz: string };
  summary: SalesMetricsSummary;
  previous: SalesMetricsSummary;
  by_day: { day: string; orders: number; revenue: string }[];
  by_hour: { hour: number; orders: number; revenue: string }[];
  by_origin: { origin: 'qr' | 'no_qr' | 'backoffice'; orders: number; revenue: string }[];
  /** Solo órdenes con estado de pago; `sin_definir` es el alta del backoffice sin cobrar. */
  by_payment_method: { method: PaymentMethod | 'sin_definir'; orders: number; revenue: string }[];
  /** Total de órdenes reembolsadas en el período. */
  refunded_total: string;
  /** Órdenes `a_reembolsar` del local, sin filtro de período. */
  pending_refunds: number;
  top_products: { product_name: string; quantity: number; revenue: string }[];
};

export function getSalesMetrics(storeId: string, range: { from: string; to: string; tz: string }) {
  const params = new URLSearchParams({ store_id: storeId, from: range.from, to: range.to, tz: range.tz });
  return authRequest<SalesMetrics>(`/metrics/orders?${params}`);
}

export type Store = {
  store_id: string;
  name: string;
  whatsapp_number: string | null;
  self_order_url: string;
  /** Zona IANA del local; el servidor la valida al guardar. */
  timezone: string;
  dine_in_enabled: boolean;
  pickup_enabled: boolean;
  delivery_enabled: boolean;
  shipping_amount: string | null;
  opening_hours: AvailabilitySlot[];
};

// Backend anterior a la entrega 2: defaults del local histórico (solo En el local, sin costo, siempre abierto).
const withStoreDelivery = (store: Store): Store => ({
  ...store,
  dine_in_enabled: typeof store.dine_in_enabled === 'boolean' ? store.dine_in_enabled : true,
  pickup_enabled: typeof store.pickup_enabled === 'boolean' ? store.pickup_enabled : false,
  delivery_enabled: typeof store.delivery_enabled === 'boolean' ? store.delivery_enabled : false,
  shipping_amount: normalizeShippingAmount(store.shipping_amount),
  opening_hours: normalizeOpeningHours(store.opening_hours),
});

export type StoreUpdateInput = {
  name?: string;
  whatsapp_number?: string | null;
  timezone?: string;
  dine_in_enabled?: boolean;
  pickup_enabled?: boolean;
  delivery_enabled?: boolean;
  shipping_amount?: string | null;
  opening_hours?: AvailabilitySlot[];
};

export const getStore = async (id: string) => withStoreDelivery(await authRequest<Store>(`/stores/${id}`));

export const updateStore = async (id: string, input: StoreUpdateInput) =>
  withStoreDelivery(await authRequest<Store>(`/stores/${id}`, json('PATCH', input)));

// --- Tema del catálogo público (draft/published según el contrato) ---

/** Valores del borrador que se mandan por JSON; las imágenes van por su endpoint. */
export type ThemeDraftInput = ThemeDraftValues;

export type CatalogThemeState = {
  /** Siempre resuelto: DEFAULT_THEME si no hay borrador. */
  draft: ThemeSpec;
  published: ThemeSpec | null;
  dirty: boolean;
};

type RawThemeState = { draft: unknown; published: unknown; dirty: boolean };

/** Imágenes del tema: mismas URLs que las de producto. */
function withThemeUrls(theme: ThemeSpec): ThemeSpec {
  return {
    ...theme,
    images: {
      logo: resolveImageUrl(theme.images.logo),
      banner: resolveImageUrl(theme.images.banner),
      background: resolveImageUrl(theme.images.background),
    },
  };
}

function mapThemeState(state: RawThemeState): CatalogThemeState {
  return {
    draft: withThemeUrls(resolveTheme(state.draft)),
    published: state.published ? withThemeUrls(resolveTheme(state.published)) : null,
    dirty: state.dirty,
  };
}

export const getCatalogTheme = async () =>
  mapThemeState(await authRequest<RawThemeState>('/catalog-theme'));

export const updateThemeDraft = async (input: ThemeDraftInput) =>
  mapThemeState(await authRequest<RawThemeState>('/catalog-theme/draft', json('PUT', input)));

export const uploadThemeImage = async (place: ThemePlace, image: PickedImage) =>
  mapThemeState(
    await authRequest<RawThemeState>(`/catalog-theme/draft/images/${place}`, {
      method: 'PUT',
      body: await buildImageForm(image),
    }),
  );

export const deleteThemeImage = async (place: ThemePlace) =>
  mapThemeState(await authRequest<RawThemeState>(`/catalog-theme/draft/images/${place}`, { method: 'DELETE' }));

export const publishTheme = async () =>
  mapThemeState(await authRequest<RawThemeState>('/catalog-theme/publish', { method: 'POST' }));

export const discardThemeDraft = async () =>
  mapThemeState(await authRequest<RawThemeState>('/catalog-theme/discard', { method: 'POST' }));

export const resetTheme = async () =>
  mapThemeState(await authRequest<RawThemeState>('/catalog-theme/reset', { method: 'POST' }));

export type Media = {
  media_id: string;
  type: 'image' | 'video';
  url: string;
  original_name: string;
  /** Real length for videos; images get theirs per playlist item. */
  duration_seconds: number | null;
};

const withUrl = <T extends { url: string }>(m: T): T => ({ ...m, url: resolveImageUrl(m.url) ?? m.url });

export const listMedia = async () => (await authRequest<Media[]>('/content')).map(withUrl);

export async function uploadMedia(file: PickedImage) {
  return withUrl(await authRequest<Media>('/content', { method: 'POST', body: await buildImageForm(file) }));
}

export const deleteMedia = (id: string) => authRequest<unknown>(`/content/${id}`, { method: 'DELETE' });

export type Playlist = { playlist_id: string; name: string; item_count: number };

export type PlaylistItem = {
  media_id: string;
  type: 'image' | 'video';
  url: string;
  original_name: string;
  duration_seconds: number;
};

export type PlaylistDetail = Playlist & { items: PlaylistItem[] };

export const listPlaylists = () => authRequest<Playlist[]>('/playlists');

export const createPlaylist = (name: string) => authRequest<Playlist>('/playlists', json('POST', { name }));

export const renamePlaylist = (id: string, name: string) =>
  authRequest<Playlist>(`/playlists/${id}`, json('PATCH', { name }));

export const deletePlaylist = (id: string) => authRequest<unknown>(`/playlists/${id}`, { method: 'DELETE' });

export const getPlaylist = async (id: string) => {
  const detail = await authRequest<PlaylistDetail>(`/playlists/${id}`);
  return { ...detail, items: detail.items.map(withUrl) };
};

/** Replaces the whole list; videos must not send a duration. */
export const savePlaylistItems = (id: string, items: { media_id: string; duration_seconds?: number }[]) =>
  authRequest<PlaylistDetail>(`/playlists/${id}/items`, json('PUT', { items }));

export type PlaylistScreen = {
  screen_id: string;
  screen_name: string;
  store_id: string;
  store_name: string;
  days: number | null;
  start: string | null;
  end: string | null;
};

export const listPlaylistScreens = (id: string) => authRequest<PlaylistScreen[]>(`/playlists/${id}/screens`);

export type Schedule = {
  default_playlist_id: string | null;
  slots: (SlotInput & { playlist_name: string })[];
};

export const getSchedule = (screenId: string) => authRequest<Schedule>(`/screens/${screenId}/schedule`);

export const saveSchedule = (screenId: string, schedule: ScheduleInput) =>
  authRequest<Schedule>(`/screens/${screenId}/schedule`, json('PUT', schedule));

export type Tenant = {
  tenant_id: string;
  name: string;
  slug: string;
  is_active: boolean;
  created_at: string;
  /** Ausentes con un backend anterior: se muestran como "Sin licencia". */
  license_type?: LicenseType | null;
  license_expires_at?: string | null;
};

export const listTenants = () => authRequest<Tenant[]>('/tenants');

export const createTenant = (input: NewTenantInput) => authRequest<Tenant>('/tenants', json('POST', input));

export const setTenantActive = (id: string, active: boolean) =>
  authRequest<Tenant>(`/tenants/${id}/${active ? 'reactivate' : 'suspend'}`, { method: 'POST' });

export type TenantLicenseInput = {
  action: 'demo' | 'extend' | 'month' | 'set_date';
  days?: number;
  expires_at?: string;
};

export const setTenantLicense = (id: string, input: TenantLicenseInput) =>
  authRequest<Tenant>(`/tenants/${id}/license`, json('POST', input));

export type TenantSummaryStore = {
  store_id: string;
  name: string;
  slug: string;
  address: string | null;
  phone: string | null;
  whatsapp_number: string | null;
  is_active: boolean;
  screens_count: number;
};

export type TenantSummaryMember = {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  is_active: boolean;
};

export type TenantSummary = Tenant & {
  stores: TenantSummaryStore[];
  members: TenantSummaryMember[];
  last_order_at: string | null;
};

export const getTenantSummary = (id: string) => authRequest<TenantSummary>(`/tenants/${id}/summary`);

export const updateTenant = (id: string, input: { name?: string; is_active?: boolean }) =>
  authRequest<Tenant>(`/tenants/${id}`, json('PATCH', input));

/** Abre el modo soporte (D1); el token root se guarda desde SessionContext. */
export const startSupport = (id: string) => authRequest<unknown>(`/tenants/${id}/support`, { method: 'POST' });

export type PlatformUserTenant = { tenant_id: string; name: string; slug: string; role: string; is_active: boolean };

export type PlatformUser = {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  is_active: boolean;
  is_root: boolean;
  tenants: PlatformUserTenant[];
};

export const listUsers = () => authRequest<PlatformUser[]>('/users');

export const resetUserPassword = (id: string, password: string) =>
  authRequest<{ user_id: string; email: string }>(`/users/${id}/reset-password`, json('POST', { password }));

export type PlatformMetricsSummary = {
  active_tenants: number;
  suspended_tenants: number;
  total_stores: number;
  orders: number;
  revenue: string;
  avg_ticket: string | null;
};

export type PlatformMetricsTenant = {
  tenant_id: string;
  name: string;
  slug: string;
  is_active: boolean;
  stores: number;
  orders: number;
  revenue: string;
  last_order_at: string | null;
  /** Días desde el último pedido; null si el comercio nunca pidió. */
  days_since_last_order: number | null;
};

export type PlatformMetrics = {
  period: { from: string; to: string };
  summary: PlatformMetricsSummary;
  tenants: PlatformMetricsTenant[];
};

export function getPlatformMetrics(range: { from: string; to: string }) {
  const params = new URLSearchParams({ from: range.from, to: range.to });
  return authRequest<PlatformMetrics>(`/metrics/platform?${params}`);
}

export type AuditEntry = {
  audit_id: string;
  actor: { user_id: string; email: string };
  tenant: { tenant_id: string; slug: string } | null;
  action: string;
  target: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
};

export const AUDIT_PAGE_SIZE = 20;

export function listAudit(query: { page: number; tenant_id?: string }) {
  const params = new URLSearchParams({ page: String(query.page), limit: String(AUDIT_PAGE_SIZE) });
  if (query.tenant_id) params.set('tenant_id', query.tenant_id);
  return authRequest<{ data: AuditEntry[]; meta: { page: number; limit: number; total: number } }>(`/audit?${params}`);
}

export type Screen = {
  screen_id: string;
  name: string;
  token: string;
  player_url: string;
  is_active: boolean;
};

export const listScreens = (storeId: string) => authRequest<Screen[]>(`/screens?store_id=${storeId}`);

export const createScreen = (storeId: string, name: string) =>
  authRequest<Screen>('/screens', json('POST', { store_id: storeId, name }));

export const pairScreen = (screenId: string, code: string) =>
  authRequest<unknown>(`/screens/${screenId}/pair`, json('POST', { code }));

export type Employee = {
  user_id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: string;
  is_active: boolean;
  store_ids: string[];
  /** Permisos directos del empleado en el comercio (no incluye los del rol). */
  permissions: string[];
};

export const listEmployees = () => authRequest<Employee[]>('/employees');

export const createEmployee = (input: NewEmployeeInput) => authRequest<Employee>('/employees', json('POST', input));

export const updateEmployee = (id: string, input: { first_name?: string; last_name?: string; is_active?: boolean }) =>
  authRequest<Employee>(`/employees/${id}`, json('PATCH', input));

export const setEmployeeStores = (id: string, storeIds: string[]) =>
  authRequest<Employee>(`/employees/${id}/stores`, json('PUT', { store_ids: storeIds }));

export const setEmployeeRole = (id: string, role: EmployeeRole, storeIds?: string[]) =>
  authRequest<Employee>(`/employees/${id}/role`, json('PUT', storeIds ? { role, store_ids: storeIds } : { role }));

export const setEmployeeMetrics = (id: string, enabled: boolean) =>
  authRequest<Employee>(`/employees/${id}/metrics`, json('PUT', { enabled }));
