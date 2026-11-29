import { ValidationPipe } from '@nestjs/common';
import { ResetPasswordDto } from 'src/platform/api/dto/reset-password.dto';

// Same options as src/main.ts.
const pipe = new ValidationPipe({ whitelist: true, transform: true });
const validate = (body: object) =>
  pipe.transform(body, { type: 'body', metatype: ResetPasswordDto }) as Promise<ResetPasswordDto>;

describe('ResetPasswordDto', () => {
  it('acepta la misma contrasena fuerte que el registro', async () => {
    await expect(validate({ password: 'Temporal!1' })).resolves.toMatchObject({ password: 'Temporal!1' });
  });

  it.each([
    ['corta', 'Ab!1'],
    ['sin mayuscula', 'temporal!1'],
    ['sin minuscula', 'TEMPORAL!1'],
    ['sin numero', 'Temporal!'],
    ['sin caracter especial', 'Temporal1'],
  ])('rechaza una contrasena %s', async (_name, password) => {
    await expect(validate({ password })).rejects.toMatchObject({ status: 400 });
  });

  it('exige la contrasena', async () => {
    await expect(validate({})).rejects.toMatchObject({ status: 400 });
  });
});
