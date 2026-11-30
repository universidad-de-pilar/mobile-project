import { Type } from "class-transformer";
import {
    ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from "class-validator";
import { PAYMENT_METHODS, type PaymentMethod } from "src/payments/domain/payment-status";

export class OrderItemDto {
    @IsUUID()
    product_id: string;

    @IsInt()
    @Min(1)
    @Max(50)
    quantity: number;
}

// Campos comunes del alta publica y del alta desde el backoffice.
// Prices or totals sent by the client are dropped by the global ValidationPipe (whitelist).
class OrderBodyDto {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(50)
    @ArrayUnique((item: OrderItemDto) => item.product_id)
    @ValidateNested({ each: true })
    @Type(() => OrderItemDto)
    items: OrderItemDto[];

    @IsOptional()
    @IsString()
    @MaxLength(50)
    customer_name?: string;

    @IsOptional()
    @IsString()
    @MaxLength(200)
    note?: string;
}

export class CreateOrderDto extends OrderBodyDto {
    @IsOptional()
    @IsUUID()
    source_screen_id?: string;

    // Opcional: si hay un solo medio ofrecido se usa ese.
    @IsOptional()
    @IsIn(PAYMENT_METHODS)
    payment_method?: PaymentMethod;
}

// El local viene en el cuerpo y no hay pantalla de origen.
export class CreateBackofficeOrderDto extends OrderBodyDto {
    @IsUUID()
    store_id: string;
}
