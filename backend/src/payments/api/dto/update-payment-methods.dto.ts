import { IsBoolean, IsOptional } from "class-validator";

export class UpdatePaymentMethodsDto {
    @IsBoolean()
    cash: boolean;

    // Solo false tiene efecto: true exige cargar las credenciales de Mercado Pago.
    @IsOptional()
    @IsBoolean()
    mercadopago?: boolean;
}
