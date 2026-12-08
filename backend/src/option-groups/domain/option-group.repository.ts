import type {
  OptionGroup,
  OptionGroupKind,
  OptionGroupSelectionType,
} from './option-group.entity';

export const OPTION_GROUP_REPOSITORY = Symbol('OPTION_GROUP_REPOSITORY');

export interface OptionGroupOptionData {
  // F5-N6: en el PATCH identifica la fila a actualizar; en el alta se ignora (siempre crea).
  option_id?: string;
  name: string;
  price_delta: string;
  is_default: boolean;
  max_quantity: number;
  is_active: boolean;
}

// El orden del arreglo options es el sort_order de las opciones.
export interface OptionGroupData {
  name: string;
  kind: OptionGroupKind;
  selection_type: OptionGroupSelectionType;
  min_select: number;
  max_select: number;
  options: OptionGroupOptionData[];
}

// delete confia en ON DELETE RESTRICT y lanza OPTION_GROUP_IN_USE si el grupo esta asignado.
export interface IOptionGroupRepository {
  list(tenantId: string): Promise<OptionGroup[]>;
  findOne(tenantId: string, groupId: string): Promise<OptionGroup | null>;
  create(tenantId: string, data: OptionGroupData): Promise<OptionGroup>;
  // Reemplazo atomico de nombre, reglas y opciones bajo SELECT ... FOR UPDATE del grupo.
  update(
    tenantId: string,
    groupId: string,
    data: OptionGroupData,
  ): Promise<OptionGroup | null>;
  delete(tenantId: string, groupId: string): Promise<boolean>;
}
