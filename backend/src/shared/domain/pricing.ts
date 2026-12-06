import { HttpException } from "@nestjs/common";
import { compareSlots, isWithinSlots, slotsOverlap, validateSlots, type AvailabilitySlot } from "./schedule";
import { invalidPrice, priceOverlap } from "./pricing.errors";

export const PRICE_RE = /^[0-9]{1,7}(\.[0-9]{1,2})?$/;   // idéntica a product.dto.ts:14
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PRICES_PER_PRODUCT = 20;
export const MAX_PRICE_SLOTS = 10;

// Precio condicionado: fechas inclusivas [from, to] (null = abierto) y franjas ([] = todo el dia).
export interface ConditionalPrice {
    amount: string;
    from: string | null;
    to: string | null;
    slots: AvailabilitySlot[];
}

// Forma de entrada del contrato: from/to y slots pueden faltar; se normalizan antes de validar.
export type ConditionalPriceInput = Omit<ConditionalPrice, 'from' | 'to' | 'slots'> & {
    from?: string | null;
    to?: string | null;
    slots?: AvailabilitySlot[] | null;
};

// Ausente o null = abierto en fechas y sin franjas; deja la forma estable del contrato.
export const normalizePrices = (prices: ConditionalPriceInput[]): ConditionalPrice[] =>
    prices.map((p) => ({ amount: p.amount, from: p.from ?? null, to: p.to ?? null, slots: p.slots ?? [] }));

// Validez de calendario real (rechaza 2026-02-30); espejo de la regla del DTO/mobile.
export const isValidCalendarDate = (value: string): boolean => {
    if (!DATE_RE.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
};

// maxStart: null = -infinito; minEnd: null = +infinito. YYYY-MM-DD compara correctamente como texto.
const maxStart = (a: string | null, b: string | null) => a === null ? b : b === null ? a : (a > b ? a : b);
const minEnd = (a: string | null, b: string | null) => a === null ? b : b === null ? a : (a < b ? a : b);

// Dos rangos de fechas inclusivos se intersecan si [maxStart, minEnd] no es vacio.
export const dateRangesOverlap = (a: Pick<ConditionalPrice, 'from' | 'to'>, b: Pick<ConditionalPrice, 'from' | 'to'>): boolean => {
    const lo = maxStart(a.from, b.from);
    const hi = minEnd(a.to, b.to);
    if (lo === null || hi === null) return true; // un lado abierto por ambos extremos: siempre se cruzan
    return lo <= hi;
};

// Sin franjas = todo el dia (cruza con cualquier franja); con franjas, cualquier par solapado.
export const timeWindowsOverlap = (a: AvailabilitySlot[], b: AvailabilitySlot[]): boolean =>
    a.length === 0 || b.length === 0 || a.some((x) => b.some((y) => slotsOverlap(x, y)));

export const pricesOverlap = (a: ConditionalPrice, b: ConditionalPrice): boolean =>
    dateRangesOverlap(a, b) && timeWindowsOverlap(a.slots, b.slots);

// Primer par de indices de precios que se solapa, o null.
export const findPriceOverlap = (prices: ConditionalPrice[]): [number, number] | null => {
    for (let i = 0; i < prices.length; i++)
        for (let j = i + 1; j < prices.length; j++)
            if (pricesOverlap(prices[i], prices[j])) return [i, j];
    return null;
};

// Los errores de franjas de F2 suman el indice del precio sin cambiar su forma.
const withPriceIndex = <T>(priceIndex: number, validate: () => T): T => {
    try {
        return validate();
    } catch (error) {
        if (error instanceof HttpException) {
            const response = error.getResponse();
            if (typeof response === 'object' && response !== null) {
                (response as { details?: object }).details = {
                    ...(response as { details?: object }).details,
                    price_index: priceIndex,
                };
            }
        }
        throw error;
    }
};

// Regla del conjunto: cada precio necesita fechas o franjas (from<=to); las franjas validan con F2;
// y no puede haber solape entre precios (PRICE_OVERLAP con los indices del par).
export const validatePrices = (prices: ConditionalPrice[]): void => {
    for (let i = 0; i < prices.length; i++) {
        const p = prices[i];
        if (p.from !== null && p.to !== null && p.from > p.to) throw invalidPrice(i);
        if (p.from === null && p.to === null && p.slots.length === 0) throw invalidPrice(i); // "sin fechas ni franjas"
        withPriceIndex(i, () => validateSlots(p.slots)); // INVALID_SLOT / SLOT_OVERLAP (indices dentro de ese precio)
    }
    const overlap = findPriceOverlap(prices);
    if (overlap) throw priceOverlap(overlap);
};

// Aplica si la fecha local cae en [from, to] y la franja cubre el dia/hora. [] = todo el dia.
export const priceApplies = (p: ConditionalPrice, date: string, dayBit: number, time: string): boolean => {
    if (p.from !== null && date < p.from) return false;
    if (p.to !== null && date > p.to) return false;
    return p.slots.length === 0 || isWithinSlots(p.slots, dayBit, time);
};

// Vigente: el condicionado que aplica (los validos no se solapan, asi que a lo sumo uno), o null.
export const selectActivePrice = (prices: ConditionalPrice[], date: string, dayBit: number, time: string): ConditionalPrice | null =>
    prices.find((p) => priceApplies(p, date, dayBit, time)) ?? null;

// Monto a cobrar/mostrar: el condicionado que aplica o el base.
export const effectivePriceAmount = (basePrice: string, prices: ConditionalPrice[], date: string, dayBit: number, time: string): string =>
    selectActivePrice(prices, date, dayBit, time)?.amount ?? basePrice;

// Orden canonico del contrato: from asc (null primero), to asc (null ultimo), amount asc, franjas.
const slotKey = (slots: AvailabilitySlot[]) => slots.map((s) => `${s.days}:${s.start}:${s.end}`).join('|');
// '9999-12-31' representa "sin fin" para que el null quede ultimo en orden ascendente.
export const comparePrices = (a: ConditionalPrice, b: ConditionalPrice) =>
    (a.from ?? '').localeCompare(b.from ?? '') ||
    (a.to ?? '9999-12-31').localeCompare(b.to ?? '9999-12-31') ||
    Number(a.amount) - Number(b.amount) ||
    slotKey(a.slots).localeCompare(slotKey(b.slots));

// Forma estructural minima de los links de repositorio (products y orders), sin acoplarlos entre si.
export interface PriceLink {
    product_id: string;
    price_id: string;
    amount: string;
    from: string | null;
    to: string | null;
}

export interface PriceSlotLink {
    price_id: string;
    days: number;
    start: string;
    end: string;
}

// Ensambla los condicionados de cada producto con sus franjas, en el orden canonico del contrato.
export const groupPricesByProduct = (priceLinks: PriceLink[], slotLinks: PriceSlotLink[]): Map<string, ConditionalPrice[]> => {
    const byProduct = new Map<string, ConditionalPrice[]>();
    const byId = new Map<string, ConditionalPrice>();
    for (const link of priceLinks) {
        const price: ConditionalPrice = { amount: link.amount, from: link.from, to: link.to, slots: [] };
        byId.set(link.price_id, price);
        const prices = byProduct.get(link.product_id) ?? [];
        prices.push(price);
        byProduct.set(link.product_id, prices);
    }
    for (const link of slotLinks) {
        byId.get(link.price_id)?.slots.push({ days: link.days, start: link.start, end: link.end });
    }
    for (const prices of byProduct.values()) {
        for (const price of prices) {
            price.slots.sort(compareSlots);
        }
        prices.sort(comparePrices);
    }
    return byProduct;
};
