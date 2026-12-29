import type { ApiError } from '@/lib/api';
import {
  findOverlap,
  isValidAvailabilitySlot,
  isWithinSlots,
  sortSlots,
  toLocalDate,
  toLocalParts,
  type AvailabilitySlot,
} from '@/lib/availability-rules';
import { formatCents } from '@/lib/format-price';
import { parseMoney, priceToInput } from '@/lib/money-rules';
import { parsePriceCents, PRICE_RE } from '@/lib/price-rules';

export const DELIVERY_MODES = ['en_el_local', 'retiro', 'envio'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const DELIVERY_MODE_LABELS: Record<DeliveryMode, string> = {
  en_el_local: 'En el local',
  retiro: 'Retiro',
  envio: 'Envío',
};

export const MAX_TABLE_NUMBER = 20;
export const MAX_DELIVERY_ADDRESS = 255;
export const MAX_DELIVERY_FLOOR = 100;
export const MAX_DELIVERY_PHONE = 30;

const MODE_ERROR = 'Elegí cómo querés recibir tu pedido';
const MODE_NOT_OFFERED = 'Ese modo de entrega no está disponible en este local.';
const PHONE_EXAMPLE = 'Ingresá un teléfono válido, por ejemplo 11 2345-6789.';

const isDeliveryMode = (value: unknown): value is DeliveryMode =>
  typeof value === 'string' && (DELIVERY_MODES as readonly string[]).includes(value);

export function normalizeDeliveryModes(raw: unknown): DeliveryMode[] {
  if (!Array.isArray(raw)) return ['en_el_local'];
  const present = new Set(raw.filter(isDeliveryMode));
  const modes = DELIVERY_MODES.filter((mode) => present.has(mode));
  return modes.length > 0 ? modes : ['en_el_local'];
}

export function normalizeShippingAmount(raw: unknown): string | null {
  return typeof raw === 'string' && PRICE_RE.test(raw) ? raw : null;
}

export function normalizeOpeningHours(raw: unknown): AvailabilitySlot[] {
  if (!Array.isArray(raw)) return [];
  return sortSlots(
    raw.flatMap((value): AvailabilitySlot[] => {
      if (typeof value !== 'object' || value === null) return [];
      const { days, start, end } = value as Record<string, unknown>;
      if (typeof days !== 'number' || typeof start !== 'string' || typeof end !== 'string') return [];
      const slot: AvailabilitySlot = { days, start, end };
      return isValidAvailabilitySlot(slot) ? [slot] : [];
    }),
  );
}

/** Modos habilitados en el local, en el orden del contrato; un local sin datos ofrece solo En el local. */
export function offeredDeliveryModes(store: {
  dine_in_enabled?: boolean | null;
  pickup_enabled?: boolean | null;
  delivery_enabled?: boolean | null;
}): DeliveryMode[] {
  const modes: DeliveryMode[] = [];
  if (store.dine_in_enabled ?? true) modes.push('en_el_local');
  if (store.pickup_enabled ?? false) modes.push('retiro');
  if (store.delivery_enabled ?? false) modes.push('envio');
  return modes.length > 0 ? modes : ['en_el_local'];
}

export const isStoreOpen = (openingHours: AvailabilitySlot[], now: Date, timeZone: string): boolean => {
  if (openingHours.length === 0) return true;
  const { dayBit, time } = toLocalParts(now, timeZone);
  return isWithinSlots(openingHours, dayBit, time);
};

const WEEKDAY_BIT_BY_GETDAY = [64, 1, 2, 4, 8, 16, 32];
const WEEKDAY_NAMES: Record<number, string> = {
  1: 'lunes',
  2: 'martes',
  4: 'miércoles',
  8: 'jueves',
  16: 'viernes',
  32: 'sábado',
  64: 'domingo',
};

const localWallMinutes = (instantMs: number, timeZone: string): number => {
  const date = new Date(instantMs);
  const [year, month, day] = toLocalDate(date, timeZone).split('-').map(Number);
  const [hour, minute] = toLocalParts(date, timeZone).time.split(':').map(Number);
  return Date.UTC(year, month - 1, day, hour, minute) / 60000;
};

const offsetMinutesAt = (instantMs: number, timeZone: string): number =>
  localWallMinutes(instantMs, timeZone) - Math.floor(instantMs / 60000);

const wallTimeInstants = (year: number, month: number, day: number, time: string, timeZone: string): number[] => {
  const [hour, minute] = time.split(':').map(Number);
  const target = Date.UTC(year, month - 1, day, hour, minute) / 60000;
  const offsets = [
    ...new Set([
      offsetMinutesAt((target - 24 * 60) * 60000, timeZone),
      offsetMinutesAt((target + 24 * 60) * 60000, timeZone),
    ]),
  ];
  const candidates = offsets.map((offset) => target - offset);
  const exact = candidates.filter((candidate) => localWallMinutes(candidate * 60000, timeZone) === target);
  if (exact.length > 0) {
    return [...new Set(exact)].sort((a, b) => a - b).map((candidate) => candidate * 60000);
  }
  let lo = Math.min(...candidates);
  let hi = Math.max(...candidates);
  if (localWallMinutes(lo * 60000, timeZone) >= target) return [lo * 60000];
  if (localWallMinutes(hi * 60000, timeZone) < target) return [];
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (localWallMinutes(mid * 60000, timeZone) >= target) hi = mid;
    else lo = mid + 1;
  }
  return [lo * 60000];
};

