import { ValidationPipe } from '@nestjs/common';
import { ListOrdersQueryDto } from 'src/orders/api/dto/order-admin.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (query: object) =>
  pipe.transform(query, {
    type: 'query',
    metatype: ListOrdersQueryDto,
  }) as Promise<ListOrdersQueryDto>;

const store_id = '00000000-0000-4000-8000-000000000001';

describe('ListOrdersQueryDto', () => {
  it.each(['pendiente', 'confirmado', 'a_reembolsar', 'reembolsado'])('debe aceptar payment_status %s', async (payment_status) => {
    await expect(validate({ store_id, payment_status })).resolves.toMatchObject({ payment_status });
  });

  it('debe rechazar un payment_status desconocido o vacio', async () => {
    await expect(validate({ store_id, payment_status: 'pagado' })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ store_id, payment_status: '' })).rejects.toMatchObject({ status: 400 });
  });

  it('debe permitir omitir el filtro', async () => {
    const dto: any = await validate({ store_id });

    expect(dto.payment_status).toBeUndefined();
  });

  it('debe aceptar view=board y rechazar cualquier otro valor', async () => {
    await expect(validate({ store_id, view: 'board' })).resolves.toMatchObject({ view: 'board' });
    await expect(validate({ store_id, view: 'kds' })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ store_id, view: '' })).rejects.toMatchObject({ status: 400 });
  });

  it('con view=board ignora filtros y paginacion aunque lleguen invalidos', async () => {
    const dto: any = await validate({ store_id, view: 'board', status: 'x', page: 'x', limit: 999 });

    expect(dto).toMatchObject({ store_id, view: 'board' });
  });
});
