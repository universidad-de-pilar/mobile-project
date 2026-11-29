import { BadRequestException, NotFoundException } from "@nestjs/common";

export const storeNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const invalidRange = () =>
    new BadRequestException({
        statusCode: 400, message: 'The date range is invalid', error: 'Bad Request', code: 'INVALID_RANGE',
    });

export const invalidTimeZone = () =>
    new BadRequestException({
        statusCode: 400, message: 'The time zone is invalid', error: 'Bad Request', code: 'INVALID_TIME_ZONE',
    });
