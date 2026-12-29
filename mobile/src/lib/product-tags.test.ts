import type { CatalogCategory, PublicProduct, TagMeta } from '@/lib/api';
import {
  SIN_TACC_TAG,
  TAG_COLORS,
  TAG_ICONS,
  cardAccessibilityLabel,
  cardTagLimit,
  cardTags,
  catalogHasCardChips,
  resolveProductTags,
  tagIcon,
} from '@/lib/product-tags';

// Espejo del allowlist cerrado del backend (`backend/src/products/domain/product-tag.ts`).
// Mismo patrón que theme.test.ts: recorre los mapas para detectar tokens sin definir.
const META: Record<string, TagMeta> = {
  sin_tacc: { label: 'Sin TACC', icon: null, color: 'accent' },
  vegano: { label: 'Vegano', icon: 'leaf', color: 'success' },
  vegetariano: { label: 'Vegetariano', icon: 'nutrition', color: 'success' },
  picante: { label: 'Picante', icon: 'flame', color: 'danger' },
  nuevo: { label: 'Nuevo', icon: 'sparkles', color: 'accent' },
  mas_vendido: { label: 'Más vendido', icon: 'trending_up', color: 'accent' },
};

describe('TAG_ICONS (mirror of the backend allowlist)', () => {
  it('has exactly the five approved icon tokens', () => {
    expect(Object.keys(TAG_ICONS).sort()).toEqual(['flame', 'leaf', 'nutrition', 'sparkles', 'trending_up']);
  });

  it('maps every token to a defined Ionicons glyph', () => {
    for (const token of Object.keys(TAG_ICONS) as (keyof typeof TAG_ICONS)[]) {
      expect(TAG_ICONS[token]).toMatch(/-outline$/);
    }
  });

  it('resolves known tokens and falls back to null for unknown ones', () => {
    expect(tagIcon('leaf')).toBe('leaf-outline');
    expect(tagIcon('not_a_token')).toBeNull();
    expect(tagIcon(null)).toBeNull();
  });

  it('does not resolve inherited object properties as icon tokens', () => {
    expect(tagIcon('toString')).toBeNull();
    expect(tagIcon('constructor')).toBeNull();
  });
});

describe('TAG_COLORS (mirror of the backend allowlist)', () => {
  it('has exactly the three approved color families', () => {
    expect(Object.keys(TAG_COLORS).sort()).toEqual(['accent', 'danger', 'success']);
  });

  it('maps every family to catalog theme tokens', () => {
    expect(TAG_COLORS.accent).toEqual({ soft: 'accentSoft', text: 'cta' });
    expect(TAG_COLORS.success).toEqual({ soft: 'successSoft', text: 'successText' });
    expect(TAG_COLORS.danger).toEqual({ soft: 'dangerSoft', text: 'dangerText' });
  });
});

describe('resolveProductTags', () => {
  it('keeps the server order and resolves label, icon and color', () => {
    expect(resolveProductTags(['sin_tacc', 'picante', 'vegano'], META)).toEqual([
      { code: 'sin_tacc', label: 'Sin TACC', icon: null, color: { soft: 'accentSoft', text: 'cta' } },
      { code: 'picante', label: 'Picante', icon: 'flame-outline', color: { soft: 'dangerSoft', text: 'dangerText' } },
      { code: 'vegano', label: 'Vegano', icon: 'leaf-outline', color: { soft: 'successSoft', text: 'successText' } },
    ]);
  });

  it('ignores codes without metadata', () => {
    expect(resolveProductTags(['nuevo', 'fantasma'], META).map((t) => t.code)).toEqual(['nuevo']);
  });

  it('returns an empty list for an empty product', () => {
    expect(resolveProductTags([], META)).toEqual([]);
  });
});

describe('card tag limit', () => {
  it('caps the card at two tags, sin_tacc included', () => {
    const resolved = resolveProductTags(['sin_tacc', 'vegano', 'picante'], META);
    expect(cardTagLimit).toBe(2);
    expect(cardTags(resolved).map((t) => t.code)).toEqual([SIN_TACC_TAG, 'vegano']);
  });

  it('leaves the detail list untouched', () => {
    const resolved = resolveProductTags(['nuevo', 'picante'], META);
    expect(resolved).toHaveLength(2);
  });
});

describe('catalogHasCardChips', () => {
  const product = (tags: string[], id = 'p'): PublicProduct => ({
    product_id: id,
    name: 'Producto',
    description: null,
    price: '100.00',
    image_url: null,
    tags,
    slots: [],
    prices: [],
    option_groups: [],
    combo: null,
  });
  const category = (products: PublicProduct[], id = 'c'): CatalogCategory => ({
    category_id: id,
    name: 'Categoría',
    products,
    slots: [],
  });

  it('is false when no product in the catalog has tags', () => {
    expect(catalogHasCardChips([category([product([])])], META)).toBe(false);
  });

  it('is false when sin_tacc is the only tag (it renders outside the chip row)', () => {
    expect(catalogHasCardChips([category([product([SIN_TACC_TAG])])], META)).toBe(false);
  });

  it('is true when any product of any category has a chip tag', () => {
    const categories = [
      category([product([SIN_TACC_TAG], 'p1'), product([], 'p2')], 'c1'),
      category([product(['vegano'], 'p3')], 'c2'),
    ];
    expect(catalogHasCardChips(categories, META)).toBe(true);
  });

  it('only looks at the tags the card actually renders', () => {
    // El tope de la tarjeta deja `picante` afuera: sin_tacc + vegano ya ocupan las 2.
    expect(catalogHasCardChips([category([product([SIN_TACC_TAG, 'vegano', 'picante'])])], META)).toBe(true);
    // Código sin metadatos: no produce chip.
    expect(catalogHasCardChips([category([product([SIN_TACC_TAG, 'fantasma'])])], META)).toBe(false);
  });

  it('returns false for an empty catalog', () => {
    expect(catalogHasCardChips([], META)).toBe(false);
  });
});

describe('cardAccessibilityLabel', () => {
  it('announces the visible tag labels after the product name', () => {
    const tags = resolveProductTags(['sin_tacc', 'vegetariano'], META);
    expect(cardAccessibilityLabel('Milanesa', tags)).toBe('Ver Milanesa, Sin TACC, Vegetariano');
  });

  it('keeps the plain name when the card has no tags', () => {
    expect(cardAccessibilityLabel('Agua', [])).toBe('Ver Agua');
  });

  it('announces the reason and schedule when the product is out of schedule', () => {
    expect(cardAccessibilityLabel('Milanesa', [], 'Disponible de 12:00 a 15:00')).toBe(
      'Ver Milanesa, fuera de horario, disponible de 12:00 a 15:00',
    );
  });

  it('announces the previous and current price when there is a discount', () => {
    expect(cardAccessibilityLabel('Milanesa', [], null, 'Antes $1.500, ahora $1.200')).toBe(
      'Ver Milanesa, Antes $1.500, ahora $1.200',
    );
  });
});
