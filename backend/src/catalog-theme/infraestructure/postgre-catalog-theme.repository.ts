import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  CatalogThemeRecord,
  ICatalogThemeRepository,
} from '../domain/catalog-theme.repository';
import { normalizeTheme, rawThemeImagePaths, Theme } from '../domain/theme';
import { CatalogThemeOrmEntity } from './catalog-theme.orm-entity';

interface CatalogThemeRow {
  tenant_id: string;
  draft: unknown;
  published: unknown;
  updated_at: Date;
}

const toRecord = (row: CatalogThemeRow): CatalogThemeRecord => ({
  tenant_id: row.tenant_id,
  draft: row.draft ? normalizeTheme(row.draft) : null,
  published: row.published ? normalizeTheme(row.published) : null,
  // Se leen del JSON crudo para no perder las rutas de lugares retirados del contrato.
  draft_image_paths: rawThemeImagePaths(row.draft),
  published_image_paths: rawThemeImagePaths(row.published),
  updated_at: row.updated_at,
});

@Injectable()
export class PostgreCatalogThemeRepository implements ICatalogThemeRepository {
  constructor(
    @InjectRepository(CatalogThemeOrmEntity)
    private readonly themeDb: Repository<CatalogThemeOrmEntity>,
  ) {}

  async find(tenantId: string): Promise<CatalogThemeRecord | null> {
    const row = await this.themeDb.findOne({ where: { tenant_id: tenantId } });
    return row ? toRecord(row) : null;
  }

  async save(
    tenantId: string,
    draft: Theme | null,
    published: Theme | null,
  ): Promise<CatalogThemeRecord> {
    // Las dos versiones se escriben juntas y updated_at lo fija la base en cada upsert.
    const rows = await this.themeDb.manager.query<CatalogThemeRow[]>(
      `INSERT INTO catalog_themes (tenant_id, draft, published, updated_at)
             VALUES ($1, $2::jsonb, $3::jsonb, CURRENT_TIMESTAMP)
             ON CONFLICT (tenant_id) DO UPDATE
             SET draft = EXCLUDED.draft, published = EXCLUDED.published, updated_at = CURRENT_TIMESTAMP
             RETURNING tenant_id, draft, published, updated_at`,
      [
        tenantId,
        draft === null ? null : JSON.stringify(draft),
        published === null ? null : JSON.stringify(published),
      ],
    );
    return toRecord(rows[0]);
  }
}
