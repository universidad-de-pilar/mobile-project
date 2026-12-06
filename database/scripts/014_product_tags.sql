-- etiquetas de plataforma del producto y su vinculo por producto y tenant; idempotente

-- Referencia global, sin tenant_id (excepcion a "toda tabla de negocio lleva tenant_id", como permissions).
create table if not exists tags (
    code VARCHAR(32) PRIMARY KEY,
    label_es VARCHAR(80) NOT NULL,
    icon VARCHAR(40),
    color VARCHAR(20) NOT NULL DEFAULT 'accent',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_tags_code_format CHECK (code ~ '^[a-z0-9_]+$'),
    CONSTRAINT ck_tags_label_es CHECK (length(btrim(label_es)) >= 1),
    CONSTRAINT ck_tags_icon CHECK (icon IS NULL OR icon IN ('leaf', 'nutrition', 'flame', 'sparkles', 'trending_up')),
    CONSTRAINT ck_tags_color CHECK (color IN ('accent', 'success', 'danger'))
);

comment on table tags is 'Etiquetas de plataforma del producto (Sin TACC, vegano, picante...); referencia global sin tenant_id como permissions y el code es la clave natural';
comment on column tags.code is 'Codigo estable de plataforma sin acentos ni mayusculas; es el valor que viaja en el contrato del API (sin_tacc, vegano, picante...)';
comment on column tags.label_es is 'Etiqueta visible en español que pintan el menu publico y el editor de producto';
comment on column tags.icon is 'Token de icono de una lista permitida; NULL solo en sin_tacc, que se pinta con su imagen PNG oficial';
comment on column tags.color is 'Familia de color semantica del tema (accent, success o danger); el cliente la resuelve a su par soft/text';
comment on column tags.sort_order is 'Orden estable de presentacion y de prioridad cuando la tarjeta recorta las etiquetas';
comment on column tags.is_active is 'FALSE deja de ofrecer la etiqueta en el editor; los productos que ya la tienen la siguen mostrando';

insert into tags (code, label_es, icon, color, sort_order, is_active) values
    ('sin_tacc', 'Sin TACC', NULL, 'accent', 1, TRUE),
    ('vegano', 'Vegano', 'leaf', 'success', 2, TRUE),
    ('vegetariano', 'Vegetariano', 'nutrition', 'success', 3, TRUE),
    ('picante', 'Picante', 'flame', 'danger', 4, TRUE),
    ('nuevo', 'Nuevo', 'sparkles', 'accent', 5, TRUE),
    ('mas_vendido', 'Más vendido', 'trending_up', 'accent', 6, TRUE)
on conflict (code) do nothing;

-- Cuelga de product_id y tenant_id (nunca de store_id): las tablas nuevas no se tocan cuando el catalogo pase al tenant.
create table if not exists product_tags (
    product_id UUID NOT NULL,
    tag_code VARCHAR(32) NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (product_id, tag_code),

    CONSTRAINT fk_product_tags_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE CASCADE,
    CONSTRAINT fk_product_tags_tag FOREIGN KEY (tag_code) REFERENCES tags(code) ON DELETE RESTRICT
);

create index if not exists ix_product_tags_tag on product_tags (tag_code);

comment on table product_tags is 'Etiquetas asignadas a cada producto; una fila por producto y etiqueta, aislada por tenant_id y borrada con el producto';
comment on column product_tags.product_id is 'Producto etiquetado; el borrado del producto borra sus vinculos (ON DELETE CASCADE)';
comment on column product_tags.tag_code is 'Etiqueta aplicada; RESTRICT implementa que una etiqueta en uso no se borra. La PK compuesta impide etiquetas repetidas por producto';
comment on column product_tags.tenant_id is 'Comercio del producto; aislar sin join a products (RNF-012). Siempre coincide con el tenant del producto (lo valida la aplicacion)';
comment on index ix_product_tags_tag is 'Hace barata la comprobacion RESTRICT de la FK a tags cuando en el futuro se borre una etiqueta';

-- Migracion de la marca unica "Sin TACC" a la etiqueta sin_tacc; solo si la columna todavia existe.
do $$
begin
    if exists (
        select 1 from information_schema.columns
        where table_schema = current_schema() and table_name = 'products' and column_name = 'gluten_free'
    ) then
        insert into product_tags (product_id, tenant_id, tag_code)
        select p.product_id, p.tenant_id, 'sin_tacc'
        from products p
        where p.gluten_free = TRUE
        on conflict (product_id, tag_code) do nothing;
    end if;
end $$;

alter table products drop column if exists gluten_free;
