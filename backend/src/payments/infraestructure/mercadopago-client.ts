import { Injectable } from "@nestjs/common";

// Host de la API de Mercado Pago; supuesto a validar en sandbox (A3 del analisis de la entrega 2).
const USERS_ME_URL = "https://api.mercadopago.com/users/me";

export type MercadoPagoClientErrorKind = "invalid_credentials" | "unavailable";

export class MercadoPagoClientError extends Error {
    constructor(readonly kind: MercadoPagoClientErrorKind) {
        super(`Mercado Pago: ${kind}`);
        this.name = "MercadoPagoClientError";
    }
}

export interface MercadoPagoAccount {
    user_id: string;
    nickname: string | null;
    site_id: string | null;
}

@Injectable()
export class MercadoPagoClient {
    // Valida el Access Token propio contra users/me y devuelve la cuenta. Nunca echa el token en el error.
    async validateAccessToken(accessToken: string): Promise<MercadoPagoAccount> {
        let response: Response;
        try {
            response = await fetch(USERS_ME_URL, {
                headers: { Authorization: `Bearer ${accessToken}` },
            });
        } catch {
            throw new MercadoPagoClientError("unavailable");
        }

        // Un 4xx (salvo 429) significa que el token no sirve para esta cuenta; 429, 5xx y red son fallas temporales.
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw new MercadoPagoClientError("invalid_credentials");
        }
        if (!response.ok) throw new MercadoPagoClientError("unavailable");

        const payload = (await response.json().catch(() => ({}))) as Record<string, unknown>;
        const account = this.parseAccount(payload);
        if (!account) throw new MercadoPagoClientError("unavailable");
        return account;
    }

    private parseAccount(payload: Record<string, unknown>): MercadoPagoAccount | null {
        const { id, nickname, site_id } = payload;
        if (typeof id !== "string" && typeof id !== "number") return null;
        return {
            user_id: String(id),
            nickname: typeof nickname === "string" ? nickname : null,
            site_id: typeof site_id === "string" ? site_id : null,
        };
    }
}
