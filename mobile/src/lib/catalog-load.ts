import { ApiError } from '@/lib/api';
import { fontGateOpen, type FontStatus } from '@/lib/font-load';
import { isTenantSuspended } from '@/lib/tenant-rules';

export type CatalogLoadStatus = 'loading' | 'ready' | 'error';

/** Mismos criterios de error que tenía la pantalla del catálogo. */
export function classifyCatalogError(error: unknown): { notFound: boolean; suspended: boolean } {
  return {
    notFound: error instanceof ApiError && (error.code === 'STORE_NOT_FOUND' || error.status === 404),
    suspended: isTenantSuspended(error),
  };
}

/** Pantalla del catálogo: spinner hasta tener catálogo y fuente (o plazo de fuente vencido). */
export function catalogGate(status: CatalogLoadStatus, font: FontStatus): 'spinner' | 'content' {
  return status === 'loading' || !fontGateOpen(font) ? 'spinner' : 'content';
}
