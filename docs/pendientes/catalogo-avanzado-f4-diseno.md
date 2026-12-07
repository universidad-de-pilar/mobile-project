# Catálogo avanzado, F4: diseño de menús por tenant asociados a locales

Estado: análisis aprobado (`docs/pendientes/catalogo-avanzado-f4-analisis.md`, decisiones F4-D-1 a F4-D-6); diseño aprobado con F4-N1 a F4-N5 e implementado en las entregas E1 (script `017` y backend), E2 (backoffice mobile) y E3 (autopedido y documentación), revisado y sin commitear, pendiente de validación del usuario. Plan general en `docs/pendientes/catalogo-avanzado.md`. Ejecuta D2 (el catálogo pasa del local al tenant) y resuelve D10 (lo único por local es "agotado"). Reutiliza la forma de diseño de F2 y F3 (`catalogo-avanzado-f3-diseno.md`), que ya están implementados, revisados y commiteados.

Nota de aplicación de scripts: por decisión del usuario, en este proyecto los scripts se corren a mano (no con `db:apply`); el procedimiento y las verificaciones están en `docs/modelo-datos.md`, sección 8. El script `017` sigue la convención de `014`–`016` (idempotente, sin `BEGIN/COMMIT` dentro del archivo) y la sección 3.5 documenta cómo correrlo a mano de forma atómica.

## 1. Objetivo y alcance

Mover el catálogo del local al tenant: productos y categorías dejan de colgar de `store_id` y pasan a ser del tenant; un **menú** (a nivel tenant) elige qué productos se ofrecen y se asocia a uno o más locales. Lo único que queda por local es el estado "agotado". El catálogo público y el alta de pedido siguen leyendo por local, pero ahora derivan del menú asignado a ese local y de las filas de agotado.

### Incluido

- Tablas `menus`, `menu_stores`, `menu_items` y `product_store_sold_out` en el script `017`, con la migración de datos aprobada (F4-D-2).
- Quitar `products.store_id`, `products.is_available` y `products.sort_order`, y `categories.store_id`; reemplazar `uq_categories_store_name` por `uq_categories_tenant_name` y eliminar `ix_products_store_available`.
- `POST/PATCH /products` y `POST/PATCH /categories` sin `store_id`; `GET /products` y `GET /categories` con `store_id` opcional (obligatorio para empleado).
- Rutas `/menus` (CRUD + reemplazo de items y de locales asignados) y `PUT /products/:id/stores/:storeId/availability` (agotado por local), con permisos nuevos.
- Catálogo público y alta de pedido con la consulta por menú + agotado, manteniendo ruta, forma, `ETag` estable y lecturas por lote sin N+1.
- Backoffice: selector de local persistido por tenant (F4-D-6), editor de menús y toggle de agotado por local; el editor de producto pierde "Disponible para pedir".
- Autopedido: sin cambio de forma; solo revalida el comportamiento de los errores 409 (mismas razones que hoy).

### Excluido

- Fusión de productos o categorías repetidos entre locales (F4-D-2: se migran tal cual; colisión de nombres aborta el script).
- Horarios de menú: la disponibilidad por día y horario sigue en F2 (producto y categoría).
- Precio por local e imagen por local: el precio sigue en `products.price`/`product_prices` y la imagen en `products.image_path`, compartidos (F4-D-1).
- Cambios a `order_items`, WhatsApp, Mercado Pago o métricas: siguen usando el snapshot (`orders/domain/whatsapp-message.ts:53`, `payments/application/create-mercadopago-checkout.use-case.ts:73`, `metrics/infraestructure/postgre-metrics.repository.ts:49,54`).
- Variantes, modificadores y combos (F5/F6) y cualquier otra entidad fuera del alcance aprobado.

## 2. Decisiones

Las seis decisiones de fase están resueltas en el análisis (F4-D-1 a F4-D-6). En resumen: solo "agotado" por local con tabla propia; sin fusión de productos (mismo `product_id`/`sku`), un menú por local con sus productos y aborto ante colisión de nombres de categoría por tenant; `menus`/`menu_stores`/`menu_items` con un local por menú y muchos locales por menú; API sin `store_id` en el alta y con `store_id` opcional en las lecturas; tres entregas (E1 script + backend, E2 backoffice, E3 autopedido); y selector global de local en E2.

Las decisiones **nuevas** de este diseño (F4-N1 a F4-N4) están en la sección 10, con alternativas y recomendación.

## 3. Modelo de datos

### 3.1 `menus`

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | `gen_random_uuid()` | PK |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `name` | VARCHAR(80) | no | | CHECK `length(btrim(name)) >= 1` |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

El nombre no es único (como `playlists.name`, `001_schema.sql:163`). Índice `ix_menus_tenant (tenant_id)` para el listado del backoffice.

### 3.2 `menu_stores`

Asignación de un menú a locales. Un local tiene **a lo sumo un menú**; un menú puede servir a varios locales.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1), FK `menus(menu_id) ON DELETE CASCADE` |
| `store_id` | UUID | no | | PK (parte 2), FK `stores(store_id) ON DELETE CASCADE`; UNIQUE `uq_menu_stores_store (store_id)` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

`uq_menu_stores_store` impone "un local, un menú" y es el índice de la consulta caliente que resuelve el menú de un local en el catálogo público y en el alta de pedido. La PK compuesta `(menu_id, store_id)` impide repetir un local dentro del mismo menú. `tenant_id` se repite para aislar sin join al dueño (RNF-012), igual que el resto de tablas hijas.

