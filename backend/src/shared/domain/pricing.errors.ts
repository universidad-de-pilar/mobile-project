import { UnprocessableEntityException } from "@nestjs/common";

// 422: un condicionado sin fechas ni franjas, o con from > to. details.price_index apunta al precio.
export const invalidPrice = (index: number) =>
    new UnprocessableEntityException({
        statusCode: 422, message: 'A conditional price needs dates or time slots and from <= to',
        error: 'Unprocessable Entity', code: 'INVALID_PRICE', details: { price_index: index },
    });

// 422: dos condicionados se solapan. details.prices son los indices del par.
export const priceOverlap = (prices: [number, number]) =>
    new UnprocessableEntityException({
        statusCode: 422, message: 'Conditional prices cannot overlap',
        error: 'Unprocessable Entity', code: 'PRICE_OVERLAP', details: { prices },
    });
