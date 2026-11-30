import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";

export const atLeastOnePaymentMethod = () =>
    new ConflictException({
        statusCode: 409,
        message: "El comercio debe tener al menos un medio de pago activo",
        error: "Conflict",
        code: "AT_LEAST_ONE_PAYMENT_METHOD",
    });

export const paymentMethodRequired = () =>
    new BadRequestException({
        statusCode: 400,
        message: "Hay varios medios de pago disponibles: elegí uno",
        error: "Bad Request",
        code: "PAYMENT_METHOD_REQUIRED",
    });

export const paymentMethodNotOffered = (method: string) =>
    new BadRequestException({
        statusCode: 400,
        message: "El medio de pago no está disponible en este comercio",
        error: "Bad Request",
        code: "PAYMENT_METHOD_NOT_OFFERED",
        details: { payment_method: method },
    });

// Mismo 404 uniforme que orders: una orden de otro local o inexistente no se distingue.
export const orderNotFound = () =>
    new NotFoundException({
        statusCode: 404,
        message: "Order not found",
        error: "Not Found",
        code: "ORDER_NOT_FOUND",
    });
