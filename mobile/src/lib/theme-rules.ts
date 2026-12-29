import { ApiError } from '@/lib/api';
import type { ThemeDraftValues, ThemeSpec } from '@/lib/theme';

// Validaciones y mensajes del editor de apariencia (tema del catálogo).

/** Valores del borrador para PUT /catalog-theme/draft. */
export const THEME_DRAFT_VALUES = (theme: ThemeSpec): ThemeDraftValues => ({
  palette: theme.palette,
  font: theme.font,
  categoryStyle: theme.categoryStyle,
  cardVariant: theme.cardVariant,
  backgroundType: theme.backgroundType,
  buttonShape: theme.buttonShape,
  cornerStyle: theme.cornerStyle,
  headerAlign: theme.headerAlign,
  logoSize: theme.logoSize,
  headerStyle: theme.headerStyle,
  showPreviousPrice: theme.showPreviousPrice,
  title: theme.title,
});

/** Espera entre la última tecla del título y el guardado. */
export const TITLE_SAVE_DELAY_MS = 600;

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const TOO_LARGE = 'La imagen supera el límite de 5 MB.';
const BAD_TYPE = 'Elegí una imagen JPG, PNG o WebP.';
const OFFLINE = 'No se pudo conectar con el servidor.';

/** El servidor también valida por contenido; esto corta antes de subir. */
export function checkThemeImage(asset: { mimeType?: string | null; fileSize?: number }): string | null {
  if (!asset.mimeType || !(IMAGE_TYPES as readonly string[]).includes(asset.mimeType)) return BAD_TYPE;
  if (asset.fileSize !== undefined && asset.fileSize > MAX_IMAGE_BYTES) return TOO_LARGE;
  return null;
}

export function themeErrorMessage(error: unknown, action = 'guardar'): string {
  if (error instanceof ApiError) {
    if (error.code === 'MEDIA_TOO_LARGE') return TOO_LARGE;
    if (error.code === 'UNSUPPORTED_MEDIA_TYPE') return BAD_TYPE;
    if (error.code === 'MEDIA_UNREADABLE') return 'No se pudo leer la imagen. Probá con otra.';
    if (error.status === 400) return 'Elegí una opción de la lista.';
    if (error.status === 403) return 'No tenés permiso para editar la apariencia.';
    if (error.status === 0) return OFFLINE;
  }
  return `No se pudo ${action} la apariencia.`;
}
