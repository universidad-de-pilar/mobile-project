import type { AvailabilitySlot } from "src/shared/domain/schedule";

export class Category {
    category_id: string;
    store_id: string;
    name: string;
    sort_order: number;
    // Franjas ordenadas por days, start y end; [] = siempre disponible.
    slots: AvailabilitySlot[];
    created_at: Date;
    updated_at: Date;
}
