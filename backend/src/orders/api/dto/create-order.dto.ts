import { Type } from "class-transformer";
import {
    ArrayMaxSize, ArrayMinSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, ValidateNested,
} from "class-validator";
import { MAX_OPTION_QUANTITY } from "src/option-groups/domain/option-group.entity";
import { DELIVERY_MODES, type DeliveryMode } from "src/orders/domain/order-delivery";
import { PAYMENT_METHODS, type PaymentMethod } from "src/payments/domain/payment-status";

// Opcion elegida de una linea; el grupo se infiere de la opcion y los precios del body se descartan.
export class OrderItemOptionDto {
    @IsUUID()
    option_id: string;

    // Ausente equivale a 1; el tope real (max_quantity) lo valida el servidor.
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(MAX_OPTION_QUANTITY)
    quantity?: number;
}

// Hijo de un combo: item de un slot de eleccion ({ slot_item_id }) o entrada de un hijo fijo ({ slot_id }),
// con sus modificadores F5. Exactamente uno de los dos ids es obligatorio (lo valida placeOrder).
export class OrderItemChildDto {
    @IsOptional()
    @IsUUID()
    slot_item_id?: string;

    @IsOptional()
    @IsUUID()
    slot_id?: string;

    // Ausente equivale a []; son los modificadores del hijo, no del combo.
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => OrderItemOptionDto)
    options?: OrderItemOptionDto[];
}

export class OrderItemDto {
    @IsUUID()
    product_id: string;

    @IsInt()
    @Min(1)
    @Max(50)
    quantity: number;

    // Ausente equivale a []; el mismo producto puede repetirse con opciones distintas.
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => OrderItemOptionDto)
    options?: OrderItemOptionDto[];

    // Ausente equivale a []; hijos de un combo (F6).
    @IsOptional()
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => OrderItemChildDto)
    children?: OrderItemChildDto[];
}

// Campos comunes del alta publica y del alta desde el backoffice.
// Prices or totals sent by the client are dropped by the global ValidationPipe (whitelist).
class OrderBodyDto {
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(50)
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

    // Los largos y el formato de telefono se validan en el dominio para responder INVALID_DELIVERY.
    @IsOptional()
    @IsIn(DELIVERY_MODES)
    delivery_mode?: DeliveryMode | null;

    @IsOptional()
    @IsString()
    table_number?: string | null;

    @IsOptional()
    @IsString()
    delivery_address?: string | null;

    @IsOptional()
    @IsString()
    delivery_floor?: string | null;

    @IsOptional()
    @IsString()
    delivery_phone?: string | null;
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
