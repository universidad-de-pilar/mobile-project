import type { ProductOptionGroupLink, ProductOptionLink } from "src/option-groups/domain/option-group.entity";
import type { ConditionalPrice } from "src/shared/domain/pricing";
import type { AvailabilitySlot } from "src/shared/domain/schedule";
import { Product } from "./product.entity";
import type { ComboStructure, ComboStructureRow, ProductType } from "./product-combo";
import { Tag } from "./product-tag";

export const PRODUCT_REPOSITORY = Symbol('PRODUCT_REPOSITORY')

export interface ProductFilters {
    // Con store_id se listan los productos del menu de ese local (con sold_out); sin el, los del tenant.
    store_id?: string;
    category_id?: string;
}

export interface CreateProductData {
    category_id: string;
    name: string;
    description: string | null;
    price: string;
    sku: string;
    product_type?: ProductType;
    // Codigos ya validados; el repositorio reemplaza el conjunto dentro de la misma transaccion.
    tag_codes?: string[];
    // Franjas ya validadas; ausente equivale a [] en el alta.
    slots?: AvailabilitySlot[];
    // Precios ya validados; ausente equivale a [] en el alta.
    prices?: ConditionalPrice[];
    // Ids ya validados; el orden del arreglo es el sort_order del producto. Ausente equivale a [].
    option_group_ids?: string[];
    // Estructura ya validada; ausente equivale a sin estructura en el alta.
    combo?: ComboStructure;
}

export interface UpdateProductData {
    category_id?: string;
    name?: string;
    description?: string | null;
    price?: string;
    sku?: string;
    product_type?: ProductType;
    // undefined = sin cambios; [] = dejar el producto sin etiquetas.
    tag_codes?: string[];
    // undefined = sin cambios; [] = dejar el producto sin franjas.
    slots?: AvailabilitySlot[];
    // undefined = sin cambios; [] = dejar el producto solo con el precio base.
    prices?: ConditionalPrice[];
    // undefined = sin cambios; [] = quitar todos los grupos.
    option_group_ids?: string[];
    // undefined = sin cambios; null = borrar la estructura (cambio a simple); [] = sin slots.
    combo?: ComboStructure | null;
    // Set only by the image use cases, never by the PATCH DTO.
    image_path?: string | null;
}

// Hijos por id con agotado del local, sin JOIN al menu (un hijo puede no estar en el menu, D1).
export interface ProductSummary {
    product_id: string;
    name: string;
    image_path: string | null;
    category_id: string;
    product_type: ProductType;
    sold_out: boolean;
}

export interface CatalogLine {
    category_id: string;
    category_name: string;
    product_id: string;
    name: string;
    description: string | null;
    price: string;
    image_path: string | null;
}

export interface ProductTagLink {
    product_id: string;
    tag_code: string;
}

export interface ProductSlotLink {
    product_id: string;
    days: number;
    start: string;
    end: string;
}

export interface CategorySlotLink {
    category_id: string;
    days: number;
    start: string;
    end: string;
}

export interface ProductPriceLink {
    product_id: string;
    price_id: string;
    amount: string;
    from: string | null;
    to: string | null;
}

export interface ProductPriceSlotLink {
    price_id: string;
    days: number;
    start: string;
    end: string;
}

export interface IProductRepository{
    findAll(tenantId:string, filters:ProductFilters):Promise<Product[]>;
    findOne(tenantId:string, productId:string):Promise<Product | null>;
    findCatalog(tenantId:string, storeId:string):Promise<CatalogLine[]>;
    isCategoryOfTenant(tenantId:string, categoryId:string):Promise<boolean>;
    skuTaken(tenantId:string, sku:string, exceptProductId?:string):Promise<boolean>;
    create(tenantId:string, data:CreateProductData):Promise<Product>;
    update(tenantId:string, productId:string, data:UpdateProductData):Promise<Product | null>;
    delete(tenantId:string, productId:string):Promise<Product | null>;
    // Agotado por local: alta = INSERT idempotente, baja = DELETE. Ausencia de fila = disponible.
    setSoldOut(tenantId:string, productId:string, storeId:string, soldOut:boolean):Promise<void>;
    listTags():Promise<Tag[]>;
    findTagsByProductIds(tenantId:string, productIds:string[]):Promise<ProductTagLink[]>;
    // Una sola consulta por lote (sin N+1); start/end como "HH:MM".
    findSlotsByProductIds(tenantId:string, productIds:string[]):Promise<ProductSlotLink[]>;
    // El catalogo publico resuelve las franjas de categoria desde el modulo de productos (sin acoplar a categories).
    findSlotsByCategoryIds(tenantId:string, categoryIds:string[]):Promise<CategorySlotLink[]>;
    // Precios condicionados por lote (sin N+1); valid_from/valid_to como YYYY-MM-DD.
    findPricesByProductIds(tenantId:string, productIds:string[]):Promise<ProductPriceLink[]>;
    findPriceSlotsByPriceIds(tenantId:string, priceIds:string[]):Promise<ProductPriceSlotLink[]>;
    // Asignaciones producto -> grupo por lote, en el orden del producto (sin N+1).
    findOptionGroupsByProductIds(tenantId:string, productIds:string[]):Promise<ProductOptionGroupLink[]>;
    // Opciones de un lote de grupos (activas e inactivas); el consumidor decide que exponer.
    findOptionsByGroupIds(tenantId:string, groupIds:string[]):Promise<ProductOptionLink[]>;
    // Existencia y tipo de los grupos del tenant, para validar la asignacion.
    findOwnedOptionGroups(tenantId:string, groupIds:string[]):Promise<{ group_id: string; kind: string }[]>;
    // Estructura de los combos por lote (slots + items + nombre del hijo), sin N+1.
    findComboStructuresByProductIds(tenantId:string, productIds:string[]):Promise<ComboStructureRow[]>;
    // Productos por id con agotado del local y sin JOIN al menu. storeId null = sin agotado.
    findProductsByIds(tenantId:string, storeId:string | null, productIds:string[]):Promise<ProductSummary[]>;
    // Cantidad de combos distintos que usan el producto como hijo (F6-N1 / borrado protegido).
    countCombosUsingProduct(tenantId:string, productId:string):Promise<number>;
}
