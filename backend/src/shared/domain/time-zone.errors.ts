import { BadRequestException } from "@nestjs/common";

// 400 compartido por metricas y locales; metrics/domain/metrics.errors.ts lo reexporta.
export const invalidTimeZone = () =>
    new BadRequestException({
        statusCode: 400, message: 'The time zone is invalid', error: 'Bad Request', code: 'INVALID_TIME_ZONE',
    });
