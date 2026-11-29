import { ValidationPipe } from '@nestjs/common';
import { SalesMetricsQueryDto } from 'src/metrics/api/dto/sales-metrics-query.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (query: object) =>
  pipe.transform(query, { type: 'query', metatype: SalesMetricsQueryDto }) as Promise<SalesMetricsQueryDto>;

const valid = {
  store_id: '00000000-0000-4000-8000-000000000001',
  from: '2026-11-29T03:00:00.000Z',
  to: '2026-11-30T03:00:00.000Z',
  tz: 'America/Argentina/Buenos_Aires',
};

describe('SalesMetricsQueryDto', () => {
  it('debe aceptar store_id uuid, from/to ISO y tz', async () => {
    await expect(validate(valid)).resolves.toMatchObject(valid);
  });

  it('debe rechazar store_id que no es uuid', async () => {
    await expect(validate({ ...valid, store_id: 's1' })).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ['2026-11-29', 'fecha sin hora ni offset'],
    ['2026-11-29T03:00:00', 'hora sin offset'],
    ['2026-11-29T03:00:00.000', 'fraccion sin offset'],
  ])('debe rechazar from/to sin hora y offset: %s (%s)', async (value) => {
    await expect(validate({ ...valid, from: value })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ ...valid, to: value })).rejects.toMatchObject({ status: 400 });
  });

  it.each(['2026-11-29T03:00:00.000Z', '2026-11-29T00:00:00-03:00', '2026-11-29T03:00:00+05:30'])(
    'debe aceptar el instante con offset %s',
    async (value) => {
      await expect(validate({ ...valid, from: value, to: '2026-11-30T03:00:00.000Z' })).resolves.toBeDefined();
    },
  );

  it('debe rechazar from o to que no son ISO 8601', async () => {
    await expect(validate({ ...valid, from: 'ayer' })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ ...valid, to: '30/11/2026' })).rejects.toMatchObject({ status: 400 });
  });

  it('debe exigir tz no vacio', async () => {
    await expect(validate({ ...valid, tz: '' })).rejects.toMatchObject({ status: 400 });
    await expect(validate({ ...valid, tz: undefined })).rejects.toMatchObject({ status: 400 });
  });
});
