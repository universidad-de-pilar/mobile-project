import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getPublicCatalog, type PublicCatalog } from '@/lib/api';
import { classifyCatalogError, type CatalogLoadStatus } from '@/lib/catalog-load';

export type CatalogData = {
  status: CatalogLoadStatus;
  catalog: PublicCatalog | null;
  notFound: boolean;
  suspended: boolean;
  /** Vuelve a pedir el catálogo (botón Reintentar); pasa por `loading` otra vez. */
  reload: () => void;
  /** Relee el catálogo revalidando la caché y actualiza el contexto; lanza si falla. */
  refresh: () => Promise<PublicCatalog>;
};

type Result = { key: string; catalog?: PublicCatalog; notFound?: boolean; suspended?: boolean; failed?: boolean };

/**
 * Único getPublicCatalog del catálogo público: lo hace el layout de la tienda y
 * lo comparten por contexto el catálogo, el carrito, la confirmación y el final.
 * El loading se deriva de la clave, así el efecto nunca setea estado síncrono.
 */
export function useCatalogLoader(storeSlug: string): CatalogData {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const key = `${storeSlug}:${attempt}`;
  const fetchCatalog = useCallback(
    () => getPublicCatalog(storeSlug, undefined, { revalidate: true }),
    [storeSlug],
  );

  useEffect(() => {
    let active = true;
    fetchCatalog()
      .then((catalog) => active && setResult({ key, catalog }))
      .catch((e) => {
        if (!active) return;
        setResult((current) => {
          // Una recarga en segundo plano que falla conserva el catálogo vigente.
          if (current?.key === key && current.catalog) return current;
          return { key, failed: true, ...classifyCatalogError(e) };
        });
      });
    return () => {
      active = false;
    };
  }, [fetchCatalog, key]);

  const refresh = useCallback(async () => {
    const catalog = await fetchCatalog();
    setResult({ key, catalog });
    return catalog;
  }, [fetchCatalog, key]);

  const loaded = result?.key === key ? result : null;
  return useMemo(
    () => ({
      status: !loaded ? 'loading' : loaded.catalog ? 'ready' : 'error',
      catalog: loaded?.catalog ?? null,
      notFound: Boolean(loaded?.notFound),
      suspended: Boolean(loaded?.suspended),
      reload: () => setAttempt((a) => a + 1),
      refresh,
    }),
    [loaded, refresh],
  );
}

const CatalogDataContext = createContext<CatalogData | undefined>(undefined);

export const CatalogDataProvider = CatalogDataContext.Provider;

export function useCatalogData(): CatalogData {
  const ctx = useContext(CatalogDataContext);
  if (!ctx) throw new Error('useCatalogData must be used inside the store layout');
  return ctx;
}
