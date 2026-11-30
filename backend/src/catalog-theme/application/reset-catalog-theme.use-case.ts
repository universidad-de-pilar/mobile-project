import { Inject, Injectable } from '@nestjs/common';
import { CATALOG_THEME_REPOSITORY } from '../domain/catalog-theme.repository';
import type { ICatalogThemeRepository } from '../domain/catalog-theme.repository';
import { AdminThemeResponse, toAdminThemeResponse } from '../domain/theme';
import { THEME_IMAGE_STORAGE } from './ports/theme-image-storage';
import type { IThemeImageStorage } from './ports/theme-image-storage';
import {
  removeUnreferencedThemeFiles,
  keptThemeImagePaths,
  storedThemeImagePaths,
} from './theme-files';

@Injectable()
export class ResetCatalogThemeUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
    @Inject(THEME_IMAGE_STORAGE)
    private readonly imageStorage: IThemeImageStorage,
  ) {}

  async execute(tenantId: string): Promise<AdminThemeResponse> {
    const current = await this.themeRepository.find(tenantId);
    // Ambas versiones en NULL vuelven al tema por defecto y dejan libres todas las imágenes del tema.
    const saved = await this.themeRepository.save(tenantId, null, null);

    await removeUnreferencedThemeFiles(
      this.imageStorage,
      storedThemeImagePaths(current),
      keptThemeImagePaths(saved.draft, saved.published),
    );

    return toAdminThemeResponse(saved.draft, saved.published);
  }
}
