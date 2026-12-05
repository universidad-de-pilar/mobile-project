import { Module } from "@nestjs/common";
import { DbModule } from "src/db/db.module";
import { TenantsModule } from "src/tenants/tenants.module";
import { PaymentMethodsController } from "./api/payment-methods.controller";
import { PublicPaymentMethodsController } from "./api/public-payment-methods.controller";
import { ConfirmCashPaymentUseCase } from "./application/confirm-cash-payment.use-case";
import { GetOfferedPaymentMethodsUseCase } from "./application/get-offered-payment-methods.use-case";
import { GetPaymentMethodsUseCase } from "./application/get-payment-methods.use-case";
import { RefundPaymentUseCase } from "./application/refund-payment.use-case";
import { SaveMercadoPagoCredentialsUseCase } from "./application/save-mercadopago-credentials.use-case";
import { UpdatePaymentMethodsUseCase } from "./application/update-payment-methods.use-case";
import { MERCADOPAGO_CONNECTION_REPOSITORY } from "./domain/mercadopago-connection.repository";
import { PAYMENT_REPOSITORY } from "./domain/payment.repository";
import { MercadoPagoClient } from "./infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "./infraestructure/mercadopago-token-provider";
import { PostgreMercadoPagoConnectionRepository } from "./infraestructure/postgre-mercadopago-connection.repository";
import { PostgrePaymentRepository } from "./infraestructure/postgre-payment.repository";

@Module({
    imports: [TenantsModule, DbModule],
    controllers: [PaymentMethodsController, PublicPaymentMethodsController],
    providers: [
        { provide: PAYMENT_REPOSITORY, useClass: PostgrePaymentRepository },
        { provide: MERCADOPAGO_CONNECTION_REPOSITORY, useClass: PostgreMercadoPagoConnectionRepository },
        MercadoPagoClient,
        MercadoPagoTokenProvider,
        GetPaymentMethodsUseCase,
        UpdatePaymentMethodsUseCase,
        SaveMercadoPagoCredentialsUseCase,
        GetOfferedPaymentMethodsUseCase,
        ConfirmCashPaymentUseCase,
        RefundPaymentUseCase,
    ],
    exports: [
        PAYMENT_REPOSITORY,
        GetOfferedPaymentMethodsUseCase,
        ConfirmCashPaymentUseCase,
        RefundPaymentUseCase,
        MERCADOPAGO_CONNECTION_REPOSITORY,
        MercadoPagoClient,
        MercadoPagoTokenProvider,
    ],
})
export class PaymentsModule {}
