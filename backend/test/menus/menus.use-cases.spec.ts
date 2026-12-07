import { ConflictException, NotFoundException } from '@nestjs/common';
import { CreateMenuUseCase } from 'src/menus/application/create-menu.use-case';
import { DeleteMenuUseCase } from 'src/menus/application/delete-menu.use-case';
import { GetMenuUseCase } from 'src/menus/application/get-menu.use-case';
import { ListMenusUseCase } from 'src/menus/application/list-menus.use-case';
import { ReplaceMenuItemsUseCase } from 'src/menus/application/replace-menu-items.use-case';
import { ReplaceMenuStoresUseCase } from 'src/menus/application/replace-menu-stores.use-case';
import { UpdateMenuUseCase } from 'src/menus/application/update-menu.use-case';
import { StoreHasMenuError } from 'src/menus/domain/menu.errors';

const expectCode = async (promise: Promise<unknown>, type: any, code: string) => {
  const error: any = await promise.catch((e) => e);
  expect(error).toBeInstanceOf(type);
  expect(error.getResponse()).toMatchObject({ code });
};

const menu = (extra: object = {}) => ({
  menu_id: 'm1', name: 'Menú Palermo', store_count: 1, item_count: 2,
  created_at: new Date('2026-12-07T12:00:00Z'), updated_at: new Date('2026-12-07T12:00:00Z'), ...extra,
});

const detail = (extra: object = {}) => ({
  ...menu(),
  items: [{ product_id: 'p1', name: 'Agua', sort_order: 0 }],
  stores: [{ store_id: 's1', name: 'Palermo', slug: 'palermo' }],
  ...extra,
});

