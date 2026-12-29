import { deliveryModeNotOffered, invalidDelivery, type InvalidDeliveryDetail } from "./order.errors";

export const DELIVERY_MODES = ['en_el_local', 'retiro', 'envio'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export const MAX_TABLE_NUMBER = 20;
export const MAX_DELIVERY_ADDRESS = 255;
export const MAX_DELIVERY_FLOOR = 100;
export const MAX_DELIVERY_PHONE = 30;

// Ausentes equivalen a los defaults de la base: solo "En el local".
export interface StoreDeliveryConfig {
    dine_in_enabled?: boolean;
    pickup_enabled?: boolean;
    delivery_enabled?: boolean;
    shipping_amount?: string | null;
}

export interface DeliveryInput {
    delivery_mode?: DeliveryMode | null;
    table_number?: string | null;
    delivery_address?: string | null;
    delivery_floor?: string | null;
    delivery_phone?: string | null;
}

export interface ResolvedOrderDelivery {
    delivery_mode: DeliveryMode;
    table_number: string | null;
    delivery_address: string | null;
    delivery_floor: string | null;
    delivery_phone: string | null;
    shipping_amount: string | null;
}

export const offeredDeliveryModes = (store: StoreDeliveryConfig): DeliveryMode[] => {
    const modes: DeliveryMode[] = [];
    if (store.dine_in_enabled ?? true) modes.push('en_el_local');
    if (store.pickup_enabled ?? false) modes.push('retiro');
    if (store.delivery_enabled ?? false) modes.push('envio');
    return modes;
};

const normalizeText = (value: string | null | undefined): string | null => {
    if (value === null || value === undefined) return null;
    const trimmed = value.trim();
    return trimmed.length === 0 ? null : trimmed;
};

// Acepta formatos locales usuales ("11 2345-6789", "+54 9 11 2345-6789") sin exigir E.164.
const isValidPhone = (phone: string) => {
    if (!/^\+?[0-9][0-9 ().-]*$/.test(phone)) return false;
    const digits = phone.replace(/\D/g, '');
    return digits.length >= 6 && digits.length <= 15;
};

const isDeliveryMode = (value: string): value is DeliveryMode =>
    (DELIVERY_MODES as readonly string[]).includes(value);

export function resolveOrderDelivery(store: StoreDeliveryConfig, input: DeliveryInput): ResolvedOrderDelivery {
    const offered = offeredDeliveryModes(store);
    let mode: DeliveryMode;
    if (input.delivery_mode !== undefined && input.delivery_mode !== null) {
        if (!isDeliveryMode(input.delivery_mode)) {
            throw invalidDelivery([{ field: 'delivery_mode', reason: 'invalid' }]);
        }
        if (!offered.includes(input.delivery_mode)) {
            throw deliveryModeNotOffered(input.delivery_mode);
        }
        mode = input.delivery_mode;
    } else if (offered.length === 1 && offered[0] !== 'envio') {
        mode = offered[0];
    } else if (offered.includes('en_el_local')) {
        mode = 'en_el_local';
    } else {
        throw invalidDelivery([{ field: 'delivery_mode', reason: 'required' }]);
    }

    const tableNumber = normalizeText(input.table_number);
    const address = normalizeText(input.delivery_address);
    const floor = normalizeText(input.delivery_floor);
    const phone = normalizeText(input.delivery_phone);

    const details: InvalidDeliveryDetail[] = [];
    if (tableNumber !== null) {
        if (mode !== 'en_el_local') details.push({ field: 'table_number', reason: 'not_allowed' });
        else if (tableNumber.length > MAX_TABLE_NUMBER) details.push({ field: 'table_number', reason: 'too_long' });
    }

    if (address !== null) {
        if (mode !== 'envio') details.push({ field: 'delivery_address', reason: 'not_allowed' });
        else if (address.length > MAX_DELIVERY_ADDRESS) details.push({ field: 'delivery_address', reason: 'too_long' });
    }
    if (floor !== null) {
        if (mode !== 'envio') details.push({ field: 'delivery_floor', reason: 'not_allowed' });
        else if (floor.length > MAX_DELIVERY_FLOOR) details.push({ field: 'delivery_floor', reason: 'too_long' });
    }
    if (phone !== null) {
        if (mode !== 'envio') details.push({ field: 'delivery_phone', reason: 'not_allowed' });
        else if (phone.length > MAX_DELIVERY_PHONE) details.push({ field: 'delivery_phone', reason: 'too_long' });
        else if (!isValidPhone(phone)) details.push({ field: 'delivery_phone', reason: 'invalid' });
    }

    if (mode === 'envio') {
        if (address === null) details.push({ field: 'delivery_address', reason: 'required' });
        if (phone === null) details.push({ field: 'delivery_phone', reason: 'required' });
    }

    if (details.length > 0) {
        throw invalidDelivery(details);
    }

    return {
        delivery_mode: mode,
        table_number: mode === 'en_el_local' ? tableNumber : null,
        delivery_address: mode === 'envio' ? address : null,
        delivery_floor: mode === 'envio' ? floor : null,
        delivery_phone: mode === 'envio' ? phone : null,
        shipping_amount: mode === 'envio' ? (store.shipping_amount ?? null) : null,
    };
}
