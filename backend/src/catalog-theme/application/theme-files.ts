import type { CatalogThemeRecord } from '../domain/catalog-theme.repository';
import { Theme, themeImagePaths } from '../domain/theme';
import { IThemeImageStorage } from './ports/theme-image-storage';

/** Rutas que la fila guardada referencia, incluidas las de lugares ya retirados del contrato. */
export const storedThemeImagePaths = (
  record: CatalogThemeRecord | null,
): string[] =>
  record
    ? [
        ...(record.draft_image_paths ?? []),
        ...(record.published_image_paths ?? []),
      ]
    : [];

/** Rutas que referencian las versiones nuevas; ninguna de ellas se borra. */
export const keptThemeImagePaths = (
  draft: Theme | null,
  published: Theme | null,
): string[] => [...themeImagePaths(draft), ...themeImagePaths(published)];

// Borra solo lo que ya no referencia ninguna de las dos versiones nuevas; lo publicado nunca queda apuntando a un archivo borrado.
export const removeUnreferencedThemeFiles = async (
  storage: IThemeImageStorage,
  before: readonly string[],
  keep: readonly string[],
): Promise<void> => {
  const keepSet = new Set(keep);
  for (const path of new Set(before)) {
    if (!keepSet.has(path)) {
      await storage.remove(path);
    }
  }
};
