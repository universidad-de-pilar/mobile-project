import { mercadopagoNotConfigured } from "./mercadopago-errors";
import { decodeTokensKey } from "./token-cipher";

export interface MercadoPagoConfig {
    tokensKey: Buffer;
}

// Lectura perezosa: el backend arranca sin Mercado Pago y solo falla al pedir la configuracion.
export const getMercadoPagoConfig = (): MercadoPagoConfig => {
    try {
        return { tokensKey: decodeTokensKey(process.env.MP_TOKENS_KEY) };
    } catch {
        throw mercadopagoNotConfigured();
    }
};
