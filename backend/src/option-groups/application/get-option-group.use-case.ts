import { Inject, Injectable } from '@nestjs/common';
import { optionGroupNotFound } from '../domain/option-group.errors';
import {
  OPTION_GROUP_REPOSITORY,
  type IOptionGroupRepository,
} from '../domain/option-group.repository';

@Injectable()
export class GetOptionGroupUseCase {
  constructor(
    @Inject(OPTION_GROUP_REPOSITORY)
    private readonly optionGroupRepository: IOptionGroupRepository,
  ) {}

  async execute(tenantId: string, groupId: string) {
    const group = await this.optionGroupRepository.findOne(tenantId, groupId);
    if (!group) {
      throw optionGroupNotFound();
    }
    return group;
  }
}
