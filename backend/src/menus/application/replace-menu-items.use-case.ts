import { Inject, Injectable } from "@nestjs/common";
import { MENU_REPOSITORY, type IMenuRepository, type ReplaceMenuItemsGroup } from "../domain/menu.repository";
import { MAX_MENU_ITEMS } from "../domain/menu";
import {
    menuCategoryMismatch,
    menuCategoryNameTaken,
    menuCategoryNotFound,
    menuDuplicateCategory,
    menuDuplicateProduct,
    menuEmptyCategory,
    menuItemLimitReached,
    menuNotFound,
    menuProductNotFound,
} from "../domain/menu.errors";
import { GetMenuUseCase } from "./get-menu.use-case";

// Vacio o solo espacios = usar el nombre del tenant.
const normalizeDisplayName = (displayName?: string | null): string | null => {
    const trimmed = displayName?.trim();
    return trimmed ? trimmed : null;
};

@Injectable()
export class ReplaceMenuItemsUseCase {

    constructor(
        @Inject(MENU_REPOSITORY)
        private readonly menuRepository: IMenuRepository,
        private readonly getMenu: GetMenuUseCase,
    ){}

    async execute(tenantId: string, menuId: string, groups: ReplaceMenuItemsGroup[]){
        if (!(await this.menuRepository.findOne(tenantId, menuId))){
            throw menuNotFound();
        }

        // Forma: puro, sin base. Categorias y productos unicos, grupos con productos y tope total de 200.
        const categoryIds = groups.map((group) => group.category_id);
        if (new Set(categoryIds).size !== categoryIds.length){
            throw menuDuplicateCategory();
        }
        const productIds = groups.flatMap((group) => group.product_ids ?? []);
        if (new Set(productIds).size !== productIds.length){
            throw menuDuplicateProduct();
        }
        if (groups.some((group) => !group.product_ids || group.product_ids.length === 0)){
            throw menuEmptyCategory();
        }
        if (productIds.length > MAX_MENU_ITEMS){
            throw menuItemLimitReached();
        }

        const products = await this.menuRepository.findProductsByIds(tenantId, productIds);
        if (products.length !== productIds.length){
            throw menuProductNotFound();
        }

        const ownedCategories = await this.menuRepository.findOwnedCategories(tenantId, categoryIds);
        if (ownedCategories.length !== categoryIds.length){
            throw menuCategoryNotFound();
        }

        // Cada producto debe pertenecer a la categoria de su grupo.
        const categoryByProduct = new Map(products.map((product) => [product.product_id, product.category_id]));
        if (groups.some((group) => group.product_ids.some((id) => categoryByProduct.get(id) !== group.category_id))){
            throw menuCategoryMismatch();
        }

        const nameByCategory = new Map(ownedCategories.map((category) => [category.category_id, category.name]));
        const normalized: ReplaceMenuItemsGroup[] = groups.map((group) => ({
            ...group,
            display_name: normalizeDisplayName(group.display_name),
        }));

        // Nombre efectivo (propio o del tenant) unico dentro del menu; el del tenant tambien se recorta.
        const effectiveNames = new Set<string>();
        for (const group of normalized){
            const effective = (group.display_name ?? nameByCategory.get(group.category_id)!).trim().toLowerCase();
            if (effectiveNames.has(effective)){
                throw menuCategoryNameTaken();
            }
            effectiveNames.add(effective);
        }

        if (!(await this.menuRepository.replaceItems(tenantId, menuId, normalized))){
            throw menuNotFound();
        }

        return this.getMenu.execute(tenantId, menuId);
    }
}
