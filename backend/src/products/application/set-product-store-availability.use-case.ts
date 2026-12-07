import { Inject, Injectable } from "@nestjs/common";
import { canAccessStore } from "src/tenants/domain/store-access";
import { TENANT_REPOSITORY, type ITenantRepository } from "src/tenants/domain/tenant.repository";
import { PRODUCT_REPOSITORY, type IProductRepository } from "../domain/product.repository";
import { productNotFound, storeNotFound } from "../domain/product.errors";

@Injectable()
export class SetProductStoreAvailabilityUseCase {

    constructor(
        @Inject(PRODUCT_REPOSITORY)
        private readonly productRepository: IProductRepository,
        @Inject(TENANT_REPOSITORY)
        private readonly tenantRepository: ITenantRepository,
    ){}

    // F4-N1: marcar agotado es una operacion del local; el empleado solo en sus locales asignados.
    async execute(tenantId: string, productId: string, storeId: string, soldOut: boolean, userId: string){
        if (!(await this.tenantRepository.isStoreOfTenant(tenantId, storeId))
            || !(await canAccessStore(this.tenantRepository, tenantId, userId, storeId))){
            throw storeNotFound();
        }

        const product = await this.productRepository.findOne(tenantId, productId);
        if (!product){
            throw productNotFound();
        }

        await this.productRepository.setSoldOut(tenantId, productId, storeId, soldOut);
        return { product_id: productId, store_id: storeId, sold_out: soldOut };
    }
}