// Espejo de `nextOpeningAt` del backend: próxima apertura en la zona del local, con DST.
export function nextOpeningAt(openingHours: AvailabilitySlot[], now: Date, timeZone: string): Date | null {
  if (openingHours.length === 0) return null;
  const [year, month, day] = toLocalDate(now, timeZone).split('-').map(Number);
  const nowMs = now.getTime();
  // Dos semanas: una franja semanal puede saltarse por DST y su próxima aparición queda hasta 13 días después.
  for (let dayOffset = 0; dayOffset <= 14; dayOffset++) {
    const calendar = new Date(Date.UTC(year, month - 1, day + dayOffset));
    const dayBit = WEEKDAY_BIT_BY_GETDAY[calendar.getUTCDay()];
    let best: number | null = null;
    for (const slot of openingHours) {
      if ((slot.days & dayBit) === 0) continue;
      for (const instant of wallTimeInstants(
        calendar.getUTCFullYear(),
        calendar.getUTCMonth() + 1,
        calendar.getUTCDate(),
        slot.start,
        timeZone,
      )) {
        if (instant < nowMs || (best !== null && instant >= best)) continue;
        // Un hueco de DST puede llevar el reloj a una hora ya fuera de la propia franja.
        const local = toLocalParts(new Date(instant), timeZone);
        if (!isWithinSlots([slot], local.dayBit, local.time)) continue;
        best = instant;
      }
    }
    if (best !== null) return new Date(best);
  }
  return null;
}

const localDayNumber = (date: Date, timeZone: string): number => {
  const [year, month, day] = toLocalDate(date, timeZone).split('-').map(Number);
  return Date.UTC(year, month - 1, day) / 86400000;
};

/** "Abre hoy 11:30", "Abre mañana 08:00", "Abre el lunes 08:00" o con fecha si falta una semana o más. */
export function openingLabel(opensAt: Date, now: Date, timeZone: string): string {
  const diff = Math.round(localDayNumber(opensAt, timeZone) - localDayNumber(now, timeZone));
  const { time, dayBit } = toLocalParts(opensAt, timeZone);
  if (diff === 0) return `Abre hoy ${time}`;
  if (diff === 1) return `Abre mañana ${time}`;
  const name = WEEKDAY_NAMES[dayBit];
  if (diff >= 7) {
    const [, month, day] = toLocalDate(opensAt, timeZone).split('-');
    return name ? `Abre el ${name} ${day}/${month} ${time}` : `Abre el ${day}/${month} ${time}`;
  }
  return name ? `Abre el ${name} ${time}` : `Abre ${time}`;
}

