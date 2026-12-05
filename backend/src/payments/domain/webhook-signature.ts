import { createHmac, timingSafeEqual } from "node:crypto";

export interface ParsedSignature {
    ts: string | null;
    v1: string | null;
}

// x-signature: "ts=<epoch ms>,v1=<hmac hex>"; se ignoran las partes desconocidas.
export const parseXSignature = (header: string | null | undefined): ParsedSignature => {
    const parsed: ParsedSignature = { ts: null, v1: null };
    if (!header) return parsed;
    for (const part of header.split(",")) {
        const [rawKey, ...rest] = part.split("=");
        const key = rawKey?.trim();
        const value = rest.join("=").trim();
        if (!value) continue;
        if (key === "ts") parsed.ts = value;
        if (key === "v1") parsed.v1 = value;
    }
    return parsed;
};

// Manifest exacto de Mercado Pago: data.id del query en minusculas y los pares ausentes omitidos.
export const buildManifest = (dataId: string, requestId?: string | null, ts?: string | null): string =>
    `id:${dataId.toLowerCase()};` +
    (requestId ? `request-id:${requestId};` : "") +
    (ts ? `ts:${ts};` : "");

const HEX_SHA256 = /^[0-9a-f]{64}$/;

// HMAC-SHA256 hex con el secreto del comercio y comparacion en tiempo constante.
export const verifyWebhookSignature = (input: {
    secret: string;
    dataId: string;
    requestId?: string | null;
    signature: string | null | undefined;
}): boolean => {
    const parsed = parseXSignature(input.signature);
    if (!parsed.v1) return false;

    const given = parsed.v1.toLowerCase();
    if (!HEX_SHA256.test(given)) return false;

    const expected = createHmac("sha256", input.secret)
        .update(buildManifest(input.dataId, input.requestId, parsed.ts))
        .digest("hex");
    const expectedBuffer = Buffer.from(expected, "utf8");
    const givenBuffer = Buffer.from(given, "utf8");

    // timingSafeEqual exige buffers del mismo largo; el guard previo evita lanzar por longitudes distintas.
    return expectedBuffer.length === givenBuffer.length && timingSafeEqual(expectedBuffer, givenBuffer);
};
