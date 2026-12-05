import { Injectable } from "@nestjs/common";

// Host de la API de Mercado Pago; supuesto a validar en sandbox (A3 del analisis de la entrega 2).
const USERS_ME_URL = "https://api.mercadopago.com/users/me";
const ORDERS_URL = "https://api.mercadopago.com/v1/orders";

export type MercadoPagoClientErrorKind = "invalid_credentials" | "configuration" | "unavailable";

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

// Cuerpo de la orden online; se envia tal cual a POST /v1/orders.
export interface MercadoPagoCreateOrderInput {
    type: "online";
    processing_mode: "manual";
    external_reference: string;
    total_amount: string;
    expiration_time: string;
    items: { title: string; unit_price: string; quantity: number }[];
    config: {
        online: {
            success_url: string;
            failure_url: string;
            pending_url: string;
            auto_return: "all";
        };
    };
}

export type MercadoPagoOrder = Record<string, unknown>;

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

    async createOrder(input: MercadoPagoCreateOrderInput, accessToken: string, idempotencyKey: string): Promise<MercadoPagoOrder> {
        return this.request(ORDERS_URL, accessToken, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Idempotency-Key": idempotencyKey },
            body: JSON.stringify(input),
        });
    }

    async getOrder(orderId: string, accessToken: string): Promise<MercadoPagoOrder> {
        return this.request(`${ORDERS_URL}/${encodeURIComponent(orderId)}`, accessToken, { method: "GET" });
    }

    async cancelOrder(orderId: string, accessToken: string, idempotencyKey: string): Promise<MercadoPagoOrder> {
        return this.request(`${ORDERS_URL}/${encodeURIComponent(orderId)}/cancel`, accessToken, {
            method: "POST",
            headers: { "X-Idempotency-Key": idempotencyKey },
        });
    }

    // 401 => credencial invalida; otro 4xx => error de configuracion; 429/5xx/red => no disponible.
    private async request(url: string, accessToken: string, init: RequestInit): Promise<MercadoPagoOrder> {
        let response: Response;
        try {
            response = await fetch(url, {
                ...init,
                headers: { ...init.headers, Authorization: `Bearer ${accessToken}` },
            });
        } catch {
            throw new MercadoPagoClientError("unavailable");
        }

        if (response.status === 401) throw new MercadoPagoClientError("invalid_credentials");
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            throw new MercadoPagoClientError("configuration");
        }
        if (!response.ok) throw new MercadoPagoClientError("unavailable");

        const payload = await response.json().catch(() => null);
        if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
            throw new MercadoPagoClientError("unavailable");
        }
        return payload as MercadoPagoOrder;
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
