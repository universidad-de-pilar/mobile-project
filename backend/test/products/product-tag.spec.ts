import { BadRequestException } from '@nestjs/common';
import {
  MAX_TAGS_PER_PRODUCT,
  TAG_COLORS,
  TAG_ICONS,
  validateTagCodes,
  type Tag,
} from 'src/products/domain/product-tag';

const tag = (code: string, extra: Partial<Tag> = {}): Tag => ({
  code,
  label_es: code,
  icon: null,
  color: 'accent',
  sort_order: 1,
  is_active: true,
  ...extra,
});

const TAGS = [
  tag('sin_tacc', { sort_order: 1 }),
  tag('vegano', { sort_order: 2 }),
  tag('vegetariano', { sort_order: 3 }),
  tag('picante', { sort_order: 4 }),
  tag('nuevo', { sort_order: 5 }),
  tag('mas_vendido', { sort_order: 6 }),
  tag('retirada', { sort_order: 7, is_active: false }),
];

const expectCode = (fn: () => unknown, code: string) => {
  let error: unknown;
  try {
    fn();
  } catch (e) {
    error = e;
  }

  expect(error).toBeInstanceOf(BadRequestException);
  const response = (error as BadRequestException).getResponse() as {
    statusCode: number;
    code: string;
    details?: Record<string, unknown>;
  };
  expect(response).toMatchObject({ statusCode: 400, code });
  return response;
};

describe('validateTagCodes', () => {
  it('debe recortar los codigos y descartar los vacios', () => {
    expect(validateTagCodes([' sin_tacc ', '', '   ', 'vegano'], TAGS)).toEqual(
      ['sin_tacc', 'vegano'],
    );
  });

  it('debe rechazar un codigo desconocido con TAG_NOT_FOUND y el codigo en details', () => {
    const response = expectCode(
      () => validateTagCodes(['sin_tacc', 'caro'], TAGS),
      'TAG_NOT_FOUND',
    );

    expect(response).toMatchObject({ details: { code: 'caro' } });
  });

  it('debe rechazar una etiqueta inactiva nueva con TAG_INACTIVE', () => {
    const response = expectCode(
      () => validateTagCodes(['retirada'], TAGS),
      'TAG_INACTIVE',
    );

    expect(response).toMatchObject({ details: { code: 'retirada' } });
  });

  it('debe aceptar una etiqueta inactiva que el producto ya tenia asignada', () => {
    expect(
      validateTagCodes(['retirada', 'vegano'], TAGS, ['retirada']),
    ).toEqual(['retirada', 'vegano']);
  });

  it('debe rechazar un codigo repetido en el mismo envio con TAG_DUPLICATED', () => {
    const response = expectCode(
      () => validateTagCodes(['vegano', ' vegano '], TAGS),
      'TAG_DUPLICATED',
    );

    expect(response).toMatchObject({ details: { code: 'vegano' } });
  });

  it('debe aceptar hasta 5 etiquetas y rechazar la sexta con TOO_MANY_TAGS', () => {
    const five = TAGS.slice(0, 5).map((t) => t.code);
    expect(validateTagCodes(five, TAGS)).toEqual(five);

    const response = expectCode(
      () => validateTagCodes([...five, 'mas_vendido'], TAGS),
      'TOO_MANY_TAGS',
    );
    expect(response).toMatchObject({
      details: { limit: MAX_TAGS_PER_PRODUCT, count: 6 },
    });
  });

  it('debe devolver un arreglo vacio sin codigos', () => {
    expect(validateTagCodes([], TAGS)).toEqual([]);
  });
});

describe('catalogo cerrado de presentacion de etiquetas', () => {
  it('debe mantener el allowlist de iconos y colores sin duplicados', () => {
    expect([...TAG_ICONS]).toEqual([
      'leaf',
      'nutrition',
      'flame',
      'sparkles',
      'trending_up',
    ]);
    expect([...TAG_COLORS]).toEqual(['accent', 'success', 'danger']);
    expect(new Set(TAG_ICONS).size).toBe(TAG_ICONS.length);
    expect(new Set(TAG_COLORS).size).toBe(TAG_COLORS.length);
  });

  it('debe contener los tokens de icono que usa la semilla del script 014', () => {
    // Espejo de mobile/src/lib/product-tags.ts: si se quita un token del allowlist, la semilla queda sin glifo.
    const seededIcons = [
      null,
      'leaf',
      'nutrition',
      'flame',
      'sparkles',
      'trending_up',
    ];

    for (const icon of seededIcons) {
      expect(
        icon === null || (TAG_ICONS as readonly string[]).includes(icon),
      ).toBe(true);
    }
  });
});
