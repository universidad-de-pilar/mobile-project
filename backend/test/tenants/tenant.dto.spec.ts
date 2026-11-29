import { ValidationPipe } from '@nestjs/common';
import { CreateTenantDto } from 'src/tenants/api/dto/tenant.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: CreateTenantDto }) as Promise<CreateTenantDto>;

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
