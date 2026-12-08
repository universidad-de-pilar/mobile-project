-- orden y nombre de categoria por menu; backfill desde menu_items; idempotente

-- F4.1-D-1: menu_categories cuelga del menu y de la categoria; la fila existe solo mientras la
-- categoria tenga productos en el menu. Ausencia de fila = se muestra con nombre y orden del tenant.
create table if not exists menu_categories (
    menu_id UUID NOT NULL REFERENCES menus(menu_id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    display_name VARCHAR(80),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (menu_id, category_id),

    CONSTRAINT ck_menu_categories_display_name CHECK (display_name IS NULL OR length(btrim(display_name)) >= 1)
);

create index if not exists ix_menu_categories_category on menu_categories (category_id);

comment on table menu_categories is 'Orden y nombre de una categoria dentro de un menu; la fila existe solo mientras la categoria tenga productos en el menu';
comment on column menu_categories.menu_id is 'Menu al que aplica la personalizacion; el borrado del menu borra sus filas (ON DELETE CASCADE)';
comment on column menu_categories.category_id is 'Categoria personalizada; el borrado de la categoria borra sus filas (ON DELETE CASCADE)';
comment on column menu_categories.tenant_id is 'Comercio; aislar sin join a menus/categories (RNF-012)';
comment on column menu_categories.sort_order is 'Orden de la categoria dentro del menu; en el backfill copia categories.sort_order y al guardar la posicion del arreglo';
comment on column menu_categories.display_name is 'Nombre propio de la categoria en este menu; NULL = usar el nombre del tenant';
comment on index ix_menu_categories_category is 'Hace barata la comprobacion CASCADE al borrar una categoria';

-- Backfill: una fila por categoria distinta presente en los items del menu, con el orden del tenant
-- y sin nombre propio. Tras este paso el catalogo publico y GET /categories?store_id no cambian.
insert into menu_categories (menu_id, category_id, tenant_id, sort_order, display_name)
select mi.menu_id, p.category_id, mi.tenant_id, c.sort_order, NULL
from menu_items mi
join products p on p.product_id = mi.product_id and p.tenant_id = mi.tenant_id
join categories c on c.category_id = p.category_id and c.tenant_id = p.tenant_id
group by mi.menu_id, p.category_id, mi.tenant_id, c.sort_order
on conflict (menu_id, category_id) do nothing;

-- Poda de huerfanos: categorias del menu sin productos (un borrado de producto las dejo via CASCADE
-- solo en menu_items). Las lecturas derivan de productos presentes, asi que no se muestran igual.
delete from menu_categories mc
where not exists (
    select 1
    from menu_items mi
    join products p on p.product_id = mi.product_id and p.tenant_id = mi.tenant_id
    where mi.menu_id = mc.menu_id and p.category_id = mc.category_id and mi.tenant_id = mc.tenant_id
);

-- Comentario pendiente del indice de categorias (017 lo creo sin comentario; ver modelo-datos.md seccion 7).
comment on index uq_categories_tenant_name is 'Impone nombre de categoria unico por tenant sin distinguir mayusculas; reemplaza al indice por local';
