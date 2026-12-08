import { Module } from '@nestjs/common';
import { OptionGroupsController } from './api/option-groups.controller';
import { CreateOptionGroupUseCase } from './application/create-option-group.use-case';
import { DeleteOptionGroupUseCase } from './application/delete-option-group.use-case';
import { GetOptionGroupUseCase } from './application/get-option-group.use-case';
import { ListOptionGroupsUseCase } from './application/list-option-groups.use-case';
import { UpdateOptionGroupUseCase } from './application/update-option-group.use-case';
import { OPTION_GROUP_REPOSITORY } from './domain/option-group.repository';
import { PostgreOptionGroupRepository } from './infraestructure/postgre-option-group.repository';

@Module({
  controllers: [OptionGroupsController],
  providers: [
    {
      provide: OPTION_GROUP_REPOSITORY,
      useClass: PostgreOptionGroupRepository,
    },
    ListOptionGroupsUseCase,
    GetOptionGroupUseCase,
    CreateOptionGroupUseCase,
    UpdateOptionGroupUseCase,
    DeleteOptionGroupUseCase,
  ],
})
export class OptionGroupsModule {}
