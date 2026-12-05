import { Controller, Get, Param, ParseUUIDPipe } from "@nestjs/common";
import { Public } from "src/auth/api/public.decorator";
import { CurrentTenant } from "src/tenants/api/current-tenant.decorator";
import { Tenant } from "src/tenants/domain/tenant.entity";
import { GetPublicPaymentStatusUseCase } from "../application/get-public-payment-status.use-case";

@Controller("public/orders")
export class PublicOrderPaymentController {
    constructor(private readonly getPublicPaymentStatus: GetPublicPaymentStatusUseCase) {}

    // Estado de pago sin PII para el retorno del checkout; el tenant llega por X-Tenant-Slug.
    @Public()
    @Get(":orderId/payment")
    get(@CurrentTenant() tenant: Tenant, @Param("orderId", ParseUUIDPipe) orderId: string) {
        return this.getPublicPaymentStatus.execute(tenant.tenant_id, orderId);
    }
}
