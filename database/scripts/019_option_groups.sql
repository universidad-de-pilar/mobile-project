-- grupos de opciones (variantes y modificadores) + order_items jerarquico; idempotente

-- F5-D-1: option_groups, options y product_option_groups, de tenant. Obligatorio = min_select >= 1.
-- F5-D-2: variante = grupo kind='variant', unico, obligatorio y con price_delta >= 0 sobre el precio vigente F3.
-- F5-D-3: delta >= 0; quitar ingrediente = opcion con delta 0; max_quantity 1..10; hija = opcion x padre.
-- F5-D-5/D8: order_items con lineas padre e hijas (line_type, parent_line_number, snapshots de grupo/opcion).

create table if not exists option_groups (
    group_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    name VARCHAR(80) NOT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'modifier',
    selection_type VARCHAR(10) NOT NULL DEFAULT 'multiple',
    min_select SMALLINT NOT NULL DEFAULT 0,
    max_select SMALLINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_option_groups_name CHECK (length(btrim(name)) >= 1),
    CONSTRAINT ck_option_groups_kind CHECK (kind IN ('variant', 'modifier')),
    CONSTRAINT ck_option_groups_selection_type CHECK (selection_type IN ('single', 'multiple')),
    CONSTRAINT ck_option_groups_min_select CHECK (min_select >= 0),
    CONSTRAINT ck_option_groups_max_select CHECK (max_select >= 1),
    CONSTRAINT ck_option_groups_min_le_max CHECK (min_select <= max_select),
    CONSTRAINT ck_option_groups_single_max CHECK (selection_type <> 'single' OR max_select = 1),
    CONSTRAINT ck_option_groups_variant CHECK (kind <> 'variant' OR (selection_type = 'single' AND min_select = 1 AND max_select = 1))
);

create index if not exists ix_option_groups_tenant on option_groups (tenant_id);

comment on table option_groups is 'Grupo de opciones reutilizable entre productos (modificador o variante); las reglas min/max viven aqui y la asignacion en product_option_groups';
comment on column option_groups.tenant_id is 'Comercio dueno del grupo; aislar sin join a product_option_groups (RNF-012)';
comment on column option_groups.name is 'Nombre visible del grupo; no es unico (como playlists.name)';
comment on column option_groups.kind is 'variant = grupo de tamanos (unico y obligatorio por producto); modifier = modificadores. Una variante es un grupo, no una entidad propia (F5-D-2)';
comment on column option_groups.selection_type is 'single = a lo sumo una opcion por unidad del padre; multiple = hasta max_select opciones distintas';
comment on column option_groups.min_select is 'Minimo de opciones distintas a elegir; >= 1 implica obligatorio. Cuenta opciones distintas, no cantidades';
comment on column option_groups.max_select is 'Maximo de opciones distintas; >= 1. single fuerza max_select = 1';
comment on index ix_option_groups_tenant is 'Sirve el listado de grupos del backoffice y el filtro por tenant';

create table if not exists options (
    option_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    name VARCHAR(80) NOT NULL,
    price_delta NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    max_quantity SMALLINT NOT NULL DEFAULT 1,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_options_name CHECK (length(btrim(name)) >= 1),
    CONSTRAINT ck_options_price_delta CHECK (price_delta >= 0),
    CONSTRAINT ck_options_max_quantity CHECK (max_quantity BETWEEN 1 AND 10),
    CONSTRAINT fk_options_group FOREIGN KEY (group_id) REFERENCES option_groups(group_id) ON DELETE CASCADE
);

create index if not exists ix_options_group on options (group_id);

comment on table options is 'Opcion de un grupo: texto + recargo, sin product_id. El delta se suma al precio vigente del producto (F5-D-2/D-3)';
comment on column options.group_id is 'Grupo al que pertenece la opcion; el borrado del grupo borra sus opciones (ON DELETE CASCADE)';
comment on column options.tenant_id is 'Comercio; aislar sin join a option_groups (RNF-012). Siempre coincide con el tenant del grupo (lo valida la aplicacion)';
comment on column options.name is 'Nombre visible de la opcion; viaja como product_name en las lineas hijas del pedido (snapshot)';
comment on column options.price_delta is 'Recargo >= 0 sobre el precio vigente; 0 = quitar ingrediente u opcion incluida. Viaja como string de 2 decimales';
comment on column options.is_default is 'Pre-seleccion de UI; el servidor NO completa selecciones faltantes. A lo sumo una por grupo (validado en la aplicacion)';
comment on column options.max_quantity is 'Cantidad maxima de esta opcion POR UNIDAD del padre (1 = no cuantificable); la cantidad de la linea hija es opcion x padre';
comment on column options.is_active is 'FALSE la oculta del catalogo publico y el servidor la rechaza al pedir (409 option_unavailable); se conserva para no romper edicion ni historial';
comment on column options.sort_order is 'Orden de la opcion dentro del grupo; el orden del arreglo al guardar es el sort_order';
comment on index ix_options_group is 'Sirve la lectura por lote group_id = ANY(...) y la comprobacion CASCADE';

