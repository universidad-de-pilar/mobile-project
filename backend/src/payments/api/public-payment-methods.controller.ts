import { Controller, Get } from "@nestjs/common";
import { Public } from "src/auth/api/public.decorator";
import { CurrentTenant } from "src/tenants/api/current-tenant.decorator";
import { Tenant } from "src/tenants/domain/tenant.entity";
import { GetOfferedPaymentMethodsUseCase } from "../application/get-offered-payment-methods.use-case";

@Controller("public/payment-methods")
export class PublicPaymentMethodsController {
    constructor(private readonly getOfferedPaymentMethods: GetOfferedPaymentMethodsUseCase) {}

    @Public()
    @Get()
    async get(@CurrentTenant() tenant: Tenant) {
        return {
            offered: await this.getOfferedPaymentMethods.execute(tenant.tenant_id),
        };
    }
}
