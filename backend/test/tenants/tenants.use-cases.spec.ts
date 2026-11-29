import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { CreateTenantUseCase } from 'src/tenants/application/create.use-case';
import { GetAllTenantsUseCase } from 'src/tenants/application/get-all.use-case';
import { UpdateTenantUseCase } from 'src/tenants/application/update.use-case';
import { SetTenantActiveUseCase } from 'src/tenants/application/set-active.use-case';

const row = { tenant_id: 't1', name: 'Acme', slug: 'acme', is_active: true, created_at: new Date() };
const ACTOR = 'root-1';

describe('Tenants use cases', () => {
  const tenantRepository = { list: jest.fn(), update: jest.fn(), createWithOwner: jest.fn(), findById: jest.fn() };
  const userRepository = { getByEmail: jest.fn(), createIfEmailFree: jest.fn() };
  const passwordHasher = { hash: jest.fn() };
  const auditRepository = { record: jest.fn() };
  // Ejecuta el trabajo con un ejecutor falso: la transaccion real vive en TypeormUnitOfWork.
  const unitOfWork = { run: jest.fn((work: (tx: string) => Promise<unknown>) => work('tx')) };

  beforeEach(() => {
    jest.clearAllMocks();
    auditRepository.record.mockResolvedValue(undefined);
  });

  it('GetAll lista los tenants', async () => {
    tenantRepository.list.mockResolvedValue([row]);
    await expect(new GetAllTenantsUseCase(tenantRepository as any).execute()).resolves.toEqual([row]);
  });

  describe('Create', () => {
    const useCase = () => new CreateTenantUseCase(
      tenantRepository as any, userRepository as any, auditRepository as any, unitOfWork as any, passwordHasher as any,
    );
    const input = { name: ' Acme ', slug: 'acme', store: { name: 'Centro', slug: 'centro' }, owner_email: 'dueno@acme.com' };
    const created = { tenant: row, store: { store_id: 's1', name: 'Centro', slug: 'centro', address: null } };

    it('crea tenant, local y vinculo con el dueno, y devuelve las URLs', async () => {
      userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });
      tenantRepository.createWithOwner.mockResolvedValue({
        tenant: row,
        store: { store_id: 's1', name: 'Centro', slug: 'centro', address: null },
      });

      const result: any = await useCase().execute(input, ACTOR);

      expect(tenantRepository.createWithOwner).toHaveBeenCalledWith({
        name: 'Acme', slug: 'acme', store: { name: 'Centro', slug: 'centro', address: null }, ownerId: 'u1',
      }, 'tx');
      expect(result.tenant_id).toBe('t1');
      expect(result.web_origin).toContain('acme');
      expect(result.store.self_order_url).toMatch(/acme.*\/centro$/);
    });

    it('audita tenant.create en la misma transaccion', async () => {
      userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });
      tenantRepository.createWithOwner.mockResolvedValue({
        tenant: row,
        store: { store_id: 's1', name: 'Centro', slug: 'centro', address: null },
      });

      await useCase().execute(input, ACTOR);

      expect(unitOfWork.run).toHaveBeenCalled();
      expect(auditRepository.record).toHaveBeenCalledWith({
        actor_user_id: ACTOR,
        tenant_id: 't1',
        action: 'tenant.create',
        target: 'tenant:acme',
        metadata: { name: 'Acme', slug: 'acme', owner_created: false },
      }, 'tx');
    });

    it('propaga el error de la auditoria para que la transaccion no confirme el alta', async () => {
      userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });
      tenantRepository.createWithOwner.mockResolvedValue({
        tenant: row,
        store: { store_id: 's1', name: 'Centro', slug: 'centro', address: null },
      });
      auditRepository.record.mockRejectedValue(new Error('audit down'));

      await expect(useCase().execute(input, ACTOR)).rejects.toThrow('audit down');
    });

    it('404 USER_NOT_FOUND si el dueno no esta registrado', async () => {
      userRepository.getByEmail.mockResolvedValue(null);

      const error = await useCase().execute(input, ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(NotFoundException);
      expect(error.getResponse()).toMatchObject({ code: 'USER_NOT_FOUND' });
      expect(tenantRepository.createWithOwner).not.toHaveBeenCalled();
    });

    it('sin owner no hashea ni crea usuarios', async () => {
      userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });
      tenantRepository.createWithOwner.mockResolvedValue(created);

      await useCase().execute(input, ACTOR);

      expect(passwordHasher.hash).not.toHaveBeenCalled();
      expect(userRepository.createIfEmailFree).not.toHaveBeenCalled();
    });

    describe('con owner (alta del dueno)', () => {
      const withOwner = { ...input, owner: { first_name: 'Dueno', last_name: 'Acme', password: 'Secret-123' } };

      beforeEach(() => {
        userRepository.getByEmail.mockResolvedValue(null);
        passwordHasher.hash.mockResolvedValue('hash');
        userRepository.createIfEmailFree.mockResolvedValue({ user_id: 'u-new' });
        tenantRepository.createWithOwner.mockResolvedValue(created);
      });

      it('crea el usuario con la contrasena hasheada dentro de la transaccion y lo vincula', async () => {
        const result: any = await useCase().execute(withOwner, ACTOR);

        expect(passwordHasher.hash).toHaveBeenCalledWith('Secret-123');
        expect(userRepository.createIfEmailFree).toHaveBeenCalledWith({
          email: 'dueno@acme.com', first_name: 'Dueno', last_name: 'Acme', password_hash: 'hash',
        }, 'tx');
        expect(tenantRepository.createWithOwner).toHaveBeenCalledWith(expect.objectContaining({ ownerId: 'u-new' }), 'tx');
        expect(result.tenant_id).toBe('t1');
        expect(result).not.toHaveProperty('owner');
      });

      it('audita owner_created true', async () => {
        await useCase().execute(withOwner, ACTOR);

        expect(auditRepository.record).toHaveBeenCalledWith(expect.objectContaining({
          action: 'tenant.create',
          metadata: { name: 'Acme', slug: 'acme', owner_created: true },
        }), 'tx');
      });

      it('409 EMAIL_TAKEN si el email ya esta registrado, sin crear nada', async () => {
        userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });

        const error = await useCase().execute(withOwner, ACTOR).catch((e) => e);

        expect(error).toBeInstanceOf(ConflictException);
        expect(error.getResponse()).toMatchObject({ code: 'EMAIL_TAKEN', statusCode: 409 });
        expect(passwordHasher.hash).not.toHaveBeenCalled();
        expect(unitOfWork.run).not.toHaveBeenCalled();
      });

      it('409 EMAIL_TAKEN si otra alta toma el email antes del insert (carrera)', async () => {
        userRepository.createIfEmailFree.mockResolvedValue(null);

        const error = await useCase().execute(withOwner, ACTOR).catch((e) => e);

        expect(error.getResponse()).toMatchObject({ code: 'EMAIL_TAKEN' });
        expect(tenantRepository.createWithOwner).not.toHaveBeenCalled();
        expect(auditRepository.record).not.toHaveBeenCalled();
      });

      it('propaga el error del alta del tenant para que la transaccion descarte tambien el usuario', async () => {
        const slugTaken = new ConflictException({ code: 'SLUG_TAKEN' });
        tenantRepository.createWithOwner.mockRejectedValue(slugTaken);

        await expect(useCase().execute(withOwner, ACTOR)).rejects.toBe(slugTaken);
        // El usuario se creo con el mismo ejecutor de la transaccion que falla.
        expect(userRepository.createIfEmailFree).toHaveBeenCalledWith(expect.anything(), 'tx');
        expect(auditRepository.record).not.toHaveBeenCalled();
      });

      it('propaga el error de la auditoria dentro de la misma transaccion', async () => {
        auditRepository.record.mockRejectedValue(new Error('audit down'));

        await expect(useCase().execute(withOwner, ACTOR)).rejects.toThrow('audit down');
        expect(unitOfWork.run).toHaveBeenCalledTimes(1);
      });
    });

    it.each([
      'admin', 'www', 'api', 'app', 'screen', 'assets', 'inspector', 'manifest', 'public', 'expo-dev-plugins', 'Bad_Slug',
    ])('400 INVALID_SLUG con el slug %s', async (slug) => {
      userRepository.getByEmail.mockResolvedValue({ user_id: 'u1' });

      const error = await useCase().execute({ ...input, slug }, ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(BadRequestException);
      expect(error.getResponse()).toMatchObject({ code: 'INVALID_SLUG' });
      expect(tenantRepository.createWithOwner).not.toHaveBeenCalled();
    });
  });

  describe('Update', () => {
    const useCase = () => new UpdateTenantUseCase(tenantRepository as any, auditRepository as any, unitOfWork as any);

    it('actualiza nombre y estado', async () => {
      tenantRepository.update.mockResolvedValue({ ...row, name: 'Globex', is_active: false });

      await useCase().execute('t1', { name: ' Globex ', is_active: false }, ACTOR);

      expect(tenantRepository.update).toHaveBeenCalledWith('t1', { name: 'Globex', is_active: false }, 'tx');
    });

    it('audita tenant.update con los campos cambiados', async () => {
      tenantRepository.update.mockResolvedValue({ ...row, name: 'Globex' });

      await useCase().execute('t1', { name: ' Globex ' }, ACTOR);

      expect(auditRepository.record).toHaveBeenCalledWith({
        actor_user_id: ACTOR,
        tenant_id: 't1',
        action: 'tenant.update',
        target: 'tenant:acme',
        metadata: { changes: { name: 'Globex' } },
      }, 'tx');
    });

    it('400 EMPTY_UPDATE sin campos', async () => {
      const error = await useCase().execute('t1', {}, ACTOR).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'EMPTY_UPDATE' });
      expect(tenantRepository.update).not.toHaveBeenCalled();
    });

    it('404 TENANT_NOT_FOUND si no existe', async () => {
      tenantRepository.update.mockResolvedValue(null);

      const error = await useCase().execute('t1', { is_active: true }, ACTOR).catch((e) => e);

      expect(error).toBeInstanceOf(NotFoundException);
      expect(error.getResponse()).toMatchObject({ code: 'TENANT_NOT_FOUND' });
      expect(auditRepository.record).not.toHaveBeenCalled();
    });
  });

  describe('SetActive (suspend / reactivate)', () => {
    const useCase = () => new SetTenantActiveUseCase(tenantRepository as any, auditRepository as any, unitOfWork as any);

    it.each([[false], [true]])('sets is_active = %s', async (active) => {
      tenantRepository.update.mockResolvedValue({ ...row, is_active: active });

      const result = await useCase().execute('t1', active, ACTOR);

      expect(tenantRepository.update).toHaveBeenCalledWith('t1', { is_active: active }, 'tx');
      expect(result.is_active).toBe(active);
    });

    it.each([[false, 'tenant.suspend'], [true, 'tenant.reactivate']])(
      'audita %s como %s',
      async (active, action) => {
        tenantRepository.update.mockResolvedValue({ ...row, is_active: active as boolean });

        await useCase().execute('t1', active as boolean, ACTOR);

        expect(auditRepository.record).toHaveBeenCalledWith({
          actor_user_id: ACTOR,
          tenant_id: 't1',
          action,
          target: 'tenant:acme',
          metadata: {},
        }, 'tx');
      },
    );

    it('404 TENANT_NOT_FOUND si no existe', async () => {
      tenantRepository.update.mockResolvedValue(null);

      const error = await useCase().execute('t1', false, ACTOR).catch((e) => e);

      expect(error.getResponse()).toMatchObject({ code: 'TENANT_NOT_FOUND' });
      expect(auditRepository.record).not.toHaveBeenCalled();
    });
  });
});
