import { ValidationPipe } from '@nestjs/common';
import { AuditQueryDto } from 'src/audit/api/dto/audit-query.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (query: object) =>
  pipe.transform(query, { type: 'query', metatype: AuditQueryDto }) as Promise<AuditQueryDto>;

describe('AuditQueryDto', () => {
  it('usa page 1 y limit 20 por defecto', async () => {
    await expect(validate({})).resolves.toMatchObject({ page: 1, limit: 20 });
  });

  it('convierte page y limit de la query string', async () => {
    await expect(validate({ page: '2', limit: '50' })).resolves.toMatchObject({ page: 2, limit: 50 });
  });

  it.each([
    ['page 0', { page: '0' }],
    ['page negativa', { page: '-1' }],
    ['page no entera', { page: '1.5' }],
    ['limit 0', { limit: '0' }],
    ['limit mayor a 100', { limit: '101' }],
  ])('rechaza %s', async (_name, query) => {
    await expect(validate(query)).rejects.toMatchObject({ status: 400 });
  });

  it('acepta tenant_id uuid y lo rechaza si no lo es', async () => {
    const tenant_id = '00000000-0000-4000-8000-000000000001';
    await expect(validate({ tenant_id })).resolves.toMatchObject({ tenant_id });
    await expect(validate({ tenant_id: 'acme' })).rejects.toMatchObject({ status: 400 });
  });
});
