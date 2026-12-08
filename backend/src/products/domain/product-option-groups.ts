import { BadRequestException } from '@nestjs/common';
import { MAX_GROUPS_PER_PRODUCT } from 'src/option-groups/domain/option-group.entity';
import {
  optionGroupNotFound,
  variantGroupAlreadyAssigned,
} from 'src/option-groups/domain/option-group.errors';

// Topes y duplicados: 400 sin code, como el resto de las validaciones de forma.
export const assertOptionGroupAssignment = (groupIds: string[]): void => {
  if (groupIds.length > MAX_GROUPS_PER_PRODUCT) {
    throw new BadRequestException({
      statusCode: 400,
      message: `At most ${MAX_GROUPS_PER_PRODUCT} option groups per product`,
      error: 'Bad Request',
    });
  }
  if (new Set(groupIds).size !== groupIds.length) {
    throw new BadRequestException({
      statusCode: 400,
      message: 'An option group is repeated',
      error: 'Bad Request',
    });
  }
};

// Cada grupo debe existir en el tenant (404) y como maximo uno puede ser variante (422, F5-N4).
export const assertOwnedOptionGroups = (
  groupIds: string[],
  owned: { group_id: string; kind: string }[],
): void => {
  if (owned.length !== groupIds.length) {
    throw optionGroupNotFound();
  }
  if (owned.filter((group) => group.kind === 'variant').length > 1) {
    throw variantGroupAlreadyAssigned();
  }
};
