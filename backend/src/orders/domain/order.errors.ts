import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";

// Razones de una linea hija; out_of_schedule: el producto esta disponible pero fuera de sus franjas (o las de su categoria).
export type UnavailableReason = 'unavailable' | 'not_found' | 'out_of_schedule' | 'option_unavailable';

export interface UnavailableProduct {
    product_id: string;
    name?: string;
    reason: UnavailableReason;
    // Solo en option_unavailable: la opcion que se desactivo entre el catalogo y la confirmacion.
    option_id?: string;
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
    | 'lines_limit';

export interface InvalidOptionDetail {
    // Indice de la linea del body (0-based); ausente en los errores del pedido completo.
    line_index?: number;
    option_id?: string;
    group_id?: string;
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

export const invalidStatusTransition = (from: string, to: string, allowed: string[]) =>
    new ConflictException({
        statusCode: 409, message: 'Transición de estado no permitida', error: 'Conflict', code: 'INVALID_STATUS_TRANSITION',
        details: { from, to, allowed },
    });
