-- slugs reservados para el ruteo por ruta (primer segmento de la URL); idempotente

-- Rutas propias de la web y rutas reservadas de Expo: un tenant no puede usarlas como slug
alter table tenants drop constraint if exists ck_tenants_slug_reserved;
alter table tenants add constraint ck_tenants_slug_reserved check (slug not in (
    'www', 'api', 'app', 'admin', 'screen', 'assets', 'inspector', 'manifest', 'public', 'expo-dev-plugins'
));

-- Segmentos que usa la web dentro de la ruta del tenant
alter table stores drop constraint if exists ck_stores_slug_reserved;
alter table stores add constraint ck_stores_slug_reserved check (slug not in ('screen', 'media', 'api', 'admin'));
