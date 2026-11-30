import { Inject, Injectable } from '@nestjs/common';
import { CATALOG_THEME_REPOSITORY } from '../domain/catalog-theme.repository';
import type { ICatalogThemeRepository } from '../domain/catalog-theme.repository';
import {
  AdminThemeResponse,
  normalizeTheme,
  ThemeImagePlace,
  toAdminThemeResponse,
} from '../domain/theme';
import { THEME_IMAGE_STORAGE } from './ports/theme-image-storage';
import type { IThemeImageStorage } from './ports/theme-image-storage';
import {
  removeUnreferencedThemeFiles,
  keptThemeImagePaths,
  storedThemeImagePaths,
} from './theme-files';

@Injectable()
export class RemoveDraftImageUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
    @Inject(THEME_IMAGE_STORAGE)
    private readonly imageStorage: IThemeImageStorage,
  ) {}

  async execute(
    tenantId: string,
    place: ThemeImagePlace,
  ): Promise<AdminThemeResponse> {
    const current = await this.themeRepository.find(tenantId);
    if (!current) {
      // Sin fila el borrador ya es el default: no hay nada que quitar.
      return toAdminThemeResponse(null, null);
    }

    // draft NULL es siempre el default: quitar una imagen de un borrador default no hace nada.
    const currentDraft = normalizeTheme(current.draft);
    const draft = {
      ...currentDraft,
      images: { ...currentDraft.images, [place]: null },
    };
    const saved = await this.themeRepository.save(
      tenantId,
      draft,
      current.published,
    );

    await removeUnreferencedThemeFiles(
      this.imageStorage,
      storedThemeImagePaths(current),
      keptThemeImagePaths(draft, saved.published),
    );

    return toAdminThemeResponse(saved.draft, saved.published);
  }
}
