import { randomBytes } from "node:crypto";
import { decodeTokensKey, decryptToken, encryptToken, TOKENS_KEY_BYTES } from "src/payments/domain/token-cipher";

describe("Cifrado de tokens de Mercado Pago", () => {
    const key = randomBytes(TOKENS_KEY_BYTES);

    it("debe hacer ida y vuelta de un token", () => {
        const encrypted = encryptToken("APP_USR-token-secreto", key);

        expect(encrypted).not.toContain("APP_USR");
        expect(encrypted.split(".")).toHaveLength(3);
        expect(decryptToken(encrypted, key)).toBe("APP_USR-token-secreto");
    });

    it("debe usar un IV distinto en cada cifrado", () => {
        expect(encryptToken("mismo", key)).not.toBe(encryptToken("mismo", key));
    });

    it("debe fallar si el texto cifrado fue alterado", () => {
        const encrypted = encryptToken("token", key);
        const [iv, tag, data] = encrypted.split(".");
        const tampered = [iv, tag, `${data[0] === "A" ? "B" : "A"}${data.slice(1)}`].join(".");

        expect(() => decryptToken(tampered, key)).toThrow();
    });

    it("debe fallar con otra clave", () => {
        const encrypted = encryptToken("token", key);

        expect(() => decryptToken(encrypted, randomBytes(TOKENS_KEY_BYTES))).toThrow();
    });

    it("debe fallar si el formato no tiene las tres partes", () => {
        expect(() => decryptToken("solo-una-parte", key)).toThrow("Token cifrado inválido");
    });

    it("debe exigir una clave de exactamente 32 bytes en base64", () => {
        expect(decodeTokensKey(key.toString("base64"))).toEqual(key);
        expect(() => decodeTokensKey(undefined)).toThrow();
        expect(() => decodeTokensKey(randomBytes(31).toString("base64"))).toThrow();
        expect(() => decodeTokensKey(randomBytes(33).toString("base64"))).toThrow();
        expect(() => decodeTokensKey("esto no es base64!!")).toThrow();
        expect(TOKENS_KEY_BYTES).toBe(32);
    });
});
