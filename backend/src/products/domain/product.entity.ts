import type { ProductOptionGroup } from "src/option-groups/domain/option-group.entity";
import type { ConditionalPrice } from "src/shared/domain/pricing";
import type { AvailabilitySlot } from "src/shared/domain/schedule";

export class Product {
    product_id: string;
    category_id: string;
    name: string;
    description: string | null;
    price: string;
    image_path: string | null;
    sku: string | null;
    // Codigos de etiqueta ordenados por tags.sort_order.
    tags: string[];
    // Franjas ordenadas por days, start y end; [] = siempre disponible.
    slots: AvailabilitySlot[];
    // Precios condicionados en orden canonico; [] = solo el base.
    prices: ConditionalPrice[];
    // Grupos de opciones asignados, en el orden del producto; [] = sin grupos.
    option_groups: ProductOptionGroup[];
    // Estado por local: solo viaja en los listados consultados con store_id.
    sold_out?: boolean;
    created_at: Date;
    updated_at: Date;
}

// Cada precio viaja siempre con from/to y slots definidos (null/[] = abierto). sold_out solo si aplica.
export const toProductResponse = ({ image_path, slots, prices, option_groups, sold_out, ...product }: Product) => ({
    ...product,
    slots: slots ?? [],
    prices: (prices ?? []).map((price) => ({
        ...price,
        from: price.from ?? null,
        to: price.to ?? null,
        slots: price.slots ?? [],
    })),
    option_groups: option_groups ?? [],
    ...(sold_out === undefined ? {} : { sold_out }),
    image_url: image_path ? `/media/${image_path}` : null,
});
