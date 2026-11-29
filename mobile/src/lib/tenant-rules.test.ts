import { ApiError } from './api';
import { isTenantSuspended, tenantErrorMessage, validateNewTenant, type NewTenantForm } from './tenant-rules';

const valid: NewTenantForm = {
  name: ' Acme ',
  slug: 'acme',
  ownerMode: 'existing',
  ownerEmail: ' dueno@acme.com ',
  ownerFirstName: '',
  ownerLastName: '',
  ownerPassword: '',
  storeName: 'Centro',
  storeSlug: 'centro',
};

const withNewOwner: NewTenantForm = {
  ...valid,
  ownerMode: 'create',
  ownerFirstName: ' Juana ',
  ownerLastName: ' Pérez ',
  ownerPassword: 'Secreta#1',
};

const empty: NewTenantForm = {
  name: '',
  slug: '',
  ownerMode: 'existing',
  ownerEmail: '',
  ownerFirstName: '',
  ownerLastName: '',
  ownerPassword: '',
  storeName: '',
  storeSlug: '',
};

describe('isTenantSuspended', () => {
  it('detects the 503 TENANT_SUSPENDED error', () => {
    expect(isTenantSuspended(new ApiError(503, 'TENANT_SUSPENDED', 'x'))).toBe(true);
  });

  it.each([
    new ApiError(503, null, 'x'),
    new ApiError(404, 'TENANT_NOT_FOUND', 'x'),
    new ApiError(0, null, 'x'),
    new Error('x'),
    null,
  ])('ignores other errors: %p', (error) => {
    expect(isTenantSuspended(error)).toBe(false);
  });
});

describe('validateNewTenant', () => {
  it('accepts valid data and returns the trimmed API body', () => {
    expect(validateNewTenant(valid)).toEqual({
      input: {
        name: 'Acme',
        slug: 'acme',
        owner_email: 'dueno@acme.com',
        store: { name: 'Centro', slug: 'centro' },
      },
    });
  });

  it('links an existing owner without sending owner data', () => {
    const { input } = validateNewTenant({ ...valid, ownerFirstName: 'x', ownerPassword: 'x' });
    expect(input).toBeDefined();
    expect(input).not.toHaveProperty('owner');
  });

  it('sends the owner account when creating it', () => {
    expect(validateNewTenant(withNewOwner)).toEqual({
      input: {
        name: 'Acme',
        slug: 'acme',
        owner_email: 'dueno@acme.com',
        owner: { first_name: 'Juana', last_name: 'Pérez', password: 'Secreta#1' },
        store: { name: 'Centro', slug: 'centro' },
      },
    });
  });

  it('requires every field when linking an existing owner', () => {
    const { errors } = validateNewTenant(empty);
    expect(Object.keys(errors ?? {}).sort()).toEqual(['name', 'ownerEmail', 'slug', 'storeName', 'storeSlug']);
  });

  it('also requires the owner names and password when creating the account', () => {
    const { errors } = validateNewTenant({ ...empty, ownerMode: 'create' });
    expect(Object.keys(errors ?? {}).sort()).toEqual([
      'name',
      'ownerEmail',
      'ownerFirstName',
      'ownerLastName',
      'ownerPassword',
      'slug',
      'storeName',
      'storeSlug',
    ]);
  });

  it('rejects owner names under 3 characters', () => {
    const { errors } = validateNewTenant({ ...withNewOwner, ownerFirstName: ' Jo ', ownerLastName: 'Pe' });
    expect(errors).toEqual({ ownerFirstName: 'Ingresá al menos 3 caracteres.', ownerLastName: 'Ingresá al menos 3 caracteres.' });
  });

  it.each(['Corta#1', 'sinmayus#1', 'SINMINUS#1', 'SinNumero#', 'SinEspecial1'])('rejects the weak password %s', (ownerPassword) => {
    expect(validateNewTenant({ ...withNewOwner, ownerPassword }).errors?.ownerPassword).toBe(
      'Mínimo 8 caracteres con mayúscula, minúscula, número y carácter especial.',
    );
  });

  it.each([
    'ab',
    'Acme',
    '-acme',
    'acme-',
    'a_b',
    'a'.repeat(31),
    'admin',
    'www',
    'api',
    'app',
    'screen',
    'assets',
    'inspector',
    'manifest',
    'public',
    'expo-dev-plugins',
  ])('rejects the slug %s', (slug) => {
    expect(validateNewTenant({ ...valid, slug }).errors?.slug).toBeDefined();
  });

  it('rejects an invalid email and a name over 150 characters', () => {
    expect(validateNewTenant({ ...valid, ownerEmail: 'nope' }).errors?.ownerEmail).toBeDefined();
    expect(validateNewTenant({ ...valid, name: 'a'.repeat(151) }).errors?.name).toBeDefined();
  });
});

describe('tenantErrorMessage', () => {
  it.each([
    [new ApiError(409, 'SLUG_TAKEN', 'x'), 'Ese slug ya está en uso.'],
    [new ApiError(400, 'INVALID_SLUG', 'x'), 'El slug es inválido o está reservado.'],
    [new ApiError(404, 'USER_NOT_FOUND', 'x'), 'No hay una cuenta con ese email. Elegí "Crear cuenta del dueño".'],
    [new ApiError(409, 'EMAIL_TAKEN', 'x'), 'Ese email ya está registrado. Elegí "El dueño ya tiene cuenta" para vincularlo.'],
    [new ApiError(403, null, 'x'), 'Solo el administrador de la plataforma puede hacer esto.'],
    [new ApiError(0, null, 'x'), 'No se pudo conectar con el servidor.'],
    [new Error('x'), 'No se pudo completar la operación.'],
  ])('maps %p', (error, message) => {
    expect(tenantErrorMessage(error)).toBe(message);
  });
});