### 3.3 `menu_items`

Productos incluidos en un menú, en orden. Solo productos: las categorías del catálogo público se derivan de ellos (F4-D-3).

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1), FK `menus(menu_id) ON DELETE CASCADE` |
| `product_id` | UUID | no | | PK (parte 2), FK `products(product_id) ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `sort_order` | INTEGER | no | `0` | |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

La PK compuesta `(menu_id, product_id)` impide repetir un producto en un menú y sirve la lectura de los items de un menú en orden. `ix_menu_items_product (product_id)` hace barata la comprobación `CASCADE` al borrar un producto y la búsqueda de menús que lo incluyen. El borrado del producto lo quita de todos sus menús (`ON DELETE CASCADE`); el borrado del menú borra sus items.

### 3.4 `product_store_sold_out`

Estado "agotado" por local. **Ausencia de fila = disponible** (F4-D-1).

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1), FK `products(product_id) ON DELETE CASCADE` |
| `store_id` | UUID | no | | PK (parte 2), FK `stores(store_id) ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

`ix_product_store_sold_out_store (store_id)` sirve el filtro "agotado en este local" del catálogo público y del pedido (lectura por lote `store_id` + `product_id = ANY(...)`). Marcar agotado = `INSERT`, desmarcar = `DELETE`; ambos idempotentes con la PK.

### 3.5 Script `017`

`database/scripts/017_menus.sql`. Crea las cuatro tablas, sus índices y comentarios; valida colisiones; migra los datos; reemplaza índices; quita columnas; siembra los permisos nuevos. Idempotente y **sin** `BEGIN/COMMIT` dentro del archivo (convención de `014`–`016`). Orden de pasos (cada paso es idempotente por sí mismo):

1. Crear `menus`, `menu_stores`, `menu_items` y `product_store_sold_out` con `CREATE TABLE IF NOT EXISTS` e `CREATE INDEX IF NOT EXISTS`.
2. **Guard de colisión de nombres de categoría** (F4-D-2): bloquear con `RAISE EXCEPTION` si en algún tenant hay dos categorías con el mismo `lower(name)`. Corre **antes** de crear `uq_categories_tenant_name`.
3. **Migración de datos**, protegida por un guard `if exists (products.store_id)`: un menú por local (nombre = nombre del local, truncado a 80), su vínculo en `menu_stores` y sus productos actuales en `menu_items` con el `sort_order` preservado; los `is_available = false` generan una fila en `product_store_sold_out`. El guard hace que la segunda corrida (sin `store_id`) no reintente la migración.
4. Reemplazo de índice de categorías: `DROP INDEX IF EXISTS uq_categories_store_name` + `CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_tenant_name ON categories (tenant_id, lower(name))`.
5. Quitar columnas: `DROP CONSTRAINT IF EXISTS products_store_id_fkey` / `categories_store_id_fkey` y luego `DROP COLUMN IF EXISTS store_id`, `is_available`, `sort_order` de `products` y `store_id` de `categories`; `DROP INDEX IF EXISTS ix_products_store_available`.
6. Siembra de permisos: `menus:read`, `menus:create`, `menus:update`, `menus:delete` (otorgados a `root` y `owner`, no a `employee`), y `products:availability` (otorgado a `root`, `owner` y `employee`; F4-N1, sección 10).

#### DDL completo del script `017`

```sql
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
```

#### Cómo correrlo a mano

La base de desarrollo no usa `db:apply`: el usuario aplica el script a mano (sección 3.5 del análisis). El `017` se aplica **antes de desplegar el backend nuevo**: el backend de F4 ya no lee `products.store_id` ni `is_available`, así que el script debe estar aplicado cuando esa versión arranca. Antes de correrlo:

1. **Backup** del esquema o de la base (por ejemplo `pg_dump -Fc`), porque `017` es destructivo (borra columnas y datos derivados de ellas).
2. Correrlo **en una sola transacción** para que la validación de colisiones y la migración queden atómicas:
   ```bash
   psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/017_menus.sql
   ```
   `--single-transaction` (`-1`) envuelve todo el archivo en `BEGIN/COMMIT`; si la guard de colisión dispara, no se aplica ningún cambio.
3. **Verificaciones posteriores** (sobre la base migrada):
   - `select count(*) from menus;` — un menú por local previo.
   - `select count(*) from menu_items;` — igual a la cantidad de productos previos.
   - `select count(*) from product_store_sold_out;` — igual a los `is_available = false` previos.
   - `select count(*) from information_schema.columns where table_name in ('products','categories') and column_name = 'store_id';` — `0` (columna eliminada).
   - `select count(*) from products where store_id is not null;` — debe fallar (la columna ya no existe).

