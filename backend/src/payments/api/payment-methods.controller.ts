import { Body, Controller, Get, HttpCode, Patch, Put } from "@nestjs/common";
import { CurrentUserId } from "src/auth/api/current-user.decorator";
import { RequirePermissions } from "src/roles/api/require-permissions.decorator";
import { CurrentTenant } from "src/tenants/api/current-tenant.decorator";
import { Tenant } from "src/tenants/domain/tenant.entity";
import { GetPaymentMethodsUseCase } from "../application/get-payment-methods.use-case";
import { SaveMercadoPagoCredentialsUseCase } from "../application/save-mercadopago-credentials.use-case";
import { UpdatePaymentMethodsUseCase } from "../application/update-payment-methods.use-case";
import { PutMercadoPagoCredentialsDto } from "./dto/put-mercadopago-credentials.dto";
import { UpdatePaymentMethodsDto } from "./dto/update-payment-methods.dto";

@Controller("payment-methods")
export class PaymentMethodsController {
    constructor(
        private readonly getPaymentMethods: GetPaymentMethodsUseCase,
        private readonly updatePaymentMethods: UpdatePaymentMethodsUseCase,
        private readonly saveMercadoPagoCredentials: SaveMercadoPagoCredentialsUseCase,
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

    @Put("mercadopago/credentials")
    @HttpCode(200)
    @RequirePermissions("payments:manage")
    saveCredentials(
        @CurrentTenant() tenant: Tenant,
        @CurrentUserId() userId: string,
        @Body() dto: PutMercadoPagoCredentialsDto,
    ) {
        return this.saveMercadoPagoCredentials.execute(tenant.tenant_id, userId, dto);
    }
}
