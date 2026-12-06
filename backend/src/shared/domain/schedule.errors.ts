import { UnprocessableEntityException } from "@nestjs/common";

// 422 compartido por pantallas, productos y categorias; screens/domain/screen.errors.ts lo reexporta.
export const invalidSlot = () =>
    new UnprocessableEntityException({ statusCode: 422, message: 'Each slot needs days 1-127 and an end time after its start time', error: 'Unprocessable Entity', code: 'INVALID_SLOT' });

export const slotOverlap = (slots: [number, number]) =>
    new UnprocessableEntityException({ statusCode: 422, message: 'Slots cannot overlap', error: 'Unprocessable Entity', code: 'SLOT_OVERLAP', details: { slots } });