export function nextOpeningLabel(openingHours: AvailabilitySlot[], now: Date, timeZone: string): string | null {
  const next = nextOpeningAt(openingHours, now, timeZone);
  return next ? openingLabel(next, now, timeZone) : null;
}

/** Texto compacto para el catálogo cuando está fuera de horario; null si está abierto. */
export function storeClosedNotice(openingHours: AvailabilitySlot[], now: Date, timeZone: string): string | null {
  if (isStoreOpen(openingHours, now, timeZone)) return null;
  const next = nextOpeningLabel(openingHours, now, timeZone);
  return next ? `Cerrado ahora · ${next}` : 'Cerrado ahora';
}

/** Motivo para la confirmación cuando está cerrado; null si está abierto. */
export function closedNowMessage(openingHours: AvailabilitySlot[], now: Date, timeZone: string): string | null {
  if (isStoreOpen(openingHours, now, timeZone)) return null;
  const next = nextOpeningLabel(openingHours, now, timeZone);
  return next ? `El local está cerrado ahora. ${next}.` : 'El local está cerrado ahora.';
}

/** Mensaje del 409 STORE_CLOSED con la próxima apertura que informa el servidor. */
export function storeClosedErrorMessage(
  opensAt: string | null | undefined,
  now: Date,
  timeZone: string,
): string {
  const date = opensAt ? new Date(opensAt) : null;
  if (date && !Number.isNaN(date.getTime())) {
    return `El local está cerrado en este horario. ${openingLabel(date, now, timeZone)}.`;
  }
  return 'El local está cerrado en este horario.';
}

export type DeliveryForm = {
  tableNumber: string;
  address: string;
  floor: string;
  phone: string;
};

export const EMPTY_DELIVERY_FORM: DeliveryForm = { tableNumber: '', address: '', floor: '', phone: '' };

export type DeliveryField =
  | 'delivery_mode'
  | 'table_number'
  | 'delivery_address'
  | 'delivery_floor'
  | 'delivery_phone';

export type DeliveryFieldErrors = Partial<Record<DeliveryField, string>>;

export type DeliveryPayload = {
  delivery_mode: DeliveryMode;
  table_number?: string;
  delivery_address?: string;
  delivery_floor?: string;
  delivery_phone?: string;
};

export type DeliveryChoice = { mode: DeliveryMode | null; error: string | null };

/** Con un único modo ofrecido no hay selector; con varios, se exige elegir uno ofrecido. */
export function chooseDeliveryMode(
  offered: readonly DeliveryMode[],
  chosen?: DeliveryMode | null,
): DeliveryChoice {
  if (offered.length <= 1) return { mode: offered[0] ?? 'en_el_local', error: null };
  if (!chosen) return { mode: null, error: MODE_ERROR };
  if (!offered.includes(chosen)) return { mode: null, error: MODE_NOT_OFFERED };
  return { mode: chosen, error: null };
}

const isValidPhone = (phone: string): boolean => {
  if (!/^\+?[0-9][0-9 ().-]*$/.test(phone)) return false;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 6 && digits.length <= 15;
};

const FIELD_MESSAGES = {
  tableTooLong: `La mesa admite hasta ${MAX_TABLE_NUMBER} caracteres.`,
  addressRequired: 'Ingresá la dirección de entrega.',
  addressTooLong: `La dirección admite hasta ${MAX_DELIVERY_ADDRESS} caracteres.`,
  floorTooLong: `El piso o referencia admite hasta ${MAX_DELIVERY_FLOOR} caracteres.`,
  phoneRequired: 'Ingresá el teléfono de contacto.',
  phoneTooLong: `El teléfono admite hasta ${MAX_DELIVERY_PHONE} caracteres.`,
  phoneInvalid: PHONE_EXAMPLE,
  notAllowed: 'Ese dato no corresponde al modo de entrega elegido.',
} as const;

