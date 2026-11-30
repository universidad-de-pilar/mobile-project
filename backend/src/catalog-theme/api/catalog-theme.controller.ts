import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UploadedFile,
  UseFilters,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { RequirePermissions } from 'src/roles/api/require-permissions.decorator';
import { CurrentTenant } from 'src/tenants/api/current-tenant.decorator';
import { Tenant } from 'src/tenants/domain/tenant.entity';
import { IMAGE_UPLOAD_OPTIONS } from 'src/products/api/image-upload';
import { MediaTooLargeFilter } from 'src/products/api/media-too-large.filter';
import { DiscardCatalogThemeUseCase } from '../application/discard-catalog-theme.use-case';
import { GetCatalogThemeUseCase } from '../application/get-catalog-theme.use-case';
import { PublishCatalogThemeUseCase } from '../application/publish-catalog-theme.use-case';
import { RemoveDraftImageUseCase } from '../application/remove-draft-image.use-case';
import { ResetCatalogThemeUseCase } from '../application/reset-catalog-theme.use-case';
import { SetDraftImageUseCase } from '../application/set-draft-image.use-case';
import { UpdateDraftThemeUseCase } from '../application/update-draft-theme.use-case';
import { parseThemePlace } from '../domain/theme.errors';
import { UpdateThemeDto } from './dto/theme.dto';

@Controller('catalog-theme')
export class CatalogThemeController {
  constructor(
    private readonly getCatalogTheme: GetCatalogThemeUseCase,
    private readonly updateDraftTheme: UpdateDraftThemeUseCase,
    private readonly setDraftImage: SetDraftImageUseCase,
    private readonly removeDraftImage: RemoveDraftImageUseCase,
    private readonly publishCatalogTheme: PublishCatalogThemeUseCase,
    private readonly discardCatalogTheme: DiscardCatalogThemeUseCase,
    private readonly resetCatalogTheme: ResetCatalogThemeUseCase,
  ) {}

  @Get()
  @RequirePermissions('catalog_theme:update')
  get(@CurrentTenant() tenant: Tenant) {
    return this.getCatalogTheme.execute(tenant.tenant_id);
  }

  @Put('draft')
  @RequirePermissions('catalog_theme:update')
  updateDraft(@CurrentTenant() tenant: Tenant, @Body() dto: UpdateThemeDto) {
    return this.updateDraftTheme.execute(tenant.tenant_id, dto);
  }

  @Put('draft/images/:place')
  @RequirePermissions('catalog_theme:update')
  @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
  @UseFilters(MediaTooLargeFilter)
  setImage(
    @CurrentTenant() tenant: Tenant,
    @Param('place') place: string,
    @UploadedFile() file?: { buffer: Buffer },
  ) {
    if (!file) {
      throw new BadRequestException({
        statusCode: 400,
        message: 'file is required',
        error: 'Bad Request',
      });
    }
    return this.setDraftImage.execute(
      tenant.tenant_id,
      parseThemePlace(place),
      file.buffer,
    );
  }

  @Delete('draft/images/:place')
  @RequirePermissions('catalog_theme:update')
  removeImage(@CurrentTenant() tenant: Tenant, @Param('place') place: string) {
    return this.removeDraftImage.execute(
      tenant.tenant_id,
      parseThemePlace(place),
    );
  }

  @Post('publish')
  @HttpCode(200)
  @RequirePermissions('catalog_theme:update')
  publish(@CurrentTenant() tenant: Tenant) {
    return this.publishCatalogTheme.execute(tenant.tenant_id);
  }

  @Post('discard')
  @HttpCode(200)
  @RequirePermissions('catalog_theme:update')
  discard(@CurrentTenant() tenant: Tenant) {
    return this.discardCatalogTheme.execute(tenant.tenant_id);
  }

  @Post('reset')
  @HttpCode(200)
  @RequirePermissions('catalog_theme:update')
  reset(@CurrentTenant() tenant: Tenant) {
    return this.resetCatalogTheme.execute(tenant.tenant_id);
  }
}
