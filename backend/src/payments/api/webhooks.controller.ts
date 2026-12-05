import { Controller, HttpCode, Post, Req } from "@nestjs/common";
import type { Request } from "express";
import { Public } from "src/auth/api/public.decorator";
import { ProcessMercadoPagoWebhookUseCase } from "../application/process-mercadopago-webhook.use-case";

const queryValue = (value: unknown): string | null => {
    if (Array.isArray(value)) return typeof value[0] === "string" ? value[0] : null;
    return typeof value === "string" ? value : null;
};

const headerValue = (value: unknown): string | null => {
    if (Array.isArray(value)) return typeof value[0] === "string" ? value[0] : null;
    return typeof value === "string" ? value : null;
};

@Controller("webhooks")
export class WebhooksController {
    constructor(private readonly processMercadoPagoWebhook: ProcessMercadoPagoWebhookUseCase) {}

    // Sin X-Tenant-Slug ni JWT: la ruta esta exenta en TenantMiddleware y es @Public().
    @Public()
    @Post("mercadopago")
    @HttpCode(200)
    async receive(@Req() request: Request): Promise<void> {
        const query = request.query ?? {};
        await this.processMercadoPagoWebhook.execute({
            type: queryValue(query.type),
            dataId: queryValue(query["data.id"]),
            requestId: headerValue(request.headers["x-request-id"]),
            signature: headerValue(request.headers["x-signature"]),
        });
    }
}
