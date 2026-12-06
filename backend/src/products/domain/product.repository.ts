import type { ConditionalPrice } from "src/shared/domain/pricing";
import type { AvailabilitySlot } from "src/shared/domain/schedule";
import { Product } from "./product.entity";
import { Tag } from "./product-tag";

export const PRODUCT_REPOSITORY = Symbol('PRODUCT_REPOSITORY')

export interface ProductFilters {
    store_id: string;
    category_id?: string;
    is_available?: boolean;
}

export interface CreateProductData {
    store_id: string;
    category_id: string;
    name: string;
    description: string | null;
    price: string;
    is_available: boolean;
    sort_order: number;
    sku: string;
    // Codigos ya validados; el repositorio reemplaza el conjunto dentro de la misma transaccion.
    tag_codes?: string[];
    // Franjas ya validadas; ausente equivale a [] en el alta.
    slots?: AvailabilitySlot[];
    // Precios ya validados; ausente equivale a [] en el alta.
    prices?: ConditionalPrice[];
}

export interface UpdateProductData {
    category_id?: string;
    name?: string;
    description?: string | null;
    price?: string;
    is_available?: boolean;
    sort_order?: number;
    sku?: string;
    // undefined = sin cambios; [] = dejar el producto sin etiquetas.
    tag_codes?: string[];
    // undefined = sin cambios; [] = dejar el producto sin franjas.
    slots?: AvailabilitySlot[];
    // undefined = sin cambios; [] = dejar el producto solo con el precio base.
    prices?: ConditionalPrice[];
    // Set only by the image use cases, never by the PATCH DTO.
    image_path?: string | null;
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
    countByStore(tenantId:string, storeId:string):Promise<number>;
    isCategoryOfStore(tenantId:string, categoryId:string, storeId:string):Promise<boolean>;
    skuTaken(tenantId:string, sku:string, exceptProductId?:string):Promise<boolean>;
    create(tenantId:string, data:CreateProductData):Promise<Product>;
    update(tenantId:string, productId:string, data:UpdateProductData):Promise<Product | null>;
    delete(tenantId:string, productId:string):Promise<Product | null>;
    listTags():Promise<Tag[]>;
    findTagsByProductIds(tenantId:string, productIds:string[]):Promise<ProductTagLink[]>;
    // Una sola consulta por lote (sin N+1); start/end como "HH:MM".
    findSlotsByProductIds(tenantId:string, productIds:string[]):Promise<ProductSlotLink[]>;
    // El catalogo publico resuelve las franjas de categoria desde el modulo de productos (sin acoplar a categories).
    findSlotsByCategoryIds(tenantId:string, categoryIds:string[]):Promise<CategorySlotLink[]>;
    // Precios condicionados por lote (sin N+1); valid_from/valid_to como YYYY-MM-DD.
    findPricesByProductIds(tenantId:string, productIds:string[]):Promise<ProductPriceLink[]>;
    findPriceSlotsByPriceIds(tenantId:string, priceIds:string[]):Promise<ProductPriceSlotLink[]>;
}
