-- panel root: permisos de plataforma y auditoria de acciones root; idempotente

insert into permissions (code, description) values
    ('users:read', 'Ver todos los usuarios de la plataforma'),
    ('users:update', 'Restablecer la contrasena de un usuario'),
    ('platform:read', 'Ver las metricas de la plataforma y la auditoria de acciones root')
on conflict (code) do nothing;

-- solo root opera el panel; owner y employee no reciben estos permisos
insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code in ('users:read', 'users:update', 'platform:read')
where r.name = 'root'
on conflict do nothing;

-- una fila por accion root; crece solo con escrituras, nunca con lecturas
create table if not exists root_audit_log (
    audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_user_id UUID NOT NULL REFERENCES users(user_id),
    tenant_id UUID REFERENCES tenants(tenant_id),
    action VARCHAR(100) NOT NULL,
    target VARCHAR(255),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

create index if not exists ix_root_audit_created on root_audit_log (created_at desc);
create index if not exists ix_root_audit_tenant on root_audit_log (tenant_id);

comment on table root_audit_log is 'Auditoria de las acciones del rol root: el panel no cambia datos sin dejar rastro';
comment on column root_audit_log.actor_user_id is 'Usuario root que ejecuto la accion; la fila se conserva aunque el usuario se desactive o se borre su acceso';
comment on column root_audit_log.tenant_id is 'Comercio afectado cuando la accion ocurre dentro de su backoffice; en el alta guarda el del comercio creado y en el modo soporte, el comercio destino. Es null solo en las acciones que no tocan un comercio concreto (reset de contrasena)';
comment on column root_audit_log.action is 'Accion en formato estable: tenant.create, tenant.update, tenant.suspend, tenant.reactivate, user.reset_password, support_session_started o "<METODO> <ruta>" cuando el root opera dentro de un comercio';
comment on column root_audit_log.target is 'Objeto afectado legible en la pantalla de auditoria (tenant:<slug>, user:<email> o la ruta); el id va en su columna o en metadata';
comment on column root_audit_log.metadata is 'Detalle de la accion en JSON; nunca guarda contrasenas ni hashes';
comment on column root_audit_log.created_at is 'Momento de la accion; ordena la consulta paginada';

comment on index ix_root_audit_created is 'Sirve listar las acciones mas recientes primero, que es el orden de la pantalla de auditoria';
comment on index ix_root_audit_tenant is 'Sirve filtrar la auditoria por comercio';
