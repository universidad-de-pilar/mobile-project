-- modalidades de entrega, envio y horarios del local; idempotente

-- Por defecto los locales existentes y nuevos ofrecen solo "En el local".
alter table stores add column if not exists dine_in_enabled BOOLEAN NOT NULL DEFAULT true;
alter table stores add column if not exists pickup_enabled BOOLEAN NOT NULL DEFAULT false;
alter table stores add column if not exists delivery_enabled BOOLEAN NOT NULL DEFAULT false;
alter table stores add column if not exists shipping_amount NUMERIC(12,2) NULL;

alter table stores drop constraint if exists ck_stores_shipping_amount;
alter table stores add constraint ck_stores_shipping_amount check (shipping_amount is null or shipping_amount >= 0);
comment on constraint ck_stores_shipping_amount on stores is 'El envio puede ser gratis (0), tener un monto fijo o coordinarse con el local (null); nunca negativo';

alter table stores drop constraint if exists ck_stores_delivery_mode;
alter table stores add constraint ck_stores_delivery_mode check (dine_in_enabled or pickup_enabled or delivery_enabled);
comment on constraint ck_stores_delivery_mode on stores is 'Todo local ofrece al menos un modo de entrega';

comment on column stores.dine_in_enabled is 'El local ofrece pedidos para consumir en el local';
comment on column stores.pickup_enabled is 'El local ofrece retiro';
comment on column stores.delivery_enabled is 'El local ofrece envio; el envio se coordina fuera del sistema';
comment on column stores.shipping_amount is 'Costo fijo de envio del local: mayor a 0 se suma al total, 0 es gratis, null se coordina con el local; solo aplica a pedidos con modo envio';

-- Datos de cumplimiento de la orden: null en las ordenes anteriores a la funcionalidad.
alter table orders add column if not exists delivery_mode VARCHAR(20) NULL;
alter table orders add column if not exists table_number VARCHAR(20) NULL;
alter table orders add column if not exists delivery_address VARCHAR(255) NULL;
alter table orders add column if not exists delivery_floor VARCHAR(100) NULL;
alter table orders add column if not exists delivery_phone VARCHAR(30) NULL;
alter table orders add column if not exists shipping_amount NUMERIC(12,2) NULL;

alter table orders drop constraint if exists ck_orders_delivery_mode;
alter table orders add constraint ck_orders_delivery_mode check (delivery_mode is null or delivery_mode in ('en_el_local', 'retiro', 'envio'));
comment on constraint ck_orders_delivery_mode on orders is 'Modo de entrega elegido; null en las ordenes anteriores a la funcionalidad';

alter table orders drop constraint if exists ck_orders_shipping_amount;
alter table orders add constraint ck_orders_shipping_amount check (shipping_amount is null or (shipping_amount >= 0 and shipping_amount <= total));
comment on constraint ck_orders_shipping_amount on orders is 'Snapshot del envio: no negativo y nunca mayor que el total del pedido';

alter table orders drop constraint if exists ck_orders_delivery_envio_required;
alter table orders add constraint ck_orders_delivery_envio_required check (
    delivery_mode is distinct from 'envio'
    or (delivery_address is not null and delivery_phone is not null)
);
comment on constraint ck_orders_delivery_envio_required on orders is 'Un pedido con modo envio siempre guarda direccion y telefono';

alter table orders drop constraint if exists ck_orders_delivery_table;
alter table orders add constraint ck_orders_delivery_table check (
    table_number is null
    or delivery_mode is not distinct from 'en_el_local'
);
comment on constraint ck_orders_delivery_table on orders is 'La mesa solo aplica a pedidos en el local; is not distinct from rechaza mesa sin modo';

alter table orders drop constraint if exists ck_orders_delivery_data;
alter table orders add constraint ck_orders_delivery_data check (
    delivery_mode is not distinct from 'envio'
    or (delivery_address is null and delivery_floor is null and delivery_phone is null and shipping_amount is null)
);
comment on constraint ck_orders_delivery_data on orders is 'Direccion, piso, telefono y envio solo aplican a pedidos con modo envio';

comment on column orders.delivery_mode is 'Modo de entrega: en_el_local, retiro o envio; null en ordenes anteriores';
comment on column orders.table_number is 'Mesa opcional del pedido en el local; solo se admite con delivery_mode en_el_local';
comment on column orders.delivery_address is 'Direccion de envio; obligatoria con delivery_mode envio';
comment on column orders.delivery_floor is 'Piso, departamento o referencia de envio; opcional y solo con delivery_mode envio';
comment on column orders.delivery_phone is 'Telefono de contacto del cliente para el envio; obligatorio y solo con delivery_mode envio';
comment on column orders.shipping_amount is 'Snapshot del costo de envio al momento del pedido: 0 gratis, mayor a 0 sumado al total, null a coordinar con el local';

-- Horarios de atencion por local; misma forma que product_availability_slots (015).
-- Sin filas = siempre abierto; una franja no cruza la medianoche (se guarda como dos filas).
create table if not exists store_hours (
    slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    days SMALLINT NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_store_hours_schedule CHECK (days BETWEEN 1 AND 127 AND end_time > start_time),
    CONSTRAINT fk_store_hours_store FOREIGN KEY (store_id) REFERENCES stores(store_id) ON DELETE CASCADE
);

create index if not exists ix_store_hours_store on store_hours (store_id);

comment on table store_hours is 'Horarios de atencion de un local; sin filas significa siempre abierto. La franja no cruza la medianoche (20:00-02:00 son dos franjas)';
comment on column store_hours.store_id is 'Local al que pertenecen los horarios; el borrado del local borra sus horarios (ON DELETE CASCADE)';
comment on column store_hours.tenant_id is 'Comercio del local; aislar sin join a stores (RNF-012). Siempre coincide con el tenant del local (lo valida la aplicacion)';
comment on column store_hours.days is 'Dias de la franja como mascara de bits (lunes=1, martes=2, ... domingo=64)';
comment on column store_hours.start_time is 'Inicio de la franja en hora local del local; [start, end) con fin exclusivo';
comment on column store_hours.end_time is 'Fin exclusivo de la franja; siempre mayor que start_time (admite 24:00)';
comment on index ix_store_hours_store is 'Sirve la lectura de los horarios de un local y la comprobacion CASCADE al borrarlo';
