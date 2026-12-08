import { Inject, Injectable } from '@nestjs/common';
import {
  OPTION_GROUP_REPOSITORY,
  type IOptionGroupRepository,
} from '../domain/option-group.repository';
import {
  normalizeOptionGroupInput,
  type OptionGroupInput,
} from './option-group-input';

@Injectable()
export class CreateOptionGroupUseCase {
  constructor(
    @Inject(OPTION_GROUP_REPOSITORY)
    private readonly optionGroupRepository: IOptionGroupRepository,
  ) {}

  async execute(tenantId: string, data: OptionGroupInput) {
    const normalized = normalizeOptionGroupInput(data);
    // El alta siempre crea opciones nuevas: un option_id enviado por error se ignora (F5-N6).
    return this.optionGroupRepository.create(tenantId, {
      ...normalized,
      options: normalized.options.map((option) => ({
        name: option.name,
        price_delta: option.price_delta,
        is_default: option.is_default,
        max_quantity: option.max_quantity,
        is_active: option.is_active,
      })),
    });
  }
}
