import type { ConditionalPrice } from "src/shared/domain/pricing";
import type { AvailabilitySlot } from "src/shared/domain/schedule";

export class Product {
    product_id: string;
    store_id: string;
    category_id: string;
    name: string;
    description: string | null;
    price: string;
    image_path: string | null;
    is_available: boolean;
    sort_order: number;
    sku: string | null;
    // Codigos de etiqueta ordenados por tags.sort_order.
    tags: string[];
    // Franjas ordenadas por days, start y end; [] = siempre disponible.
    slots: AvailabilitySlot[];
    // Precios condicionados en orden canonico; [] = solo el base.
    prices: ConditionalPrice[];
    created_at: Date;
    updated_at: Date;
}

// Cada precio viaja siempre con from/to y slots definidos (null/[] = abierto).
export const toProductResponse = ({ image_path, slots, prices, ...product }: Product) => ({
    ...product,
    slots: slots ?? [],
    prices: (prices ?? []).map((price) => ({
        ...price,
        from: price.from ?? null,
        to: price.to ?? null,
        slots: price.slots ?? [],
    })),
    image_url: image_path ? `/media/${image_path}` : null,
});
