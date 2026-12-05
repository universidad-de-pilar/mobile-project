import { Inject, Injectable } from "@nestjs/common";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { webhookUrl } from "src/tenants/domain/web-origin";
import { getMercadoPagoConfig } from "../domain/mercadopago-config";
import {
    MERCADOPAGO_CONNECTION_REPOSITORY,
    type IMercadoPagoConnectionRepository,
} from "../domain/mercadopago-connection.repository";
import {
    mercadopagoUnavailable,
    mpAccountAlreadyLinked,
    mpInvalidCredentials,
} from "../domain/mercadopago-errors";
import { toPaymentMethodsResponse, type PaymentMethodsResponse } from "../domain/payment-methods";
import { PAYMENT_REPOSITORY, type IPaymentRepository } from "../domain/payment.repository";
import { encryptToken } from "../domain/token-cipher";
import { MercadoPagoClient, MercadoPagoClientError } from "../infraestructure/mercadopago-client";

export interface SaveMercadoPagoCredentialsInput {
    access_token: string;
    webhook_secret?: string;
}

const isUniqueViolation = (error: unknown) => {
    const candidate = error as { code?: string; driverError?: { code?: string } } | null;
    return (candidate?.code ?? candidate?.driverError?.code) === "23505";
};

@Injectable()
export class SaveMercadoPagoCredentialsUseCase {
    constructor(
        private readonly client: MercadoPagoClient,
        @Inject(MERCADOPAGO_CONNECTION_REPOSITORY)
        private readonly repository: IMercadoPagoConnectionRepository,
        @Inject(PAYMENT_REPOSITORY)
        private readonly paymentRepository: IPaymentRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ) {}

    async execute(
        tenantId: string,
        userId: string,
        input: SaveMercadoPagoCredentialsInput,
    ): Promise<PaymentMethodsResponse> {
        const config = getMercadoPagoConfig();
        // La validacion va antes de la transaccion: un token invalido o MP caido no persiste nada.
        const account = await this.validate(input.access_token);

        const linkedTenant = await this.repository.findTenantByMpUserId(account.user_id);
        if (linkedTenant && linkedTenant !== tenantId) throw mpAccountAlreadyLinked();

        try {
            await this.unitOfWork.run(async (tx) => {
                await this.repository.upsertConnection(tx, {
                    tenant_id: tenantId,
                    mp_user_id: account.user_id,
                    access_token_enc: encryptToken(input.access_token, config.tokensKey),
                    // Sin secreto se guarda NULL y la base conserva el existente (PP9).
                    webhook_secret_enc: input.webhook_secret ? encryptToken(input.webhook_secret, config.tokensKey) : null,
                    mp_nickname: account.nickname,
                    mp_site_id: account.site_id,
                    connected_by: userId,
                });
                await this.repository.setMercadoPagoEnabled(tx, tenantId, true);
            });
        } catch (error) {
            // La unique de mp_user_id evita que dos conexiones simultaneas vinculen la misma cuenta.
            if (isUniqueViolation(error)) throw mpAccountAlreadyLinked();
            throw error;
        }

        return toPaymentMethodsResponse(await this.paymentRepository.getConfig(tenantId), webhookUrl());
    }

    private async validate(accessToken: string) {
        try {
            return await this.client.validateAccessToken(accessToken);
        } catch (error) {
            if (error instanceof MercadoPagoClientError && error.kind === "invalid_credentials") throw mpInvalidCredentials();
            if (error instanceof MercadoPagoClientError) throw mercadopagoUnavailable();
            throw error;
        }
    }
}
