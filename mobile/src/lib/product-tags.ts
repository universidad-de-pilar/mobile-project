import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

import type { CatalogColors } from '@/context/CatalogThemeContext';
import type { CatalogCategory, TagMeta } from '@/lib/api';

/**
 * Allowlist de tokens de icono duplicada a propósito con el backend
 * (`backend/src/products/domain/product-tag.ts`, TAG_ICONS). El test espejo
 * `product-tags.test.ts` y `backend/test/products/product-tag.spec.ts` detectan
 * cualquier divergencia; `sin_tacc` no tiene glifo porque usa su PNG.
 */
export type TagIconToken = 'leaf' | 'nutrition' | 'flame' | 'sparkles' | 'trending_up';

export const TAG_ICONS: Record<TagIconToken, ComponentProps<typeof Ionicons>['name']> = {
  leaf: 'leaf-outline',
  nutrition: 'nutrition-outline',
  flame: 'flame-outline',
  sparkles: 'sparkles-outline',
  trending_up: 'trending-up-outline',
};

/** Token de color → par de tokens del tema; los hexadecimales viven solo en la paleta. */
export const TAG_COLORS: Record<TagMeta['color'], { soft: keyof CatalogColors; text: keyof CatalogColors }> = {
  // `cta` es el token de CatalogColors que resuelve a `palette.accentText`
  // (par AA verificado con accentSoft en theme-contrast.test.ts).
  accent: { soft: 'accentSoft', text: 'cta' },
  success: { soft: 'successSoft', text: 'successText' },
  danger: { soft: 'dangerSoft', text: 'dangerText' },
};

/** Etiqueta de código fijo: se pinta con una imagen, nunca con un chip de texto. */
export const SIN_TACC_TAG = 'sin_tacc';

/** La tarjeta muestra como máximo dos etiquetas; la hoja de detalle muestra todas. */
export const cardTagLimit = 2;

export type ResolvedTag = {
  code: string;
  label: string;
  /** Glifo ya resuelto; null en `sin_tacc` y en tokens desconocidos. */
  icon: ComponentProps<typeof Ionicons>['name'] | null;
  color: (typeof TAG_COLORS)[TagMeta['color']];
};

/** Un token fuera del allowlist no rompe el render: el chip queda sin glifo. */
export function tagIcon(token: string | null): ResolvedTag['icon'] {
  // hasOwnProperty: `in` aceptaria propiedades heredadas como `toString` o `constructor`.
  return token && Object.prototype.hasOwnProperty.call(TAG_ICONS, token)
    ? TAG_ICONS[token as TagIconToken]
    : null;
}

/**
 * Códigos → etiquetas resueltas en el orden recibido (el servidor ya ordena por
 * sort_order) y sin los códigos que no tienen metadatos.
 */
export function resolveProductTags(
  codes: readonly string[],
  meta: Record<string, TagMeta>,
): ResolvedTag[] {
  return codes.flatMap((code) => {
    const info = meta[code];
    if (!info) return [];
    return [
      {
        code,
        label: info.label,
        icon: tagIcon(info.icon),
        color: TAG_COLORS[info.color] ?? TAG_COLORS.accent,
      },
    ];
  });
}

/** Recorte de la tarjeta; `sin_tacc` ya viene incluida en el orden del servidor. */
export const cardTags = (tags: readonly ResolvedTag[]): ResolvedTag[] => tags.slice(0, cardTagLimit);

/**
 * `true` si alguna tarjeta del catálogo pinta chips. `sin_tacc` no cuenta: se pinta
 * junto al precio o sobre la imagen y no ocupa la fila de chips. Se evalúa sobre el
 * catálogo completo (todas las categorías) para que la fila reservada no cambie al
 * cambiar de categoría.
 */
export function catalogHasCardChips(
  categories: readonly CatalogCategory[],
  meta: Record<string, TagMeta>,
): boolean {
  return categories.some((category) =>
    category.products.some((product) =>
      cardTags(resolveProductTags(product.tags, meta)).some((tag) => tag.code !== SIN_TACC_TAG),
    ),
  );
}

/**
 * Etiqueta accesible de la tarjeta: el `Pressable` contiene los chips, así que
 * sus etiquetas visibles se anuncian junto al nombre en vez de perderse. Fuera de
 * horario agrega el motivo y el horario.
 */
export function cardAccessibilityLabel(
  name: string,
  tags: readonly ResolvedTag[],
  availability?: string | null,
  priceAnnouncement?: string | null,
): string {
  const parts = [`Ver ${name}`, ...tags.map((tag) => tag.label)];
  if (priceAnnouncement) parts.push(priceAnnouncement);
  if (availability) parts.push(`fuera de horario, ${availability.toLowerCase()}`);
  return parts.join(', ');
}
