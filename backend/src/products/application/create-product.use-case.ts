import { Inject, Injectable, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots, type AvailabilitySlot } from "src/shared/domain/schedule";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { PRODUCT_REPOSITORY, type IProductRepository } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, skuAlreadyExists } from "../domain/product.errors";
import { validateTagCodes } from "../domain/product-tag";

const MAX_PRODUCTS_PER_STORE = 200;

@Injectable()
export class CreateProductUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
    ){}

    async execute(tenantId: string, data: {
        store_id: string; category_id: string; name: string; description?: string;
        price: string; is_available?: boolean; sort_order?: number; sku: string; tags?: string[]; slots?: AvailabilitySlot[];
        prices?: ConditionalPriceInput[];
    }){

        if (!(await this.tenantRepository.isStoreOfTenant(tenantId, data.store_id))){
            throw new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });
        }

        assertPositivePrice(data.price);
        const prices = normalizePrices(data.prices ?? []);
        for (const price of prices){
            assertPositivePrice(price.amount);
        }
        validatePrices(prices);

        if (!(await this.productRepository.isCategoryOfStore(tenantId, data.category_id, data.store_id))){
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

        // ponytail: count-then-insert is not atomic; a concurrent burst could overshoot the limit slightly.
        if ((await this.productRepository.countByStore(tenantId, data.store_id)) >= MAX_PRODUCTS_PER_STORE){
            throw new UnprocessableEntityException({ statusCode: 422, message: 'Store product limit reached', error: 'Unprocessable Entity', code: 'PRODUCT_LIMIT_REACHED' });
        }

        const product = await this.productRepository.create(tenantId, {
            store_id: data.store_id,
            category_id: data.category_id,
            name: data.name.trim(),
            description: data.description ?? null,
            price: data.price,
            is_available: data.is_available ?? true,
            sort_order: data.sort_order ?? 0,
            sku,
            tag_codes,
            slots,
            prices,
        });

        return toProductResponse(product);
    }
}
