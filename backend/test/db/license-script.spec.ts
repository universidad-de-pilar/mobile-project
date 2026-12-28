import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const script = readFileSync(
  resolve(__dirname, '../../../database/scripts/022_tenant_licenses.sql'),
  'utf8',
);
const normalized = script.replace(/\s+/g, ' ');

// Verifica estaticamente el contenido del script 022. La ejecucion real contra Postgres es una prueba manual.
describe('script 022_tenant_licenses.sql', () => {
  it('agrega license_type y license_expires_at nulables sin backfill', () => {
    expect(normalized).toContain('alter table tenants add column if not exists license_type VARCHAR(10);');
    expect(normalized).toContain('alter table tenants add column if not exists license_expires_at TIMESTAMPTZ;');
    expect(normalized).toContain('comment on column tenants.license_type is');
    expect(normalized).toContain('comment on column tenants.license_expires_at is');
    expect(normalized.toLowerCase()).not.toContain('update tenants');
  });

  it('recrea los CHECK de tipo y de par completo con comentarios', () => {
    expect(normalized).toContain('alter table tenants drop constraint if exists ck_tenants_license_type;');
    expect(normalized).toContain(
      "alter table tenants add constraint ck_tenants_license_type check (license_type in ('demo', 'monthly'));",
    );
    expect(normalized).toContain('comment on constraint ck_tenants_license_type on tenants is');

    expect(normalized).toContain('alter table tenants drop constraint if exists ck_tenants_license_pair;');
    expect(normalized).toContain('alter table tenants add constraint ck_tenants_license_pair check');
    expect(normalized).toContain(
      '(license_type is null and license_expires_at is null) or (license_type is not null and license_expires_at is not null)',
    );
    expect(normalized).toContain('comment on constraint ck_tenants_license_pair on tenants is');
  });

  it('es idempotente, no usa BEGIN/COMMIT ni crea indices', () => {
    expect(normalized.toLowerCase()).not.toMatch(/\bbegin\b/);
    expect(normalized.toLowerCase()).not.toMatch(/\bcommit\b/);
    expect(normalized.toLowerCase()).not.toContain('create index');
    expect(normalized.toLowerCase()).toContain('add column if not exists');
    expect(normalized.toLowerCase()).toContain('drop constraint if exists');
  });
});
