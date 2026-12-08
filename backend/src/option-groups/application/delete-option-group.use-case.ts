import { Inject, Injectable } from '@nestjs/common';
import { optionGroupNotFound } from '../domain/option-group.errors';
import {
  OPTION_GROUP_REPOSITORY,
  type IOptionGroupRepository,
} from '../domain/option-group.repository';

@Injectable()
export class DeleteOptionGroupUseCase {
  constructor(
    @Inject(OPTION_GROUP_REPOSITORY)
    private readonly optionGroupRepository: IOptionGroupRepository,
  ) {}

  async execute(tenantId: string, groupId: string) {
    // Un grupo asignado a productos no se borra (ON DELETE RESTRICT -> 409 OPTION_GROUP_IN_USE).
    if (!(await this.optionGroupRepository.delete(tenantId, groupId))) {
      throw optionGroupNotFound();
    }
  }
}