create table if not exists product_option_groups (
    product_id UUID NOT NULL,
    group_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (product_id, group_id),

    CONSTRAINT fk_product_option_groups_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
    CONSTRAINT fk_product_option_groups_group FOREIGN KEY (group_id) REFERENCES option_groups(group_id) ON DELETE RESTRICT
);

create index if not exists ix_product_option_groups_group on product_option_groups (group_id);

comment on table product_option_groups is 'Asignacion de un grupo a un producto, con orden por producto; sin overrides de reglas (viven en el grupo, F5-D-1)';
comment on column product_option_groups.product_id is 'Producto al que se asigna el grupo; el borrado del producto borra sus asignaciones (ON DELETE CASCADE)';
comment on column product_option_groups.group_id is 'Grupo asignado; ON DELETE RESTRICT implementa que un grupo en uso no se borra (409 OPTION_GROUP_IN_USE, F5-N1)';
comment on column product_option_groups.tenant_id is 'Comercio; aislar sin join a products/option_groups (RNF-012)';
comment on column product_option_groups.sort_order is 'Orden del grupo dentro del producto; el orden del arreglo al guardar es el sort_order (patron menu_items)';
comment on index ix_product_option_groups_group is 'Hace barata la comprobacion RESTRICT al borrar un grupo y la lectura por lote producto -> grupos';

-- order_items jerarquico: lineas padre (product) e hijas (option; combo_child reservado para F6).
alter table order_items add column if not exists line_type VARCHAR(15) NOT NULL DEFAULT 'product';
alter table order_items add column if not exists parent_line_number SMALLINT;
alter table order_items add column if not exists group_id UUID;
alter table order_items add column if not exists group_name VARCHAR(80);
alter table order_items add column if not exists option_id UUID;

alter table order_items drop constraint if exists ck_order_items_line_type;
alter table order_items add constraint ck_order_items_line_type check (line_type in ('product', 'option', 'combo_child'));

alter table order_items drop constraint if exists ck_order_items_parent;
alter table order_items add constraint ck_order_items_parent check (parent_line_number is null or parent_line_number < line_number);

alter table order_items drop constraint if exists ck_order_items_group_name;
alter table order_items add constraint ck_order_items_group_name check (line_type <> 'option' or group_name is not null);

-- Recargo 0 (quitar ingrediente) y cantidad hija (opcion x padre, hasta 50x10=500).
-- Se eliminan tambien los nombres nuevos para que correr el script dos veces no falle.
alter table order_items drop constraint if exists order_items_unit_price_check;
alter table order_items drop constraint if exists ck_order_items_unit_price;
alter table order_items add constraint ck_order_items_unit_price check (unit_price >= 0);

alter table order_items drop constraint if exists order_items_quantity_check;
alter table order_items drop constraint if exists ck_order_items_quantity;
alter table order_items add constraint ck_order_items_quantity check (quantity >= 1);

-- FK self-referencial: el padre se numera antes que sus hijas; al borrar la orden caen por el CASCADE de orders.
alter table order_items drop constraint if exists fk_order_items_parent;
alter table order_items add constraint fk_order_items_parent
    foreign key (order_id, parent_line_number) references order_items (order_id, line_number) on delete cascade;

alter table order_items drop constraint if exists fk_order_items_group;
alter table order_items add constraint fk_order_items_group
    foreign key (group_id) references option_groups(group_id) on delete set null;

alter table order_items drop constraint if exists fk_order_items_option;
alter table order_items add constraint fk_order_items_option
    foreign key (option_id) references options(option_id) on delete set null;

comment on column order_items.line_type is 'Discrimina la linea: product (padre), option (hija) o combo_child (reservado F6). Las filas existentes quedan product por el default';
comment on column order_items.parent_line_number is 'Linea padre de esta hija; NULL en lineas de producto. El CHECK parent < line impide ciclos y asegura numeracion depth-first';
comment on column order_items.group_id is 'Grupo de opciones de origen; pasa a NULL si se borra el grupo. El snapshot viaja en group_name';
comment on column order_items.group_name is 'Snapshot del nombre del grupo al momento del pedido (solo lineas option)';
comment on column order_items.option_id is 'Opcion de origen; pasa a NULL si se borra la opcion. El nombre se snapshotiza en product_name';
comment on column order_items.product_name is 'Snapshot generico del nombre: del producto en lineas product/combo_child, de la opcion en lineas option';
comment on column order_items.unit_price is 'Snapshot del precio: vigente F3 en el padre, price_delta en la hija; >= 0 para admitir quitar ingrediente';
comment on column order_items.quantity is 'Cantidad: 1 a 50 en el padre (tope del DTO), opcion x padre en la hija; >= 1';

-- Permisos de grupos de opciones (root y owner; el empleado lee via products:read).
insert into permissions (code, description) values
    ('option_groups:read', 'Ver grupos de opciones'),
    ('option_groups:create', 'Crear grupos de opciones'),
    ('option_groups:update', 'Editar grupos de opciones'),
    ('option_groups:delete', 'Eliminar grupos de opciones')
on conflict (code) do nothing;

insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code in ('option_groups:read', 'option_groups:create', 'option_groups:update', 'option_groups:delete')
where r.name in ('root', 'owner')
on conflict do nothing;
