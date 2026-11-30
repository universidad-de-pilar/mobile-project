import { Inject, Injectable } from '@nestjs/common';
import { detectImageType } from 'src/products/domain/product-image';
import { unsupportedMediaType } from 'src/products/domain/product.errors';
import { CATALOG_THEME_REPOSITORY } from '../domain/catalog-theme.repository';
import type {
  CatalogThemeRecord,
  ICatalogThemeRepository,
} from '../domain/catalog-theme.repository';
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
export class SetDraftImageUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
    @Inject(THEME_IMAGE_STORAGE)
    private readonly imageStorage: IThemeImageStorage,
  ) {}

  async execute(
    tenantId: string,
    place: ThemeImagePlace,
    file: Buffer,
  ): Promise<AdminThemeResponse> {
    if (!detectImageType(file)) {
      throw unsupportedMediaType();
    }

    const current = await this.themeRepository.find(tenantId);
    // draft NULL es siempre el default; lo publicado no se usa como base del borrador.
    const currentDraft = normalizeTheme(current?.draft ?? null);

    // Archivo nuevo, después la fila y al final los sobrantes: un fallo no deja la fila apuntando a nada.
    const imagePath = await this.imageStorage.save(tenantId, file, place);
    const draft = {
      ...currentDraft,
      images: { ...currentDraft.images, [place]: imagePath },
    };

    let saved: CatalogThemeRecord;
    try {
      saved = await this.themeRepository.save(
        tenantId,
        draft,
        current?.published ?? null,
      );
    } catch (error) {
      await this.imageStorage.remove(imagePath);
      throw error;
    }

    await removeUnreferencedThemeFiles(
      this.imageStorage,
      storedThemeImagePaths(current),
      keptThemeImagePaths(draft, saved.published),
    );

    return toAdminThemeResponse(saved.draft, saved.published);
  }
}
