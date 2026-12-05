-- pagos: cobros online (checkout) de Mercado Pago y auditoria append-only de eventos; idempotente

create table if not exists mercadopago_charges (
    charge_id       uuid primary key,                      -- UUID del backend; viaja como X-Idempotency-Key
    tenant_id       uuid not null references tenants(tenant_id),
    order_id        uuid not null references orders(order_id),
    store_id        uuid not null references stores(store_id),
    type            varchar(10) not null,                  -- online en esta entrega; qr llega en la entrega 4
    mp_order_id     varchar(40) null,                      -- id de la orden en MP (ORD...); NULL mientras se crea
    checkout_url    text null,                             -- URL del checkout de MP; NULL mientras se crea
    status          varchar(20) not null,                  -- pendiente, pagado, cancelado, vencido o fallido
    expires_at      timestamptz null,                      -- vencimiento local (PT30M); NULL mientras se crea
    last_checked_at timestamptz null,                      -- ultima re-consulta a MP; aplica el cooldown de 5 s
    created_at      timestamptz not null default current_timestamp,
    updated_at      timestamptz not null default current_timestamp,
    constraint ck_mercadopago_charges_type check (type in ('online', 'qr')),
    constraint ck_mercadopago_charges_status check (status in ('pendiente', 'pagado', 'cancelado', 'vencido', 'fallido')),
    constraint uq_mercadopago_charges_mp_order unique (mp_order_id)
);

create index if not exists ix_mercadopago_charges_order on mercadopago_charges (order_id);

create table if not exists mercadopago_charge_events (
    event_id         uuid primary key default gen_random_uuid(),
    charge_id        uuid not null references mercadopago_charges(charge_id),
    event_type       varchar(20) not null,
    mp_status        varchar(30) null,
    mp_status_detail varchar(50) null,
    mp_payment_id    varchar(40) null,
    mp_response_json jsonb null,
    created_at       timestamptz not null default current_timestamp,
    constraint ck_mercadopago_charge_events_type check (event_type in ('create', 'webhook', 'status_poll', 'cancel'))
);

create index if not exists ix_mercadopago_charge_events_charge on mercadopago_charge_events (charge_id, created_at);

comment on table mercadopago_charges is 'Cobro online (o QR, entrega 4) de Mercado Pago vinculado a una orden; una fila por intento de checkout';
comment on column mercadopago_charges.charge_id is 'UUID generado por el backend; se usa como X-Idempotency-Key del POST /v1/orders';
comment on column mercadopago_charges.tenant_id is 'Comercio duenio del cobro; a traves de el se descifran token y secreto del webhook';
comment on column mercadopago_charges.order_id is 'Orden interna; external_reference del checkout es este mismo UUID';
comment on column mercadopago_charges.store_id is 'Local de la orden (para filtros por local si se necesitan)';
comment on column mercadopago_charges.type is 'online (checkout del autopedido) o qr (entrega 4); esta entrega solo escribe online';
comment on column mercadopago_charges.mp_order_id is 'id de la orden en Mercado Pago (ORD...); unico para resolver el tenant en el webhook (data.id)';
comment on column mercadopago_charges.checkout_url is 'URL del checkout devuelta por MP al crear; el dominio varia segun el pais de la cuenta';
comment on column mercadopago_charges.status is 'pendiente, pagado, cancelado, vencido o fallido; fallido registra el intento de creacion que no llego a MP';
comment on column mercadopago_charges.expires_at is 'Momento local en que vence el checkout (PT30M); la UI lo trata como vencido en lectura (P6)';
comment on column mercadopago_charges.last_checked_at is 'Ultima re-consulta a Mercado Pago; el GET publico no vuelve a consultar dentro de los 5 s siguientes';
comment on table mercadopago_charge_events is 'Auditoria append-only de cada respuesta de Mercado Pago (create, re-consulta por webhook o por estado, cancel); el JSON esta filtrado';
comment on column mercadopago_charge_events.event_type is 'create (alta), webhook (re-consulta disparada por notificacion), status_poll (re-consulta por GET publico), cancel (POST cancel)';
comment on column mercadopago_charge_events.mp_status is 'status de la orden MP al momento del evento; NULL si la llamada fallo antes de responder';
comment on column mercadopago_charge_events.mp_status_detail is 'status_detail de la orden MP (accredited, canceled_transaction, expired...)';
comment on column mercadopago_charge_events.mp_payment_id is 'id del pago (PAY...) cuando la orden ya tiene un payment; facilita reconciliacion manual';
comment on column mercadopago_charge_events.mp_response_json is 'Respuesta de MP filtrada con lista blanca: nunca incluye payer, email, tarjeta ni identificacion';
comment on index ix_mercadopago_charges_order is 'Leer el charge de una orden (cancelacion, GET publico de estado, backoffice)';
comment on index ix_mercadopago_charge_events_charge is 'Listar la cronologia de eventos de un cobro, del mas antiguo al mas nuevo';
comment on constraint uq_mercadopago_charges_mp_order on mercadopago_charges is 'Un id de orden de Mercado Pago solo puede mapear a un cobro';
