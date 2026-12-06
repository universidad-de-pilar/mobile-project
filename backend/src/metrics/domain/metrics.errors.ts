import { BadRequestException, NotFoundException } from "@nestjs/common";

// El 400 de zona horaria se movio a shared y se reexporta para no cambiar a los consumidores de metricas.
export { invalidTimeZone } from "src/shared/domain/time-zone.errors";

export const storeNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const invalidRange = () =>
    new BadRequestException({
        statusCode: 400, message: 'The date range is invalid', error: 'Bad Request', code: 'INVALID_RANGE',
    });
