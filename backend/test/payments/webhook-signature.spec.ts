import { createHmac } from "node:crypto";
import {
    buildManifest,
    parseXSignature,
    verifyWebhookSignature,
} from "src/payments/domain/webhook-signature";

const SECRET = "secreto-de-la-app";
const sign = (manifest: string) => createHmac("sha256", SECRET).update(manifest).digest("hex");

describe("Firma del webhook de Mercado Pago", () => {
    describe("buildManifest", () => {
        it("debe armar el manifest con id, request-id y ts separados por punto y coma", () => {
            expect(buildManifest("ORD01JQABC", "req-1", "1700000000000")).toBe(
                "id:ord01jqabc;request-id:req-1;ts:1700000000000;",
            );
        });

        it("debe pasar data.id a minusculas", () => {
            expect(buildManifest("ORDTST01KS5AJ6HTK2HRQ3XJ3C2JCKP9")).toBe(
                "id:ordtst01ks5aj6htk2hrq3xj3c2jckp9;",
            );
        });

        it("debe omitir los pares ausentes", () => {
            expect(buildManifest("ORD1", null, null)).toBe("id:ord1;");
            expect(buildManifest("ORD1", "req-1", null)).toBe("id:ord1;request-id:req-1;");
            expect(buildManifest("ORD1", null, "123")).toBe("id:ord1;ts:123;");
        });
    });

    describe("parseXSignature", () => {
        it("debe extraer ts y v1 de la cabecera", () => {
            expect(parseXSignature("ts=1700000000000,v1=abc123")).toEqual({ ts: "1700000000000", v1: "abc123" });
        });

        it("debe devolver null en una cabecera malformada o ausente", () => {
            expect(parseXSignature(null)).toEqual({ ts: null, v1: null });
            expect(parseXSignature("sin-formato")).toEqual({ ts: null, v1: null });
            expect(parseXSignature("ts=,v1=")).toEqual({ ts: null, v1: null });
        });

        it("debe ignorar partes desconocidas", () => {
            expect(parseXSignature("foo=bar,ts=1,v1=ff")).toEqual({ ts: "1", v1: "ff" });
        });
    });

    describe("verifyWebhookSignature", () => {
        const dataId = "ORD01JQABC";
        const requestId = "req-1";

        it("debe aceptar una firma valida sin tolerancia de ts (C2)", () => {
            const ts = "1700000000000";
            const signature = `ts=${ts},v1=${sign(buildManifest(dataId, requestId, ts))}`;

            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId, signature })).toBe(true);
        });

        it("debe aceptar una firma vieja: los reintentos de MP llegan horas despues (C2)", () => {
            const ts = "1600000000000";
            const signature = `ts=${ts},v1=${sign(buildManifest(dataId, requestId, ts))}`;

            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId, signature })).toBe(true);
        });

        it("debe rechazar una firma alterada o de otro data.id", () => {
            const ts = "1700000000000";
            const valid = sign(buildManifest(dataId, requestId, ts));

            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId, signature: `ts=${ts},v1=${valid}` })).toBe(true);
            expect(verifyWebhookSignature({ secret: SECRET, dataId: "ORD2", requestId, signature: `ts=${ts},v1=${valid}` })).toBe(false);
            expect(verifyWebhookSignature({ secret: "otro", dataId, requestId, signature: `ts=${ts},v1=${valid}` })).toBe(false);
        });

        it("debe rechazar una firma de longitud distinta sin lanzar", () => {
            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId: "req", signature: "ts=1,v1=abc" })).toBe(false);
            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId: "req", signature: "ts=1,v1=" + "z".repeat(64) })).toBe(false);
        });

        it("debe rechazar una cabecera ausente", () => {
            expect(verifyWebhookSignature({ secret: SECRET, dataId, requestId, signature: null })).toBe(false);
        });
    });
});
