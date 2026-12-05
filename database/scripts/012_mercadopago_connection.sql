-- pagos: credenciales propias de Mercado Pago por comercio (sin OAuth); idempotente

create table if not exists mercadopago_connections (
    tenant_id          uuid primary key references tenants(tenant_id),
    mp_user_id         varchar(30) not null,             -- user_id numerico de la cuenta MP; resuelve el tenant en el webhook (Ent.3)
    access_token_enc   text not null,                    -- Access Token del comercio, AES-256-GCM con MP_TOKENS_KEY
    webhook_secret_enc text null,                        -- clave secreta del webhook de la app MP (Ent.3); opcional en Ent.2
    mp_nickname        varchar(255) null,                -- nickname de users/me; solo para mostrar "Cuenta conectada: X"
    mp_site_id         varchar(10) null,                 -- site_id de users/me (MLA, MLB...); dato no sensible
    status             varchar(20) not null check (status in ('connected','disconnected')),
    connected_by       uuid not null references users(user_id),
    connected_at       timestamptz not null default current_timestamp,
    updated_at         timestamptz not null default current_timestamp,
    constraint uq_mercadopago_mp_user_id unique (mp_user_id)
);

comment on table mercadopago_connections is 'Credenciales propias de la cuenta de Mercado Pago del comercio (una por comercio); token y secreto del webhook cifrados AES-256-GCM con MP_TOKENS_KEY';
comment on column mercadopago_connections.tenant_id is 'Comercio duenio de la conexion; volver a cargar credenciales actualiza la misma fila';
comment on column mercadopago_connections.mp_user_id is 'user_id numerico de la cuenta MP; unico en toda la plataforma para resolver el tenant en el webhook y detectar cuentas ya vinculadas';
comment on column mercadopago_connections.access_token_enc is 'Access Token propio del comercio cifrado con AES-256-GCM; nunca se guarda ni se devuelve en claro';
comment on column mercadopago_connections.webhook_secret_enc is 'Clave secreta del webhook de la aplicacion MP, cifrada; NULL hasta que se cargue (se usa en la entrega 3)';
comment on column mercadopago_connections.mp_nickname is 'Nickname de la cuenta en users/me; solo para mostrar a que cuenta quedo conectado el comercio';
comment on column mercadopago_connections.mp_site_id is 'site_id de users/me (MLA, MLB...); dato informativo no sensible';
comment on column mercadopago_connections.status is 'connected (se ofrece al cliente) o disconnected (activo en config pero no se ofrece; hay que recargar credenciales)';
comment on column mercadopago_connections.connected_by is 'Usuario que cargo las credenciales; rastro de la ultima conexion';
comment on column mercadopago_connections.connected_at is 'Momento de la ultima conexion';
comment on column mercadopago_connections.updated_at is 'Ultimo cambio de credenciales o de estado';
comment on constraint uq_mercadopago_mp_user_id on mercadopago_connections is 'Un user_id de Mercado Pago solo puede estar vinculado a un comercio';
