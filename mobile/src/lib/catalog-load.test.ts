import { readFileSync } from 'fs';
import { join } from 'path';

import { ApiError } from '@/lib/api';
import { catalogGate, classifyCatalogError } from '@/lib/catalog-load';

describe('classifyCatalogError', () => {
  it('detects a missing store by code or 404', () => {
    expect(classifyCatalogError(new ApiError(404, 'STORE_NOT_FOUND', 'x'))).toEqual({ notFound: true, suspended: false });
    expect(classifyCatalogError(new ApiError(404, null, 'x')).notFound).toBe(true);
  });

  it('detects a suspended tenant', () => {
    expect(classifyCatalogError(new ApiError(503, 'TENANT_SUSPENDED', 'x'))).toEqual({ notFound: false, suspended: true });
  });

  it('any other failure is the generic retry error', () => {
    expect(classifyCatalogError(new ApiError(500, null, 'x'))).toEqual({ notFound: false, suspended: false });
    expect(classifyCatalogError(new Error('offline'))).toEqual({ notFound: false, suspended: false });
  });
});

describe('catalogGate', () => {
  it('shows the spinner until the catalog and the font are ready', () => {
    expect(catalogGate('loading', 'ready')).toBe('spinner');
    expect(catalogGate('ready', 'loading')).toBe('spinner');
    expect(catalogGate('loading', 'loading')).toBe('spinner');
  });

  it('opens with the catalog (or the error) and a ready font or a font deadline', () => {
    expect(catalogGate('ready', 'ready')).toBe('content');
    expect(catalogGate('ready', 'fallback')).toBe('content');
    expect(catalogGate('error', 'ready')).toBe('content');
  });
});

// Dedup: el catálogo público se pide una sola vez (layout de la tienda) y se comparte por contexto.
describe('single public catalog fetch', () => {
  const read = (path: string) => readFileSync(join(__dirname, '..', path), 'utf8');
  const storeDir = 'app/[tenantSlug]/[storeSlug]';

  it('only the loader of the store layout calls getPublicCatalog on the public flow', () => {
    for (const file of ['index.tsx', 'cart.tsx', 'confirm.tsx', 'done.tsx', '_layout.tsx']) {
      expect(read(`${storeDir}/${file}`)).not.toMatch(/getPublicCatalog\(/);
    }
    expect(read('context/CatalogDataContext.tsx').match(/getPublicCatalog\(/g)).toHaveLength(1);
    expect(read(`${storeDir}/_layout.tsx`)).toMatch(/useCatalogLoader\(/);
    expect(read(`${storeDir}/index.tsx`)).toMatch(/useCatalogData\(/);
  });
});
