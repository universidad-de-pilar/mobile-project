-- menus por tenant asociados a locales + estado agotado por local; migra el catalogo del local al tenant; idempotente

-- F4-D-3: menus, menu_stores y menu_items. Solo productos; las categorias del catalogo publico se derivan de ellos.
-- F4-D-1: lo unico por local es "agotado" (product_store_sold_out); ausencia de fila = disponible.

create table if not exists menus (
    menu_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    name VARCHAR(80) NOT NULL CHECK (length(btrim(name)) >= 1),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

create index if not exists ix_menus_tenant on menus (tenant_id);

comment on table menus is 'Menu del tenant; elige que productos se ofrecen y se asocia a uno o mas locales (menu_stores). Sin menu asignado, el local tiene catalogo vacio';
comment on column menus.tenant_id is 'Comercio dueno del menu; aislar sin join a menu_stores (RNF-012)';
comment on column menus.name is 'Nombre visible en el backoffice; no es unico (como playlists.name)';
comment on index ix_menus_tenant is 'Sirve el listado de menus del backoffice y el filtro por tenant';

create table if not exists menu_stores (
    menu_id UUID NOT NULL REFERENCES menus(menu_id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (menu_id, store_id)
);

create unique index if not exists uq_menu_stores_store on menu_stores (store_id);

comment on table menu_stores is 'Asignacion de un menu a locales; un local tiene a lo sumo un menu y un menu puede servir a varios locales';
comment on column menu_stores.menu_id is 'Menu asignado; el borrado del menu quita sus asignaciones (ON DELETE CASCADE)';
comment on column menu_stores.store_id is 'Local al que aplica el menu; el borrado del local quita sus asignaciones (ON DELETE CASCADE)';
comment on column menu_stores.tenant_id is 'Comercio; aislar sin join a menus/stores (RNF-012)';
comment on index uq_menu_stores_store is 'Impone un local por menu y resuelve el menu de un local en el catalogo publico y en el pedido';

create table if not exists menu_items (
    menu_id UUID NOT NULL REFERENCES menus(menu_id) ON DELETE CASCADE,
    product_id UUID NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (menu_id, product_id)
);

create index if not exists ix_menu_items_product on menu_items (product_id);

comment on table menu_items is 'Productos incluidos en un menu, en orden; las categorias del catalogo publico se derivan de ellos';
comment on column menu_items.menu_id is 'Menu al que pertenece el producto; el borrado del menu borra sus items (ON DELETE CASCADE)';
comment on column menu_items.product_id is 'Producto incluido; el borrado del producto lo quita de todos sus menus (ON DELETE CASCADE)';
comment on column menu_items.tenant_id is 'Comercio; aislar sin join a menus/products (RNF-012)';
comment on column menu_items.sort_order is 'Orden del producto dentro del menu; la API reemplaza la lista y deja el orden del arreglo';
comment on index ix_menu_items_product is 'Hace barata la comprobacion CASCADE al borrar un producto y la busqueda de menus que lo incluyen';

create table if not exists product_store_sold_out (
    product_id UUID NOT NULL REFERENCES products(product_id) ON DELETE CASCADE,
    store_id UUID NOT NULL REFERENCES stores(store_id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (product_id, store_id)
);

create index if not exists ix_product_store_sold_out_store on product_store_sold_out (store_id);

comment on table product_store_sold_out is 'Estado agotado por local; ausencia de fila = disponible. Es lo unico que se conserva por local con el catalogo en el tenant (F4-D-1)';
comment on column product_store_sold_out.product_id is 'Producto agotado en ese local; el borrado del producto borra sus estados (ON DELETE CASCADE)';
comment on column product_store_sold_out.store_id is 'Local donde esta agotado; el borrado del local borra sus estados (ON DELETE CASCADE)';
comment on column product_store_sold_out.tenant_id is 'Comercio; aislar sin join a products/stores (RNF-012)';
comment on index ix_product_store_sold_out_store is 'Sirve el filtro "agotado en este local" del catalogo publico y del pedido';

-- F4-D-2: sin fusion. Si dentro de un tenant dos categorias comparten nombre, abortar con un error claro.
do $$
declare
    colisiones integer;
begin
    select count(*) into colisiones from (
        select tenant_id, lower(name)
        from categories
        group by tenant_id, lower(name)
        having count(*) > 1
    ) c;
    if colisiones > 0 then
        raise exception 'Hay categorias con nombre repetido dentro de un tenant; renombrarlas antes de aplicar 017';
    end if;
end $$;

-- Migracion de datos: solo la primera vez (mientras products.store_id exista).
do $$
declare
    s record;
    nuevo_menu uuid;
begin
    if exists (
        select 1 from pg_attribute a
        where a.attrelid = to_regclass('products') and a.attname = 'store_id' and not a.attisdropped
    ) then
        -- Un menu por local existente, con exactamente sus productos actuales (mismo product_id/sku).
        -- Si el local ya figura en menu_stores (corrida manual sin --single-transaction), se omite.
        for s in select store_id, tenant_id, name from stores order by created_at, store_id loop
            if not exists (select 1 from menu_stores where store_id = s.store_id) then
                insert into menus (tenant_id, name) values (s.tenant_id, left(s.name, 80)) returning menu_id into nuevo_menu;
                insert into menu_stores (menu_id, store_id, tenant_id) values (nuevo_menu, s.store_id, s.tenant_id);
                insert into menu_items (menu_id, product_id, tenant_id, sort_order)
                select nuevo_menu, p.product_id, p.tenant_id, p.sort_order
                from products p
                where p.store_id = s.store_id
                order by p.sort_order, p.name, p.product_id;
            end if;
        end loop;

        -- Los productos no disponibles pasan a estar agotados en su local actual.
        insert into product_store_sold_out (product_id, store_id, tenant_id)
        select product_id, store_id, tenant_id from products where is_available = false
        on conflict (product_id, store_id) do nothing;
    end if;
end $$;

-- El nombre de categoria pasa a ser unico por tenant (antes por local).
drop index if exists uq_categories_store_name;
create unique index if not exists uq_categories_tenant_name on categories (tenant_id, lower(name));

-- El catalogo deja de colgar del local; el orden de producto pasa a menu_items.sort_order.
drop index if exists ix_products_store_available;
alter table products drop constraint if exists products_store_id_fkey;
alter table products drop column if exists store_id;
alter table products drop column if exists is_available;
alter table products drop column if exists sort_order;

alter table categories drop constraint if exists categories_store_id_fkey;
alter table categories drop column if exists store_id;

-- Permisos de menus (owner; no employee) y de agotado (owner y employee; F4-N1).
insert into permissions (code, description) values
    ('menus:read', 'Ver menus'),
    ('menus:create', 'Crear menus'),
    ('menus:update', 'Editar menus, sus items y sus locales asignados'),
    ('menus:delete', 'Eliminar menus'),
    ('products:availability', 'Marcar agotado en los locales asignados')
on conflict (code) do nothing;

insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code in ('menus:read', 'menus:create', 'menus:update', 'menus:delete')
where r.name in ('root', 'owner')
on conflict do nothing;

insert into roles_permissions (role_id, permission_id)
select r.role_id, p.permission_id
from roles r
join permissions p on p.code = 'products:availability'
where r.name in ('root', 'owner', 'employee')
on conflict do nothing;
