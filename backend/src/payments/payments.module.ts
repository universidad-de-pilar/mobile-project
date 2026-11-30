import { Module } from "@nestjs/common";
import { TenantsModule } from "src/tenants/tenants.module";
import { PaymentMethodsController } from "./api/payment-methods.controller";
import { PublicPaymentMethodsController } from "./api/public-payment-methods.controller";
import { ConfirmCashPaymentUseCase } from "./application/confirm-cash-payment.use-case";
import { GetOfferedPaymentMethodsUseCase } from "./application/get-offered-payment-methods.use-case";
import { GetPaymentMethodsUseCase } from "./application/get-payment-methods.use-case";
import { RefundPaymentUseCase } from "./application/refund-payment.use-case";
import { UpdatePaymentMethodsUseCase } from "./application/update-payment-methods.use-case";
import { PAYMENT_REPOSITORY } from "./domain/payment.repository";
import { PostgrePaymentRepository } from "./infraestructure/postgre-payment.repository";

@Module({
    imports: [TenantsModule],
    controllers: [PaymentMethodsController, PublicPaymentMethodsController],
    providers: [
        { provide: PAYMENT_REPOSITORY, useClass: PostgrePaymentRepository },
        GetPaymentMethodsUseCase,
        UpdatePaymentMethodsUseCase,
        GetOfferedPaymentMethodsUseCase,
        ConfirmCashPaymentUseCase,
        RefundPaymentUseCase,
    ],
    exports: [PAYMENT_REPOSITORY, GetOfferedPaymentMethodsUseCase, ConfirmCashPaymentUseCase, RefundPaymentUseCase],
})
export class PaymentsModule {}
