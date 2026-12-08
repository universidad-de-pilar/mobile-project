import { Inject, Injectable } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import { PRODUCT_REPOSITORY, type IProductRepository } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, skuAlreadyExists } from "../domain/product.errors";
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

        // El tope de 200 pasa a ser por menu (PUT /menus/:id/items); el alta ya no lo aplica.
        const product = await this.productRepository.create(tenantId, {
            category_id: data.category_id,
            name: data.name.trim(),
            description: data.description ?? null,
            price: data.price,
            sku,
            tag_codes,
            slots,
            prices,
            option_group_ids: optionGroupIds,
        });

        return toProductResponse(product);
    }
}
