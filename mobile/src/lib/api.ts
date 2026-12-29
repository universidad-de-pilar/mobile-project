import { Platform } from 'react-native';

import { getActiveTenant } from '@/lib/active-tenant';
import { ApiError, parseErrorDetails } from '@/lib/api-error';
import type { AvailabilitySlot } from '@/lib/availability-rules';
import { normalizeCombo } from '@/lib/combo-rules';
import {
  normalizeDeliveryModes,
  normalizeOpeningHours,
  normalizeShippingAmount,
  type DeliveryMode,
} from '@/lib/delivery-rules';
import { comparePrices, isValidCalendarDate, PRICE_RE, type ConditionalPrice } from '@/lib/price-rules';
import { resolveTheme, type ThemeImages, type ThemeSpec } from '@/lib/theme';
import { resolveTenantSlug } from '@/lib/tenant';
import { normalizeTracking, type TrackingOrder } from '@/lib/tracking-rules';

export type { ApiErrorDetail } from '@/lib/api-error';
export { ApiError } from '@/lib/api-error';
export type { AvailabilitySlot };
export type { DeliveryMode };

/** Zona horaria del local cuando la respuesta no la trae o no es IANA. */
export const DEFAULT_STORE_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/** Familias de color semánticas de una etiqueta; los valores viven en el tema del cliente. */
export type TagColor = 'accent' | 'success' | 'danger';

/** Metadatos de una etiqueta en el catálogo público; `icon` es un token, no un glifo. */
export type TagMeta = {
  label: string;
  icon: string | null;
  color: TagColor;
};

/** Opción del catálogo público; solo viajan las activas. */
export type PublicOption = {
  option_id: string;
  name: string;
  price_delta: string;
  is_default: boolean;
  max_quantity: number;
  sort_order: number;
};

/** Grupo inline del catálogo público; `variant` exige una opción (F5-N3). */
export type PublicOptionGroup = {
  group_id: string;
  name: string;
  kind: 'variant' | 'modifier';
  selection_type: 'single' | 'multiple';
  min_select: number;
  max_select: number;
  options: PublicOption[];
};

/**
 * Hijo de un combo en el catálogo público (F6): sus datos, las franjas F2 del producto y de su
 * categoría (para evaluar el horario con el reloj del cliente) y sus grupos F5 (F6-N8).
 */
export type PublicSlotItem = {
  slot_item_id: string;
  product_id: string;
  name: string;
  image_url: string | null;
  quantity: number;
  price_delta: string;
  is_default: boolean;
  sort_order: number;
  slots: AvailabilitySlot[];
  category_slots: AvailabilitySlot[];
  option_groups: PublicOptionGroup[];
};

/** Slot `fixed` (un único hijo incluido) o `choice` (el cliente elige entre sus items). */
export type PublicSlot = {
  slot_id: string;
  name: string;
  kind: 'fixed' | 'choice';
  min_select: number;
  max_select: number;
  sort_order: number;
  items: PublicSlotItem[];
};

export type PublicCombo = { slots: PublicSlot[] };

export type PublicProduct = {
  product_id: string;
  name: string;
  description: string | null;
  price: string;
  image_url: string | null;
  /** Códigos de etiqueta ordenados por sort_order. */
  tags: string[];
  /** Franjas ordenadas por days, start y end; [] = siempre disponible. */
  slots: AvailabilitySlot[];
  /** Precios condicionados ordenados con `comparePrices`; [] = solo el base. */
  prices: ConditionalPrice[];
  /** Grupos asignados en el orden del servidor; [] = producto sin opciones. */
  option_groups: PublicOptionGroup[];
  /** Estructura del combo (F6); `null` en los productos simples. */
  combo: PublicCombo | null;
};

export type CatalogCategory = {
  category_id: string;
  name: string;
  products: PublicProduct[];
  /** Franjas ordenadas por days, start y end; [] = siempre disponible. */
  slots: AvailabilitySlot[];
};

export type PublicStore = {
  store_id: string;
  name: string;
  slug: string;
  timezone: string;
  /** Al menos un modo, en orden en_el_local, retiro, envio. */
  delivery_modes: DeliveryMode[];
  /** Costo fijo de envío; null = a coordinar con el local. */
  shipping_amount: string | null;
  /** Franjas de atención ordenadas; [] = siempre abierto. */
  opening_hours: AvailabilitySlot[];
};

export type PublicCatalog = {
  tenant: { name: string; slug: string };
  store: PublicStore;
  categories: CatalogCategory[];
  /** Solo las etiquetas usadas por el catálogo, indexadas por código. */
  tags: Record<string, TagMeta>;
  /** Tema publicado; null si el comercio nunca publicó uno. */
  theme: ThemeSpec | null;
};