export function validateDeliveryFields(
  mode: DeliveryMode | null | undefined,
  form: DeliveryForm,
): DeliveryFieldErrors {
  const errors: DeliveryFieldErrors = {};
  if (!mode) {
    errors.delivery_mode = MODE_ERROR;
    return errors;
  }
  if (mode === 'en_el_local') {
    if (form.tableNumber.trim().length > MAX_TABLE_NUMBER) errors.table_number = FIELD_MESSAGES.tableTooLong;
    return errors;
  }
  if (mode !== 'envio') return errors;

  const address = form.address.trim();
  const floor = form.floor.trim();
  const phone = form.phone.trim();
  if (!address) errors.delivery_address = FIELD_MESSAGES.addressRequired;
  else if (address.length > MAX_DELIVERY_ADDRESS) errors.delivery_address = FIELD_MESSAGES.addressTooLong;
  if (floor.length > MAX_DELIVERY_FLOOR) errors.delivery_floor = FIELD_MESSAGES.floorTooLong;
  if (!phone) errors.delivery_phone = FIELD_MESSAGES.phoneRequired;
  else if (phone.length > MAX_DELIVERY_PHONE) errors.delivery_phone = FIELD_MESSAGES.phoneTooLong;
  else if (!isValidPhone(phone)) errors.delivery_phone = FIELD_MESSAGES.phoneInvalid;
  return errors;
}

/** Solo los campos del modo elegido; nunca viaja el costo de envío. */
export function buildDeliveryPayload(mode: DeliveryMode, form: DeliveryForm): DeliveryPayload {
  if (mode === 'en_el_local') {
    const table = form.tableNumber.trim();
    return { delivery_mode: mode, ...(table ? { table_number: table } : {}) };
  }
  if (mode === 'envio') {
    const address = form.address.trim();
    const floor = form.floor.trim();
    const phone = form.phone.trim();
    return {
      delivery_mode: mode,
      delivery_address: address,
      ...(floor ? { delivery_floor: floor } : {}),
      delivery_phone: phone,
    };
  }
  return { delivery_mode: mode };
}

export type DeliveryResolution = {
  mode: DeliveryMode | null;
  payload: DeliveryPayload | null;
  fieldErrors: DeliveryFieldErrors;
  error: string | null;
};

export function resolveDelivery(
  offered: readonly DeliveryMode[],
  chosen: DeliveryMode | null | undefined,
  form: DeliveryForm,
): DeliveryResolution {
  const choice = chooseDeliveryMode(offered, chosen);
  if (choice.error || !choice.mode) {
    const fieldErrors: DeliveryFieldErrors = { delivery_mode: choice.error ?? MODE_ERROR };
    return { mode: null, payload: null, fieldErrors, error: fieldErrors.delivery_mode ?? null };
  }
  const fieldErrors = validateDeliveryFields(choice.mode, form);
  const error = (Object.values(fieldErrors)[0] as string | undefined) ?? null;
  if (error) return { mode: choice.mode, payload: null, fieldErrors, error };
  return { mode: choice.mode, payload: buildDeliveryPayload(choice.mode, form), fieldErrors: {}, error: null };
}

