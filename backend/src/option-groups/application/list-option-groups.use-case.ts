import { Inject, Injectable } from '@nestjs/common';
import {
  OPTION_GROUP_REPOSITORY,
  type IOptionGroupRepository,
} from '../domain/option-group.repository';

@Injectable()
export class ListOptionGroupsUseCase {
  constructor(
    @Inject(OPTION_GROUP_REPOSITORY)
    private readonly optionGroupRepository: IOptionGroupRepository,
  ) {}

  execute(tenantId: string) {
    return this.optionGroupRepository.list(tenantId);
  }
}
