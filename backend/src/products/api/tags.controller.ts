import { Controller, Get } from '@nestjs/common';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { ListTagsUseCase } from '../application/list-tags.use-case';

// Controlador propio porque ProductsController ya está montado en /products.
@Controller('tags')
export class TagsController {
  constructor(private readonly listTags: ListTagsUseCase) {}

  @Get()
  @RequirePermissions('products:read')
  list() {
    return this.listTags.execute();
  }
}