/** Errores por campo de un 400 INVALID_DELIVERY (details [{ field, reason }]). */
export function deliveryErrorsFromApi(error: ApiError): DeliveryFieldErrors {
  const errors: DeliveryFieldErrors = {};
  for (const detail of error.details) {
    const field = detail.field;
    if (
      field !== 'delivery_mode' &&
      field !== 'table_number' &&
      field !== 'delivery_address' &&
      field !== 'delivery_floor' &&
      field !== 'delivery_phone'
    ) {
      continue;
    }
    const reason = detail.reason;
    if (reason === 'not_allowed') {
      errors[field] = FIELD_MESSAGES.notAllowed;
      continue;
    }
    if (field === 'delivery_mode') {
      errors[field] = reason === 'invalid' ? 'Ese modo de entrega no es válido.' : MODE_ERROR;
    } else if (field === 'table_number') {
      errors[field] = FIELD_MESSAGES.tableTooLong;
    } else if (field === 'delivery_address') {
      errors[field] = reason === 'too_long' ? FIELD_MESSAGES.addressTooLong : FIELD_MESSAGES.addressRequired;
    } else if (field === 'delivery_floor') {
      errors[field] = FIELD_MESSAGES.floorTooLong;
    } else {
      errors[field] =
        reason === 'too_long'
          ? FIELD_MESSAGES.phoneTooLong
          : reason === 'required'
            ? FIELD_MESSAGES.phoneRequired
            : FIELD_MESSAGES.phoneInvalid;
    }
  }
  return errors;
}

/** Importe del envío en centavos que se suma al total: solo en envío y solo si es mayor a 0. */
export function shippingCents(
  mode: DeliveryMode | null | undefined,
  shippingAmount: string | null | undefined,
): number {
  if (mode !== 'envio' || shippingAmount === null || shippingAmount === undefined) return 0;
  const cents = parsePriceCents(shippingAmount);
  return cents !== null && cents > 0 ? cents : 0;
}

export function totalWithShipping(
  productsCents: number,
  mode: DeliveryMode | null | undefined,
  shippingAmount: string | null | undefined,
): number {
  return productsCents + shippingCents(mode, shippingAmount);
}

export type ShippingDisplay = { label: string; amount: string | null };

/** Línea de envío lista para mostrar: monto, "Envío gratis" o "El envío se coordina con el local". */
export function shippingDisplay(
  mode: DeliveryMode | null | undefined,
  shippingAmount: string | null | undefined,
): ShippingDisplay | null {
  if (mode !== 'envio') return null;
  if (shippingAmount === null || shippingAmount === undefined) {
    return { label: 'El envío se coordina con el local', amount: null };
  }
  const cents = parsePriceCents(shippingAmount) ?? 0;
  if (cents <= 0) return { label: 'Envío gratis', amount: null };
  return { label: 'Envío', amount: formatCents(cents) };
}

export type OrderMoney = { productsCents: number; shippingCents: number; totalCents: number };

/** Desglose de una orden creada: el total del servidor ya incluye el envío cobrado. */
export function orderTotals(
  total: string,
  mode: DeliveryMode | null | undefined,
  shippingAmount: string | null | undefined,
): OrderMoney | null {
  const totalCents = parsePriceCents(total);
  if (totalCents === null) return null;
  const shipped = shippingCents(mode, shippingAmount);
  return { productsCents: totalCents - shipped, shippingCents: shipped, totalCents };
}

/** Etiqueta compacta para el listado de órdenes; null en órdenes anteriores a la entrega 2. */
export function orderModeLabel(order: {
  delivery_mode?: DeliveryMode | null;
  table_number?: string | null;
}): string | null {
  if (order.delivery_mode === 'en_el_local') {
    const table = order.table_number?.trim();
    if (!table) return 'En el local';
    return /^mesa\b/i.test(table) ? table : `Mesa ${table}`;
  }
  if (order.delivery_mode === 'retiro') return 'Retiro';
  if (order.delivery_mode === 'envio') return 'Envío';
  return null;
}

/** Monto de envío del formulario de Ajustes: vacío = a coordinar, 0 = gratis. */
export function parseShippingInput(input: string): { value: string | null; error: string | null } {
  const text = input.trim();
  if (!text) return { value: null, error: null };
  const value = parseMoney(text);
  return value === null
    ? { value: null, error: 'Ingresá un monto válido, por ejemplo 500 o 1500,50.' }
    : { value, error: null };
}

export function shippingToInput(shipping: string | null | undefined): string {
  return shipping ? priceToInput(shipping) : '';
}

export type StoreDeliverySettings = {
  dineIn: boolean;
  pickup: boolean;
  delivery: boolean;
  shipping: string;
  openingHours: AvailabilitySlot[];
};

