import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { normalizePrices, validatePrices, type ConditionalPriceInput } from "src/shared/domain/pricing";
import { validateSlots } from "src/shared/domain/schedule";
import {
    normalizeComboStructure, resolveComboChildren, type ComboChildProduct, type ComboStructure, type ComboStructureInput,
} from "../domain/product-combo";
import { PRODUCT_REPOSITORY, type IProductRepository, type UpdateProductData } from "../domain/product.repository";
import { toProductResponse } from "../domain/product.entity";
import { assertPositivePrice, categoryNotFound, invalidCombo, productInComboUse, productNotFound, skuAlreadyExists, skuRequired } from "../domain/product.errors";
import { assertOptionGroupAssignment, assertOwnedOptionGroups } from "../domain/product-option-groups";
import { validateTagCodes } from "../domain/product-tag";

export type UpdateProductInput = Omit<UpdateProductData, 'tag_codes' | 'prices' | 'option_group_ids' | 'combo'> & {
    tags?: string[]; prices?: ConditionalPriceInput[]; option_groups?: string[];
    combo?: ComboStructureInput;
};

@Injectable()
export class UpdateProductUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
    ){}

    async execute(tenantId: string, productId: string, data: UpdateProductInput){

        const { tags, option_groups, combo, ...fields } = data;

        // Undefined keys must not reach the repository: TypeORM would bind them as NULL.
        const changes = Object.fromEntries(
            Object.entries({ ...fields, name: fields.name?.trim(), sku: fields.sku?.trim() }).filter(([, value]) => value !== undefined),
        ) as UpdateProductData;

        if (Object.keys(changes).length === 0 && tags === undefined && option_groups === undefined && combo === undefined){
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

        // Estructura del combo: undefined = sin cambios; null/[] = quitarla (solo al pasar a simple).
        const hasStructure = combo !== undefined && combo !== null && combo.slots.length > 0;
        const effectiveType = data.product_type ?? (hasStructure ? 'combo' : (current.product_type ?? 'simple'));
        if (effectiveType === 'simple'){
            if (hasStructure){
                throw new BadRequestException({
                    statusCode: 400, message: 'product_type simple cannot include a combo structure', error: 'Bad Request',
                });
            }
            if (combo !== undefined || data.product_type === 'simple'){
                // Cambiar a simple borra la estructura en la misma transaccion.
                changes.combo = null;
            }
        } else if (hasStructure && combo){
            changes.combo = await this.validateCombo(tenantId, productId, combo);
            // La estructura persistida y el tipo no pueden contradecirse: el PATCH de combo deja product_type='combo'.
            changes.product_type = 'combo';
        } else if (combo !== undefined){
            // [] de slots solo es valido al pasar a simple; un combo sin estructura no se puede pedir (F6-D-1).
            await this.assertPromotionAllowed(tenantId, productId, data.product_type);
            throw invalidCombo([{ reason: 'combo_without_slots' }]);
        } else if (current.product_type !== 'combo' || !current.combo || current.combo.slots.length === 0){
            await this.assertPromotionAllowed(tenantId, productId, data.product_type);
            throw invalidCombo([{ reason: 'combo_without_slots' }]);
        }
        // current combo con estructura y sin payload: se conserva la estructura.

        const product = await this.productRepository.update(tenantId, productId, changes);
        if (!product){
            throw productNotFound();
        }

        return toProductResponse(product);
    }

    // Forma y topes (400) y reglas que necesitan los hijos (404/422 INVALID_COMBO).
    private async validateCombo(tenantId: string, productId: string, structure: ComboStructureInput): Promise<ComboStructure> {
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

    // F6-N1: antes de rechazar por combo sin estructura, un hijo en uso responde 409 (espejo del borrado).
    private async assertPromotionAllowed(tenantId: string, productId: string, productType?: 'simple' | 'combo'): Promise<void> {
        if (productType !== 'combo'){
            return;
        }
        const usage = await this.productRepository.countCombosUsingProduct(tenantId, productId);
        if (usage > 0){
            throw productInComboUse(usage);
        }
    }
}
