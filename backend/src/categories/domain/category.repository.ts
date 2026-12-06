import type { AvailabilitySlot } from "src/shared/domain/schedule";
import { Category } from "./category.entity";

export const CATEGORY_REPOSITORY = Symbol('CATEGORY_REPOSITORY')

export interface CreateCategoryData {
    store_id: string;
    name: string;
    sort_order: number;
}

export interface UpdateCategoryData {
    name?: string;
    sort_order?: number;
    // undefined = sin cambios; [] = dejar la categoria sin franjas.
    slots?: AvailabilitySlot[];
}

export interface CategorySlotLink {
    category_id: string;
    days: number;
    start: string;
    end: string;
}

// create/update throw CategoryNameTakenError; delete throws CategoryHasProductsError.
export interface ICategoryRepository{
    findAll(tenantId:string, storeId:string):Promise<Category[]>;
    findSlotsByCategoryIds(tenantId:string, categoryIds:string[]):Promise<CategorySlotLink[]>;
    create(tenantId:string, data:CreateCategoryData):Promise<Category>;
    update(tenantId:string, categoryId:string, data:UpdateCategoryData):Promise<Category | null>;
    delete(tenantId:string, categoryId:string):Promise<boolean>;
}
