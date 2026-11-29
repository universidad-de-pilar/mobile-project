-- métricas de ventas: permiso global y habilitación individual por persona; idempotente

insert into permissions (code, description) values
    ('metrics:read', 'Ver las metricas de ventas del local')
on conflict (code) do nothing;

-- root y owner ven las metricas; employee solo si se le habilita individualmente
insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code = 'metrics:read'
where r.name in ('root', 'owner')
on conflict do nothing;

-- permisos otorgados a una persona puntual dentro de un tenant, ademas de los de su rol
create table if not exists users_permissions (
    user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES permissions(permission_id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id) ON DELETE CASCADE,
    granted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (user_id, permission_id, tenant_id)
);

create index if not exists ix_users_permissions_user_tenant on users_permissions (user_id, tenant_id);

comment on table users_permissions is 'Permisos que el dueño del tenant habilita a una persona puntual; hoy solo metrics:read, que es lo que separa al empleado de la pantalla de Ventas';
comment on column users_permissions.user_id is 'Persona que recibe el permiso; si se borra el usuario se borra el permiso';
comment on column users_permissions.permission_id is 'Permiso otorgado; el codigo se resuelve por la tabla permissions, nunca por un id fijo';
comment on column users_permissions.tenant_id is 'El permiso se guarda por tenant, pero su lectura sigue siendo global como users_roles (docs/api.md seccion 15, fila 4); el aislamiento de los datos lo da tenant_id en cada consulta';
comment on column users_permissions.granted_at is 'Momento del otorgamiento, para auditoria basica';

comment on index ix_users_permissions_user_tenant is 'Sirve listar los permisos directos de una persona en un tenant y revocarlos';