/** Medios de pago que entiende la API (`sin_definir` es solo de métricas). */
export type PaymentMethod = 'cash' | 'mercadopago';

/** Estado del cobro de la orden; `null` en órdenes anteriores a la funcionalidad. */
export type PaymentStatus = 'pendiente' | 'confirmado' | 'a_reembolsar' | 'reembolsado';

/** Estado del cobro online de Mercado Pago; `null` cuando la orden no tiene un checkout. */
export type ChargeStatus = 'pendiente' | 'pagado' | 'cancelado' | 'vencido' | 'fallido';

export type PublicPaymentStatus = {
  method: PaymentMethod | null;
  status: PaymentStatus | null;
  charge_status: ChargeStatus | null;
};

export type OrderPayment = {
  method: PaymentMethod | null;
  status: PaymentStatus | null;
  confirmed_at?: string | null;
  confirmed_by?: string | null;
  refunded_at?: string | null;
  refunded_by?: string | null;
};

/** Hijo de un combo en el body del pedido (F6): item de elección o entrada de un hijo fijo. */
export type OrderChildInput = {
  slot_item_id?: string;
  slot_id?: string;
  options?: { option_id: string; quantity: number }[];
};

export type OrderInput = {
  items: {
    product_id: string;
    quantity: number;
    options?: { option_id: string; quantity: number }[];
    children?: OrderChildInput[];
  }[];
  customer_name?: string;
  note?: string;
  source_screen_id?: string;
  payment_method?: PaymentMethod;
  delivery_mode?: DeliveryMode;
  table_number?: string;
  delivery_address?: string;
  delivery_floor?: string;
  delivery_phone?: string;
};

export type WhatsappPart = { part: number; total: number; text: string; url: string };

export type OrderResponse = {
  order_id: string;
  order_number: number;
  status: string;
  store: { name: string; slug: string };
  customer_name: string | null;
  note: string | null;
  /** Ausentes en respuestas/órdenes guardadas antes de la entrega 2. */
  delivery_mode?: DeliveryMode | null;
  table_number?: string | null;
  shipping_amount?: string | null;
  total: string;
  created_at: string;
  items: {
    line_number: number;
    /** `option` = hija indentada de `parent_line_number`; pedidos viejos solo traen `product`. */
    line_type: 'product' | 'option' | 'combo_child';
    parent_line_number: number | null;
    group_name: string | null;
    option_id?: string | null;
    /** `null` en las líneas de opción (el nombre de la opción va en `product_name`). */
    product_id: string | null;
    product_name: string;
    unit_price: string;
    quantity: number;
    line_total: string;
  }[];
  whatsapp_parts: WhatsappPart[];
  payment: { method: PaymentMethod | null; status: PaymentStatus };
  /** URL del checkout de Mercado Pago; `null` si no aplica o si MP no pudo iniciarlo. */
  checkout_url: string | null;
  /** Enlace público de seguimiento; ausente en respuestas y órdenes guardadas antes de la entrega 3. */
  tracking_url?: string | null;
};

/** Detalle de un error con `details`: ver `api-error.ts`. */

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  (Platform.OS === 'android' ? 'http://10.0.2.2:3000' : 'http://localhost:3000');

export function resolveImageUrl(path: string | null): string | null {
  if (!path) return null;
  return /^https?:\/\//.test(path) ? path : `${API_URL}${path}`;
}

type Auth = { getToken: () => string | null; onUnauthorized: () => void };
let auth: Auth | null = null;

export function configureAuth(next: Auth | null) {
  auth = next;
}

