import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export const TOKENS_KEY_BYTES = 32;

const invalidKey = () => new Error("MP_TOKENS_KEY debe ser una clave de 32 bytes en base64");

// La clave llega en base64 porque es lo que permite copiarla a una variable de entorno sin bytes crudos.
export const decodeTokensKey = (raw: string | undefined): Buffer => {
    if (!raw) throw invalidKey();
    const key = Buffer.from(raw.trim(), "base64");
    // Buffer.from ignora caracteres invalidos; comparar la re-codificacion rechaza claves malformadas.
    const canonical = raw.trim().replace(/=+$/, "");
    if (key.length !== TOKENS_KEY_BYTES || key.toString("base64").replace(/=+$/, "") !== canonical) throw invalidKey();
    return key;
};

// iv.tag.ciphertext, cada parte en base64: el tag de GCM detecta cualquier alteracion.
export const encryptToken = (value: string, key: Buffer): string => {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("base64")).join(".");
};

export const decryptToken = (payload: string, key: Buffer): string => {
    const parts = payload.split(".");
    if (parts.length !== 3) throw new Error("Token cifrado inválido");
    const [iv, tag, ciphertext] = parts.map((part) => Buffer.from(part, "base64"));
    if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new Error("Token cifrado inválido");
    const decipher = createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
};
