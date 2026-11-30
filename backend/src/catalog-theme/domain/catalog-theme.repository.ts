import { Theme } from './theme';

export const CATALOG_THEME_REPOSITORY = Symbol('CATALOG_THEME_REPOSITORY');

export interface CatalogThemeRecord {
  tenant_id: string;
  draft: Theme | null;
  published: Theme | null;
  /**
   * Rutas string de `images` tal como estaban en la fila. Incluye lugares que ya no
   * pertenecen al contrato (por ejemplo `cover`), para poder borrar esos archivos.
   */
  draft_image_paths: string[];
  published_image_paths: string[];
  updated_at: Date;
}

export interface ICatalogThemeRepository {
  find(tenantId: string): Promise<CatalogThemeRecord | null>;
  // Upsert por tenant: la tabla guarda siempre las dos versiones juntas.
  save(
    tenantId: string,
    draft: Theme | null,
    published: Theme | null,
  ): Promise<CatalogThemeRecord>;
}
