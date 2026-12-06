import {
  tagDuplicated,
  tagInactive,
  tagNotFound,
  tooManyTags,
} from './product.errors';

// Listas cerradas duplicadas a proposito del lado del cliente (mobile/src/lib/product-tags.ts):
// el cliente no depende del servidor para pintar un glifo. Mantenerlas sincronizadas (test espejo).
export const TAG_ICONS = [
  'leaf',
  'nutrition',
  'flame',
  'sparkles',
  'trending_up',
] as const;
export const TAG_COLORS = ['accent', 'success', 'danger'] as const;

export type TagColor = (typeof TAG_COLORS)[number];

export const MAX_TAGS_PER_PRODUCT = 5;

export interface Tag {
  code: string;
  label_es: string;
  icon: string | null;
  color: TagColor;
  sort_order: number;
  is_active: boolean;
}

// Normaliza (recorta y descarta vacios) y valida el conjunto de codigos de un producto.
// `current` son los ya asignados al producto (vacio en el alta): una etiqueta inactiva solo se
// acepta si ya estaba asignada, para poder conservarla al editar sin volver a ofrecerla.
export const validateTagCodes = (
  codes: string[],
  tags: Tag[],
  current: string[] = [],
): string[] => {
  const byCode = new Map(tags.map((tag) => [tag.code, tag]));
  const valid: string[] = [];

  for (const raw of codes) {
    const code = raw.trim();
    if (!code) {
      continue;
    }
    const tag = byCode.get(code);
    if (!tag) {
      throw tagNotFound(code);
    }
    if (!tag.is_active && !current.includes(code)) {
      throw tagInactive(code);
    }
    if (valid.includes(code)) {
      throw tagDuplicated(code);
    }
    valid.push(code);
  }

  if (valid.length > MAX_TAGS_PER_PRODUCT) {
    throw tooManyTags(valid.length, MAX_TAGS_PER_PRODUCT);
  }

  return valid;
};
