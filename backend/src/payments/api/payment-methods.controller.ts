import { Body, Controller, Get, Patch } from "@nestjs/common";
import { RequirePermissions } from "src/roles/api/require-permissions.decorator";
import { CurrentTenant } from "src/tenants/api/current-tenant.decorator";
import { Tenant } from "src/tenants/domain/tenant.entity";
import { GetPaymentMethodsUseCase } from "../application/get-payment-methods.use-case";
import { UpdatePaymentMethodsUseCase } from "../application/update-payment-methods.use-case";
import { UpdatePaymentMethodsDto } from "./dto/update-payment-methods.dto";

@Controller("payment-methods")
export class PaymentMethodsController {
    constructor(
        private readonly getPaymentMethods: GetPaymentMethodsUseCase,
        private readonly updatePaymentMethods: UpdatePaymentMethodsUseCase,
    ) {}

    @Get()
    @RequirePermissions("orders:read")
    get(@CurrentTenant() tenant: Tenant) {
        return this.getPaymentMethods.execute(tenant.tenant_id);
    }

    @Patch()
    @RequirePermissions("payments:manage")
    update(@CurrentTenant() tenant: Tenant, @Body() dto: UpdatePaymentMethodsDto) {
        return this.updatePaymentMethods.execute(tenant.tenant_id, dto);
    }
}
