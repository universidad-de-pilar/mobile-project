-- personalizacion del catalogo publico: permiso de edicion y tema por comercio; idempotente

insert into permissions (code, description) values
    ('catalog_theme:update', 'Editar la apariencia del catalogo publico')
on conflict (code) do nothing;

-- root y owner editan la apariencia; el empleado no la cambia
insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code = 'catalog_theme:update'
where r.name in ('root', 'owner')
on conflict do nothing;

-- dos versiones por comercio: el borrador que se edita y el publicado que ve el cliente.
-- Sin fila, o con la columna en NULL, el tema es el actual por defecto.
create table if not exists catalog_themes (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    draft JSONB,
    published JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

comment on table catalog_themes is 'Tema visual del catalogo publico por comercio: una fila con el borrador editable y la version publicada; sin fila se usa el tema por defecto';
comment on column catalog_themes.tenant_id is 'Comercio dueño del tema; es la clave primaria porque hay un unico tema por comercio y se borra con el';
comment on column catalog_themes.draft is 'Borrador editable del backoffice en JSON; NULL significa el tema por defecto (todavia no se guardaron cambios)';
comment on column catalog_themes.published is 'Version publicada que lee el catalogo publico en JSON; NULL significa el tema por defecto (nunca se publico)';
comment on column catalog_themes.updated_at is 'Momento del ultimo cambio del borrador o de la publicacion';
