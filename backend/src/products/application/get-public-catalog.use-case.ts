import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { CATALOG_THEME_REPOSITORY, type ICatalogThemeRepository } from "src/catalog-theme/domain/catalog-theme.repository";
import { toPublicTheme } from "src/catalog-theme/domain/theme";
import {
    groupProductOptionGroups, type OptionGroupKind, type OptionGroupSelectionType,
} from "src/option-groups/domain/option-group.entity";
import { offeredDeliveryModes } from "src/orders/domain/order-delivery";
import { groupPricesByProduct, type ConditionalPrice } from "src/shared/domain/pricing";
import { compareSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import type { Tenant } from "src/tenants/domain/tenant.entity";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { groupComboStructures, type ProductCombo } from "../domain/product-combo";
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

// Hijo inline del combo: franjas del producto y de su categoria para que el cliente evalue el horario.
export interface PublicComboItem {
    slot_item_id: string; product_id: string; name: string; image_url: string | null; quantity: number;
    price_delta: string; is_default: boolean; sort_order: number; slots: AvailabilitySlot[]; category_slots: AvailabilitySlot[];
    // F6-N8: grupos F5 del hijo, con la misma forma y filtrado que option_groups del producto; [] = sin grupos.
    option_groups: PublicOptionGroup[];
}

export interface PublicComboSlot {
    slot_id: string; name: string; kind: 'fixed' | 'choice'; min_select: number; max_select: number; sort_order: number;
    items: PublicComboItem[];
}

export interface PublicCombo {
    slots: PublicComboSlot[];
}

export interface PublicProduct {
    product_id: string; name: string; description: string | null; price: string; image_url: string | null; tags: string[]; slots: AvailabilitySlot[];
    // Condicionados sin campos de tiempo: el cliente evalua el vigente con su reloj.
    prices: ConditionalPrice[];
    // Solo opciones activas, en orden canonico determinista; [] = producto sin grupos.
    option_groups: PublicOptionGroup[];
    // Estructura del combo (null en los productos simples y en los combos sin slots).
    combo: PublicCombo | null;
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
        const publicStore = {
            store_id: store.store_id,
            name: store.name,
            slug: store.slug,
            timezone: store.timezone,
            delivery_modes: offeredDeliveryModes(store),
            shipping_amount: store.shipping_amount ?? null,
            opening_hours: [...(store.opening_hours ?? [])].sort(compareSlots),
        };

        // Las etiquetas y franjas se piden aparte para no tocar la consulta caliente del catalogo ni su indice.
        const [lines, theme, tags] = await Promise.all([
            this.productRepository.findCatalog(tenantId, store.store_id),
            this.themeRepository.find(tenantId),
            this.productRepository.listTags(),
        ]);

        const catalogProductIds = [...new Set(lines.map((line) => line.product_id))];
        const [tagsByProduct, productSlots, categorySlots, pricesByProduct, optionGroupsByProduct, comboRows] = await Promise.all([
            this.tagsByProduct(tenantId, lines, tags),
            this.slotsByProduct(tenantId, lines),
            this.slotsByCategory(tenantId, lines),
            this.pricesByProduct(tenantId, lines),
            this.optionGroupsByProduct(tenantId, catalogProductIds),
            this.comboStructures(tenantId, lines),
        ]);

        // Hijos de todos los combos: datos, franjas y grupos para excluir los combos bloqueados (F6-D-5).
        const combosByProduct = groupComboStructures(comboRows);
        const childIds = [...new Set([...combosByProduct.values()].flatMap((combo) =>
            combo.slots.flatMap((slot) => slot.items.map((item) => item.product_id))))];
        const childData = await this.comboChildren(tenantId, store.store_id, childIds);
        const combos = this.publicCombos(combosByProduct, childData);

        // Lines arrive ordered by category then product, so a Map keeps both orders.
        const categories = new Map<string, { category_id: string; name: string; slots: AvailabilitySlot[]; products: PublicProduct[] }>();
        const usedCodes = new Set<string>();
        for (const line of lines){
            // Un combo bloqueado por agotado se oculta igual que un producto agotado.
            if (combos.blocked.has(line.product_id)) continue;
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
                combo: combos.byProduct.get(line.product_id) ?? null,
            });
        }

        return {
            tenant: { name: tenant.name, slug: tenant.slug },
            store: publicStore,
            // Una categoria sin productos visibles no se expone (todos sus combos quedaron bloqueados).
            categories: [...categories.values()].filter((category) => category.products.length > 0),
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
    // Compartido por los productos del catalogo y por los hijos de combo (F6-N8), sin N+1.
    private async optionGroupsByProduct(tenantId: string, productIds: string[]): Promise<Map<string, PublicOptionGroup[]>> {
        const byProduct = new Map<string, PublicOptionGroup[]>();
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

    // Una consulta por lote de la estructura de los combos del catalogo.
    private async comboStructures(tenantId: string, lines: CatalogLine[]) {
        const productIds = [...new Set(lines.map((line) => line.product_id))];
        return this.productRepository.findComboStructuresByProductIds(tenantId, productIds);
    }

    // Datos, franjas y grupos de los hijos por lote (sin JOIN al menu: el hijo puede no venderse suelto).
    private async comboChildren(tenantId: string, storeId: string, childIds: string[]) {
        if (childIds.length === 0){
            return {
                children: new Map<string, { product_id: string; name: string; image_path: string | null; category_id: string; sold_out: boolean }>(),
                slots: new Map<string, AvailabilitySlot[]>(),
                categorySlots: new Map<string, AvailabilitySlot[]>(),
                optionGroups: new Map<string, PublicOptionGroup[]>(),
                unpickable: new Set<string>(),
            };
        }
        const children = await this.productRepository.findProductsByIds(tenantId, storeId, childIds);
        const categoryIds = [...new Set(children.map((child) => child.category_id))];
        const [slots, categorySlots, optionGroups] = await Promise.all([
            this.productRepository.findSlotsByProductIds(tenantId, childIds),
            this.productRepository.findSlotsByCategoryIds(tenantId, categoryIds),
            // F6-N8: misma lectura y mapeo que option_groups del producto, por lote para todos los hijos.
            this.optionGroupsByProduct(tenantId, childIds),
        ]);
        // Un grupo obligatorio sin opciones activas suficientes deja al hijo imposible de pedir (F5-D-6).
        const unpickable = new Set<string>();
        for (const [productId, groups] of optionGroups){
            if (groups.some((group) => group.min_select >= 1 && group.options.length < group.min_select)){
                unpickable.add(productId);
            }
        }
        return {
            children: new Map(children.map((child) => [child.product_id, child])),
            slots: this.groupSlots(slots),
            categorySlots: this.groupCategorySlots(categorySlots),
            optionGroups,
            unpickable,
        };
    }

    private groupSlots(rows: { product_id: string; days: number; start: string; end: string }[]): Map<string, AvailabilitySlot[]> {
        const byProduct = new Map<string, AvailabilitySlot[]>();
        for (const row of rows){
            const slots = byProduct.get(row.product_id) ?? [];
            slots.push({ days: row.days, start: row.start, end: row.end });
            byProduct.set(row.product_id, slots);
        }
        for (const slots of byProduct.values()) slots.sort(compareSlots);
        return byProduct;
    }

    private groupCategorySlots(rows: { category_id: string; days: number; start: string; end: string }[]): Map<string, AvailabilitySlot[]> {
        const byCategory = new Map<string, AvailabilitySlot[]>();
        for (const row of rows){
            const slots = byCategory.get(row.category_id) ?? [];
            slots.push({ days: row.days, start: row.start, end: row.end });
            byCategory.set(row.category_id, slots);
        }
        for (const slots of byCategory.values()) slots.sort(compareSlots);
        return byCategory;
    }

    // Arma el combo inline y marca los bloqueados: hijo fijo agotado o no pedible, o slot choice bajo min_select.
    private publicCombos(
        combosByProduct: Map<string, ProductCombo>,
        childData: {
            children: Map<string, { product_id: string; name: string; image_path: string | null; category_id: string; sold_out: boolean }>;
            slots: Map<string, AvailabilitySlot[]>;
            categorySlots: Map<string, AvailabilitySlot[]>;
            optionGroups: Map<string, PublicOptionGroup[]>;
            unpickable: Set<string>;
        },
    ): { byProduct: Map<string, PublicCombo>; blocked: Set<string> } {
        const byProduct = new Map<string, PublicCombo>();
        const blocked = new Set<string>();
        for (const [productId, combo] of combosByProduct){
            let isBlocked = false;
            const slots: PublicComboSlot[] = combo.slots.map((slot) => {
                const items = slot.items.flatMap((item): PublicComboItem[] => {
                    const child = childData.children.get(item.product_id);
                    // Solo items cuyo producto no esta agotado en el local.
                    if (!child || child.sold_out) return [];
                    return [{
                        slot_item_id: item.slot_item_id,
                        product_id: item.product_id,
                        name: child.name,
                        image_url: child.image_path ? `/media/${child.image_path}` : null,
                        quantity: item.quantity,
                        price_delta: item.price_delta,
                        is_default: item.is_default,
                        sort_order: item.sort_order,
                        slots: childData.slots.get(child.product_id) ?? [],
                        category_slots: childData.categorySlots.get(child.category_id) ?? [],
                        option_groups: childData.optionGroups.get(child.product_id) ?? [],
                    }];
                });
                if (slot.kind === 'fixed'){
                    // Un hijo fijo agotado o con un grupo obligatorio sin opciones activas bloquea el combo.
                    if (items.length !== slot.items.length) isBlocked = true;
                    if (items.some((item) => childData.unpickable.has(item.product_id))) isBlocked = true;
                } else if (items.length < slot.min_select){
                    isBlocked = true;
                }
                return {
                    slot_id: slot.slot_id,
                    name: slot.name,
                    kind: slot.kind,
                    min_select: slot.min_select,
                    max_select: slot.max_select,
                    sort_order: slot.sort_order,
                    items,
                };
            });
            if (isBlocked) blocked.add(productId);
            else byProduct.set(productId, { slots });
        }
        return { byProduct, blocked };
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
