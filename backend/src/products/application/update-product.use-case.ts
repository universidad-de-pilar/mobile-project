import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots } from "src/shared/domain/schedule";
import { PRODUCT_REPOSITORY, type IProductRepository, type UpdateProductData } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, productNotFound, skuAlreadyExists, skuRequired } from "../domain/product.errors";
import { assertOptionGroupAssignment, assertOwnedOptionGroups } from "../domain/product-option-groups";
import { validateTagCodes } from "../domain/product-tag";

export type UpdateProductInput = Omit<UpdateProductData, 'tag_codes' | 'prices' | 'option_group_ids'> & {
    tags?: string[]; prices?: ConditionalPriceInput[]; option_groups?: string[];
};

@Injectable()
export class UpdateProductUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
    ){}

    async execute(tenantId: string, productId: string, data: UpdateProductInput){

        const { tags, option_groups, ...fields } = data;

        // Undefined keys must not reach the repository: TypeORM would bind them as NULL.
        const changes = Object.fromEntries(
            Object.entries({ ...fields, name: fields.name?.trim(), sku: fields.sku?.trim() }).filter(([, value]) => value !== undefined),
        ) as UpdateProductData;

        if (Object.keys(changes).length === 0 && tags === undefined && option_groups === undefined){
            throw new BadRequestException({ statusCode: 400, message: 'At least one field is required', error: 'Bad Request' });
        }

        if (changes.price !== undefined){
            assertPositivePrice(changes.price);
        }

        const current = await this.productRepository.findOne(tenantId, productId);
        if (!current){
            throw productNotFound();
        }

        // Los productos previos a esta regla no tienen SKU: se exige al editarlos.
        if (changes.sku === undefined && current.sku === null){
            throw skuRequired();
        }

        if (changes.sku !== undefined && await this.productRepository.skuTaken(tenantId, changes.sku, productId)){
            throw skuAlreadyExists();
        }

        if (changes.category_id !== undefined){
            if (!(await this.productRepository.isCategoryOfTenant(tenantId, changes.category_id))){
                throw categoryNotFound();
            }
        }

        // Cuando viaja, reemplaza todo el conjunto; una etiqueta inactiva ya asignada se conserva.
        if (tags !== undefined){
            changes.tag_codes = validateTagCodes(tags, await this.productRepository.listTags(), current.tags);
        }

        // Franjas: undefined = sin cambios; [] = quitar todas.
        if (changes.slots !== undefined){
            validateSlots(changes.slots);
        }

        // Precios: undefined = sin cambios; [] = dejar solo el base.
        if (changes.prices !== undefined){
            const prices = normalizePrices(changes.prices);
            for (const price of prices){
                assertPositivePrice(price.amount);
            }
            validatePrices(prices);
            changes.prices = prices;
        }

        // Grupos: undefined = sin cambios; [] = quitar todos. El FOR UPDATE del producto serializa la asignacion.
        if (option_groups !== undefined){
            assertOptionGroupAssignment(option_groups);
            if (option_groups.length > 0){
                assertOwnedOptionGroups(option_groups, await this.productRepository.findOwnedOptionGroups(tenantId, option_groups));
            }
            changes.option_group_ids = option_groups;
        }

        const product = await this.productRepository.update(tenantId, productId, changes);
        if (!product){
            throw productNotFound();
        }

        return toProductResponse(product);
    }
}
