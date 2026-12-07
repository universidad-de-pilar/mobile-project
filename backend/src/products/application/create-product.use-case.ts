import { Inject, Injectable } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import { PRODUCT_REPOSITORY, type IProductRepository } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, skuAlreadyExists } from "../domain/product.errors";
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
        prices?: ConditionalPriceInput[];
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
        });

        return toProductResponse(product);
    }
}