export type StoreDeliveryValidation = {
  deliveryError: string | null;
  shippingError: string | null;
  hoursError: string | null;
  shippingValue: string | null;
};

export function validateStoreDelivery(settings: StoreDeliverySettings): StoreDeliveryValidation {
  const deliveryError =
    !settings.dineIn && !settings.pickup && !settings.delivery
      ? 'El local tiene que ofrecer al menos un modo de entrega.'
      : null;
  const parsed = parseShippingInput(settings.shipping);
  const shippingError = settings.delivery ? parsed.error : null;
  let hoursError: string | null = null;
  if (!settings.openingHours.every(isValidAvailabilitySlot)) {
    hoursError = 'El fin de cada horario debe ser posterior al inicio.';
  } else if (findOverlap(settings.openingHours)) {
    hoursError = 'Hay horarios de atención que se superponen.';
  }
  return { deliveryError, shippingError, hoursError, shippingValue: parsed.value };
}

const sameShippingAmount = (a: string | null, b: string | null): boolean => {
  if (a === null || b === null) return a === b;
  const ca = parsePriceCents(a);
  const cb = parsePriceCents(b);
  return ca !== null && cb !== null ? ca === cb : a === b;
};

export type DeliverySnapshot = {
  delivery_modes: readonly DeliveryMode[];
  shipping_amount: string | null;
  opening_hours: AvailabilitySlot[];
  timezone: string;
};

export type CatalogChange = 'closed' | 'mode_not_offered' | 'shipping_changed' | null;

/** Compara lo que mostraba la pantalla al confirmar contra el catálogo releído justo antes del alta. */
export function catalogChangeBeforeOrder({
  mode,
  shown,
  fresh,
  now,
  enforceOpeningHours = true,
}: {
  mode: DeliveryMode;
  shown: DeliverySnapshot;
  fresh: DeliverySnapshot;
  now: Date;
  enforceOpeningHours?: boolean;
}): CatalogChange {
  if (enforceOpeningHours && !isStoreOpen(fresh.opening_hours, now, fresh.timezone)) return 'closed';
  if (!fresh.delivery_modes.includes(mode)) return 'mode_not_offered';
  if (mode === 'envio' && !sameShippingAmount(shown.shipping_amount, fresh.shipping_amount)) {
    return 'shipping_changed';
  }
  return null;
}

export function catalogChangeMessage(
  change: Exclude<CatalogChange, null>,
  fresh: DeliverySnapshot,
  now: Date,
): string {
  if (change === 'closed') {
    const next = nextOpeningAt(fresh.opening_hours, now, fresh.timezone);
    return storeClosedErrorMessage(next?.toISOString() ?? null, now, fresh.timezone);
  }
  if (change === 'mode_not_offered') return 'El local ya no ofrece ese modo de entrega. Elegí otro.';
  return 'Cambió el costo de envío. Revisá el total y volvé a confirmar.';
}

export const REVALIDATE_ERROR_MESSAGE = 'No pudimos verificar el local. Revisá la conexión e intentá nuevamente.';

export function deliverySettingsDirty(
  settings: StoreDeliverySettings,
  store: {
    dine_in_enabled: boolean;
    pickup_enabled: boolean;
    delivery_enabled: boolean;
    shipping_amount: string | null;
    opening_hours: AvailabilitySlot[];
  },
): boolean {
  if (
    settings.dineIn !== store.dine_in_enabled ||
    settings.pickup !== store.pickup_enabled ||
    settings.delivery !== store.delivery_enabled
  ) {
    return true;
  }
  if (settings.delivery) {
    const parsed = parseShippingInput(settings.shipping);
    if (parsed.error || !sameShippingAmount(parsed.value, store.shipping_amount)) return true;
  }
  return JSON.stringify(sortSlots(settings.openingHours)) !== JSON.stringify(sortSlots(store.opening_hours));
}
