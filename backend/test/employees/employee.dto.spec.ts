import { ValidationPipe } from '@nestjs/common';
import { CreateEmployeeDto, SetEmployeeRoleDto } from 'src/employees/api/dto/employee.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = <T>(metatype: new () => T, body: object) =>
  pipe.transform(body, { type: 'body', metatype }) as Promise<T>;

const base = { email: 'ana@acme.com', first_name: 'Ana', last_name: 'Paz', password: 'Secret-123' };
const storeId = '9d3e0c6e-1b2a-4c3d-8e4f-5a6b7c8d9e0f';

describe('CreateEmployeeDto', () => {
  it('employee por defecto: exige store_ids como uuids', async () => {
    await expect(validate(CreateEmployeeDto, { ...base, store_ids: [storeId] })).resolves.toMatchObject({ store_ids: [storeId] });
    await expect(validate(CreateEmployeeDto, base)).rejects.toMatchObject({ status: 400 });
    await expect(validate(CreateEmployeeDto, { ...base, store_ids: ['bad'] })).rejects.toMatchObject({ status: 400 });
  });

  it('owner: no exige store_ids y los ignora aunque sean invalidos', async () => {
    await expect(validate(CreateEmployeeDto, { ...base, role: 'owner' })).resolves.toMatchObject({ role: 'owner' });
    await expect(validate(CreateEmployeeDto, { ...base, role: 'owner', store_ids: ['bad'] })).resolves.toMatchObject({ role: 'owner' });
  });

  it('rechaza un rol fuera de employee y owner', async () => {
    await expect(validate(CreateEmployeeDto, { ...base, role: 'root', store_ids: [storeId] })).rejects.toMatchObject({ status: 400 });
  });
});

describe('SetEmployeeRoleDto', () => {
  it('acepta owner sin locales y employee con locales', async () => {
    await expect(validate(SetEmployeeRoleDto, { role: 'owner' })).resolves.toMatchObject({ role: 'owner' });
    await expect(validate(SetEmployeeRoleDto, { role: 'employee', store_ids: [storeId] })).resolves.toMatchObject({ store_ids: [storeId] });
  });

  it('rechaza un rol invalido o store_ids que no son uuids', async () => {
    await expect(validate(SetEmployeeRoleDto, { role: 'root' })).rejects.toMatchObject({ status: 400 });
    await expect(validate(SetEmployeeRoleDto, { role: 'employee', store_ids: ['bad'] })).rejects.toMatchObject({ status: 400 });
  });
});
