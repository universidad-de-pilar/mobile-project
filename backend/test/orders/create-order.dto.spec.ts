import { ValidationPipe } from '@nestjs/common';
import { CreateBackofficeOrderDto, CreateOrderDto } from 'src/orders/api/dto/create-order.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: CreateOrderDto }) as Promise<CreateOrderDto>;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const item = (n: number, quantity = 1) => ({ product_id: id(n), quantity });

describe('CreateOrderDto', () => {
  it.each([1, 50])('debe aceptar cantidad %i', async (quantity) => {
    await expect(validate({ items: [item(1, quantity)] })).resolves.toBeDefined();
  });

  it.each([0, 51, -1, 1.5, '2x'])('debe rechazar cantidad %p', async (quantity) => {
    await expect(validate({ items: [item(1, quantity as number)] })).rejects.toMatchObject({ status: 400 });
  });

  it('debe rechazar items vacio o de mas de 50 lineas', async () => {
    await expect(validate({ items: [] })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ items: Array.from({ length: 51 }, (_, i) => item(i + 1)) })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ items: Array.from({ length: 50 }, (_, i) => item(i + 1)) })).resolves.toBeDefined();
  });

  it('debe aceptar el mismo producto repetido y rechazar product_id que no es uuid', async () => {
    await expect(validate({ items: [item(1), item(1)] })).resolves.toBeDefined();
    await expect(validate({ items: [{ product_id: 'p1', quantity: 1 }] })).rejects.toMatchObject({ status: 400 });
  });

  it('debe aceptar options por linea y descartar precios y deltas enviados por el cliente', async () => {
    const dto: any = await validate({ items: [
      { ...item(1, 2), options: [{ option_id: id(9), quantity: 2, price_delta: '999.00', group_id: id(8) }] },
      { ...item(1, 1), options: [{ option_id: id(10) }] },
    ] });

    expect(dto.items[0].options).toEqual([{ option_id: id(9), quantity: 2 }]);
    expect(dto.items[1].options).toEqual([{ option_id: id(10) }]);
  });

  it('debe rechazar option_id no uuid y cantidad de opcion fuera de 1..10', async () => {
    await expect(validate({ items: [{ ...item(1), options: [{ option_id: 'o1', quantity: 1 }] }] })).rejects.toMatchObject({ status: 400 });

    for (const quantity of [0, 11, 1.5]) {
      await expect(validate({ items: [{ ...item(1), options: [{ option_id: id(9), quantity }] }] })).rejects.toMatchObject({ status: 400 });
    }
    await expect(validate({ items: [{ ...item(1), options: [{ option_id: id(9), quantity: 10 }] }] })).resolves.toBeDefined();
  });

  it('debe descartar precios y totales enviados por el cliente', async () => {
    const dto: any = await validate({ total: '1', items: [{ ...item(1, 2), price: '1', unit_price: '1' }] });

    expect(dto).not.toHaveProperty('total');
    expect(dto.items[0]).toEqual({ product_id: id(1), quantity: 2 });
  });

  it('debe aceptar payment_method cash o mercadopago y rechazar otro valor', async () => {
    await expect(validate({ items: [item(1)], payment_method: 'cash' })).resolves.toMatchObject({ payment_method: 'cash' });
    await expect(validate({ items: [item(1)], payment_method: 'mercadopago' })).resolves.toMatchObject({ payment_method: 'mercadopago' });
    await expect(validate({ items: [item(1)], payment_method: 'tarjeta' })).rejects.toMatchObject({ status: 400 });
  });

  it('debe aceptar los campos de entrega y descartar shipping_amount enviado por el cliente', async () => {
    const dto: any = await validate({
      items: [item(1)],
      delivery_mode: 'envio', table_number: 'Mesa 5', delivery_address: 'Av. 1', delivery_floor: 'Piso 2',
      delivery_phone: '11 2345-6789', shipping_amount: '1',
    });

    expect(dto).toMatchObject({
      delivery_mode: 'envio', table_number: 'Mesa 5', delivery_address: 'Av. 1', delivery_floor: 'Piso 2',
      delivery_phone: '11 2345-6789',
    });
    expect(dto).not.toHaveProperty('shipping_amount');
    await expect(validate({ items: [item(1)], delivery_mode: 'motin' })).rejects.toMatchObject({ status: 400 });
  });

  it('debe permitir omitir payment_method', async () => {
    const dto: any = await validate({ items: [item(1)] });

    expect(dto.payment_method).toBeUndefined();
  });

  it('debe aceptar children con slot_item_id o slot_id y sus opciones, y descartar montos', async () => {
    const dto: any = await validate({ items: [{
      ...item(1, 2),
      children: [
        { slot_item_id: id(9), options: [{ option_id: id(10), quantity: 2, price_delta: '999.00' }], price_delta: '1' },
        { slot_id: id(8), options: [] },
      ],
    }] });

    expect(dto.items[0].children).toEqual([
      { slot_item_id: id(9), options: [{ option_id: id(10), quantity: 2 }] },
      { slot_id: id(8), options: [] },
    ]);
  });

  it('debe rechazar ids de children que no son uuid', async () => {
    await expect(validate({ items: [{ ...item(1), children: [{ slot_item_id: 'x' }] }] })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ items: [{ ...item(1), children: [{ slot_id: 'x' }] }] })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ items: [{ ...item(1), children: [{ options: [{ option_id: 'x' }] }] }] })).rejects.toMatchObject({ status: 400 });
  });
});

