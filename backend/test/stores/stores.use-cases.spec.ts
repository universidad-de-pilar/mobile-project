import { BadRequestException, ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { GetStoreUseCase } from 'src/stores/application/get-store.use-case';
import { ListStoresUseCase } from 'src/stores/application/list-stores.use-case';
import { UpdateStoreUseCase } from 'src/stores/application/update-store.use-case';

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  expect(error.getResponse()).toMatchObject({ code });
};

describe('Stores use cases', () => {
  const tenant = { tenant_id: 't1', slug: 'local1' } as any;
  const storeRepository = { list: jest.fn(), findById: jest.fn(), update: jest.fn() };
  const tenantRepository = { allowedStoreIds: jest.fn() };
  const row = (over: object = {}) => ({
    store_id: 's1', name: 'Palermo', slug: 'palermo', address: null, phone: null,
    whatsapp_number: '+5491112345678', timezone: 'America/Argentina/Buenos_Aires',
    dine_in_enabled: true, pickup_enabled: false, delivery_enabled: false, shipping_amount: null, opening_hours: [],
    is_active: true, created_at: new Date(), ...over,
  });

  beforeEach(() => {
    jest.clearAllMocks();
    tenantRepository.allowedStoreIds.mockResolvedValue(null);
    process.env.WEB_ORIGIN_TEMPLATE = 'http://localhost:8081/{slug}';
  });

  describe('ListStoresUseCase', () => {
    it('debe listar los locales del tenant con su self_order_url', async () => {
      storeRepository.list.mockResolvedValue([row(), row({ store_id: 's2', slug: 'centro' })]);

      const result = await new ListStoresUseCase(storeRepository as any, tenantRepository as any).execute(tenant, 'u1');

      expect(storeRepository.list).toHaveBeenCalledWith('t1');
      expect(result.map((s) => s.self_order_url)).toEqual([
        'http://localhost:8081/local1/palermo',
        'http://localhost:8081/local1/centro',
      ]);
    });

    it('un empleado solo ve los locales asignados', async () => {
      storeRepository.list.mockResolvedValue([row(), row({ store_id: 's2', slug: 'centro' })]);
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      const result = await new ListStoresUseCase(storeRepository as any, tenantRepository as any).execute(tenant, 'u1');

      expect(tenantRepository.allowedStoreIds).toHaveBeenCalledWith('t1', 'u1');
      expect(result.map((s) => s.store_id)).toEqual(['s2']);
    });
  });

  describe('GetStoreUseCase', () => {
    const useCase = () => new GetStoreUseCase(storeRepository as any, tenantRepository as any);

    it('debe devolver el local con su self_order_url', async () => {
      storeRepository.findById.mockResolvedValue(row());

      const store = await useCase().execute(tenant, 's1', 'u1');

      expect(storeRepository.findById).toHaveBeenCalledWith('t1', 's1');
      expect(store.self_order_url).toBe('http://localhost:8081/local1/palermo');
    });

    it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
      storeRepository.findById.mockResolvedValue(null);

      await expectCode(useCase().execute(tenant, 'otro', 'u1'), NotFoundException, 'STORE_NOT_FOUND');
    });

    it('debe ocultar con STORE_NOT_FOUND un local no asignado al empleado', async () => {
      storeRepository.findById.mockResolvedValue(row());
      tenantRepository.allowedStoreIds.mockResolvedValue(['s2']);

      await expectCode(useCase().execute(tenant, 's1', 'u1'), NotFoundException, 'STORE_NOT_FOUND');
    });
  });

  describe('UpdateStoreUseCase', () => {
    const useCase = () => new UpdateStoreUseCase(storeRepository as any);

    it('debe actualizar los campos enviados y devolver el local con self_order_url', async () => {
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      const store = await useCase().execute(tenant, 's1', { name: '  Palermo Centro  ', phone: '+541145550000' });

      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { name: 'Palermo Centro', phone: '+541145550000' });
      expect(store.name).toBe('Palermo Centro');
      expect(store.self_order_url).toBe('http://localhost:8081/local1/palermo');
    });

    it('debe enviar null al repositorio para borrar el whatsapp_number', async () => {
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      const store = await useCase().execute(tenant, 's1', { whatsapp_number: null });

      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { whatsapp_number: null });
      expect(store.whatsapp_number).toBeNull();
    });

    it('debe validar y guardar la zona horaria IANA', async () => {
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      const store = await useCase().execute(tenant, 's1', { timezone: 'America/New_York' });

      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { timezone: 'America/New_York' });
      expect(store.timezone).toBe('America/New_York');
    });

    it('debe devolver la zona por defecto del local al leerlo', async () => {
      storeRepository.findById.mockResolvedValue(row());

      const store = await new GetStoreUseCase(storeRepository as any, tenantRepository as any).execute(tenant, 's1', 'u1');

      expect(store.timezone).toBe('America/Argentina/Buenos_Aires');
    });

    it('debe fallar con 400 INVALID_TIME_ZONE y no tocar la base si la zona es invalida', async () => {
      await expectCode(useCase().execute(tenant, 's1', { timezone: 'Invalid/Zone' }), BadRequestException, 'INVALID_TIME_ZONE');
      expect(storeRepository.update).not.toHaveBeenCalled();
    });

    it('debe fallar con EMPTY_UPDATE si no se envia ningun campo', async () => {
      await expectCode(useCase().execute(tenant, 's1', {}), BadRequestException, 'EMPTY_UPDATE');
      expect(storeRepository.update).not.toHaveBeenCalled();
    });

    it('debe fallar con STORE_NOT_FOUND si el local no es del tenant', async () => {
      storeRepository.update.mockResolvedValue(null);

      await expectCode(useCase().execute(tenant, 'otro', { name: 'X' }), NotFoundException, 'STORE_NOT_FOUND');
    });

    it('expone modos, envio y horarios al leer un local', async () => {
      storeRepository.findById.mockResolvedValue(row({
        dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true, shipping_amount: '500.00',
        opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
      }));

      const store = await new GetStoreUseCase(storeRepository as any, tenantRepository as any).execute(tenant, 's1', 'u1');

      expect(store).toMatchObject({
        dine_in_enabled: true, pickup_enabled: true, delivery_enabled: true, shipping_amount: '500.00',
        opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
      });
    });

    it('actualiza modos, envio y horarios juntos y respeta los campos omitidos', async () => {
      storeRepository.findById.mockResolvedValue(row());
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      const store = await useCase().execute(tenant, 's1', {
        pickup_enabled: true, delivery_enabled: true, shipping_amount: null,
        opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
      });

      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', {
        pickup_enabled: true, delivery_enabled: true, shipping_amount: null,
        opening_hours: [{ days: 31, start: '08:00', end: '20:00' }],
      });
      expect(store).toMatchObject({ pickup_enabled: true, delivery_enabled: true, shipping_amount: null });
    });

    it('acepta opening_hours [] como siempre abierto y shipping_amount null para borrarlo', async () => {
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      await expect(useCase().execute(tenant, 's1', { opening_hours: [], shipping_amount: null })).resolves.toBeDefined();
      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { opening_hours: [], shipping_amount: null });
    });

    it('rechaza franjas invalidas o solapadas con los validadores existentes', async () => {
      await expectCode(
        useCase().execute(tenant, 's1', { opening_hours: [{ days: 1, start: '12:00', end: '08:00' }] }),
        UnprocessableEntityException, 'INVALID_SLOT',
      );
      await expectCode(
        useCase().execute(tenant, 's1', {
          opening_hours: [{ days: 1, start: '08:00', end: '12:00' }, { days: 1, start: '11:00', end: '14:00' }],
        }),
        UnprocessableEntityException, 'SLOT_OVERLAP',
      );
      expect(storeRepository.update).not.toHaveBeenCalled();
    });

    it('delega la validacion de modos al repositorio sin preleer el local', async () => {
      storeRepository.update.mockRejectedValue(new ConflictException({
        statusCode: 409, message: 'El local debe ofrecer al menos un modo de entrega', error: 'Conflict',
        code: 'AT_LEAST_ONE_DELIVERY_MODE',
      }));

      await expectCode(
        useCase().execute(tenant, 's1', { dine_in_enabled: false }),
        ConflictException, 'AT_LEAST_ONE_DELIVERY_MODE',
      );
      expect(storeRepository.findById).not.toHaveBeenCalled();
      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { dine_in_enabled: false });
    });

    it('permite apagar En el local si se habilita Retiro o Envio', async () => {
      storeRepository.update.mockImplementation(async (_t, _id, patch) => row(patch));

      const store = await useCase().execute(tenant, 's1', { dine_in_enabled: false, pickup_enabled: true });

      expect(storeRepository.findById).not.toHaveBeenCalled();
      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's1', { dine_in_enabled: false, pickup_enabled: true });
      expect(store).toMatchObject({ dine_in_enabled: false, pickup_enabled: true });
    });

    it('si el local no existe al actualizar responde STORE_NOT_FOUND', async () => {
      storeRepository.update.mockResolvedValue(null);

      await expectCode(useCase().execute(tenant, 's9', { delivery_enabled: true }), NotFoundException, 'STORE_NOT_FOUND');
      expect(storeRepository.findById).not.toHaveBeenCalled();
      expect(storeRepository.update).toHaveBeenCalledWith('t1', 's9', { delivery_enabled: true });
    });
  });
});
