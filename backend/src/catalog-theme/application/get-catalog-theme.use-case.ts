import { Inject, Injectable } from '@nestjs/common';
import { CATALOG_THEME_REPOSITORY } from '../domain/catalog-theme.repository';
import type { ICatalogThemeRepository } from '../domain/catalog-theme.repository';
import { AdminThemeResponse, toAdminThemeResponse } from '../domain/theme';

@Injectable()
export class GetCatalogThemeUseCase {
  constructor(
    @Inject(CATALOG_THEME_REPOSITORY)
    private readonly themeRepository: ICatalogThemeRepository,
  ) {}

  async execute(tenantId: string): Promise<AdminThemeResponse> {
    const record = await this.themeRepository.find(tenantId);
    return toAdminThemeResponse(
      record?.draft ?? null,
      record?.published ?? null,
    );
  }
}