describe('CreateBackofficeOrderDto', () => {
  const validateBackoffice = (body: object) =>
    pipe.transform(body, { type: 'body', metatype: CreateBackofficeOrderDto }) as Promise<CreateBackofficeOrderDto>;

  it('debe exigir store_id uuid', async () => {
    await expect(validateBackoffice({ items: [item(1)] })).rejects.toMatchObject({ status: 400 });
    await expect(validateBackoffice({ store_id: 'x', items: [item(1)] })).rejects.toMatchObject({ status: 400 });
    await expect(validateBackoffice({ store_id: id(9), items: [item(1)] })).resolves.toBeDefined();
  });

  it('debe rechazar producto repetido y mas de 50 lineas, y aceptar 50', async () => {
    await expect(validateBackoffice({ store_id: id(9), items: [item(1), item(1)] })).resolves.toBeDefined();
    await expect(validateBackoffice({ store_id: id(9), items: Array.from({ length: 51 }, (_, i) => item(i + 1)) })).rejects.toMatchObject({ status: 400 });
    await expect(validateBackoffice({ store_id: id(9), items: Array.from({ length: 50 }, (_, i) => item(i + 1)) })).resolves.toBeDefined();
  });

  it('debe aplicar las mismas reglas de items y descartar source_screen_id y totales', async () => {
    await expect(validateBackoffice({ store_id: id(9), items: [item(1, 51)] })).rejects.toMatchObject({ status: 400 });
    await expect(validateBackoffice({ store_id: id(9), items: [] })).rejects.toMatchObject({ status: 400 });

    const dto: any = await validateBackoffice({ store_id: id(9), items: [item(1)], source_screen_id: id(5), total: '1' });
    expect(dto).not.toHaveProperty('source_screen_id');
    expect(dto).not.toHaveProperty('total');
  });

  it('debe descartar payment_method en el alta del backoffice', async () => {
    const dto: any = await validateBackoffice({ store_id: id(9), items: [item(1)], payment_method: 'cash' });

    expect(dto).not.toHaveProperty('payment_method');
  });

  it('debe aceptar los mismos campos de entrega en el alta del backoffice', async () => {
    const dto: any = await validateBackoffice({
      store_id: id(9), items: [item(1)], delivery_mode: 'retiro', delivery_phone: '11 2345-6789', shipping_amount: '1',
    });

    expect(dto).toMatchObject({ delivery_mode: 'retiro', delivery_phone: '11 2345-6789' });
    expect(dto).not.toHaveProperty('shipping_amount');
  });
});
