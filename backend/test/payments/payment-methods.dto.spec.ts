import { ValidationPipe } from "@nestjs/common";
import { PutMercadoPagoCredentialsDto } from "src/payments/api/dto/put-mercadopago-credentials.dto";
import { UpdatePaymentMethodsDto } from "src/payments/api/dto/update-payment-methods.dto";

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
    pipe.transform(body, {
        type: "body",
        metatype: UpdatePaymentMethodsDto,
    }) as Promise<UpdatePaymentMethodsDto>;
const validateCredentials = (body: object) =>
    pipe.transform(body, {
        type: "body",
        metatype: PutMercadoPagoCredentialsDto,
    }) as Promise<PutMercadoPagoCredentialsDto>;

const TOKEN = "APP_USR-1234567890abcdef";

describe("UpdatePaymentMethodsDto", () => {
    it.each([true, false])("debe aceptar cash %p", async (cash) => {
        await expect(validate({ cash })).resolves.toEqual({ cash });
    });

    it.each([undefined, null, "false", 0, 1])("debe rechazar cash %p", async (cash) => {
        await expect(validate({ cash })).rejects.toMatchObject({ status: 400 });
    });

    it("debe aceptar mercadopago true o false junto con cash", async () => {
        await expect(validate({ cash: true, mercadopago: false })).resolves.toEqual({ cash: true, mercadopago: false });
        await expect(validate({ cash: false, mercadopago: true })).resolves.toEqual({ cash: false, mercadopago: true });
    });

    it.each(["false", 0, 1])("debe rechazar mercadopago %p", async (mercadopago) => {
        await expect(validate({ cash: true, mercadopago })).rejects.toMatchObject({ status: 400 });
    });

    it("debe descartar campos fuera de alcance", async () => {
        const dto: any = await validate({ cash: true, connection: "connected" });

        expect(dto).toEqual({ cash: true });
    });
});

describe("PutMercadoPagoCredentialsDto", () => {
    it("debe aceptar el token y recortar los espacios", async () => {
        await expect(validateCredentials({ access_token: `  ${TOKEN}  ` })).resolves.toEqual({ access_token: TOKEN });
    });

    it("debe aceptar un webhook_secret opcional", async () => {
        await expect(validateCredentials({ access_token: TOKEN, webhook_secret: "secreto" })).resolves.toEqual({
            access_token: TOKEN,
            webhook_secret: "secreto",
        });
    });

    it("debe recortar el webhook_secret", async () => {
        await expect(validateCredentials({ access_token: TOKEN, webhook_secret: "  secreto  " })).resolves.toEqual({
            access_token: TOKEN,
            webhook_secret: "secreto",
        });
    });

    it("debe rechazar un webhook_secret que queda vacio al recortar", async () => {
        await expect(validateCredentials({ access_token: TOKEN, webhook_secret: "   " })).rejects.toMatchObject({
            status: 400,
        });
    });

    it("debe aceptar el token sin webhook_secret", async () => {
        await expect(validateCredentials({ access_token: TOKEN })).resolves.toEqual({ access_token: TOKEN });
    });

    it.each([undefined, null, "", "corto", 123])("debe rechazar access_token %p", async (access_token) => {
        await expect(validateCredentials({ access_token })).rejects.toMatchObject({ status: 400 });
    });

    it("debe rechazar un access_token de mas de 500 caracteres", async () => {
        await expect(validateCredentials({ access_token: "a".repeat(501) })).rejects.toMatchObject({ status: 400 });
    });

    it.each(["", "a".repeat(256), 123])("debe rechazar webhook_secret %p", async (webhook_secret) => {
        await expect(validateCredentials({ access_token: TOKEN, webhook_secret })).rejects.toMatchObject({ status: 400 });
    });

    it("debe descartar campos fuera de alcance", async () => {
        const dto: any = await validateCredentials({ access_token: TOKEN, public_key: "x" });

        expect(dto).toEqual({ access_token: TOKEN });
    });
});
