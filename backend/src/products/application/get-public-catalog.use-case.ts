import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { CATALOG_THEME_REPOSITORY, type ICatalogThemeRepository } from "src/catalog-theme/domain/catalog-theme.repository";
import { toPublicTheme } from "src/catalog-theme/domain/theme";
import {
    groupProductOptionGroups, type OptionGroupKind, type OptionGroupSelectionType,
} from "src/option-groups/domain/option-group.entity";
import { groupPricesByProduct, type ConditionalPrice } from "src/shared/domain/pricing";
import { compareSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import type { Tenant } from "src/tenants/domain/tenant.entity";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { PRODUCT_REPOSITORY, type CatalogLine, type IProductRepository } from "../domain/product.repository";
import type { Tag, TagColor } from "../domain/product-tag";

// Grupo inline del catalogo publico: sin is_active ni campos de tiempo, para que el ETag sea estable.
export interface PublicOption {
    option_id: string; name: string; price_delta: string; is_default: boolean; max_quantity: number; sort_order: number;
}

export interface PublicOptionGroup {
    group_id: string; name: string; kind: OptionGroupKind; selection_type: OptionGroupSelectionType;
    min_select: number; max_select: number; options: PublicOption[];
}

export interface PublicProduct {
    product_id: string; name: string; description: string | null; price: string; image_url: string | null; tags: string[]; slots: AvailabilitySlot[];
    // Condicionados sin campos de tiempo: el cliente evalua el vigente con su reloj.
    prices: ConditionalPrice[];
    // Solo opciones activas, en orden canonico determinista; [] = producto sin grupos.
    option_groups: PublicOptionGroup[];
}

export interface PublicTagMeta {
    label: string; icon: string | null; color: TagColor;
}

@Injectable()
export class GetPublicCatalogUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
        @Inject(CATALOG_THEME_REPOSITORY)
        private readonly themeRepository: ICatalogThemeRepository,
    ){}

    async execute(tenant: Pick<Tenant, 'tenant_id' | 'name' | 'slug'>, storeSlug: string){
        const tenantId = tenant.tenant_id;

        const store = await this.tenantRepository.findActiveStoreBySlug(tenantId, storeSlug);
        if (!store){
            throw new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });
        }

        // Las etiquetas y franjas se piden aparte para no tocar la consulta caliente del catalogo ni su indice.
        const [lines, theme, tags] = await Promise.all([
            this.productRepository.findCatalog(tenantId, store.store_id),
            this.themeRepository.find(tenantId),
            this.productRepository.listTags(),
        ]);

        const [tagsByProduct, productSlots, categorySlots, pricesByProduct, optionGroupsByProduct] = await Promise.all([
            this.tagsByProduct(tenantId, lines, tags),
            this.slotsByProduct(tenantId, lines),
            this.slotsByCategory(tenantId, lines),
            this.pricesByProduct(tenantId, lines),
            this.optionGroupsByProduct(tenantId, lines),
        ]);

        // Lines arrive ordered by category then product, so a Map keeps both orders.
        const categories = new Map<string, { category_id: string; name: string; slots: AvailabilitySlot[]; products: PublicProduct[] }>();
        const usedCodes = new Set<string>();
        for (const line of lines){
            let category = categories.get(line.category_id);
            if (!category){
                category = { category_id: line.category_id, name: line.category_name, slots: categorySlots.get(line.category_id) ?? [], products: [] };
                categories.set(line.category_id, category);
            }
            const productTags = tagsByProduct.get(line.product_id) ?? [];
            for (const code of productTags){
                usedCodes.add(code);
            }
            category.products.push({
                product_id: line.product_id,
                name: line.name,
                description: line.description,
                price: line.price,
                image_url: line.image_path ? `/media/${line.image_path}` : null,
                tags: productTags,
                slots: productSlots.get(line.product_id) ?? [],
                prices: pricesByProduct.get(line.product_id) ?? [],
                option_groups: optionGroupsByProduct.get(line.product_id) ?? [],
            });
        }

        return {
            tenant: { name: tenant.name, slug: tenant.slug },
            store,
            categories: [...categories.values()],
            // Solo los codigos usados, ordenados por sort_order: es el contrato publico de las etiquetas.
            tags: this.toTagMeta(tags, usedCodes),
            // Sin tema publicado el cliente usa el tema actual; las imágenes viajan como URL igual que image_url.
            theme: toPublicTheme(theme?.published ?? null),
        };
    }

    // Una sola consulta por lote de vinculos; sin N+1 aunque el catalogo tenga 200 productos.
    private async tagsByProduct(tenantId: string, lines: CatalogLine[], tags: Tag[]): Promise<Map<string, string[]>> {
        const byProduct = new Map<string, string[]>();
        const productIds = [...new Set(lines.map((line) => line.product_id))];
        if (productIds.length === 0){
            return byProduct;
        }

        const links = await this.productRepository.findTagsByProductIds(tenantId, productIds);
        for (const link of links){
            const codes = byProduct.get(link.product_id);
            if (codes){
                codes.push(link.tag_code);
            } else {
                byProduct.set(link.product_id, [link.tag_code]);
            }
        }

        // El orden de presentacion (y del mapa) es tags.sort_order.
        const order = new Map(tags.map((tag, index) => [tag.code, index]));
        for (const codes of byProduct.values()){
            codes.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
        }
        return byProduct;
    }

    private async slotsByProduct(tenantId: string, lines: CatalogLine[]): Promise<Map<string, AvailabilitySlot[]>> {
        const byProduct = new Map<string, AvailabilitySlot[]>();
        const productIds = [...new Set(lines.map((line) => line.product_id))];
        if (productIds.length === 0){
            return byProduct;
        }
        for (const row of await this.productRepository.findSlotsByProductIds(tenantId, productIds)){
            const slots = byProduct.get(row.product_id) ?? [];
            slots.push({ days: row.days, start: row.start, end: row.end });
            byProduct.set(row.product_id, slots);
        }
        for (const slots of byProduct.values()){
            slots.sort(compareSlots);
        }
        return byProduct;
    }

    private async slotsByCategory(tenantId: string, lines: CatalogLine[]): Promise<Map<string, AvailabilitySlot[]>> {
        const byCategory = new Map<string, AvailabilitySlot[]>();
        const categoryIds = [...new Set(lines.map((line) => line.category_id))];
        if (categoryIds.length === 0){
            return byCategory;
        }
        for (const row of await this.productRepository.findSlotsByCategoryIds(tenantId, categoryIds)){
            const slots = byCategory.get(row.category_id) ?? [];
            slots.push({ days: row.days, start: row.start, end: row.end });
            byCategory.set(row.category_id, slots);
        }
        for (const slots of byCategory.values()){
            slots.sort(compareSlots);
        }
        return byCategory;
    }

    // Dos consultas por lote (precios y sus franjas); el orden canonico lo aplica el helper.
    private async pricesByProduct(tenantId: string, lines: CatalogLine[]): Promise<Map<string, ConditionalPrice[]>> {
        const byProduct = new Map<string, ConditionalPrice[]>();
        const productIds = [...new Set(lines.map((line) => line.product_id))];
        if (productIds.length === 0){
            return byProduct;
        }
        const priceLinks = await this.productRepository.findPricesByProductIds(tenantId, productIds);
        const slotLinks = await this.productRepository.findPriceSlotsByPriceIds(tenantId, priceLinks.map((price) => price.price_id));
        return groupPricesByProduct(priceLinks, slotLinks);
    }

    // Dos consultas por lote (asignaciones y opciones); solo se exponen las opciones activas.
    private async optionGroupsByProduct(tenantId: string, lines: CatalogLine[]): Promise<Map<string, PublicOptionGroup[]>> {
        const byProduct = new Map<string, PublicOptionGroup[]>();
        const productIds = [...new Set(lines.map((line) => line.product_id))];
        if (productIds.length === 0){
            return byProduct;
        }
        const groupLinks = await this.productRepository.findOptionGroupsByProductIds(tenantId, productIds);
        const optionLinks = await this.productRepository.findOptionsByGroupIds(
            tenantId,
            [...new Set(groupLinks.map((group) => group.group_id))],
        );
        for (const [productId, groups] of groupProductOptionGroups(groupLinks, optionLinks)){
            byProduct.set(productId, groups.map((group) => ({
                group_id: group.group_id,
                name: group.name,
                kind: group.kind,
                selection_type: group.selection_type,
                min_select: group.min_select,
                max_select: group.max_select,
                options: group.options.filter((option) => option.is_active).map((option) => ({
                    option_id: option.option_id,
                    name: option.name,
                    price_delta: option.price_delta,
                    is_default: option.is_default,
                    max_quantity: option.max_quantity,
                    sort_order: option.sort_order,
                })),
            })));
        }
        return byProduct;
    }

    private toTagMeta(tags: Tag[], usedCodes: Set<string>): Record<string, PublicTagMeta> {
        const meta: Record<string, PublicTagMeta> = {};
        for (const tag of tags){
            if (usedCodes.has(tag.code)){
                meta[tag.code] = { label: tag.label_es, icon: tag.icon, color: tag.color };
            }
        }
        return meta;
    }
}
