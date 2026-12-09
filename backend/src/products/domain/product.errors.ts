import { BadRequestException, ConflictException, HttpException, NotFoundException, UnprocessableEntityException } from "@nestjs/common";
import type { InvalidComboDetail } from "./product-combo";

export const productNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Product not found', error: 'Not Found', code: 'PRODUCT_NOT_FOUND' });

export const categoryNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Category not found', error: 'Not Found', code: 'CATEGORY_NOT_FOUND' });

// The DTO regex accepts "0" and "0.00"; the price must be strictly positive.
export const assertPositivePrice = (price: string) => {
    if (!(Number(price) > 0)) {
        throw new BadRequestException({ statusCode: 400, message: 'price must be greater than 0', error: 'Bad Request' });
    }
};

export const unsupportedMediaType = () =>
    new HttpException(
        { statusCode: 415, message: 'Only JPG, PNG or WebP images are allowed', error: 'Unsupported Media Type', code: 'UNSUPPORTED_MEDIA_TYPE' },
        415,
    );

export const mediaUnreadable = () =>
    new UnprocessableEntityException({ statusCode: 422, message: 'The image could not be read', error: 'Unprocessable Entity', code: 'MEDIA_UNREADABLE' });

export const skuAlreadyExists = () =>
    new ConflictException({ statusCode: 409, message: 'SKU already exists in this tenant', error: 'Conflict', code: 'SKU_ALREADY_EXISTS' });

export const storeNotFound = () =>
    new NotFoundException({ statusCode: 404, message: 'Store not found', error: 'Not Found', code: 'STORE_NOT_FOUND' });

export const skuRequired = () =>
    new BadRequestException({ statusCode: 400, message: 'sku is required', error: 'Bad Request', code: 'SKU_REQUIRED' });

export const tagNotFound = (code: string) =>
    new BadRequestException({
        statusCode: 400,
        message: `Unknown tag: ${code}`,
        error: 'Bad Request',
        code: 'TAG_NOT_FOUND',
        details: { code },
    });

// La etiqueta inactiva deja de ofrecerse; solo se conserva si el producto ya la tenia.
export const tagInactive = (code: string) =>
    new BadRequestException({
        statusCode: 400,
        message: `Tag is inactive and cannot be assigned: ${code}`,
        error: 'Bad Request',
        code: 'TAG_INACTIVE',
        details: { code },
    });

export const tagDuplicated = (code: string) =>
    new BadRequestException({
        statusCode: 400,
        message: `Tag is duplicated: ${code}`,
        error: 'Bad Request',
        code: 'TAG_DUPLICATED',
        details: { code },
    });

export const tooManyTags = (count: number, limit: number) =>
    new BadRequestException({
        statusCode: 400,
        message: `At most ${limit} tags per product`,
        error: 'Bad Request',
        code: 'TOO_MANY_TAGS',
        details: { limit, count },
    });

// F6-N6: una sola superficie (422) para las violaciones semanticas de la estructura de combo.
export const invalidCombo = (details: InvalidComboDetail[]) =>
    new UnprocessableEntityException({
        statusCode: 422, message: 'The combo structure is invalid', error: 'Unprocessable Entity',
        code: 'INVALID_COMBO', details,
    });

// F6-N1 / F6-D-8: un producto hijo en uso no se borra ni se cambia a combo.
export const productInComboUse = (comboCount: number) =>
    new ConflictException({
        statusCode: 409, message: 'The product is part of one or more combos', error: 'Conflict',
        code: 'PRODUCT_IN_COMBO_USE', details: { combo_count: comboCount },
    });
