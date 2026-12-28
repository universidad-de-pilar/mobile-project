import { ValidationPipe } from '@nestjs/common';
import { CreateTenantDto, TenantLicenseDto, UpdateTenantDto } from 'src/tenants/api/dto/tenant.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: CreateTenantDto }) as Promise<CreateTenantDto>;
const validateLicense = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: TenantLicenseDto }) as Promise<TenantLicenseDto>;
const validateUpdate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: UpdateTenantDto }) as Promise<UpdateTenantDto>;

const base = { name: 'Acme', slug: 'acme', store: { name: 'Centro', slug: 'centro' }, owner_email: 'dueno@acme.com' };
const owner = { first_name: 'Dueno', last_name: 'Acme', password: 'Secret-123' };

describe('CreateTenantDto', () => {
  it('owner es opcional', async () => {
    const dto = await validate(base);
    expect(dto.owner).toBeUndefined();
  });

  it('acepta owner con las reglas del registro', async () => {
    await expect(validate({ ...base, owner })).resolves.toMatchObject({ owner });
  });

  it('owner_email sigue siendo obligatorio aunque venga owner', async () => {
    await expect(validate({ ...base, owner_email: undefined, owner })).rejects.toMatchObject({ status: 400 });
  });

  it.each([
    ['nombre corto', { ...owner, first_name: 'Al' }],
    ['nombre de mas de 100 caracteres', { ...owner, first_name: 'a'.repeat(101) }],
    ['apellido de mas de 100 caracteres', { ...owner, last_name: 'a'.repeat(101) }],
    ['apellido corto', { ...owner, last_name: 'Li' }],
    ['sin nombre', { last_name: 'Acme', password: 'Secret-123' }],
    ['contrasena corta', { ...owner, password: 'Ab!1' }],
    ['contrasena sin mayuscula', { ...owner, password: 'secret-123' }],
    ['contrasena sin caracter especial', { ...owner, password: 'Secret123' }],
    ['sin contrasena', { first_name: 'Dueno', last_name: 'Acme' }],
  ])('rechaza owner con %s', async (_name, invalid) => {
    await expect(validate({ ...base, owner: invalid })).rejects.toMatchObject({ status: 400 });
  });
});

describe('TenantLicenseDto', () => {
  it.each([
    { action: 'demo', days: 1 },
    { action: 'demo', days: 14 },
    { action: 'demo', days: 365 },
    { action: 'extend', days: 1 },
    { action: 'extend', days: 365 },
    { action: 'month' },
    { action: 'set_date', expires_at: '2026-02-28T23:59:59.999-03:00' },
    { action: 'set_date', expires_at: '2025-12-01T03:00:00.000Z' },
  ])('acepta %p', async (body) => {
    await expect(validateLicense(body)).resolves.toMatchObject(body);
  });

  it.each([
    ['sin action', {}],
    ['action desconocida', { action: 'yearly', days: 30 }],
    ['demo sin days', { action: 'demo' }],
    ['extend sin days', { action: 'extend' }],
    ['days 0', { action: 'demo', days: 0 }],
    ['days 366', { action: 'extend', days: 366 }],
    ['days decimal', { action: 'demo', days: 1.5 }],
    ['days texto', { action: 'demo', days: '14' }],
    ['set_date sin expires_at', { action: 'set_date' }],
    ['set_date fecha suelta', { action: 'set_date', expires_at: '2026-02-28' }],
    ['set_date sin offset', { action: 'set_date', expires_at: '2026-02-28T23:59:59' }],
    ['set_date invalida', { action: 'set_date', expires_at: '2026-02-30T10:00:00.000Z' }],
    ['set_date no es fecha', { action: 'set_date', expires_at: 'manana' }],
  ])('rechaza %s', async (_name, body) => {
    await expect(validateLicense(body)).rejects.toMatchObject({ status: 400 });
  });

  it('PATCH de tenants descarta los campos de licencia', async () => {
    const dto = await validateUpdate({
      name: 'Acme', license_type: 'monthly', license_expires_at: '2026-02-28T23:59:59.999Z',
    });

    expect(dto).toEqual({ name: 'Acme' });
  });
});