### 3.6 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ menus : "crea"
    menus ||--o{ menu_stores : "asignado a"
    stores ||--o{ menu_stores : "recibe"
    menus ||--o{ menu_items : "contiene"
    products ||--o{ menu_items : "incluido en"
    products ||--o{ product_store_sold_out : "agotado en"
    stores ||--o{ product_store_sold_out : "agotado aqui"
    categories ||--o{ products : "agrupa (tenant)"

    menus {
        uuid menu_id PK
        uuid tenant_id FK
        varchar name
    }
    menu_stores {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid store_id PK "UNIQUE: un local, un menu"
        uuid tenant_id FK
    }
    menu_items {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid product_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
        int sort_order
    }
    product_store_sold_out {
        uuid product_id PK "ON DELETE CASCADE"
        uuid store_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
    }
```

## 4. Backend

### 4.1 Módulo `menus` (nuevo)

`backend/src/menus/` con la estructura de capas de `products`/`categories` (api, application, domain, infraestructure, `menus.module.ts`). Reutiliza el patrón de reemplazo de conjunto de `playlists` (`PUT /playlists/:id/items`) y de agenda de pantallas (`PUT /screens/:id/schedule`).

- `MenusController` (rutas en la sección 5).
- Casos de uso: `list-menus`, `get-menu`, `create-menu`, `update-menu`, `delete-menu`, `replace-menu-items`, `replace-menu-stores`.
- `IMenuRepository`: lecturas por lote para resolver el menú de un local (catálogo y pedido) y reemplazo de items/locales en transacción.
- **Concurrencia**: `replace-menu-items` y `replace-menu-stores` arrancan su transacción con `SELECT menu_id FROM menus WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE`. El lock serializa dos reemplazos concurrentes del mismo menú (misma técnica que F3-D-6 para productos, `postgre-product.repository.ts:187-195`). En `replace-menu-stores`, el lock del menú **no** alcanza para impedir que dos menús reclamen el mismo local a la vez: la garantía final es `uq_menu_stores_store`, así que antes de insertar se borran las filas previas de esos `store_id` (`DELETE FROM menu_stores WHERE store_id = ANY(...) AND tenant_id = $tenant`), y un choque residual se traduce en 409.

### 4.2 `products`

- `Product` pierde `store_id`, `is_available` y `sort_order` (`product.entity.ts:5-14`); `toProductResponse` ya no expone `is_available`. `ProductFilters` pasa de `{ store_id, category_id?, is_available? }` a `{ store_id?, category_id? }` (`product.repository.ts:8-12`).
- `CreateProductData`/`UpdateProductData` pierden `store_id`, `is_available` y `sort_order`; la categoría se valida contra el tenant: `isCategoryOfStore` se reemplaza por `isCategoryOfTenant(tenantId, categoryId)` (`postgre-product.repository.ts:79-85`).
- `findAll` con `store_id`: productos del menú de ese local + flag `sold_out`; sin `store_id`: todos los productos del tenant, ordenados por `name`. Se carga `sold_out` en una consulta por lote (sin N+1).
- `countByStore` se elimina; el tope pasa al menú (sección 4.1). `findCatalog` (catálogo público) cambia a la consulta por menú + agotado (sección 4.4).
- `ListProductsUseCase`: con `store_id`, valida `canAccessStore` (empleado) y devuelve los del menú con `sold_out`; sin `store_id`, lo permite solo a owner/root (un empleado sin `store_id` recibe 403/404 uniforme). `GetProductUseCase` devuelve el producto sin `sold_out` (entidad de tenant).
- `CreateProductUseCase`/`UpdateProductUseCase` dejan de validar local y no exigen `store_id`.

### 4.3 `categories`

- `Category` pierde `store_id` (`category.entity.ts:3-12`). `findAll(tenantId)` sin local (owner) devuelve todas las del tenant; con `store_id` devuelve las categorías que tienen al menos un producto en el menú de ese local, incluidas las que hoy tienen todos sus productos agotados (el backoffice las muestra para poder desmarcarlos).
- `POST /categories` valida unicidad de nombre contra el tenant (índice `uq_categories_tenant_name`); `CATEGORY_NAME_TAKEN` pasa a ser por tenant. `DELETE` con `CATEGORY_HAS_PRODUCTS` contra los productos del tenant (no del local).
- **Carrera de franjas (F4-N2, sección 10)**: `update` bloquea la fila de la categoría con `SELECT ... FOR UPDATE` antes de reemplazar franjas (espejo de F3-D-6).

### 4.4 Catálogo público

`GetPublicCatalogUseCase` mantiene la respuesta; cambia la consulta base. `findCatalog(tenantId, storeId)` pasa a:

```sql
SELECT c.category_id, c.name AS category_name, p.product_id, p.name, p.description, p.price, p.image_path
FROM menu_stores ms
JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
WHERE ms.tenant_id = $1 AND ms.store_id = $2 AND so.product_id IS NULL
ORDER BY c.sort_order, c.name, c.category_id, mi.sort_order, p.name, p.product_id
```

- Un local sin menú (`menu_stores` vacío) devuelve `categories: []` (catálogo vacío). Un producto agotado (`so.product_id` no nulo) se excluye, igual que antes `is_available = false`. Las categorías se derivan de los productos incluidos (sin productos → no aparecen).
- Sin campos de tiempo: el `ETag` SHA-1 (`public-catalog.controller.ts:26`) sigue estable en el tiempo y cambia al editar el menú, el agotado, el producto o la categoría. `Cache-Control: public, max-age=5` y `Vary` intactos.

### 4.5 `orders`

- `placeOrder` mantiene la forma. `findProducts` (`postgre-order.repository.ts:14-20`) pasa de `WHERE store_id` a la consulta por menú + agotado, devolviendo también `sold_out`:

```sql
SELECT p.product_id, p.category_id, p.name, p.price,
       (so.product_id IS NOT NULL) AS sold_out
FROM menu_stores ms
JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
WHERE ms.tenant_id = $1 AND ms.store_id = $2 AND p.product_id = ANY($3::uuid[])
```

- `OrderProduct` gana `sold_out: boolean` y pierde `is_available` (`order.repository.ts:16-22`). En `placeOrder`: producto ausente del menú → `not_found`; `sold_out = true` → `unavailable` (`place-order.ts:39-43`); luego el horario con `is_available: true` (`place-order.ts:69-73`) queda igual. `CreateOrderUseCase` y `CreateBackofficeOrderUseCase` no cambian.

## 5. Contrato de API

Resumen de cambios. Los errores de forma siguen el patrón actual (400 de validación sin `code`; 404 uniforme por RNF-012).

### Esquemas

`Product` (backoffice) pierde `store_id`, `is_available` y `sort_order`; gana `sold_out` (booleano, **solo** cuando se consulta con `store_id`):

```json
{ "product_id": "7c2b…", "category_id": "3f1a…", "name": "Agua 500 ml", "description": "Sin gas",
  "price": "1500.00", "image_url": "/media/…/8e9f….webp", "sku": "AGUA-500",
  "tags": ["sin_tacc"], "slots": [], "prices": [],
  "sold_out": false, "created_at": "…", "updated_at": "…" }
```

`Category` pierde `store_id` (resto igual: `category_id`, `name`, `sort_order`, `slots`, timestamps).

`Menu` / `MenuDetail`:

```json
// Menu (listado)
{ "menu_id": "a1b2…", "name": "Menú Palermo", "store_count": 1, "item_count": 27, "created_at": "…", "updated_at": "…" }

// MenuDetail = Menu + items + stores
{ "menu_id": "a1b2…", "name": "Menú Palermo", "store_count": 1, "item_count": 27, "created_at": "…", "updated_at": "…",
  "items": [ { "product_id": "7c2b…", "name": "Agua 500 ml", "sort_order": 0 } ],
  "stores": [ { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo" } ] }
```

### `/products`

- `GET /products?store_id=&category_id=` — `store_id` **opcional** (obligatorio para empleado); `category_id` opcional. Sin `store_id` (owner/root): todos los productos del tenant, sin `sold_out`. Con `store_id`: los del menú de ese local con `sold_out`, ordenados por `menu_items.sort_order`, `name`. Errores: 404 `STORE_NOT_FOUND` (local de otro tenant o no asignado al empleado).
- `POST /products` — sin `store_id`, sin `is_available`, sin `sort_order`. `category_id` se valida contra el tenant. 201 `Product`. Errores: 400 (forma/monto/topes/etiquetas/precios/franjas), 404 (categoría), 409 `SKU_ALREADY_EXISTS`, 422 `INVALID_PRICE`/`PRICE_OVERLAP`/`INVALID_SLOT`/`SLOT_OVERLAP`. Se elimina `PRODUCT_LIMIT_REACHED` del alta (el tope es por menú).
- `PATCH /products/:productId` — body sin `is_available`, `sort_order` ni `store_id`. Resto igual (reemplazo atómico con `FOR UPDATE`).
- `DELETE /products/:productId` — 204; borra el producto, sus etiquetas/franjas/precios (ya `CASCADE`), sus `menu_items` y sus filas de agotado (nuevos `CASCADE`).
- `PUT /products/:productId/stores/:storeId/availability` — marca/desmarca agotado (F4-N1). Body `{ "sold_out": true|false }` (obligatorio). Idempotente: `true` = `INSERT ... ON CONFLICT DO NOTHING`, `false` = `DELETE`. Valida `isStoreOfTenant` + `canAccessStore`. Respuesta 200 `{ "product_id", "store_id", "sold_out" }`. Errores: 400 (cuerpo), 404 `STORE_NOT_FOUND` / producto, 403 sin permiso.

### `/categories`

- `GET /categories?store_id=` — `store_id` opcional (obligatorio para empleado). Sin: todas las del tenant; con: las categorías con al menos un producto en el menú de ese local. 200. 404 `STORE_NOT_FOUND`.
- `POST /categories` — sin `store_id`. Body `{ "name", "sort_order" }`. 201 `Category`. 409 `CATEGORY_NAME_TAKEN` (nombre repetido **en el tenant**).
- `PATCH /categories/:categoryId` — `name`, `sort_order` y/o `slots`. 409 `CATEGORY_NAME_TAKEN` por tenant; 422 `INVALID_SLOT`/`SLOT_OVERLAP`. Bloquea la fila con `FOR UPDATE` (F4-N2).
- `DELETE /categories/:categoryId` — 204; 409 `CATEGORY_HAS_PRODUCTS` (productos del tenant).

### `/menus` (nuevo)

- `GET /menus` — permiso `menus:read`. 200 arreglo de `Menu` ordenado por `name`.
- `POST /menus` — permiso `menus:create`. Body `{ "name" }` (1 a 80). 201 `Menu` con `store_count: 0`, `item_count: 0`. 400 nombre vacío.
- `GET /menus/:menuId` — permiso `menus:read`. 200 `MenuDetail`. 404 `MENU_NOT_FOUND`.
- `PATCH /menus/:menuId` — permiso `menus:update`. Body `{ "name" }`. 200 `Menu`. 400; 404.
- `DELETE /menus/:menuId` — permiso `menus:delete`. 204. Borra `menu_stores` y `menu_items` por `CASCADE`; los locales quedan sin menú (catálogo vacío). 404.
- `PUT /menus/:menuId/items` — permiso `menus:update`. Reemplaza la lista en una transacción, con `FOR UPDATE` de la fila del menú. Body `{ "product_ids": ["7c2b…", "9a8b…"] }` (0 a 200; el orden del arreglo es el `sort_order`). 200 `MenuDetail`. Errores: 400 (uuid inválido, más de 200), 404 `MENU_NOT_FOUND` / `PRODUCT_NOT_FOUND` (algún producto no es del tenant).
- `PUT /menus/:menuId/stores` — permiso `menus:update`. Reemplaza los locales asignados en una transacción, con `FOR UPDATE` de la fila del menú y `DELETE` previo de las filas de esos `store_id` en otros menús. Body `{ "store_ids": ["9d3e…"] }`. 200 `MenuDetail`. Errores: 400 (uuid), 404 `MENU_NOT_FOUND` / `STORE_NOT_FOUND`, 409 `STORE_HAS_MENU` (choque residual de `uq_menu_stores_store`).

Errores nuevos con nombre: `MENU_NOT_FOUND` (404), `PRODUCT_NOT_FOUND` (404), `STORE_HAS_MENU` (409). Se reutilizan `STORE_NOT_FOUND`, `CATEGORY_NAME_TAKEN` (ahora por tenant), `CATEGORY_HAS_PRODUCTS`, `SKU_ALREADY_EXISTS` y los de F1–F3.

### Catálogo público y pedido

Sin cambios de ruta ni de forma. `GET /public/stores/:storeSlug/catalog` devuelve los productos del menú del local no agotados (agrupados por categorías derivadas); local sin menú → `categories: []`. `POST /public/stores/:storeSlug/orders` y `POST /orders` devuelven 409 `PRODUCTS_UNAVAILABLE` con `reason: "not_found"` (fuera del menú) o `"unavailable"` (agotado), además del `"out_of_schedule"` existente.

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas.

### 6.1 Selector de local (F4-D-6, E2)

- `SessionContext` deja de fijar `store = me?.stores[0]` (`SessionContext.tsx:214`): gana un estado `activeStoreId`, persistido por tenant en una clave nueva (`mostrador.active-store`, espejo de `mostrador.active-tenant` en `lib/active-tenant.ts`). `store` pasa a ser el local elegido (`me.stores.find(s => s.store_id === activeStoreId)`), con fallback al primero si el guardado no está en la lista.
- Un selector en el `TopBar` del backoffice (visible cuando `me.stores.length > 1`) permite cambiar de local y persiste la elección; al cambiar se recargan catálogo, órdenes y métricas (que hoy derivan de `store.store_id`).
- `refresh()` (tras renombrar un local) recarga `/me` sin perder el local elegido.

### 6.2 Tipos y normalización (`admin-api.ts`)

- `Category` pierde `store_id`; `Product` pierde `store_id`, `is_available` y `sort_order` y gana `sold_out?: boolean` (solo en listados por local).
- `ProductInput` pierde `is_available` y `sort_order`. `createProduct`/`updateProduct` dejan de enviar `store_id`/`is_available`/`sort_order`; `listProducts` envía `store_id` (desde el selector) y normaliza `sold_out`.
- Nuevos: `listMenus`, `createMenu`, `getMenu`, `renameMenu`, `deleteMenu`, `saveMenuItems`, `saveMenuStores`, `setProductSoldOut`.

### 6.3 Editor de menús (E2)

Pantalla nueva en el tab Catálogo (o una sección "Menús") para owner/root (permiso `menus:*`):

- Lista de menús con `store_count`/`item_count`; alta, renombre y borrado.
- Editor de un menú: selector de locales asignados (`PUT /menus/:id/stores`) y lista ordenable de productos (`PUT /menus/:id/items`) con búsqueda sobre los productos del tenant (`GET /products` sin `store_id`), reordenar y quitar; tope 200 con aviso local.

### 6.4 Toggle de agotado (E2)

- En el listado de catálogo (`catalogo/index.tsx`), el `onToggleAvailable` pasa a ser el toggle de agotado por local: llama a `setProductSoldOut(store.store_id, product.product_id, sold_out)` y pinta `sold_out` (`catalogo/index.tsx:117-139,191`). Se habilita con `products:availability` (empleado incluido; F4-N1) en lugar de `products:update`.
- El editor de producto (`product-editor.tsx:512-516`) **quita** la sección "Disponible para pedir" (el `is_available` ya no existe); el campo `available` y su envío desaparecen.
- El alta de órdenes (`new-order-form.tsx`) sigue leyendo el catálogo por local y hereda el `store_id` del selector; la disponibilidad pasa a leerse de `sold_out` en lugar de `is_available`.
- La pestaña Catálogo del owner/root muestra todos los productos del tenant y marca los que no están en el menú del local activo (F4-N5).

### 6.5 Autopedido (E3)

Sin cambios de contrato: `api.ts` no cambia. Solo se revalidan los errores 409 (`not_found`/`unavailable`/`out_of_schedule`) en el carrito y en la confirmación, que ya los manejan (`confirm.tsx`, `cart-availability` de F2/F3). El catálogo público normaliza igual (los productos ya no traen `is_available`).

## 7. Flujos

### 7.1 Resolución del catálogo por local (pública y backoffice)

```mermaid
flowchart TD
    A[store_id del local] --> B{menu_stores tiene fila?}
    B -- no --> C[catalogo vacio: categories = []]
    B -- si --> D[menu_id]
    D --> E[menu_items del menu, en sort_order]
    E --> F[products por product_id]
    F --> G{product_store_sold_out?}
    G -- fila --> H[excluir: agotado]
    G -- sin fila --> I[incluir]
    I --> J[agrupar por categoria, derivadas de los productos]
```

### 7.2 Alta de pedido con menú + agotado

```mermaid
flowchart TD
    A[items del pedido] --> B[findProducts por menu del local]
    B --> C{producto en menu?}
    C -- no --> D[409 PRODUCTS_UNAVAILABLE reason not_found]
    C -- si --> E{sold_out?}
    E -- si --> F[409 reason unavailable]
    E -- no --> G{horario F2?}
    G -- fuera --> H[409 reason out_of_schedule]
    G -- dentro --> I[unit_price = precio vigente F3]
```

### 7.3 Reemplazo de items o locales (concurrencia)

```mermaid
flowchart TD
    A[PUT /menus/:id/items o /stores] --> B[transaccion: SELECT ... FOR UPDATE fila del menu]
    B --> C{existe y es del tenant?}
    C -- no --> D[404 MENU_NOT_FOUND]
    C -- si --> E[validar product_ids / store_ids del tenant]
    E --> F[DELETE + INSERT (items o stores)]
    F --> G[commit: reemplazo atomico; tope 200 ya validado]
```

### 7.4 Casos borde

- Local sin menú: catálogo vacío (no es error). El backoffice debe asignarle un menú para que venda.
- Borrar un menú con locales asignados: `CASCADE` quita `menu_stores` y `menu_items`; los locales quedan sin menú (F4-N3, sección 10).
- Borrar un producto que está en menús: `CASCADE` lo quita de todos (`menu_items`); sus pedidos históricos se leen por snapshot (`order_items.product_id ON DELETE SET NULL`, `001_schema.sql:213`).
- Reasignar un local a otro menú: `PUT /menus/:id/stores` borra primero las filas previas de esos `store_id`, evitando el choque de `uq_menu_stores_store`.
- Dos `PUT /menus/:id/items` concurrentes: el `FOR UPDATE` serializa; el último deja su conjunto completo.
- Producto de otro tenant en `PUT /menus/:id/items`: 404 `PRODUCT_NOT_FOUND` (no se guarda nada).

## 8. Pruebas

### Backend

- `backend/test/menus/` (nuevo): casos de uso de CRUD y reemplazo (items/locales) con repositorio simulado; 400 del DTO con más de 200 productos (D-1); 404 `MENU_NOT_FOUND`/`PRODUCT_NOT_FOUND`; 409 `STORE_HAS_MENU`; `FOR UPDATE` en el reemplazo; borrado con `CASCADE`.
- `backend/test/products/`: `create-product`/`update-product` sin `store_id`/`is_available`/`sort_order`; `list-products` con y sin `store_id`; `sold_out` por lote sin N+1; `put-product-store-availability` idempotente con `canAccessStore` (empleado).
- `backend/test/categories/`: `create`/`update`/`delete` por tenant; `CATEGORY_NAME_TAKEN` por tenant; `FOR UPDATE` en `update` (F4-N2).
- `backend/test/products/public-catalog-cache.spec.ts` + caso de uso: catálogo por menú + agotado; `ETag` estable al avanzar el reloj y cambiante al editar el menú/agotado/producto/categoría; local sin menú vacío; lecturas por lote sin N+1.
- `backend/test/orders/place-order.spec.ts`: `not_found` por fuera del menú, `unavailable` por agotado, `out_of_schedule` intacto; `unit_price` vigente (F3) sin cambios.
- `backend/test/roles/route-permissions.spec.ts`: permisos nuevos (`menus:*`, `products:availability`) por rol y por tenant.

### Mobile

- `admin-api` (tipos y normalización de `sold_out`), reglas puras del selector de local (`active-store` espejo de `active-tenant`), `product-rules.test.ts` (sin `is_available`), y tests del editor de menús (reordenar, tope 200). El toggle de agotado y el selector se validan con reglas puras; la UI queda manual.

### `docs/testing.md`

Proponer `HU-37` (menús por tenant asociados a locales) y los TC-334 en adelante. Manuales: script `017` dos veces sobre base limpia y con datos (colisión de nombres, verificación posterior), contrato con backend y base real, UI del selector, editor de menús y toggle de agotado, concurrencia `FOR UPDATE` y fixtures multi-local sintéticos (dos locales por tenant, con productos que se solapan en SKU entre locales para validar que no se fusionan).

## 9. Archivos

- **Database**: `database/scripts/017_menus.sql`.
- **Backend nuevos**: `src/menus/` (api, application, domain, infraestructure, `menus.module.ts`); tests `test/menus/`.
- **Backend modificados**: `products/domain/{product.entity,product.repository}.ts`, `products/infraestructure/postgre-product.repository.ts`, `products/api/dto/product.dto.ts`, `products/application/{create-product,update-product,list-products,get-public-catalog}.use-case.ts`; `categories/domain/{category.entity,category.repository}.ts`, `categories/infraestructure/postgre-category.repository.ts`, `categories/api/dto/category.dto.ts`, `categories/application/{create-category,update-category,list-categories,delete-category}.use-case.ts`; `orders/domain/order.repository.ts`, `orders/infraestructure/postgre-order.repository.ts`, `orders/application/place-order.ts`; `app.module.ts` (registrar `MenusModule`).
- **Mobile nuevos**: `src/app/admin/(tabs)/menus/…` (listado y editor), `src/lib/active-store.ts`, `src/lib/menu-rules.ts` y sus tests.
- **Mobile modificados**: `context/SessionContext.tsx` (selector), `lib/admin-api.ts`, `lib/product-rules.ts` (sin `is_available`), `components/product-editor.tsx` (quitar "Disponible para pedir"), `app/admin/(tabs)/catalogo/index.tsx` (toggle de agotado), `components/admin/product-row.tsx`, `components/admin/new-order-form.tsx` (heredar `store_id`), `components/ui/mostrador/top-bar.tsx` (selector de local).

### Docs a actualizar

- `docs/api.md`: sección `1.9 Menús y agotado por local`; `Product`/`Category` en 5 y 6; nuevas rutas `/menus` y agotado en 6; catálogo público (11) y pedido (9.6 y 11); permisos (12), resumen (13) y diferencias (15).
- `docs/modelo-datos.md`: secciones 5.2 (`stores` intacto), 6.1 (`categories`), 6.2 (`products`), nuevas 6.18–6.21 (`menus`, `menu_stores`, `menu_items`, `product_store_sold_out`), 7 (índices) y 8 (scripts).
- `docs/testing.md`: HU-37 y TC-334+.
- `docs/pendientes/catalogo-avanzado.md`: cerrar D10 (resuelta por F4-D-1) y marcar F4 en las entregas.

### Entregas sugeridas (F4-D-5)

1. **E1 — Backend + DB**: script `017`, módulo `menus`, cambios en `products`/`categories`/`orders`/catálogo público, permisos, tests backend.
2. **E2 — Backoffice mobile**: selector de local, editor de menús, toggle de agotado, quitar "Disponible para pedir", tipos y normalización de `admin-api`.
3. **E3 — Autopedido**: revalidación de errores 409 (sin cambio de forma); documentación y cierre.

## 10. Riesgos, alternativas descartadas y decisiones nuevas

### Decisiones nuevas (aprobadas)

| ID | Decisión | Estado actual | Causa | Alternativas | Recomendación | Efectos | Impacto | Riesgos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F4-N1 | Permiso del toggle de agotado y si lo usa el empleado | APROBADA | El empleado hoy no tiene `products:update` y marcar "agotado" es una operación del local (como `orders:update`). | (a) **Nuevo permiso `products:availability` otorgado a `root`, `owner` y `employee`**, restringido por `canAccessStore`; (b) reutilizar `products:update` (el empleado no lo tiene y es demasiado amplio); (c) no dejar que el empleado marque agotado. | (a): separa la operación del local de la edición del catálogo, sin regalar `products:update`. | Cambia la matriz de permisos (nuevo código y primer permiso de escritura de producto para el empleado). | Bajo en backend; media en la UI (el toggle se habilita según el rol). | Un permiso nuevo mal otorgado dejaría al empleado marcar agotado en locales no asignados: mitigación con `canAccessStore` en el endpoint. |
| F4-N2 | Corregir la carrera de franjas de categoría con `FOR UPDATE` | APROBADA | Deuda de F2: `update` de categoría no bloquea la fila antes de reemplazar franjas (`postgre-category.repository.ts:69-98`), mientras F3-D-6 ya lo hizo para productos. | (a) **Agregar `SELECT ... FOR UPDATE` en `update` de categoría** (trivial, espejo de F3-D-6); (b) dejarlo como está (F4 toca la categoría solo para quitar `store_id`). | (a): es un cambio de tres líneas y aprovecha que F4 ya toca el repositorio de categorías. | Serializa `PATCH /categories/:id` concurrentes. | Bajo. | Ninguno relevante: es la misma técnica ya validada en productos. |
| F4-N3 | Borrar un menú con locales asignados | APROBADA | Un menú puede tener locales; borrarlo los dejaría sin catálogo. | (a) **Permitir el borrado con `CASCADE`** (los locales quedan sin menú = catálogo vacío, estado ya definido); (b) bloquear con 409 `MENU_IN_USE` hasta desasignar. | (a): más simple y "local sin menú = vacío" es un estado legal (F4-D-3). | `DELETE /menus/:id` borra `menu_stores` y `menu_items`. | Bajo. | Borrar un menú por error deja locales sin vender; mitigación: confirmación en la UI y `MENU_IN_USE` como alternativa si se quiere más protección. |
| F4-N4 | Conteo del tope 200 por menú | APROBADA | El tope pasa de "por local" (en `POST /products`) a "por menú" (en `PUT /menus/:id/items`). | (a) **Validar el tamaño del arreglo de `product_ids` (≤ 200) en el DTO + `FOR UPDATE` de la fila del menú**; (b) `count` + `insert` como hoy (no atómico). | (a): con el reemplazo completo bajo `FOR UPDATE`, el conteo es determinista y la carrera del `count-then-insert` desaparece. | Más de 200 productos en `PUT /menus/:id/items` responde 400 desde el DTO (D-1); `PRODUCT_LIMIT_REACHED` deja de usarse. | Bajo. | Ninguno relevante. |
| F4-N5 | Cómo ve el backoffice un producto que no está en el menú del local | APROBADA | Un producto recién creado no está en ningún menú; con el listado por `store_id` desaparecería de la pestaña Catálogo. | (a) **Para owner/root, la pestaña Catálogo lista todos los productos del tenant (`GET /products` sin `store_id`) y los cruza con `GET /products?store_id` del local activo: los ausentes llevan la marca "No está en el menú de este local" y no muestran el toggle de agotado**; se agregan al menú desde el editor de menús, sin rutas nuevas; (b) casilla "Agregar al menú de este local" al crear el producto, con una ruta nueva para agregar un solo producto. | (a): sin rutas nuevas y sin riesgo de pisar la lista del menú desde el editor de producto. | Dos lecturas en la pestaña Catálogo del owner; el empleado sigue viendo solo lo del menú de su local. | Solo mobile (E2). | Paso extra para publicar un producto nuevo; mitigación: la marca enlaza al editor del menú del local. |

Notas de diseño (no PENDIENTE, consecuencias de decisiones ya aprobadas):

- El producto pertenece al menú, no al local: "publicado" = estar en un menú asignado al local. No hay campo de publicación independiente; se eliminó `is_available`.
- El nombre del menú migrado es el del local (truncado a 80); puede haber nombres repetidos (no es único), igual que `playlists`.
- `sold_out` solo viaja cuando se consulta por local: es un estado por local, no una propiedad del producto. El `GET /products/:id` (entidad de tenant) no lo incluye.
- El orden canónico del catálogo público cambia de `p.sort_order` a `mi.sort_order`; el `ETag` sigue determinista porque `menu_items` se ordena por `mi.sort_order, p.name, p.product_id`.

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| La migración de `017` es destructiva (borra columnas y datos derivados) | Pérdida de datos si falla a mitad | Guard de colisión, migración bajo `if exists (store_id)` idempotente, backup previo y corrida con `--single-transaction` (sección 3.5) |
| Colisión de nombres de categoría dentro de un tenant al crear `uq_categories_tenant_name` | Script aborta | Aborto explícito con mensaje claro (F4-D-2); el usuario renombra antes de re-aplicar |
| Dos menús reclaman el mismo local al reasignar | `uq_menu_stores_store` violada | `DELETE` previo de las filas del `store_id` + `FOR UPDATE`; choque residual → 409 `STORE_HAS_MENU` |
| Consulta del catálogo público más cara (joins por menú) | Latencia | `uq_menu_stores_store` e `ix_menu_items_product`; lecturas por lote sin N+1; vigilar `perf/README.md` |
| ETag inestable si el orden no es determinista | Revalidación inútil | Orden `mi.sort_order, p.name, p.product_id` determinista |
| Empleado sin selector correcto opera otro local | Datos cruzados | `store_id` obligatorio para empleado + `canAccessStore` en lecturas y en el agotado |

### Alternativas descartadas

- Conservar `is_available` como "publicado" además del menú: rechazado (F4-D-1), duplicaría la pertenencia y el estado.
- Precio o imagen por local: rechazado (F4-D-1), fuera de alcance.
- Fusionar productos repetidos entre locales: rechazado (F4-D-2), riesgo de romper SKU y pedidos históricos.
- Tabla genérica de "estado por local" con varios estados: rechazado por ahora (F4-D-1 solo pide "agotado"); si mañana se suman estados, se amplía la tabla.
- Bloquear el borrado de menú en uso (409): alternativa viable documentada en F4-N3; se prefiere el `CASCADE` simple.

## 11. Criterios de aceptación

1. Script `017` idempotente y seguro de correr a mano (`--single-transaction`): crea las cuatro tablas con CHECKs, FKs `ON DELETE CASCADE` a los dueños, FK de tenant sin cascade, índices (`uq_menu_stores_store`, `ix_menu_items_product`, `ix_product_store_sold_out_store`, `ix_menus_tenant`) y comentarios; migra un menú por local con sus productos (mismo `product_id`/`sku`) y sus filas de agotado; aborta ante colisión de nombres de categoría por tenant; quita `store_id`/`is_available`/`sort_order` de `products` y `store_id` de `categories`; correrlo dos veces no cambia nada.
2. `POST`/`PATCH /products` y `/categories` sin `store_id`; categoría validada contra el tenant; `CATEGORY_NAME_TAKEN` por tenant; `GET /products` y `GET /categories` con `store_id` opcional (obligatorio para empleado) devuelven lo ofrecido en ese local vía menú + agotado (`sold_out` solo con `store_id`); 404 uniforme por RNF-012.
3. `/menus` CRUD + `PUT /menus/:id/items` y `PUT /menus/:id/stores` bajo `FOR UPDATE`; tope 200 por menú (400 del DTO); 404 `MENU_NOT_FOUND`/`PRODUCT_NOT_FOUND`; 409 `STORE_HAS_MENU`; borrado con `CASCADE` (F4-N3).
4. `PUT /products/:id/stores/:storeId/availability` idempotente con `canAccessStore` (F4-N1); empleado solo en sus locales asignados.
5. Catálogo público y pedido: producto fuera del menú → `not_found`, agotado → `unavailable`, horario y precio vigente (F2/F3) sin cambios; local sin menú → catálogo vacío; `ETag` estable y lecturas por lote sin N+1.
6. Backoffice: selector de local persistido por tenant (F4-D-6); editor de menús; toggle de agotado; el editor de producto sin "Disponible para pedir"; el empleado puede marcar agotado sin `products:update`.
7. Tests unit backend y espejo mobile, casos de uso con repositorios simulados y fixtures multi-local sintéticos, y `docs/testing.md` con HU-37 y TC-334+; lo que requiere base real o revisión visual queda marcado como manual.
