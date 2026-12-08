export const OPTION_GROUP_KINDS = ['variant', 'modifier'] as const;
export const OPTION_GROUP_SELECTION_TYPES = ['single', 'multiple'] as const;

export type OptionGroupKind = (typeof OPTION_GROUP_KINDS)[number];
export type OptionGroupSelectionType =
  (typeof OPTION_GROUP_SELECTION_TYPES)[number];

// Topes aprobados en F5: acotan el payload del catalogo y las lineas de un pedido.
export const MAX_OPTIONS_PER_GROUP = 20;
export const MAX_GROUPS_PER_PRODUCT = 10;
export const MAX_OPTION_QUANTITY = 10;

export interface Option {
  option_id: string;
  name: string;
  price_delta: string;
  is_default: boolean;
  max_quantity: number;
  is_active: boolean;
  sort_order: number;
}

// Grupo con sus opciones tal como lo expone el backoffice (GET /option-groups).
export interface OptionGroup {
  group_id: string;
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
  options: Option[];
  created_at: Date;
  updated_at: Date;
}

// Grupo embebido en un producto (GET/POST/PATCH /products): mismos datos sin timestamps.
export interface ProductOptionGroup {
  group_id: string;
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
  options: Option[];
}

export const toProductOptionGroup = (
  group: OptionGroup,
): ProductOptionGroup => ({
  group_id: group.group_id,
  name: group.name,
  kind: group.kind,
  selection_type: group.selection_type,
  min_select: group.min_select,
  max_select: group.max_select,
  options: group.options,
});

// Forma estructural de las lecturas por lote (products y orders), sin acoplarlos entre si.
export interface ProductOptionGroupLink {
  product_id: string;
  group_id: string;
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
}

export interface ProductOptionLink extends Option {
  group_id: string;
}

// Ensambla grupos y opciones por producto conservando el orden que devuelve el repositorio
// (asignacion por sort_order y opciones por sort_order, option_id).
export const groupProductOptionGroups = (
  links: ProductOptionGroupLink[],
  optionLinks: ProductOptionLink[],
): Map<string, ProductOptionGroup[]> => {
  const optionsByGroup = new Map<string, Option[]>();
  for (const { group_id, ...option } of optionLinks) {
    const options = optionsByGroup.get(group_id) ?? [];
    options.push(option);
    optionsByGroup.set(group_id, options);
  }
  const byProduct = new Map<string, ProductOptionGroup[]>();
  for (const { product_id, ...group } of links) {
    const groups = byProduct.get(product_id) ?? [];
    groups.push({
      ...group,
      options: optionsByGroup.get(group.group_id) ?? [],
    });
    byProduct.set(product_id, groups);
  }
  return byProduct;
};
