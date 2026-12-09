import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import {
    normalizeComboStructure, resolveComboChildren, type ComboChildProduct, type ComboStructure, type ComboStructureInput,
} from "../domain/product-combo";
import { PRODUCT_REPOSITORY, type IProductRepository } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, invalidCombo, productNotFound, skuAlreadyExists } from "../domain/product.errors";
import { assertOptionGroupAssignment, assertOwnedOptionGroups } from "../domain/product-option-groups";
import { validateTagCodes } from "../domain/product-tag";

@Injectable()
export class CreateProductUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
    ){}

    async execute(tenantId: string, data: {
        category_id: string; name: string; description?: string;
        price: string; sku: string; tags?: string[]; slots?: AvailabilitySlot[];
        prices?: ConditionalPriceInput[]; option_groups?: string[];
        product_type?: 'simple' | 'combo'; combo?: ComboStructureInput;
    }){

        assertPositivePrice(data.price);
        const prices = normalizePrices(data.prices ?? []);
        for (const price of prices){
            assertPositivePrice(price.amount);
        }
        validatePrices(prices);

        if (!(await this.productRepository.isCategoryOfTenant(tenantId, data.category_id))){
            throw categoryNotFound();
        }

        const sku = data.sku.trim();
        if (await this.productRepository.skuTaken(tenantId, sku)){
            throw skuAlreadyExists();
        }

        // Ausente equivale a producto sin etiquetas.
        const tag_codes = validateTagCodes(data.tags ?? [], await this.productRepository.listTags());

        // Ausente equivale a producto sin franjas (siempre disponible).
        const slots = data.slots ?? [];
        validateSlots(slots);

        // Ausente equivale a producto sin grupos; el orden del arreglo es el sort_order.
        const optionGroupIds = data.option_groups ?? [];
        assertOptionGroupAssignment(optionGroupIds);
        if (optionGroupIds.length > 0){
            assertOwnedOptionGroups(optionGroupIds, await this.productRepository.findOwnedOptionGroups(tenantId, optionGroupIds));
        }

        // F6-D-1: la estructura presente y no vacia implica combo; product_type manda si viaja.
        const hasStructure = data.combo !== undefined && data.combo !== null && data.combo.slots.length > 0;
        const productType = data.product_type ?? (hasStructure ? 'combo' : 'simple');
        if (productType === 'simple' && hasStructure){
            throw new BadRequestException({
                statusCode: 400, message: 'product_type simple cannot include a combo structure', error: 'Bad Request',
            });
        }
        if (productType === 'combo' && !hasStructure){
            throw invalidCombo([{ reason: 'combo_without_slots' }]);
        }

        const combo = productType === 'combo' && data.combo
            ? await this.validateCombo(tenantId, null, data.combo)
            : null;

        // El tope de 200 pasa a ser por menu (PUT /menus/:id/items); el alta ya no lo aplica.
        const product = await this.productRepository.create(tenantId, {
            category_id: data.category_id,
            name: data.name.trim(),
            description: data.description ?? null,
            price: data.price,
            sku,
            product_type: productType,
            tag_codes,
            slots,
            prices,
            option_group_ids: optionGroupIds,
            ...(combo ? { combo } : {}),
        });

        return toProductResponse(product);
    }

    // Forma y topes (400) y reglas que necesitan los hijos (404/422 INVALID_COMBO).
    private async validateCombo(tenantId: string, productId: string | null, structure: ComboStructureInput): Promise<ComboStructure> {
        const normalized = normalizeComboStructure(productId, structure);
        const childIds = [...new Set(normalized.slots.flatMap((slot) => slot.items.map((item) => item.product_id)))];
        const children: ComboChildProduct[] = childIds.length === 0
            ? []
            : await this.productRepository.findProductsByIds(tenantId, null, childIds);
        if (children.length !== childIds.length){
            throw productNotFound();
        }
        return resolveComboChildren(normalized, children);
    }
}
