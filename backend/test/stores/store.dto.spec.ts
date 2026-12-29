import { ValidationPipe } from '@nestjs/common';
import { UpdateStoreDto } from 'src/stores/api/dto/store.dto';

const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: UpdateStoreDto }) as Promise<UpdateStoreDto>;

describe('UpdateStoreDto', () => {
  it('acepta modos booleanos y shipping_amount con el formato de precios o null', async () => {
    await expect(validate({
      dine_in_enabled: true, pickup_enabled: false, delivery_enabled: true, shipping_amount: '250.50',
    })).resolves.toMatchObject({ delivery_enabled: true, shipping_amount: '250.50' });
    await expect(validate({ shipping_amount: null })).resolves.toMatchObject({ shipping_amount: null });
    await expect(validate({ shipping_amount: '0' })).resolves.toMatchObject({ shipping_amount: '0' });
  });

  it('rechaza shipping_amount con formato invalido y booleanos null', async () => {
    for (const shipping_amount of ['-1', '10.999', 'gratis', '']) {
      await expect(validate({ shipping_amount })).rejects.toMatchObject({ status: 400 });
    }
    await expect(validate({ delivery_enabled: null })).rejects.toMatchObject({ status: 400 });
  });

  it('acepta opening_hours como arreglo de franjas y rechaza null o mas de 50', async () => {
    await expect(validate({ opening_hours: [{ days: 31, start: '08:00', end: '24:00' }] }))
      .resolves.toMatchObject({ opening_hours: [{ days: 31, start: '08:00', end: '24:00' }] });
    await expect(validate({ opening_hours: [] })).resolves.toMatchObject({ opening_hours: [] });
    await expect(validate({ opening_hours: null })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ opening_hours: Array.from({ length: 51 }, () => ({ days: 1, start: '08:00', end: '09:00' })) }))
      .rejects.toMatchObject({ status: 400 });
  });

  it('rechaza una franja con forma invalida', async () => {
    await expect(validate({ opening_hours: [{ days: 128, start: '08:00', end: '09:00' }] })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ opening_hours: [{ days: 1, start: '25:00', end: '26:00' }] })).rejects.toMatchObject({ status: 400 });
  });
});