// `null` omite el header: lo usan los endpoints de plataforma (ej. /me/tenants).
async function send<T>(
  path: string,
  init: RequestInit | undefined,
  authenticated: boolean,
  tenant: string | null = authenticated ? getActiveTenant() : resolveTenantSlug(),
): Promise<T> {
  const token = authenticated ? auth?.getToken() : null;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      headers: {
        // FormData needs fetch to set the multipart boundary itself.
        ...(typeof init?.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(tenant ? { 'X-Tenant-Slug': tenant } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch {
    throw new ApiError(0, null, 'No se pudo conectar con el servidor.');
  }

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (authenticated && response.status === 401) auth?.onUnauthorized();
    const details: unknown[] = Array.isArray(body.details) ? body.details : [];
    const detailsObject: Record<string, unknown> =
      typeof body.details === 'object' && body.details !== null && !Array.isArray(body.details)
        ? (body.details as Record<string, unknown>)
        : {};
    const records = details.filter((detail): detail is Record<string, unknown> => typeof detail === 'object' && detail !== null);
    throw new ApiError(
      response.status,
      typeof body.code === 'string' ? body.code : null,
      Array.isArray(body.message) ? body.message.join(', ') : (body.message ?? 'Error del servidor.'),
      records.flatMap((detail) => (typeof detail.name === 'string' && detail.name ? [detail.name] : [])),
      [...new Set(records.flatMap((detail) => (typeof detail.reason === 'string' ? [detail.reason] : [])))],
      parseErrorDetails(details),
      detailsObject,
    );
  }
  return body as T;
}

const request = <T>(path: string, init?: RequestInit) => send<T>(path, init, false);

/** Backoffice calls: adds the bearer token and clears the session on 401. */
export const authRequest = <T>(path: string, init?: RequestInit) => send<T>(path, init, true);

export type Me = {
  user: { user_id: string; email: string; first_name: string; last_name: string };
  tenant: { tenant_id: string; name: string; slug: string } | null;
  stores: { store_id: string; name: string; slug: string }[];
  permissions: string[];
  is_root: boolean;
};

/** Comercio al que el usuario puede entrar; el rol es el del usuario dentro de él. */
export type TenantMembership = {
  tenant_id: string;
  name: string;
  slug: string;
  role: string;
  is_active: boolean;
  tenant_active: boolean;
};

export type MyTenants = { is_root: boolean; tenants: TenantMembership[] };

/** Sin X-Tenant-Slug: lista todos los comercios del usuario, no los del comercio activo. */
export const getMyTenants = () => send<MyTenants>('/me/tenants', undefined, true, null);

export async function login(email: string, password: string): Promise<string> {
  const { access_token } = await request<{ access_token: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return access_token;
}

export const getMe = () => authRequest<Me>('/me');

/** Las imágenes del tema llegan como path (o URL de Cloudinary); se resuelven igual que las de producto. */
function resolveThemeImages(images: ThemeImages): ThemeImages {
  return {
    logo: resolveImageUrl(images.logo),
    banner: resolveImageUrl(images.banner),
    background: resolveImageUrl(images.background),
  };
}

const TAG_COLOR_TOKENS: readonly TagColor[] = ['accent', 'success', 'danger'];

/**
 * Normaliza el mapa de etiquetas del catálogo: una entrada sin `label` se
 * descarta y un color desconocido cae a `accent`. Los tokens válidos viajan igual.
 */
function resolveTagMetaMap(raw: unknown): Record<string, TagMeta> {
  const obj = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const tags: Record<string, TagMeta> = {};
  for (const [code, value] of Object.entries(obj)) {
    const meta = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>;
    if (typeof meta.label !== 'string' || meta.label.length === 0) continue;
    tags[code] = {
      label: meta.label,
      icon: typeof meta.icon === 'string' ? meta.icon : null,
      color: TAG_COLOR_TOKENS.includes(meta.color as TagColor) ? (meta.color as TagColor) : 'accent',
    };
  }
  return tags;
}

/** Un catálogo viejo sin `tags` no rompe el render: el producto queda sin etiquetas. */
const productTagCodes = (raw: unknown): string[] =>
  Array.isArray(raw) ? raw.filter((code): code is string => typeof code === 'string') : [];

const SLOT_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SLOT_END_RE = /^(([01]\d|2[0-3]):[0-5]\d|24:00)$/;

/**
 * Franjas defensivas: un catálogo sin `slots` queda `[]` (siempre disponible) y
 * cada franja malformada se descarta con el mismo criterio que
 * `isValidAvailabilitySlot` (`availability-rules.ts`).
 */
function normalizeSlots(raw: unknown): AvailabilitySlot[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((value): AvailabilitySlot[] => {
      if (typeof value !== 'object' || value === null) return [];
      const { days, start, end } = value as Record<string, unknown>;
      if (typeof days !== 'number' || !Number.isInteger(days) || days < 1 || days > 127) return [];
      if (typeof start !== 'string' || !SLOT_TIME_RE.test(start)) return [];
      if (typeof end !== 'string' || !SLOT_END_RE.test(end) || start >= end) return [];
      return [{ days, start, end }];
    })
    .sort((a, b) => a.days - b.days || a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
}

/**
 * Fecha de un precio condicionado: ausente o `null` = abierto. Una fecha que no
 * sea calendario real (`2026-02-30`) marca el precio como inválido y se descarta
 * entero, para no convertirla en un abierto que nunca se cobró así.
 */
function normalizePriceDate(raw: unknown): { value: string | null; valid: boolean } {
  if (raw === undefined || raw === null) return { value: null, valid: true };
  if (typeof raw !== 'string' || !isValidCalendarDate(raw)) return { value: null, valid: false };
  return { value: raw, valid: true };
}

/**
 * Precios condicionados defensivos: un catálogo sin `prices` queda `[]` y cada
 * precio malformado se descarta (monto fuera de `PRICE_RE` o fecha inválida).
 * Las franjas se normalizan como las de disponibilidad y el orden es el del contrato.
 */
function normalizePrices(raw: unknown): ConditionalPrice[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .flatMap((value): ConditionalPrice[] => {
      if (typeof value !== 'object' || value === null) return [];
      const obj = value as Record<string, unknown>;
      if (typeof obj.amount !== 'string' || !PRICE_RE.test(obj.amount)) return [];
      const from = normalizePriceDate(obj.from);
      const to = normalizePriceDate(obj.to);
      if (!from.valid || !to.valid) return [];
      return [{ amount: obj.amount, from: from.value, to: to.value, slots: normalizeSlots(obj.slots) }];
    })
    .sort(comparePrices);
}

const OPTION_KINDS: readonly PublicOptionGroup['kind'][] = ['variant', 'modifier'];
const OPTION_SELECTION_TYPES: readonly PublicOptionGroup['selection_type'][] = ['single', 'multiple'];

/** Opciones defensivas: sin id, nombre o `price_delta` válido se descartan. */
function normalizeOptions(raw: unknown): PublicOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((value): PublicOption[] => {
    if (typeof value !== 'object' || value === null) return [];
    const obj = value as Record<string, unknown>;
    if (typeof obj.option_id !== 'string' || !obj.option_id) return [];
    if (typeof obj.name !== 'string' || !obj.name) return [];
    if (typeof obj.price_delta !== 'string' || !PRICE_RE.test(obj.price_delta)) return [];
    const max = obj.max_quantity;
    return [{
      option_id: obj.option_id,
      name: obj.name,
      price_delta: obj.price_delta,
      is_default: obj.is_default === true,
      max_quantity: typeof max === 'number' && Number.isInteger(max) && max >= 1 ? max : 1,
      sort_order: typeof obj.sort_order === 'number' && Number.isInteger(obj.sort_order) ? obj.sort_order : 0,
    }];
  });
}

/**
 * Grupos defensivos (espejo de `normalizePrices`): sin `option_groups` queda `[]` y un
 * grupo con `kind`/`selection_type` desconocido o mín/máx inválidos se descarta. El
 * orden llega canónico del servidor y se respeta tal cual (F5).
 */
function normalizeOptionGroups(raw: unknown): PublicOptionGroup[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((value): PublicOptionGroup[] => {
    if (typeof value !== 'object' || value === null) return [];
    const obj = value as Record<string, unknown>;
    if (typeof obj.group_id !== 'string' || !obj.group_id) return [];
    if (typeof obj.name !== 'string' || !obj.name) return [];
    if (!OPTION_KINDS.includes(obj.kind as PublicOptionGroup['kind'])) return [];
    if (!OPTION_SELECTION_TYPES.includes(obj.selection_type as PublicOptionGroup['selection_type'])) return [];
    const min = obj.min_select;
    const max = obj.max_select;
    if (typeof min !== 'number' || !Number.isInteger(min) || min < 0) return [];
    if (typeof max !== 'number' || !Number.isInteger(max) || max < 1) return [];
    return [{
      group_id: obj.group_id,
      name: obj.name,
      kind: obj.kind as PublicOptionGroup['kind'],
      selection_type: obj.selection_type as PublicOptionGroup['selection_type'],
      min_select: min,
      max_select: max,
      options: normalizeOptions(obj.options),
    }];
  });
}

/**
 * Estructura del combo defensiva: se apoya en `normalizeCombo` (una sola validación para el
 * backoffice y el autopedido) y le suma los datos del catálogo público de cada hijo (F6-N8).
 * Un `combo` ausente o no objeto queda `null`; los slots e items malformados se descartan.
 */
function normalizePublicCombo(raw: unknown): PublicCombo | null {
  const base = normalizeCombo(raw);
  if (!base) return null;
  // Datos extra por item, ya validados por `normalizeCombo`: solo se copian los presentes.
  const extras = new Map<string, Record<string, unknown>>();
  if (typeof raw === 'object' && raw !== null && Array.isArray((raw as { slots?: unknown }).slots)) {
    for (const slot of (raw as { slots: unknown[] }).slots) {
      if (typeof slot !== 'object' || slot === null) continue;
      const items = (slot as { items?: unknown }).items;
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        if (typeof item !== 'object' || item === null) continue;
        const id = (item as { slot_item_id?: unknown }).slot_item_id;
        if (typeof id === 'string' && id) extras.set(id, item as Record<string, unknown>);
      }
    }
  }
  return {
    slots: base.slots.map((slot) => ({
      ...slot,
      items: slot.items.map((item): PublicSlotItem => {
        const extra = extras.get(item.slot_item_id) ?? {};
        return {
          ...item,
          image_url: typeof extra.image_url === 'string' ? resolveImageUrl(extra.image_url) : null,
          slots: normalizeSlots(extra.slots),
          category_slots: normalizeSlots(extra.category_slots),
          option_groups: normalizeOptionGroups(extra.option_groups),
        };
      }),
    })),
  };
}

/** Zona IANA válida o el default de fábrica: una zona rota nunca hace fallar la evaluación. */
function resolveStoreTimeZone(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length === 0) return DEFAULT_STORE_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: raw });
    return raw;
  } catch {
    return DEFAULT_STORE_TIME_ZONE;
  }
}

