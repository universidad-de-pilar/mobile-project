import type { StoreRow } from "./store.repository";

export type StoreModeFlags = Pick<StoreRow, 'dine_in_enabled' | 'pickup_enabled' | 'delivery_enabled'>;

// Modos que quedarian habilitados al aplicar el patch sobre la fila actual bloqueada.
export const keepsDeliveryMode = (current: StoreModeFlags, patch: Partial<StoreModeFlags>): boolean =>
    (patch.dine_in_enabled ?? current.dine_in_enabled)
    || (patch.pickup_enabled ?? current.pickup_enabled)
    || (patch.delivery_enabled ?? current.delivery_enabled);
