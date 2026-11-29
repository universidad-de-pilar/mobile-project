import { readdirSync } from 'node:fs';
import { join } from 'node:path';

// El panel real vive en src/app/admin; cada archivo tiene un re-export en
// src/app/[tenantSlug]/admin para servir /{tenant}/admin. Si se agrega una
// pantalla sin su espejo, esa ruta queda sin backoffice y el test falla.
const APP = join(__dirname, '..', 'app');

function routeFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return routeFiles(path);
      return entry.isFile() && /\.tsx?$/.test(entry.name) ? [path.slice(dir.length + 1)] : [];
    })
    .sort();
}

describe('espejo de rutas del panel', () => {
  it('tiene el mismo árbol en admin y [tenantSlug]/admin', () => {
    const real = routeFiles(join(APP, 'admin'));
    const mirror = routeFiles(join(APP, '[tenantSlug]', 'admin'));
    expect(mirror).toEqual(real);
  });
});
