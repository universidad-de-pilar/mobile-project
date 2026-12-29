import type { AvailabilitySlot } from "src/shared/domain/schedule";

export interface StoreRow {
    store_id: string;
    name: string;
    slug: string;
    address: string | null;
    phone: string | null;
    whatsapp_number: string | null;
    // Zona horaria IANA del local; default America/Argentina/Buenos_Aires en la base.
    timezone: string;
    dine_in_enabled: boolean;
    pickup_enabled: boolean;
    delivery_enabled: boolean;
    shipping_amount: string | null;
    // Horarios de atencion en hora local, ordenados; [] = siempre abierto.
    opening_hours: AvailabilitySlot[];
    is_active: boolean;
    created_at: Date;
}

export type StorePatch = Partial<Pick<StoreRow, 'name' | 'address' | 'phone' | 'whatsapp_number' | 'timezone'>> & {
    dine_in_enabled?: boolean;
    pickup_enabled?: boolean;
    delivery_enabled?: boolean;
    // undefined = sin cambios; null borra el costo de envio.
    shipping_amount?: string | null;
    // undefined = sin cambios; [] = siempre abierto.
    opening_hours?: AvailabilitySlot[];
};

export interface IStoreRepository {
    list(tenantId: string): Promise<StoreRow[]>;
    findById(tenantId: string, storeId: string): Promise<StoreRow | null>;
    update(tenantId: string, storeId: string, patch: StorePatch): Promise<StoreRow | null>;
}

export const STORE_REPOSITORY = Symbol('STORE_REPOSITORY');
