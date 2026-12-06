import { NotFoundException } from '@nestjs/common';
import { GetPublicCatalogUseCase } from 'src/products/application/get-public-catalog.use-case';

const line = (extra: object = {}) => ({
  category_id: 'c1', category_name: 'Bebidas', product_id: 'p1', name: 'Agua', description: null,
  price: '1500.00', image_path: null, ...extra,
});

const tag = (code: string, extra: object = {}) => ({
  code, label_es: code, icon: null, color: 'accent', sort_order: 1, is_active: true, ...extra,
});

const TAGS = [
  tag('sin_tacc', { label_es: 'Sin TACC', sort_order: 1, color: 'accent' }),
  tag('vegano', { label_es: 'Vegano', icon: 'leaf', sort_order: 2, color: 'success' }),
  tag('vegetariano', { label_es: 'Vegetariano', icon: 'nutrition', sort_order: 3, color: 'success' }),
  tag('picante', { label_es: 'Picante', icon: 'flame', sort_order: 4, color: 'danger' }),
  tag('retirada', { label_es: 'Retirada', icon: 'sparkles', sort_order: 5, is_active: false }),
];

const publishedTheme = {
  palette: 'ocean', font: 'sans', categoryStyle: 'list', cardVariant: 'compact', backgroundType: 'image',
  buttonShape: 'pill', cornerStyle: 'marked', headerAlign: 'center', logoSize: 'large', title: 'Pedí en el mostrador',
  images: { logo: 't1/themes/logo.webp', banner: 't1/themes/banner.webp', background: 't1/themes/bg.webp' },
};

