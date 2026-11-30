-- ordenes cargadas desde el backoffice: permiso de alta y autor de la orden; idempotente

insert into permissions (code, description) values
    ('orders:create', 'Crear ordenes desde el backoffice en los locales asignados')
on conflict (code) do nothing;

-- root, owner y employee crean ordenes; el empleado solo en sus locales asignados (se valida en el backend)
insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code = 'orders:create'
where r.name in ('root', 'owner', 'employee')
on conflict do nothing;

-- nula: la creo un cliente anonimo (autopedido); con valor: la cargo ese usuario desde el backoffice
alter table orders add column if not exists created_by UUID REFERENCES users(user_id);

comment on column orders.created_by is 'Usuario del backoffice que cargo la orden; NULL cuando la creo un cliente anonimo desde el catalogo publico. Con valor, el origen en las metricas es backoffice';