describe('Menus use cases', () => {
  const menuRepository = {
    list: jest.fn(), findOne: jest.fn(), create: jest.fn(), rename: jest.fn(), delete: jest.fn(),
    listItems: jest.fn(), listStores: jest.fn(), findOwnedProductIds: jest.fn(), findOwnedStoreIds: jest.fn(),
    replaceItems: jest.fn(), replaceStores: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    menuRepository.findOne.mockResolvedValue(menu());
    menuRepository.listItems.mockResolvedValue([{ product_id: 'p1', name: 'Agua', sort_order: 0 }]);
    menuRepository.listStores.mockResolvedValue([{ store_id: 's1', name: 'Palermo', slug: 'palermo' }]);
    menuRepository.findOwnedProductIds.mockResolvedValue([]);
    menuRepository.findOwnedStoreIds.mockResolvedValue([]);
    menuRepository.replaceItems.mockResolvedValue(true);
    menuRepository.replaceStores.mockResolvedValue({ status: 'ok' });
  });

  describe('ListMenusUseCase / CreateMenuUseCase / UpdateMenuUseCase / DeleteMenuUseCase', () => {
    it('debe listar acotado al tenant', async () => {
      menuRepository.list.mockResolvedValue([menu()]);

      await expect(new ListMenusUseCase(menuRepository as any).execute('t1')).resolves.toEqual([menu()]);
      expect(menuRepository.list).toHaveBeenCalledWith('t1');
    });

    it('debe crear con el nombre recortado y los conteos en 0', async () => {
      menuRepository.create.mockResolvedValue(menu({ name: 'Menú Palermo', store_count: 0, item_count: 0 }));

      const result = await new CreateMenuUseCase(menuRepository as any).execute('t1', '  Menú Palermo  ');

      expect(menuRepository.create).toHaveBeenCalledWith('t1', 'Menú Palermo');
      expect(result).toMatchObject({ store_count: 0, item_count: 0 });
    });

    it('debe renombrar y fallar con 404 MENU_NOT_FOUND si no es del tenant', async () => {
      menuRepository.rename.mockResolvedValueOnce(menu({ name: 'Noche' })).mockResolvedValueOnce(null);
      const useCase = new UpdateMenuUseCase(menuRepository as any);

      expect((await useCase.execute('t1', 'm1', ' Noche ')).name).toBe('Noche');
      expect(menuRepository.rename).toHaveBeenCalledWith('t1', 'm1', 'Noche');
      await expectCode(useCase.execute('t1', 'm9', 'x'), NotFoundException, 'MENU_NOT_FOUND');
    });

    it('debe borrar y fallar con 404 si no es del tenant', async () => {
      menuRepository.delete.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
      const useCase = new DeleteMenuUseCase(menuRepository as any);

      await expect(useCase.execute('t1', 'm1')).resolves.toBeUndefined();
      expect(menuRepository.delete).toHaveBeenCalledWith('t1', 'm1');
      await expectCode(useCase.execute('t1', 'm9'), NotFoundException, 'MENU_NOT_FOUND');
    });
  });

  describe('GetMenuUseCase', () => {
    const useCase = () => new GetMenuUseCase(menuRepository as any);

    it('debe devolver el detalle con items y locales', async () => {
      const result = await useCase().execute('t1', 'm1');

      expect(result).toEqual(detail());
      expect(menuRepository.listItems).toHaveBeenCalledWith('t1', 'm1');
      expect(menuRepository.listStores).toHaveBeenCalledWith('t1', 'm1');
    });

    it('debe fallar con 404 MENU_NOT_FOUND sin leer items ni locales', async () => {
      menuRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'm9'), NotFoundException, 'MENU_NOT_FOUND');
      expect(menuRepository.listItems).not.toHaveBeenCalled();
      expect(menuRepository.listStores).not.toHaveBeenCalled();
    });
  });

  describe('ReplaceMenuItemsUseCase', () => {
    const useCase = () => new ReplaceMenuItemsUseCase(menuRepository as any, new GetMenuUseCase(menuRepository as any));

    it('debe fallar con 404 MENU_NOT_FOUND si el menu no es del tenant', async () => {
      menuRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'm9', ['p1']), NotFoundException, 'MENU_NOT_FOUND');
      expect(menuRepository.replaceItems).not.toHaveBeenCalled();
    });

    it('debe fallar con 404 PRODUCT_NOT_FOUND si algun producto no es del tenant', async () => {
      menuRepository.findOwnedProductIds.mockResolvedValue(['p1']);

      await expectCode(useCase().execute('t1', 'm1', ['p1', 'pX']), NotFoundException, 'PRODUCT_NOT_FOUND');
      expect(menuRepository.findOwnedProductIds).toHaveBeenCalledWith('t1', ['p1', 'pX']);
      expect(menuRepository.replaceItems).not.toHaveBeenCalled();
    });

    it('debe reemplazar conservando el orden del arreglo y devolver el detalle', async () => {
      menuRepository.findOwnedProductIds.mockResolvedValue(['p2', 'p1']);

      const result = await useCase().execute('t1', 'm1', ['p2', 'p1']);

      expect(menuRepository.replaceItems).toHaveBeenCalledWith('t1', 'm1', ['p2', 'p1']);
      expect(result).toEqual(detail());
    });

    it('debe colapsar ids repetidos sin romper la PK (menu_id, product_id)', async () => {
      menuRepository.findOwnedProductIds.mockResolvedValue(['p1']);

      await useCase().execute('t1', 'm1', ['p1', 'p1']);

      expect(menuRepository.findOwnedProductIds).toHaveBeenCalledWith('t1', ['p1']);
      expect(menuRepository.replaceItems).toHaveBeenCalledWith('t1', 'm1', ['p1']);
    });

    it('debe aceptar la lista vacia para vaciar el menu', async () => {
      await useCase().execute('t1', 'm1', []);

      expect(menuRepository.findOwnedProductIds).toHaveBeenCalledWith('t1', []);
      expect(menuRepository.replaceItems).toHaveBeenCalledWith('t1', 'm1', []);
    });

    it('debe fallar con 404 si el menu desaparece entre la validacion y el reemplazo', async () => {
      menuRepository.replaceItems.mockResolvedValue(false);

      await expectCode(useCase().execute('t1', 'm1', []), NotFoundException, 'MENU_NOT_FOUND');
    });
  });

  describe('ReplaceMenuStoresUseCase', () => {
    const useCase = () => new ReplaceMenuStoresUseCase(menuRepository as any, new GetMenuUseCase(menuRepository as any));

    it('debe fallar con 404 MENU_NOT_FOUND si el menu no es del tenant', async () => {
      menuRepository.findOne.mockResolvedValue(null);

      await expectCode(useCase().execute('t1', 'm9', ['s1']), NotFoundException, 'MENU_NOT_FOUND');
      expect(menuRepository.replaceStores).not.toHaveBeenCalled();
    });

    it('debe fallar con 404 STORE_NOT_FOUND si algun local no es del tenant', async () => {
      menuRepository.findOwnedStoreIds.mockResolvedValue([]);

      await expectCode(useCase().execute('t1', 'm1', ['sX']), NotFoundException, 'STORE_NOT_FOUND');
      expect(menuRepository.replaceStores).not.toHaveBeenCalled();
    });

    it('debe reemplazar los locales y devolver el detalle', async () => {
      menuRepository.findOwnedStoreIds.mockResolvedValue(['s1', 's2']);

      const result = await useCase().execute('t1', 'm1', ['s1', 's2']);

      expect(menuRepository.replaceStores).toHaveBeenCalledWith('t1', 'm1', ['s1', 's2']);
      expect(result).toEqual(detail());
    });

    it('debe aceptar la lista vacia para desasignar todos los locales', async () => {
      await useCase().execute('t1', 'm1', []);

      expect(menuRepository.replaceStores).toHaveBeenCalledWith('t1', 'm1', []);
    });

    it('debe traducir la carrera de uq_menu_stores_store a 409 STORE_HAS_MENU', async () => {
      menuRepository.findOwnedStoreIds.mockResolvedValue(['s1']);
      menuRepository.replaceStores.mockRejectedValue(new StoreHasMenuError());

      await expectCode(useCase().execute('t1', 'm1', ['s1']), ConflictException, 'STORE_HAS_MENU');
    });

    it('debe fallar con 404 si el menu desaparece durante el reemplazo', async () => {
      menuRepository.replaceStores.mockResolvedValue({ status: 'menu_not_found' });

      await expectCode(useCase().execute('t1', 'm1', []), NotFoundException, 'MENU_NOT_FOUND');
    });
  });
});
