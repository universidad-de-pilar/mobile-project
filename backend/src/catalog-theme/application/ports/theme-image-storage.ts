import { ThemeImagePlace } from '../../domain/theme';

export const THEME_IMAGE_STORAGE = Symbol('THEME_IMAGE_STORAGE');

export interface IThemeImageStorage {
  // Procesa la imagen según el lugar y la guarda como WebP; devuelve la ruta relativa al directorio de uploads.
  save(
    tenantId: string,
    buffer: Buffer,
    place: ThemeImagePlace,
  ): Promise<string>;
  // Los archivos inexistentes se ignoran.
  remove(imagePath: string): Promise<void>;
}
