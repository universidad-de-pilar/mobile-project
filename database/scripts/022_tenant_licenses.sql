-- licencias manuales por comercio desde el panel root; idempotente

-- Sin licencia las dos columnas quedan null: los comercios existentes no se migran.
alter table tenants add column if not exists license_type VARCHAR(10);
alter table tenants add column if not exists license_expires_at TIMESTAMPTZ;

alter table tenants drop constraint if exists ck_tenants_license_type;
alter table tenants add constraint ck_tenants_license_type check (license_type in ('demo', 'monthly'));
comment on constraint ck_tenants_license_type on tenants is 'Solo demo (dias de prueba) o monthly (mes pagado); null = sin licencia';

alter table tenants drop constraint if exists ck_tenants_license_pair;
alter table tenants add constraint ck_tenants_license_pair check (
    (license_type is null and license_expires_at is null)
    or (license_type is not null and license_expires_at is not null)
);
comment on constraint ck_tenants_license_pair on tenants is 'Una licencia siempre tiene tipo y vencimiento juntos; null en ambas significa sin licencia';

comment on column tenants.license_type is 'Tipo de licencia manual asignada por root: demo o monthly. Null = el comercio todavia no tiene licencia';
comment on column tenants.license_expires_at is 'Vencimiento de la licencia manual en UTC; se muestra en el panel root pero no bloquea el acceso del comercio';
