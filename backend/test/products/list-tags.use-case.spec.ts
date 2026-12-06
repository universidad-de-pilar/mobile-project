import { ListTagsUseCase } from 'src/products/application/list-tags.use-case';

const tag = (code: string, extra: object = {}) => ({
  code, label_es: code, icon: null, color: 'accent', sort_order: 1, is_active: true, ...extra,
});

describe('ListTagsUseCase', () => {
  const productRepository = { listTags: jest.fn() };
  const useCase = new ListTagsUseCase(productRepository as any);

  beforeEach(() => {
    jest.clearAllMocks();
    productRepository.listTags.mockResolvedValue([
      tag('sin_tacc', { label_es: 'Sin TACC', icon: null, color: 'accent', sort_order: 1 }),
      tag('vegetariano', { label_es: 'Vegetariano', icon: 'nutrition', color: 'success', sort_order: 2 }),
      tag('retirada', { label_es: 'Retirada', icon: 'sparkles', color: 'danger', sort_order: 3, is_active: false }),
    ]);
  });

  it('debe mapear label_es a label y conservar icon, color, sort_order e is_active', async () => {
    await expect(useCase.execute()).resolves.toEqual([
      { code: 'sin_tacc', label: 'Sin TACC', icon: null, color: 'accent', sort_order: 1, is_active: true },
      { code: 'vegetariano', label: 'Vegetariano', icon: 'nutrition', color: 'success', sort_order: 2, is_active: true },
      { code: 'retirada', label: 'Retirada', icon: 'sparkles', color: 'danger', sort_order: 3, is_active: false },
    ]);
  });

  it('debe incluir las etiquetas inactivas y conservar el orden del repositorio', async () => {
    const result = await useCase.execute();

    expect(result.map((t) => t.code)).toEqual(['sin_tacc', 'vegetariano', 'retirada']);
    expect(result.find((t) => t.code === 'retirada')?.is_active).toBe(false);
  });
});
