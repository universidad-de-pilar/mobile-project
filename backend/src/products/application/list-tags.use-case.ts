import { Inject, Injectable } from '@nestjs/common';
import {
  PRODUCT_REPOSITORY,
  type IProductRepository,
} from '../domain/product.repository';

export interface TagResponse {
  code: string;
  label: string;
  icon: string | null;
  color: string;
  sort_order: number;
  is_active: boolean;
}

@Injectable()
export class ListTagsUseCase {
  constructor(
    @Inject(PRODUCT_REPOSITORY)
    private readonly productRepository: IProductRepository,
  ) {}

  // Incluye las inactivas: el editor las necesita para mostrar las ya asignadas a un producto.
  async execute(): Promise<TagResponse[]> {
    const tags = await this.productRepository.listTags();
    return tags.map(
      ({ code, label_es, icon, color, sort_order, is_active }) => ({
        code,
        label: label_es,
        icon,
        color,
        sort_order,
        is_active,
      }),
    );
  }
}
