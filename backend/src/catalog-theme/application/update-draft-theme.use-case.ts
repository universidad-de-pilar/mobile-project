import { Inject, Injectable } from '@nestjs/common';
import { CATALOG_THEME_REPOSITORY } from '../domain/catalog-theme.repository';
import type { ICatalogThemeRepository } from '../domain/catalog-theme.repository';
import {
  AdminThemeResponse,
  normalizeTheme,
  Theme,
  toAdminThemeResponse,
} from '../domain/theme';
import { THEME_IMAGE_STORAGE } from './ports/theme-image-storage';
import type { IThemeImageStorage } from './ports/theme-image-storage';
import {
  keptThemeImagePaths,
  removeUnreferencedThemeFiles,
  storedThemeImagePaths,
} from './theme-files';

export type UpdateDraftThemeData = Pick<
  Theme,
  'palette' | 'font' | 'categoryStyle' | 'cardVariant' | 'backgroundType'
> &
  Partial<
    Pick<
      Theme,
      | 'buttonShape'
      | 'cornerStyle'
      | 'headerAlign'
      | 'logoSize'
      | 'headerStyle'
      | 'showPreviousPrice'
      | 'title'
    >
  >;

@Injectable()
export class UpdateDraftThemeUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
    @Inject(THEME_IMAGE_STORAGE)
    private readonly imageStorage: IThemeImageStorage,
  ) {}

  async execute(
    tenantId: string,
    data: UpdateDraftThemeData,
  ): Promise<AdminThemeResponse> {
    const current = await this.themeRepository.find(tenantId);
    const currentDraft = current?.draft ?? null;
    // draft NULL es siempre el default: las imágenes no se tocan por este endpoint.
    // Los campos opcionales que no viajan en el body conservan el valor del borrador actual.
    const draft = normalizeTheme({
      ...(currentDraft ?? {}),
      palette: data.palette,
      font: data.font,
      categoryStyle: data.categoryStyle,
      cardVariant: data.cardVariant,
      backgroundType: data.backgroundType,
      buttonShape: data.buttonShape ?? currentDraft?.buttonShape,
      cornerStyle: data.cornerStyle ?? currentDraft?.cornerStyle,
      headerAlign: data.headerAlign ?? currentDraft?.headerAlign,
      logoSize: data.logoSize ?? currentDraft?.logoSize,
      headerStyle: data.headerStyle ?? currentDraft?.headerStyle,
      showPreviousPrice:
        data.showPreviousPrice ?? currentDraft?.showPreviousPrice,
      title: data.title ?? currentDraft?.title,
    });

    const saved = await this.themeRepository.save(
      tenantId,
      draft,
      current?.published ?? null,
    );

    // Al guardar, ambas versiones se reescriben normalizadas: una portada vieja queda libre.
    await removeUnreferencedThemeFiles(
      this.imageStorage,
      storedThemeImagePaths(current),
      keptThemeImagePaths(saved.draft, saved.published),
    );

    return toAdminThemeResponse(saved.draft, saved.published);
  }
}
