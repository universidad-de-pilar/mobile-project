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
export class PublishCatalogThemeUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
    @Inject(THEME_IMAGE_STORAGE)
    private readonly imageStorage: IThemeImageStorage,
  ) {}

  async execute(tenantId: string): Promise<AdminThemeResponse> {
    const current = await this.themeRepository.find(tenantId);
    // Publicar sin borrador guardado publica el default (draft NULL = default) y alinea ambas versiones.
    const draft = current?.draft ?? null;
    const saved = await this.themeRepository.save(tenantId, draft, draft);

    await removeUnreferencedThemeFiles(
      this.imageStorage,
      storedThemeImagePaths(current),
      keptThemeImagePaths(saved.draft, saved.published),
    );

    return toAdminThemeResponse(saved.draft, saved.published);
  }
}
