import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { cloudinaryEnabled } from 'src/media/cloudinary-media';
import { CatalogThemeController } from './api/catalog-theme.controller';
import { DiscardCatalogThemeUseCase } from './application/discard-catalog-theme.use-case';
import { GetCatalogThemeUseCase } from './application/get-catalog-theme.use-case';
import { THEME_IMAGE_STORAGE } from './application/ports/theme-image-storage';
import { PublishCatalogThemeUseCase } from './application/publish-catalog-theme.use-case';
import { RemoveDraftImageUseCase } from './application/remove-draft-image.use-case';
import { ResetCatalogThemeUseCase } from './application/reset-catalog-theme.use-case';
import { SetDraftImageUseCase } from './application/set-draft-image.use-case';
import { UpdateDraftThemeUseCase } from './application/update-draft-theme.use-case';
import { CATALOG_THEME_REPOSITORY } from './domain/catalog-theme.repository';
import { CatalogThemeOrmEntity } from './infraestructure/catalog-theme.orm-entity';
import { CloudinaryThemeImageStorage } from './infraestructure/cloudinary-theme-image-storage';
import { LocalThemeImageStorage } from './infraestructure/local-theme-image-storage';
import { PostgreCatalogThemeRepository } from './infraestructure/postgre-catalog-theme.repository';

@Module({
  imports: [TypeOrmModule.forFeature([CatalogThemeOrmEntity])],
  controllers: [CatalogThemeController],
  providers: [
    {
      provide: CATALOG_THEME_REPOSITORY,
      useClass: PostgreCatalogThemeRepository,
    },
    {
      provide: THEME_IMAGE_STORAGE,
      useFactory: () =>
        cloudinaryEnabled()
          ? new CloudinaryThemeImageStorage()
          : new LocalThemeImageStorage(),
    },
    GetCatalogThemeUseCase,
    UpdateDraftThemeUseCase,
    SetDraftImageUseCase,
    RemoveDraftImageUseCase,
    PublishCatalogThemeUseCase,
    DiscardCatalogThemeUseCase,
    ResetCatalogThemeUseCase,
  ],
  exports: [CATALOG_THEME_REPOSITORY],
})
export class CatalogThemeModule {}
