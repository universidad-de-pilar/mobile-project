import { Inject, Injectable } from '@nestjs/common';
import { optionGroupNotFound } from '../domain/option-group.errors';
import {
  OPTION_GROUP_REPOSITORY,
  type IOptionGroupRepository,
} from '../domain/option-group.repository';
import {
  normalizeOptionGroupInput,
  type OptionGroupInput,
} from './option-group-input';

@Injectable()
export class UpdateOptionGroupUseCase {
  constructor(
    @Inject(OPTION_GROUP_REPOSITORY)
    private readonly optionGroupRepository: IOptionGroupRepository,
  ) {}

  async execute(tenantId: string, groupId: string, data: OptionGroupInput) {
    // Reemplazo completo bajo FOR UPDATE del grupo: el ultimo guardado gana.
    const group = await this.optionGroupRepository.update(
      tenantId,
      groupId,
      normalizeOptionGroupInput(data),
    );
    if (!group) {
      throw optionGroupNotFound();
    }
    return group;
  }
}
