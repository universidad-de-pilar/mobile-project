import { Transform } from "class-transformer";
import { IsNotEmpty, IsOptional, IsString, MaxLength, MinLength } from "class-validator";

export class PutMercadoPagoCredentialsDto {
    // Se recorta porque el token se copia del panel de Mercado Pago y suele traer espacios.
    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @IsString()
    @IsNotEmpty()
    @MinLength(20)
    @MaxLength(500)
    access_token: string;

    // Opcional: se carga en la entrega 3 para validar la firma del webhook (PP1).
    @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    @MaxLength(255)
    webhook_secret?: string;
}
