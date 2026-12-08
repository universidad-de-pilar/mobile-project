import { PRICE_RE } from 'src/shared/domain/pricing';
import {
  MAX_OPTION_QUANTITY,
  MAX_OPTIONS_PER_GROUP,
  OPTION_GROUP_KINDS,
  OPTION_GROUP_SELECTION_TYPES,
  type OptionGroupKind,
  type OptionGroupSelectionType,
} from '../domain/option-group.entity';
import {
  invalidOptionGroup,
  invalidOptionGroupShape,
} from '../domain/option-group.errors';

export interface OptionInput {
  // F5-N6: identifica la opcion existente en el PATCH; ausente crea una nueva.
  option_id?: string;
  name: string;
  price_delta?: string;
  is_default?: boolean;
  max_quantity?: number;
  is_active?: boolean;
}

// `is_active` es opcional: sin envio, la opcion vuelve activa al guardar el grupo.
export interface OptionGroupInput {
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
  options?: OptionInput[];
}

export interface NormalizedOption {
  option_id?: string;
  name: string;
  price_delta: string;
  is_default: boolean;
  max_quantity: number;
  is_active: boolean;
}

export interface NormalizedOptionGroup {
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
  options: NormalizedOption[];
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const trimmedName = (name: unknown, label: string): string => {
  const value = typeof name === 'string' ? name.trim() : '';
  if (value.length < 1 || value.length > 80) {
    throw invalidOptionGroupShape(
      `${label} must have between 1 and 80 characters`,
    );
  }
  return value;
};

const normalizeOption = (option: OptionInput): NormalizedOption => {
  const priceDelta = option.price_delta ?? '0.00';
  if (!PRICE_RE.test(priceDelta)) {
    throw invalidOptionGroupShape(`Invalid price_delta: ${priceDelta}`);
  }
  const maxQuantity = option.max_quantity ?? 1;
  if (
    !Number.isInteger(maxQuantity) ||
    maxQuantity < 1 ||
    maxQuantity > MAX_OPTION_QUANTITY
  ) {
    throw invalidOptionGroupShape(
      `max_quantity must be between 1 and ${MAX_OPTION_QUANTITY}`,
    );
  }
  if (option.option_id !== undefined && !UUID_RE.test(option.option_id)) {
    throw invalidOptionGroupShape(`Invalid option_id: ${option.option_id}`);
  }
  return {
    ...(option.option_id === undefined ? {} : { option_id: option.option_id }),
    name: trimmedName(option.name, 'option name'),
    price_delta: priceDelta,
    is_default: option.is_default ?? false,
    max_quantity: maxQuantity,
    is_active: option.is_active ?? true,
  };
};

// Forma y topes: 400 sin code. Reglas semanticas: 422 INVALID_OPTION_GROUP.
export const normalizeOptionGroupInput = (
  data: OptionGroupInput,
): NormalizedOptionGroup => {
  const name = trimmedName(data.name, 'name');
  if (!OPTION_GROUP_KINDS.includes(data.kind)) {
    throw invalidOptionGroupShape('kind must be variant or modifier');
  }
  if (!OPTION_GROUP_SELECTION_TYPES.includes(data.selection_type)) {
    throw invalidOptionGroupShape('selection_type must be single or multiple');
  }
  if (!Number.isInteger(data.min_select) || data.min_select < 0) {
    throw invalidOptionGroupShape(
      'min_select must be an integer greater than or equal to 0',
    );
  }
  if (!Number.isInteger(data.max_select) || data.max_select < 1) {
    throw invalidOptionGroupShape(
      'max_select must be an integer greater than or equal to 1',
    );
  }
  // Defensa ante SMALLINT: nunca mas opciones que el tope del grupo (evita un 500 de base).
  if (data.min_select > MAX_OPTIONS_PER_GROUP) {
    throw invalidOptionGroupShape(
      `min_select must be less than or equal to ${MAX_OPTIONS_PER_GROUP}`,
    );
  }
  if (data.max_select > MAX_OPTIONS_PER_GROUP) {
    throw invalidOptionGroupShape(
      `max_select must be less than or equal to ${MAX_OPTIONS_PER_GROUP}`,
    );
  }
  const options = (data.options ?? []).map(normalizeOption);
  if (options.length > MAX_OPTIONS_PER_GROUP) {
    throw invalidOptionGroupShape(
      `At most ${MAX_OPTIONS_PER_GROUP} options per group`,
    );
  }
  const optionIds = options
    .map((option) => option.option_id)
    .filter((optionId): optionId is string => optionId !== undefined);
  if (new Set(optionIds).size !== optionIds.length) {
    throw invalidOptionGroupShape('An option is repeated');
  }

  // Obligatorio se deriva de min_select; la variante es unica y obligatoria (F5-D-1/D-2).
  if (data.min_select > data.max_select) {
    throw invalidOptionGroup({ rule: 'min_select_gt_max_select' });
  }
  if (data.selection_type === 'single' && data.max_select !== 1) {
    throw invalidOptionGroup({ rule: 'single_max_select' });
  }
  if (
    data.kind === 'variant' &&
    !(
      data.selection_type === 'single' &&
      data.min_select === 1 &&
      data.max_select === 1
    )
  ) {
    throw invalidOptionGroup({ rule: 'variant_rules' });
  }
  if (options.filter((option) => option.is_default).length > 1) {
    throw invalidOptionGroup({ rule: 'multiple_defaults' });
  }

  return {
    name,
    kind: data.kind,
    selection_type: data.selection_type,
    min_select: data.min_select,
    max_select: data.max_select,
    options,
  };
};
