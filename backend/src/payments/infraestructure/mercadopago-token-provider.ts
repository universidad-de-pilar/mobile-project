import { Inject, Injectable } from "@nestjs/common";
import { UNIT_OF_WORK, type IUnitOfWork } from "src/db/unit-of-work";
import { getMercadoPagoConfig } from "../domain/mercadopago-config";
import {
    MERCADOPAGO_CONNECTION_REPOSITORY,
    type IMercadoPagoConnectionRepository,
} from "../domain/mercadopago-connection.repository";
import { mercadopagoDisconnected, mercadopagoNotConnected } from "../domain/mercadopago-errors";
import { decryptToken } from "../domain/token-cipher";

@Injectable()
export class MercadoPagoTokenProvider {
    constructor(
        @Inject(MERCADOPAGO_CONNECTION_REPOSITORY)
        private readonly repository: IMercadoPagoConnectionRepository,
        @Inject(UNIT_OF_WORK)
        private readonly unitOfWork: IUnitOfWork,
    ) {}

    // Sin refresh: el token propio no vence por tiempo; solo se descifra y se aplica el gate de estado.
    async getAccessToken(tenantId: string): Promise<string> {
        const config = getMercadoPagoConfig();
        const connection = await this.repository.findConnection(tenantId);
        if (!connection) throw mercadopagoNotConnected();
        if (connection.status !== "connected") throw mercadopagoDisconnected();
        return decryptToken(connection.access_token_enc, config.tokensKey);
    }

    // Al detectar un 401 de Mercado Pago al usar el token (entrega 3) se persiste el estado desconectado (P8).
    async markDisconnected(tenantId: string): Promise<void> {
        await this.unitOfWork.run((tx) => this.repository.markDisconnected(tx, tenantId));
    }
}
