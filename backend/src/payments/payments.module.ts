import { Module } from "@nestjs/common";
import { DbModule } from "src/db/db.module";
import { TenantsModule } from "src/tenants/tenants.module";
import { PaymentMethodsController } from "./api/payment-methods.controller";
import { PublicOrderPaymentController } from "./api/public-order-payment.controller";
import { PublicPaymentMethodsController } from "./api/public-payment-methods.controller";
import { WebhooksController } from "./api/webhooks.controller";
import { ConfirmCashPaymentUseCase } from "./application/confirm-cash-payment.use-case";
import { CreateMercadoPagoCheckoutUseCase } from "./application/create-mercadopago-checkout.use-case";
import { GetOfferedPaymentMethodsUseCase } from "./application/get-offered-payment-methods.use-case";
import { GetPaymentMethodsUseCase } from "./application/get-payment-methods.use-case";
import { GetPublicPaymentStatusUseCase } from "./application/get-public-payment-status.use-case";
import { ProcessMercadoPagoWebhookUseCase } from "./application/process-mercadopago-webhook.use-case";
import { RefundPaymentUseCase } from "./application/refund-payment.use-case";
import { SaveMercadoPagoCredentialsUseCase } from "./application/save-mercadopago-credentials.use-case";
import { UpdatePaymentMethodsUseCase } from "./application/update-payment-methods.use-case";
import { MERCADOPAGO_CHARGE_REPOSITORY } from "./domain/mercadopago-charge.repository";
import { MERCADOPAGO_CONNECTION_REPOSITORY } from "./domain/mercadopago-connection.repository";
import { PAYMENT_REPOSITORY } from "./domain/payment.repository";
import { MercadoPagoClient } from "./infraestructure/mercadopago-client";
import { MercadoPagoTokenProvider } from "./infraestructure/mercadopago-token-provider";
import { PostgreMercadoPagoChargeRepository } from "./infraestructure/postgre-mercadopago-charge.repository";
import { PostgreMercadoPagoConnectionRepository } from "./infraestructure/postgre-mercadopago-connection.repository";
import { PostgrePaymentRepository } from "./infraestructure/postgre-payment.repository";

@Module({
    imports: [TenantsModule, DbModule],
    controllers: [PaymentMethodsController, PublicPaymentMethodsController, WebhooksController, PublicOrderPaymentController],
    providers: [
        { provide: PAYMENT_REPOSITORY, useClass: PostgrePaymentRepository },
        { provide: MERCADOPAGO_CONNECTION_REPOSITORY, useClass: PostgreMercadoPagoConnectionRepository },
        { provide: MERCADOPAGO_CHARGE_REPOSITORY, useClass: PostgreMercadoPagoChargeRepository },
        MercadoPagoClient,
        MercadoPagoTokenProvider,
        GetPaymentMethodsUseCase,
        UpdatePaymentMethodsUseCase,
        SaveMercadoPagoCredentialsUseCase,
        GetOfferedPaymentMethodsUseCase,
        ConfirmCashPaymentUseCase,
        RefundPaymentUseCase,
        CreateMercadoPagoCheckoutUseCase,
        ProcessMercadoPagoWebhookUseCase,
        GetPublicPaymentStatusUseCase,
    ],
    exports: [
        PAYMENT_REPOSITORY,
        GetOfferedPaymentMethodsUseCase,
        ConfirmCashPaymentUseCase,
        RefundPaymentUseCase,
        MERCADOPAGO_CONNECTION_REPOSITORY,
        MERCADOPAGO_CHARGE_REPOSITORY,
        MercadoPagoClient,
        MercadoPagoTokenProvider,
        CreateMercadoPagoCheckoutUseCase,
    ],
})
export class PaymentsModule {}
