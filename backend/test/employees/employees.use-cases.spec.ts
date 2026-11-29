import { CreateEmployeeUseCase } from 'src/employees/application/create.use-case';
import { ListEmployeesUseCase } from 'src/employees/application/list.use-case';
import { SetEmployeeRoleUseCase } from 'src/employees/application/set-role.use-case';
import { SetEmployeeStoresUseCase } from 'src/employees/application/set-stores.use-case';
import { UpdateEmployeeUseCase } from 'src/employees/application/update.use-case';

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
  } catch (error: any) {
    return error.getResponse().code;
  }
  return undefined;
};

const employee = (overrides = {}) => ({
  user_id: 'u2', email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz',
  role: 'employee', is_active: true, store_ids: ['s1'], ...overrides,
});

describe('Employees use cases', () => {
  const repo = {
    list: jest.fn(), findMember: jest.fn(), create: jest.fn(), update: jest.fn(),
    replaceStores: jest.fn(), areActiveStoresOfTenant: jest.fn(),
    lockTenantOwners: jest.fn(), countActiveOwners: jest.fn(), setRole: jest.fn(),
  };
  const users = { getByEmail: jest.fn() };
  const hasher = { hash: jest.fn(), compare: jest.fn() };

  beforeEach(() => {
    jest.resetAllMocks();
    repo.areActiveStoresOfTenant.mockResolvedValue(true);
  });

  it('List devuelve los miembros del tenant', async () => {
    repo.list.mockResolvedValue([employee()]);
    await expect(new ListEmployeesUseCase(repo as any).execute('t1')).resolves.toEqual([employee()]);
    expect(repo.list).toHaveBeenCalledWith('t1');
  });

  describe('Create', () => {
    const useCase = () => new CreateEmployeeUseCase(repo as any, users as any, hasher as any);
    const input = { email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz', password: 'Secret123', store_ids: ['s1', 's1'] };

    it('hashea la clave, deduplica locales y crea el empleado', async () => {
      users.getByEmail.mockResolvedValue(null);
      hasher.hash.mockResolvedValue('hash');
      repo.create.mockResolvedValue(employee());

      await expect(useCase().execute('t1', input)).resolves.toEqual(employee());

      expect(repo.areActiveStoresOfTenant).toHaveBeenCalledWith('t1', ['s1']);
      expect(repo.create).toHaveBeenCalledWith('t1', {
        email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz', password_hash: 'hash', role: 'employee', store_ids: ['s1'],
      });
    });

    it('con role owner no exige locales y crea al usuario como owner', async () => {
      users.getByEmail.mockResolvedValue(null);
      hasher.hash.mockResolvedValue('hash');
      repo.create.mockResolvedValue(employee({ role: 'owner', store_ids: [] }));

      const { email, first_name, last_name, password } = input;
      await expect(useCase().execute('t1', { email, first_name, last_name, password, role: 'owner' })).resolves.toMatchObject({ role: 'owner' });

      expect(repo.areActiveStoresOfTenant).not.toHaveBeenCalled();
      expect(repo.create).toHaveBeenCalledWith('t1', {
        email: 'e@acme.com', first_name: 'Ana', last_name: 'Paz', password_hash: 'hash', role: 'owner', store_ids: [],
      });
    });

    it('email existente -> EMAIL_TAKEN', async () => {
      users.getByEmail.mockResolvedValue({ user_id: 'u9' });
      expect(await code(useCase().execute('t1', input))).toBe('EMAIL_TAKEN');
      expect(repo.create).not.toHaveBeenCalled();
    });

    it('sin locales -> INVALID_STORES', async () => {
      users.getByEmail.mockResolvedValue(null);
      expect(await code(useCase().execute('t1', { ...input, store_ids: [] }))).toBe('INVALID_STORES');
    });

    it('local ajeno o inactivo -> INVALID_STORES', async () => {
      users.getByEmail.mockResolvedValue(null);
      repo.areActiveStoresOfTenant.mockResolvedValue(false);
      expect(await code(useCase().execute('t1', input))).toBe('INVALID_STORES');
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe('Update', () => {
    const useCase = () => new UpdateEmployeeUseCase(repo as any);

    it('actualiza nombres y estado de un empleado', async () => {
      repo.findMember.mockResolvedValue(employee());
      repo.update.mockResolvedValue(employee({ is_active: false }));

      const result = await useCase().execute('t1', 'u1', 'u2', { first_name: 'Eva', is_active: false });

      expect(repo.update).toHaveBeenCalledWith('t1', 'u2', { first_name: 'Eva', is_active: false });
      expect(result.is_active).toBe(false);
    });

    it('no miembro -> EMPLOYEE_NOT_FOUND', async () => {
      repo.findMember.mockResolvedValue(null);
      expect(await code(useCase().execute('t1', 'u1', 'u2', { is_active: false }))).toBe('EMPLOYEE_NOT_FOUND');
    });

    it('owner -> EMPLOYEE_NOT_EDITABLE', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner' }));
      expect(await code(useCase().execute('t1', 'u1', 'u2', { is_active: false }))).toBe('EMPLOYEE_NOT_EDITABLE');
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('desactivarse a si mismo -> CANNOT_DEACTIVATE_SELF', async () => {
      expect(await code(useCase().execute('t1', 'u2', 'u2', { is_active: false }))).toBe('CANNOT_DEACTIVATE_SELF');
      expect(repo.findMember).not.toHaveBeenCalled();
    });
  });

  describe('SetRole', () => {
    const tx = { query: jest.fn() };
    const audit = { record: jest.fn(), list: jest.fn() };
    const uow = { run: jest.fn() };
    const useCase = () => new SetEmployeeRoleUseCase(repo as any, audit as any, uow as any);

    beforeEach(() => {
      uow.run.mockImplementation((work: (tx: unknown) => Promise<unknown>) => work(tx));
      repo.countActiveOwners.mockResolvedValue(1);
    });

    it('promueve un empleado a owner sin tocar locales y audita el cambio en la transaccion', async () => {
      repo.findMember
        .mockResolvedValueOnce(employee())
        .mockResolvedValueOnce(employee())
        .mockResolvedValueOnce(employee({ role: 'owner' }));

      const result = await useCase().execute('t1', 'u1', 'u2', { role: 'owner' });

      expect(result.role).toBe('owner');
      expect(repo.lockTenantOwners).toHaveBeenCalledWith('t1', tx);
      expect(repo.findMember).toHaveBeenNthCalledWith(2, 't1', 'u2', tx);
      expect(repo.setRole).toHaveBeenCalledWith('t1', 'u2', 'owner', null, tx);
      expect(audit.record).toHaveBeenCalledWith({
        actor_user_id: 'u1', tenant_id: 't1', action: 'member.role_change', target: 'user:u2',
        metadata: { from: 'employee', to: 'owner' },
      }, tx);
      // El lock va antes de releer el rol actual.
      expect(repo.lockTenantOwners.mock.invocationCallOrder[0]).toBeLessThan(repo.findMember.mock.invocationCallOrder[1]);
    });

    it('baja un owner a empleado con locales validados y deduplicados', async () => {
      repo.findMember
        .mockResolvedValueOnce(employee({ role: 'owner' }))
        .mockResolvedValueOnce(employee({ role: 'owner' }))
        .mockResolvedValueOnce(employee({ store_ids: ['s2'] }));

      await useCase().execute('t1', 'u1', 'u2', { role: 'employee', store_ids: ['s2', 's2'] });

      expect(repo.areActiveStoresOfTenant).toHaveBeenCalledWith('t1', ['s2']);
      expect(repo.countActiveOwners).toHaveBeenCalledWith('t1', 'u2', tx);
      expect(repo.setRole).toHaveBeenCalledWith('t1', 'u2', 'employee', ['s2'], tx);
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ metadata: { from: 'owner', to: 'employee' } }), tx);
    });

    it('cambiar el propio rol -> CANNOT_CHANGE_OWN_ROLE', async () => {
      expect(await code(useCase().execute('t1', 'u2', 'u2', { role: 'employee', store_ids: ['s1'] }))).toBe('CANNOT_CHANGE_OWN_ROLE');
      expect(repo.findMember).not.toHaveBeenCalled();
      expect(uow.run).not.toHaveBeenCalled();
    });

    it('no miembro del tenant -> EMPLOYEE_NOT_FOUND', async () => {
      repo.findMember.mockResolvedValue(null);
      expect(await code(useCase().execute('t1', 'u1', 'u9', { role: 'owner' }))).toBe('EMPLOYEE_NOT_FOUND');
      expect(uow.run).not.toHaveBeenCalled();
    });

    it('bajar el ultimo owner activo -> LAST_OWNER sin escribir ni auditar', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner' }));
      repo.countActiveOwners.mockResolvedValue(0);

      expect(await code(useCase().execute('t1', 'u1', 'u2', { role: 'employee', store_ids: ['s1'] }))).toBe('LAST_OWNER');
      expect(repo.lockTenantOwners).toHaveBeenCalledWith('t1', tx);
      expect(repo.setRole).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('bajar un owner inactivo no exige otro owner activo (no cambia la cantidad de activos)', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner', is_active: false }));
      repo.countActiveOwners.mockResolvedValue(0);

      await useCase().execute('t1', 'u1', 'u2', { role: 'employee', store_ids: ['s1'] });

      expect(repo.countActiveOwners).not.toHaveBeenCalled();
      expect(repo.setRole).toHaveBeenCalledWith('t1', 'u2', 'employee', ['s1'], tx);
      expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ metadata: { from: 'owner', to: 'employee' } }), tx);
    });

    it('bajar a empleado sin locales o con locales invalidos -> INVALID_STORES', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner' }));
      expect(await code(useCase().execute('t1', 'u1', 'u2', { role: 'employee' }))).toBe('INVALID_STORES');
      expect(await code(useCase().execute('t1', 'u1', 'u2', { role: 'employee', store_ids: [] }))).toBe('INVALID_STORES');
      repo.areActiveStoresOfTenant.mockResolvedValue(false);
      expect(await code(useCase().execute('t1', 'u1', 'u2', { role: 'employee', store_ids: ['x'] }))).toBe('INVALID_STORES');
      expect(uow.run).not.toHaveBeenCalled();
    });

    it('mismo rol -> devuelve el miembro sin cambios ni auditoria', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner' }));

      await expect(useCase().execute('t1', 'u1', 'u2', { role: 'owner' })).resolves.toMatchObject({ role: 'owner' });
      expect(uow.run).not.toHaveBeenCalled();
      expect(repo.setRole).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('si otro request ya aplico el mismo cambio dentro del lock, no escribe ni audita', async () => {
      repo.findMember
        .mockResolvedValueOnce(employee())
        .mockResolvedValueOnce(employee({ role: 'owner' }))
        .mockResolvedValueOnce(employee({ role: 'owner' }));

      await expect(useCase().execute('t1', 'u1', 'u2', { role: 'owner' })).resolves.toMatchObject({ role: 'owner' });
      expect(repo.setRole).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });
  });

  describe('SetStores', () => {
    const useCase = () => new SetEmployeeStoresUseCase(repo as any);

    it('reemplaza los locales validados', async () => {
      repo.findMember.mockResolvedValue(employee());
      repo.replaceStores.mockResolvedValue(employee({ store_ids: ['s2'] }));

      const result = await useCase().execute('t1', 'u2', ['s2']);

      expect(repo.replaceStores).toHaveBeenCalledWith('t1', 'u2', ['s2']);
      expect(result.store_ids).toEqual(['s2']);
    });

    it('no miembro -> EMPLOYEE_NOT_FOUND', async () => {
      repo.findMember.mockResolvedValue(null);
      expect(await code(useCase().execute('t1', 'u2', ['s2']))).toBe('EMPLOYEE_NOT_FOUND');
    });

    it('owner -> EMPLOYEE_NOT_EDITABLE', async () => {
      repo.findMember.mockResolvedValue(employee({ role: 'owner' }));
      expect(await code(useCase().execute('t1', 'u2', ['s2']))).toBe('EMPLOYEE_NOT_EDITABLE');
    });

    it('vacio o local invalido -> INVALID_STORES', async () => {
      repo.findMember.mockResolvedValue(employee());
      expect(await code(useCase().execute('t1', 'u2', []))).toBe('INVALID_STORES');
      repo.areActiveStoresOfTenant.mockResolvedValue(false);
      expect(await code(useCase().execute('t1', 'u2', ['x']))).toBe('INVALID_STORES');
      expect(repo.replaceStores).not.toHaveBeenCalled();
    });
  });
});