/**
 * `tenantSlug` lo pasa la vista previa del backoffice: ahí la URL es `/admin/...`
 * y el comercio sale de la sesión, no de la ruta.
 */
export async function getPublicCatalog(
  storeSlug: string,
  tenantSlug?: string | null,
  options?: { revalidate?: boolean },
): Promise<PublicCatalog> {
  // El catálogo público cachea 5 s: `no-cache` revalida con el ETag sin descartar el 304.
  const init: RequestInit | undefined = options?.revalidate ? { cache: 'no-cache' } : undefined;
  // `theme` viaja como JSON crudo: se normaliza campo por campo (desconocidos => default).
  const catalog = await send<PublicCatalog & { theme: unknown }>(
    `/public/stores/${encodeURIComponent(storeSlug)}/catalog`,
    init,
    false,
    tenantSlug ?? resolveTenantSlug(),
  );
  const theme = catalog.theme ? resolveTheme(catalog.theme) : null;
  return {
    ...catalog,
    store: {
      ...catalog.store,
      timezone: resolveStoreTimeZone(catalog.store?.timezone),
      // Un catálogo sin los campos nuevos equivale al local histórico: solo En el local, sin costo y siempre abierto.
      delivery_modes: normalizeDeliveryModes(catalog.store?.delivery_modes),
      shipping_amount: normalizeShippingAmount(catalog.store?.shipping_amount),
      opening_hours: normalizeOpeningHours(catalog.store?.opening_hours),
    },
    tags: resolveTagMetaMap(catalog.tags),
    theme: theme ? { ...theme, images: resolveThemeImages(theme.images) } : null,
    categories: catalog.categories.map((c) => ({
      ...c,
      slots: normalizeSlots(c.slots),
      products: c.products.map((p) => ({
        ...p,
        tags: productTagCodes(p.tags),
        image_url: resolveImageUrl(p.image_url),
        slots: normalizeSlots(p.slots),
        prices: normalizePrices(p.prices),
        option_groups: normalizeOptionGroups(p.option_groups),
        combo: normalizePublicCombo((p as { combo?: unknown }).combo),
      })),
    })),
  };
}

