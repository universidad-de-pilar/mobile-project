-- pagos: medios por comercio y datos de pago de la orden (base sin Mercado Pago); idempotente

insert into permissions (code, description) values
    ('payments:manage', 'Configurar los medios de pago del comercio')
on conflict (code) do nothing;

-- root y owner configuran los medios; el empleado cobra en efectivo y marca reembolsos con orders:update
insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code = 'payments:manage'
where r.name in ('root', 'owner')
on conflict do nothing;

-- medios activos por comercio: dos y fijos, por eso viven como columnas y no en una tabla
alter table tenants add column if not exists cash_enabled boolean not null default true;
alter table tenants add column if not exists mercadopago_enabled boolean not null default false;

alter table tenants drop constraint if exists ck_tenants_payment_method;
alter table tenants add constraint ck_tenants_payment_method check (cash_enabled or mercadopago_enabled);

comment on column tenants.cash_enabled is 'Efectivo ofrecido en el autopedido; por defecto activo para los comercios existentes y nuevos';
comment on column tenants.mercadopago_enabled is 'Mercado Pago ofrecido en el autopedido; en la entrega 1 no se puede activar y el default es falso';

-- datos de pago de la orden: NULL en las ordenes anteriores a la funcionalidad (no tienen acciones de pago)
alter table orders add column if not exists payment_method varchar(20) null;
alter table orders add column if not exists payment_status varchar(20) null;
alter table orders add column if not exists payment_confirmed_at timestamptz null;
alter table orders add column if not exists payment_confirmed_by uuid null references users(user_id);
alter table orders add column if not exists refunded_at timestamptz null;
alter table orders add column if not exists refunded_by uuid null references users(user_id);

alter table orders drop constraint if exists ck_orders_payment_method;
alter table orders add constraint ck_orders_payment_method check (payment_method in ('cash', 'mercadopago'));

alter table orders drop constraint if exists ck_orders_payment_status;
alter table orders add constraint ck_orders_payment_status check (payment_status in ('pendiente', 'confirmado', 'a_reembolsar', 'reembolsado'));

-- cobrar desde el listado y pendientes de reembolso por local
create index if not exists ix_orders_store_payment_status on orders (tenant_id, store_id, payment_status, created_at desc);

comment on column orders.payment_method is 'Medio elegido para la orden: cash o mercadopago; NULL en el alta del backoffice con cobro posterior y en las ordenes anteriores a la funcionalidad';
comment on column orders.payment_status is 'Estado del pago separado del estado de preparacion: pendiente, confirmado, a_reembolsar o reembolsado; NULL en las ordenes anteriores a la funcionalidad';
comment on column orders.payment_confirmed_at is 'Momento en que se confirmo el pago; NULL mientras el pago siga pendiente';
comment on column orders.payment_confirmed_by is 'Usuario que confirmo el cobro en efectivo; NULL para Mercado Pago (lo confirma la notificacion) y en las ordenes anteriores';
comment on column orders.refunded_at is 'Momento en que el empleado marco el pago como reembolsado; NULL si no se reembolso';
comment on column orders.refunded_by is 'Usuario que marco el pago como reembolsado; NULL si no se reembolso';
comment on index ix_orders_store_payment_status is 'Sirve cobrar desde el listado y contar las ordenes pendientes de reembolso de un local, sin filtro de fecha';
