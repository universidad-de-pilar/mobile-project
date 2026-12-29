import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";

// Razones de una linea hija; out_of_schedule: el producto esta disponible pero fuera de sus franjas (o las de su categoria).
// child_unavailable (F6-D-5): un hijo de combo agotado o fuera de franja (o un slot choice bajo min_select).
export type UnavailableReason = 'unavailable' | 'not_found' | 'out_of_schedule' | 'option_unavailable' | 'child_unavailable';

export interface UnavailableProduct {
    product_id: string;
    name?: string;
    reason: UnavailableReason;
    // Solo en option_unavailable: la opcion que se desactivo entre el catalogo y la confirmacion.
    option_id?: string;
    // Solo en child_unavailable: el hijo del combo que bloquea la linea.
    child_product_id?: string;
    child_name?: string;
}

// Violaciones estructurales de la seleccion: 400 INVALID_OPTIONS con un detalle por linea.
export type InvalidOptionReason =
    | 'option_not_found'
    | 'option_not_assigned'
    | 'group_missing'
    | 'selection_min'
    | 'selection_max'
    | 'quantity_range'
    | 'option_duplicated'
    | 'line_duplicated'
    | 'lines_limit'
    // Hijos de combo (F6): items de slots de eleccion y entradas de hijos fijos.
    | 'slot_item_not_found'
    | 'slot_item_not_assigned'
    | 'slot_missing'
    | 'slot_selection_min'
    | 'slot_selection_max'
    | 'slot_item_duplicated'
    | 'slot_not_found'
    | 'slot_duplicated';

export interface InvalidOptionDetail {
    // Indice de la linea del body (0-based); ausente en los errores del pedido completo.
    line_index?: number;
    // Indice de la entrada de children[] (0-based); ausente en errores del combo o de la linea.
    child_index?: number;
    option_id?: string;
    group_id?: string;
    slot_id?: string;
    slot_item_id?: string;
    reason: InvalidOptionReason;
}

export const invalidOptions = (details: InvalidOptionDetail[]) =>
    new BadRequestException({
        statusCode: 400, message: 'Hay opciones invalidas en el pedido', error: 'Bad Request', code: 'INVALID_OPTIONS', details,
    });

export const storeNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const productsUnavailable = (details: UnavailableProduct[]) =>
    new ConflictException({
        statusCode: 409, message: 'Hay productos que ya no están disponibles', error: 'Conflict', code: 'PRODUCTS_UNAVAILABLE', details,
    });

export const orderNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Order not found', error: 'Not Found', code: 'ORDER_NOT_FOUND' });

export type InvalidDeliveryField =
    | 'delivery_mode'
    | 'table_number'
    | 'delivery_address'
    | 'delivery_floor'
    | 'delivery_phone';
export type InvalidDeliveryReason = 'required' | 'not_allowed' | 'too_long' | 'invalid';
export interface InvalidDeliveryDetail {
    field: InvalidDeliveryField;
    reason: InvalidDeliveryReason;
}

export const invalidDelivery = (details: InvalidDeliveryDetail[]) =>
    new BadRequestException({
        statusCode: 400, message: 'Los datos de entrega no son válidos', error: 'Bad Request',
        code: 'INVALID_DELIVERY', details,
    });

export const deliveryModeNotOffered = (deliveryMode: string) =>
    new ConflictException({
        statusCode: 409, message: 'El local no ofrece ese modo de entrega', error: 'Conflict',
        code: 'DELIVERY_MODE_NOT_OFFERED', details: { delivery_mode: deliveryMode },
    });

export const storeClosed = (opensAt: string | null) =>
    new ConflictException({
        statusCode: 409, message: 'El local está cerrado en este horario', error: 'Conflict',
        code: 'STORE_CLOSED', details: { opens_at: opensAt },
    });

export const invalidStatusTransition = (from: string, to: string, allowed: string[]) =>
    new ConflictException({
        statusCode: 409, message: 'Transición de estado no permitida', error: 'Conflict', code: 'INVALID_STATUS_TRANSITION',
        details: { from, to, allowed },
    });
