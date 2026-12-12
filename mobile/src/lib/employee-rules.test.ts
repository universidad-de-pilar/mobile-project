import { ApiError } from './api';
import { canChangeRole, employeeDraftDirty, employeeErrorMessage, memberRoleLabel, storesError, storesSummary, toggleStore, validateEmployee } from './employee-rules';

const valid = { email: ' ana@acme.com ', firstName: ' Ana ', lastName: 'Pérez', password: 'Abcdef1!', storeIds: ['s1'], role: 'employee' as const };

describe('validateEmployee', () => {
  it('accepts valid data and returns the trimmed API body', () => {
    expect(validateEmployee(valid)).toEqual({
      input: { email: 'ana@acme.com', first_name: 'Ana', last_name: 'Pérez', password: 'Abcdef1!', store_ids: ['s1'], role: 'employee' },
    });
  });

  it('flags every invalid field', () => {
    const { errors } = validateEmployee({ email: 'x', firstName: 'ab', lastName: '', password: 'abc', storeIds: [], role: 'employee' });
    expect(Object.keys(errors ?? {}).sort()).toEqual(['email', 'firstName', 'lastName', 'password', 'storeIds']);
  });

  it('does not require stores for an admin and sends none', () => {
    expect(validateEmployee({ ...valid, role: 'owner', storeIds: [] }).input).toMatchObject({ role: 'owner', store_ids: [] });
    expect(validateEmployee({ ...valid, role: 'owner' }).input?.store_ids).toEqual([]);
  });

  it.each(['abcdef1!', 'ABCDEF1!', 'Abcdefg!', 'Abcdefg1', 'Ab1!'])('rejects the weak password %s', (password) => {
    expect(validateEmployee({ ...valid, password }).errors?.password).toBeDefined();
  });
});

describe('roles', () => {
  it('labels owners as Admin', () => {
    expect(memberRoleLabel('owner')).toBe('Admin');
    expect(memberRoleLabel('employee')).toBe('Empleado');
  });

  it('only lets a user with permission change other members', () => {
    expect(canChangeRole({ user_id: 'a' }, 'b', true)).toBe(true);
    expect(canChangeRole({ user_id: 'a' }, 'a', true)).toBe(false);
    expect(canChangeRole({ user_id: 'a' }, 'b', false)).toBe(false);
  });

  it('requires at least one store', () => {
    expect(storesError([])).toBe('Elegí al menos un local.');
    expect(storesError(['s1'])).toBeUndefined();
  });
});

describe('toggleStore', () => {
  it('adds and removes without mutating', () => {
    const ids = ['a'];
    expect(toggleStore(ids, 'b')).toEqual(['a', 'b']);
    expect(toggleStore(ids, 'a')).toEqual([]);
    expect(ids).toEqual(['a']);
  });
});

describe('storesSummary', () => {
  const stores = [{ store_id: 'a', name: 'Centro' }, { store_id: 'b', name: 'Norte' }];
  it.each([
    [[], 'Sin locales'],
    [['a'], 'Centro'],
    [['a', 'b'], 'Centro, Norte'],
    [['zzz'], 'Sin locales'],
  ])('summarizes %p', (ids, text) => {
    expect(storesSummary(ids, stores)).toBe(text);
  });
});

describe('employeeErrorMessage', () => {
  it.each([
    [new ApiError(409, 'EMAIL_TAKEN', 'x'), 'Ese email ya está registrado.'],
    [new ApiError(400, 'INVALID_STORES', 'x'), 'Algún local no pertenece a tu comercio.'],
    [new ApiError(409, 'CANNOT_DEACTIVATE_SELF', 'x'), 'No podés desactivarte a vos mismo.'],
    [new ApiError(409, 'CANNOT_CHANGE_OWN_ROLE', 'x'), 'No podés cambiar tu propio rol.'],
    [new ApiError(409, 'LAST_OWNER', 'x'), 'El comercio tiene que tener al menos un admin.'],
    [new ApiError(403, 'EMPLOYEE_NOT_EDITABLE', 'x'), 'Este usuario no se puede editar.'],
    [new ApiError(404, 'EMPLOYEE_NOT_FOUND', 'x'), 'El empleado ya no existe.'],
    [new ApiError(403, null, 'x'), 'No tenés permiso para hacer esto.'],
    [new ApiError(0, null, 'x'), 'No se pudo conectar con el servidor.'],
    [new Error('x'), 'No se pudo completar la operación.'],
  ])('maps %p', (error, message) => {
    expect(employeeErrorMessage(error)).toBe(message);
  });
});

describe('employeeDraftDirty', () => {
  const saved = { first_name: 'Ana', last_name: 'Pérez', store_ids: ['s1', 's2'] };
  const form = { firstName: 'Ana', lastName: 'Pérez', storeIds: ['s1', 's2'] };

  it('is clean when nothing changed or only spaces were added', () => {
    expect(employeeDraftDirty(form, saved)).toBe(false);
    expect(employeeDraftDirty({ ...form, firstName: ' Ana ', lastName: 'Pérez  ' }, saved)).toBe(false);
  });

  it('detects a different name', () => {
    expect(employeeDraftDirty({ ...form, firstName: 'Anabel' }, saved)).toBe(true);
    expect(employeeDraftDirty({ ...form, lastName: 'Gómez' }, saved)).toBe(true);
  });

  it('compares stores as a set', () => {
    expect(employeeDraftDirty({ ...form, storeIds: ['s2', 's1'] }, saved)).toBe(false);
    expect(employeeDraftDirty({ ...form, storeIds: ['s1', 's2', 's3'] }, saved)).toBe(true);
    expect(employeeDraftDirty({ ...form, storeIds: ['s1'] }, saved)).toBe(true);
  });
});