describe('GetPublicCatalogUseCase', () => {
  const productRepository = { findCatalog: jest.fn(), listTags: jest.fn(), findTagsByProductIds: jest.fn() };
  const tenantRepository = { findActiveStoreBySlug: jest.fn() };
  const themeRepository = { find: jest.fn() };
  const tenant = { tenant_id: 't1', name: 'UNPILAR', slug: 'unpilar' };
  const store = { store_id: 's1', name: 'Palermo', slug: 'palermo' };
  const useCase = new GetPublicCatalogUseCase(productRepository as any, tenantRepository as any, themeRepository as any);

  beforeEach(() => {
    jest.clearAllMocks();
    tenantRepository.findActiveStoreBySlug.mockResolvedValue(store);
    productRepository.findCatalog.mockResolvedValue([]);
    productRepository.listTags.mockResolvedValue(TAGS);
    productRepository.findTagsByProductIds.mockResolvedValue([]);
    themeRepository.find.mockResolvedValue(null);
  });

  it('debe lanzar 404 STORE_NOT_FOUND si el local no existe, esta inactivo o es de otro tenant', async () => {
    tenantRepository.findActiveStoreBySlug.mockResolvedValue(null);

    const error: any = await useCase.execute(tenant, 'nope').catch((e) => e);

    expect(error).toBeInstanceOf(NotFoundException);
    expect(error.getResponse()).toMatchObject({ code: 'STORE_NOT_FOUND' });
    expect(productRepository.findCatalog).not.toHaveBeenCalled();
    expect(productRepository.listTags).not.toHaveBeenCalled();
    expect(themeRepository.find).not.toHaveBeenCalled();
  });

  it('debe buscar el local, el catalogo y las etiquetas acotados al tenant', async () => {
    await useCase.execute(tenant, 'palermo');

    expect(tenantRepository.findActiveStoreBySlug).toHaveBeenCalledWith('t1', 'palermo');
    expect(productRepository.findCatalog).toHaveBeenCalledWith('t1', 's1');
    expect(productRepository.listTags).toHaveBeenCalled();
    expect(themeRepository.find).toHaveBeenCalledWith('t1');
  });

  it('debe devolver categories [] y tags {} con catalogo vacio y theme null sin tema publicado', async () => {
    expect(await useCase.execute(tenant, 'palermo')).toEqual({
      tenant: { name: 'UNPILAR', slug: 'unpilar' }, store, categories: [], tags: {}, theme: null,
    });
    expect(productRepository.findTagsByProductIds).not.toHaveBeenCalled();
  });

  it('debe devolver theme null cuando hay borrador pero nada publicado', async () => {
    themeRepository.find.mockResolvedValue({ tenant_id: 't1', draft: publishedTheme, published: null, updated_at: new Date() });

    expect((await useCase.execute(tenant, 'palermo')).theme).toBeNull();
  });

  it('debe exponer el tema publicado con las imagenes como URL /media', async () => {
    themeRepository.find.mockResolvedValue({ tenant_id: 't1', draft: publishedTheme, published: publishedTheme, updated_at: new Date() });

    expect((await useCase.execute(tenant, 'palermo')).theme).toEqual({
      palette: 'ocean', font: 'sans', categoryStyle: 'list', cardVariant: 'compact', backgroundType: 'image',
      buttonShape: 'pill', cornerStyle: 'marked', headerAlign: 'center', logoSize: 'large', title: 'Pedí en el mostrador',
      images: {
        logo: '/media/t1/themes/logo.webp', banner: '/media/t1/themes/banner.webp', background: '/media/t1/themes/bg.webp',
      },
    });
  });

  it('debe agrupar por categoria conservando el orden recibido', async () => {
    productRepository.findCatalog.mockResolvedValue([
      line({ product_id: 'p1', name: 'Agua' }),
      line({ product_id: 'p2', name: 'Soda' }),
      line({ category_id: 'c2', category_name: 'Postres', product_id: 'p3', name: 'Flan' }),
    ]);

    const result = await useCase.execute(tenant, 'palermo');

    expect(result.categories.map((c) => c.category_id)).toEqual(['c1', 'c2']);
    expect(result.categories[0].products.map((p) => p.product_id)).toEqual(['p1', 'p2']);
    expect(result.categories[1].products.map((p) => p.product_id)).toEqual(['p3']);
    expect(productRepository.findTagsByProductIds).toHaveBeenCalledWith('t1', ['p1', 'p2', 'p3']);
  });

  it('debe exponer solo la forma publica del producto con image_url y tags', async () => {
    productRepository.findCatalog.mockResolvedValue([
      line({ description: 'Sin gas', image_path: 'c1/products/a.webp' }),
      line({ product_id: 'p2', name: 'Soda' }),
    ]);

    const [{ products }] = (await useCase.execute(tenant, 'palermo')).categories;

    expect(products[0]).toEqual({
      product_id: 'p1', name: 'Agua', description: 'Sin gas', price: '1500.00', image_url: '/media/c1/products/a.webp', tags: [],
    });
    expect(products[1]).toEqual({
      product_id: 'p2', name: 'Soda', description: null, price: '1500.00', image_url: null, tags: [],
    });
  });

  it('debe ordenar las etiquetas por sort_order y armar el mapa solo con los codigos usados', async () => {
    productRepository.findCatalog.mockResolvedValue([line(), line({ product_id: 'p2', name: 'Soda' })]);
    // Llegan sin orden a proposito; el caso de uso aplica tags.sort_order.
    productRepository.findTagsByProductIds.mockResolvedValue([
      { product_id: 'p1', tag_code: 'vegano' },
      { product_id: 'p1', tag_code: 'sin_tacc' },
    ]);

    const result = await useCase.execute(tenant, 'palermo');

    expect(result.categories[0].products[0].tags).toEqual(['sin_tacc', 'vegano']);
    expect(result.categories[0].products[1].tags).toEqual([]);
    expect(result.tags).toEqual({
      sin_tacc: { label: 'Sin TACC', icon: null, color: 'accent' },
      vegano: { label: 'Vegano', icon: 'leaf', color: 'success' },
    });
    expect(Object.keys(result.tags)).toEqual(['sin_tacc', 'vegano']);
  });

  it('debe incluir en el mapa una etiqueta inactiva que el producto ya tiene', async () => {
    productRepository.findCatalog.mockResolvedValue([line()]);
    productRepository.findTagsByProductIds.mockResolvedValue([{ product_id: 'p1', tag_code: 'retirada' }]);

    const result = await useCase.execute(tenant, 'palermo');

    expect(result.categories[0].products[0].tags).toEqual(['retirada']);
    expect(result.tags).toEqual({ retirada: { label: 'Retirada', icon: 'sparkles', color: 'accent' } });
  });
});
