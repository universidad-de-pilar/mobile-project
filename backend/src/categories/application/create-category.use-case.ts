import { ConflictException, Inject, Injectable } from "@nestjs/common";
import { CATEGORY_REPOSITORY, type ICategoryRepository } from "../domain/category.repository";
import { CategoryNameTakenError } from "../domain/category.errors";

@Injectable()
export class CreateCategoryUseCase {

    constructor(
        @Inject(CATEGORY_REPOSITORY)
        private readonly categoryRepository: ICategoryRepository,
    ){}

    // El nombre es unico por tenant (uq_categories_tenant_name), no por local.
    async execute(tenantId: string, data: { name: string; sort_order?: number }){

        try {
            return await this.categoryRepository.create(tenantId, {
                name: data.name.trim(),
                sort_order: data.sort_order ?? 0,
            });
        } catch (error) {
            if (error instanceof CategoryNameTakenError){
                throw new ConflictException({ statusCode: 409, message: 'Category name already exists in this tenant', error: 'Conflict', code: 'CATEGORY_NAME_TAKEN' });
            }
            throw error;
        }
    }
}