export function createOrder(storeSlug: string, input: OrderInput): Promise<OrderResponse> {
  return request<OrderResponse>(`/public/stores/${encodeURIComponent(storeSlug)}/orders`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

/** Estado público del pago de una orden, sin datos personales; lo consulta `done` al volver del checkout. */
export function getPublicPaymentStatus(orderId: string): Promise<PublicPaymentStatus> {
  return request<PublicPaymentStatus>(`/public/orders/${encodeURIComponent(orderId)}/payment`);
}

/** Seguimiento público del pedido (sin nombre ni total); 404 ORDER_NOT_FOUND o 503 TENANT_SUSPENDED. */
export async function getPublicOrderTracking(orderId: string, tenantSlug?: string | null): Promise<TrackingOrder> {
  const raw = await send<unknown>(
    `/public/orders/${encodeURIComponent(orderId)}/tracking`,
    undefined,
    false,
    tenantSlug ?? resolveTenantSlug(),
  );
  const tracking = normalizeTracking(raw);
  if (!tracking) throw new ApiError(500, null, 'Respuesta inválida del servidor.');
  return tracking;
}

/** Medios que el comercio ofrece en el autopedido; Mercado Pago solo si está activo y conectado. */
export async function getOfferedPaymentMethods(): Promise<PaymentMethod[]> {
  const { offered } = await request<{ offered: PaymentMethod[] }>('/public/payment-methods');
  return offered;
}
