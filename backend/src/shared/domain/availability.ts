import { isWithinSlots, toLocalParts, type AvailabilitySlot } from "./schedule";

export interface AvailabilityInput {
    is_available: boolean;
    categorySlots: AvailabilitySlot[]; // [] = sin restriccion
    productSlots: AvailabilitySlot[];  // [] = sin restriccion
}

export interface LocalParts { dayBit: number; time: string }

// Interseccion: is_available manda; categoria y producto restringen con sus franjas (sin franjas = siempre).
// Variante con las partes locales ya calculadas: deja construir Intl una sola vez por pedido.
export const isAvailableAtLocalParts = (input: AvailabilityInput, { dayBit, time }: LocalParts): boolean => {
    if (!input.is_available) return false;
    return isWithinSlots(input.categorySlots, dayBit, time) && isWithinSlots(input.productSlots, dayBit, time);
};

export const isAvailableNow = (input: AvailabilityInput, now: Date, timeZone: string): boolean =>
    isAvailableAtLocalParts(input, toLocalParts(now, timeZone));
