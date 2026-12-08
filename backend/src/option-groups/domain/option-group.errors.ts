import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';

export const optionGroupNotFound = () =>
  new NotFoundException({
    statusCode: 404,
    message: 'Option group not found',
    error: 'Not Found',
    code: 'OPTION_GROUP_NOT_FOUND',
  });

// ON DELETE RESTRICT de product_option_groups: el grupo esta asignado a algun producto.
export const optionGroupInUse = () =>
  new ConflictException({
    statusCode: 409,
    message: 'The option group is assigned to products',
    error: 'Conflict',
    code: 'OPTION_GROUP_IN_USE',
  });

// F5-N6: el option_id del PATCH no existe en este grupo (u otro tenant). 400 sin code, como el resto de forma.
export const optionNotInGroup = (optionId: string) =>
  new BadRequestException({
    statusCode: 400,
    message: `The option does not belong to this group: ${optionId}`,
    error: 'Bad Request',
  });

// F5-N7: pasar un grupo a variant dejaria un producto con dos grupos variant.
export const variantGroupAlreadyAssigned = () =>
  new UnprocessableEntityException({
    statusCode: 422,
    message: 'A product accepts at most one variant group',
    error: 'Unprocessable Entity',
    code: 'VARIANT_GROUP_ALREADY_ASSIGNED',
  });

// Regla semantica del grupo (patron INVALID_PRICE): 422 con details.
export const invalidOptionGroup = (details: Record<string, unknown>) =>
  new UnprocessableEntityException({
    statusCode: 422,
    message: 'Invalid option group',
    error: 'Unprocessable Entity',
    code: 'INVALID_OPTION_GROUP',
    details,
  });

// Errores de forma y topes: 400 sin code, como el resto de las validaciones del proyecto.
export const invalidOptionGroupShape = (message: string) =>
  new BadRequestException({ statusCode: 400, message, error: 'Bad Request' });
