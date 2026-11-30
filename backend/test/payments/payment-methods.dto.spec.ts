import { ValidationPipe } from "@nestjs/common";
import { UpdatePaymentMethodsDto } from "src/payments/api/dto/update-payment-methods.dto";

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
    pipe.transform(body, {
        type: "body",
        metatype: UpdatePaymentMethodsDto,
    }) as Promise<UpdatePaymentMethodsDto>;

describe("UpdatePaymentMethodsDto", () => {
    it.each([true, false])("debe aceptar cash %p", async (cash) => {
        await expect(validate({ cash })).resolves.toEqual({ cash });
    });

    it.each([undefined, null, "false", 0, 1])("debe rechazar cash %p", async (cash) => {
        await expect(validate({ cash })).rejects.toMatchObject({ status: 400 });
    });

    it("debe descartar campos fuera de alcance (Mercado Pago llega en la entrega 2)", async () => {
        const dto: any = await validate({ cash: true, mercadopago: true });

        expect(dto).toEqual({ cash: true });
    });
});
