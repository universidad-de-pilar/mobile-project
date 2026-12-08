# Catálogo avanzado, F5: diseño de variantes y modificadores (grupos de opciones)

Estado: diseño aprobado e implementado en E1–E4, revisado por una revisión independiente y sin commitear; pendiente de validación del usuario. Decisiones F5-D-1 a F5-D-11 y F5-N1 a F5-N7 aprobadas; F5-N8 rechazada. Este documento se enmendó con el código realmente implementado en las secciones 1, 3.2, 3.5, 4.1, 4.3, 5.2, 5.5, 5.7, 6.1, 6.2, 7.2, 8, 9, 10 y 11.

El análisis `docs/pendientes/catalogo-avanzado-f5-analisis.md` y las decisiones F5-D-1 a F5-D-11 están APPROVED por el usuario tal como se recomiendan allí. Este diseño baja esas decisiones a detalle (script `019`, contratos, algoritmo de `placeOrder`, mobile, archivos, pruebas y riesgos) sin reabrirlas. Reutiliza la forma de diseño de F4 y F4.1 (`catalogo-avanzado-f4-diseno.md`, `catalogo-avanzado-f4.1-diseno.md`). Plan general en `docs/pendientes/catalogo-avanzado.md`.

Nota de aplicación de scripts: se corren a mano (no con `db:apply`), con backup y `psql -v ON_ERROR_STOP=1 --single-transaction` (`docs/modelo-datos.md`, sección 8). El último aplicado es `018` (misma sección); el próximo libre es `019`. Los scripts son idempotentes, sin `BEGIN/COMMIT` dentro del archivo, y no se editan los ya aplicados.

## 1. Objetivo y alcance

Agregar variantes y modificadores al catálogo: grupos de opciones reutilizables (`option_groups`), sus opciones (`options`) y la asignación por producto (`product_option_groups`). Las variantes son un grupo especial `kind = 'variant'` (único, obligatorio, a lo sumo uno por producto) cuyo precio es el vigente F3 más un `price_delta >= 0`. `order_items` pasa a ser jerárquico (líneas padre e hijas) para cubrir opciones ahora y combos en F6 sin una segunda migración. El servidor sigue siendo la única fuente del precio y de la validez de la selección (RNF-001).

### Incluido

- Tablas `option_groups`, `options` y `product_option_groups`, y el cambio de `order_items` (columnas, CHECKs, FK self-referencial) y permisos `option_groups:*`, todo en el script `019`.
- Módulo backend `/option-groups` (CRUD + sincronización de opciones por identidad) con permisos `option_groups:*` (root/owner).
- `Product.option_groups` en lectura (grupos completos con opciones) y escritura (`string[]`, orden del arreglo = `sort_order` por producto) en `POST`/`PATCH`/`GET`.
- Catálogo público con `option_groups` inline (solo opciones activas, orden canónico, ETag intacto, lecturas por lote sin N+1).
- `placeOrder` con validación de selecciones, cálculo de padre vigente + hijas delta, numeración depth-first e inserción por lote; DTO de pedido con `options` por línea, mismo producto repetible y duplicado exacto 400; errores 400 `INVALID_OPTIONS` y 409 `option_unavailable`.
- `items_count` solo líneas `product`; detalle de pedido y WhatsApp jerárquicos; métricas de top productos filtradas por `line_type = 'product'`; Mercado Pago sin cambios.
- Backoffice mobile (CRUD de grupos, sección "Opciones" del editor, alta de órdenes con opciones, detalle jerárquico) y autopedido (hoja con grupos/variantes/defaults, carrito con identidad compuesta y reevaluación, confirm con errores nuevos, tarjeta "desde").
- Documentación (E4): `api.md`, `modelo-datos.md`, `testing.md`, `catalogo-avanzado.md`.

### Excluido

- Combos y sus hijos (F6): solo se deja `order_items` listo (`line_type = 'combo_child'`, `product_id` de hijo, profundidad 2) sin tablas ni lógica de combos.
- Agotado por local y franjas por opción (F5-D-7: solo `is_active` a nivel tenant).
- Override de grupos por menú (F5-D-8).
- Deltas negativos, tipos de precio, venta por peso, modificadores anidados, promociones: fuera del alcance del plan.
- Cambios a `menus`, `menu_stores`, `menu_items`, `menu_categories`, `product_store_sold_out`, `products.price`/`product_prices`, Mercado Pago y el checkout de un único item (C4).

## 2. Decisiones

Las once decisiones de fase están resueltas en el análisis y aprobadas (F5-D-1 a F5-D-11). En resumen: tres tablas de tenant con obligatorio derivado de `min_select >= 1`, variante = grupo `kind='variant'` único y obligatorio con `price_delta >= 0` sobre el vigente F3 (base = variante más chica, SKU sin cambios), delta >= 0 con "quitar" = opción delta 0 y `max_quantity` 1..10 con cantidad hija = opción × padre, opciones de texto + recargo (F6 se prepara solo en `order_items`), `order_items` jerárquico con snapshot y numeración depth-first, defaults explícitos en el body (el servidor no completa), 400 `INVALID_OPTIONS` y 409 `option_unavailable`, sin agotado/franjas por opción, sin override por menú, catálogo inline con ETag estable y carrito con identidad compuesta, `/option-groups` con permisos `option_groups:*`, y entregas E1–E4.

Las decisiones **nuevas** de este diseño están en la sección 10: F5-N1 a F5-N7 están aprobadas con la recomendación (a) de cada una y F5-N8 fue rechazada (no se agrega `order_items.note`). Las secciones 1, 3.2, 3.5, 4.1, 4.3, 5.2, 5.5, 5.7, 6.1, 6.2, 7.2, 8, 9, 10 y 11 se ajustaron al código de E1–E4.

## 3. Modelo de datos

Tres tablas nuevas, todas de tenant, en el script `019` (igual que `product_prices`/`menus` tras F4/F4.1). Comentarios `COMMENT ON` repetibles como en `015`–`018`.

### 3.1 `option_groups`

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `group_id` | UUID | no | `gen_random_uuid()` | PK |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `name` | VARCHAR(80) | no | | CHECK `ck_option_groups_name`: `length(btrim(name)) >= 1` |
| `kind` | VARCHAR(10) | no | `'modifier'` | CHECK `ck_option_groups_kind`: `IN ('variant','modifier')` |
| `selection_type` | VARCHAR(10) | no | `'multiple'` | CHECK `ck_option_groups_selection_type`: `IN ('single','multiple')` |
| `min_select` | SMALLINT | no | `0` | CHECK `ck_option_groups_min_select`: `>= 0` |
| `max_select` | SMALLINT | no | `1` | CHECK `ck_option_groups_max_select`: `>= 1` |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

Reglas de integridad (CHECKs nombrados):

- `ck_option_groups_min_le_max`: `min_select <= max_select`.
- `ck_option_groups_single_max`: `selection_type <> 'single' OR max_select = 1` (selección única implica a lo sumo una opción).
- `ck_option_groups_variant`: `kind <> 'variant' OR (selection_type = 'single' AND min_select = 1 AND max_select = 1)` (F5-D-2: la variante es única y obligatoria).

"Obligatorio" se deriva de `min_select >= 1` (F5-D-1): no hay columna `is_required` que pueda contradecir a `min_select`. El nombre no es único (como `playlists.name`, `001_schema.sql:163`). Índice `ix_option_groups_tenant (tenant_id)` para el listado del backoffice.

### 3.2 `options`

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `option_id` | UUID | no | `gen_random_uuid()` | PK |
| `group_id` | UUID | no | | FK `option_groups(group_id)` `ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `name` | VARCHAR(80) | no | | CHECK `ck_options_name`: `length(btrim(name)) >= 1` |
| `price_delta` | NUMERIC(12,2) | no | `0` | CHECK `ck_options_price_delta`: `>= 0` |
| `is_default` | BOOLEAN | no | `FALSE` | |
| `max_quantity` | SMALLINT | no | `1` | CHECK `ck_options_max_quantity`: `BETWEEN 1 AND 10` |
| `is_active` | BOOLEAN | no | `TRUE` | |
| `sort_order` | INTEGER | no | `0` | |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

- `price_delta` viaja como string de 2 decimales (misma regex `PRICE` que `products.price`, `product.dto.ts:13`). `0` = "quitar ingrediente" o opción incluida.
- `max_quantity = 1` = opción no cuantificable; `> 1` = se puede pedir hasta esa cantidad **por unidad del padre** (F5-D-3).
- A lo sumo una opción `is_default` por grupo, validado en la aplicación (F5-D-1). No se agrega índice parcial único: con el guardado completo bajo `FOR UPDATE` del grupo la regla se cumple por construcción (la sincronización conserva las opciones con `option_id`, actualiza las existentes, inserta las nuevas y borra las ausentes) y se valida antes de la transacción.
- Índice `ix_options_group (group_id)` para la lectura por lote y la comprobación `CASCADE`.

### 3.3 `product_option_groups`

Asignación reutilizable de un grupo a un producto, con orden por producto (F5-D-1). Sin overrides de reglas por producto: las reglas viven en el grupo.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1), FK `products(product_id)` `ON DELETE CASCADE` |
| `group_id` | UUID | no | | PK (parte 2), FK `option_groups(group_id)` `ON DELETE RESTRICT` (F5-N1) |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `sort_order` | INTEGER | no | `0` | |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

- La PK compuesta `(product_id, group_id)` impide repetir un grupo en un producto. `sort_order` es el orden del grupo dentro del producto; el orden del arreglo al guardar es el `sort_order` (patrón `menu_items`).
- `product_id ON DELETE CASCADE`: borrar un producto borra sus asignaciones (patrón `menu_items`).
- `group_id ON DELETE RESTRICT`: borrar un grupo en uso falla y la aplicación devuelve 409 `OPTION_GROUP_IN_USE` (F5-N1, sección 10). Se prefiere proteger un grupo compartido (como `categories` con `CATEGORY_HAS_PRODUCTS`) antes que borrar asignaciones en silencio.
- Índice `ix_product_option_groups_group (group_id)` para la comprobación `RESTRICT` al borrar un grupo y las lecturas por lote de productos→grupos.

### 3.4 `order_items`: cambio jerárquico (D8 completo, F5-D-5)

Columnas nuevas (todas `ADD COLUMN IF NOT EXISTS`; las filas existentes quedan `line_type = 'product'`, `parent_line_number`/`group_*`/`option_*` NULL y se leen exactamente como hoy):

| Columna | Tipo | Nulo | Default | Restricción | Uso |
| --- | --- | --- | --- | --- | --- |
| `line_type` | VARCHAR(15) | no | `'product'` | CHECK `ck_order_items_line_type`: `IN ('product','option','combo_child')` | Discrimina la línea. `combo_child` reservado para F6. |
| `parent_line_number` | SMALLINT | sí | NULL | FK compuesta `(order_id, parent_line_number)` → `order_items(order_id, line_number)` `ON DELETE CASCADE`; CHECK `ck_order_items_parent`: `parent_line_number IS NULL OR parent_line_number < line_number` | Línea padre. NULL = línea de producto (o combo en F6). El CHECK impide ciclos y garantiza que el padre se numera antes que sus hijas. |
| `group_id` | UUID | sí | NULL | FK `option_groups(group_id)` `ON DELETE SET NULL` | Trazabilidad del grupo; el snapshot viaja en `group_name`. |
| `group_name` | VARCHAR(80) | sí | NULL | CHECK `ck_order_items_group_name`: `line_type <> 'option' OR group_name IS NOT NULL` | Snapshot del nombre del grupo. |
| `option_id` | UUID | sí | NULL | FK `options(option_id)` `ON DELETE SET NULL` | Trazabilidad de la opción; el nombre se snapshotiza en `product_name`. |

Cambios a columnas existentes:

- `unit_price`: se reemplaza el CHECK `> 0` por `>= 0` (opciones de recargo 0). El nombre por defecto de la constraint de `001` es `order_items_unit_price_check` (CHECK sin nombre, `001_schema.sql:215`); `019` la elimina con `DROP CONSTRAINT IF EXISTS` y agrega `ck_order_items_unit_price` (patrón de `006`/`011`).
- `quantity`: se reemplaza `BETWEEN 1 AND 50` por `>= 1` (`order_items_quantity_check` → `ck_order_items_quantity`, `001_schema.sql:216`). El tope 1 a 50 de las líneas de producto lo sigue imponiendo el DTO (`create-order.dto.ts:11-14`); las hijas pueden superarlo porque su cantidad es `cantidad_opción × cantidad_padre` (tope acotado por aplicación: 50 × 10 = 500, muy por debajo del límite de SMALLINT).
- `product_name` conserva el nombre de columna y pasa a ser el snapshot genérico de nombre (producto en `product`/`combo_child`, opción en `option`). Se actualiza el `COMMENT ON`; no se renombra a `item_name` (F5-D-5-d descartado).
- `line_total` sigue `GENERATED ALWAYS AS (unit_price * quantity) STORED` (`001_schema.sql:217`): sirve para los tres tipos y nunca se desfasa.

Semántica de cálculo y numeración (F5-D-5):

- Línea padre (`product`): `unit_price` = precio vigente F3 **sin** el delta; `quantity` = la del body (1 a 50); `product_id`/`product_name` como hoy.
- Línea hija (`option`): una por opción elegida (la variante incluida). `unit_price` = `price_delta` snapshot; `quantity` = `cantidad_opción × quantity_padre`; `product_name` = nombre de la opción; `group_name` = nombre del grupo; `product_id` NULL; `parent_line_number` = línea del padre. `line_total` = delta × cantidad hija.
- Total = suma de `line_total` de **todas** las líneas (padre + hijas), en centavos enteros como hoy (`toCents` y el cálculo del total en `place-order.ts`). El delta de la variante se cobra vía su línea hija, no en el padre: no hay doble conteo.
- Numeración depth-first: padre `n`, sus hijas `n+1..n+k`, siguiente padre `n+k+1`. La lectura `ORDER BY line_number` (ya existente, `postgre-order.repository.ts:187`) agrupa cada padre con sus hijas sin joins recursivos.
- Profundidad: F5 usa un nivel (producto → opción). F6 podrá usar dos (combo → hijo → opción); el CHECK `parent < line` ya lo permite y la aplicación valida la profundidad máxima. No se agrega columna de profundidad.
- Hijo de combo (F6, reservado): `line_type = 'combo_child'`, `product_id` = producto hijo (D1), `unit_price` = recargo del hijo, `quantity` = cantidad del hijo × cantidad del combo, `parent_line_number` = línea del combo; sus opciones cuelgan de la línea del hijo. No hace falta otra migración de `order_items` en F6.
- Pedidos viejos: sin backfill; se leen como hoy (líneas `product` sin hijas).

### 3.5 Script `019`

`database/scripts/019_option_groups.sql`. Crea las tres tablas, índices y comentarios; agrega las columnas y CHECKs de `order_items`; reemplaza los dos CHECKs; agrega las FKs; siembra los permisos. Idempotente y **sin** `BEGIN/COMMIT` dentro del archivo. Orden de pasos (cada uno idempotente por sí mismo):

1. Crear `option_groups`, `options` y `product_option_groups` con `CREATE TABLE IF NOT EXISTS`, sus CHECKs nombrados, FKs (`CASCADE` a `option_groups` desde `options`; `CASCADE` a `products` y `RESTRICT` a `option_groups` desde `product_option_groups`; tenant sin cascade) e índices.
2. `COMMENT ON` de las tres tablas, columnas importantes e índices.
3. Agregar las columnas de `order_items` (`ADD COLUMN IF NOT EXISTS` con defaults) y sus comentarios.
4. Agregar los CHECKs y FKs nuevos de `order_items` con `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT` (idempotente, patrón `006`/`011`); reemplazar `order_items_unit_price_check` → `ck_order_items_unit_price (>= 0)` y `order_items_quantity_check` → `ck_order_items_quantity (>= 1)`.
5. Siembra de permisos: `option_groups:read/create/update/delete` otorgados a `root` y `owner` (no a `employee`), patrón `017_menus.sql:136-154`.

#### DDL completo del script `019`

```sql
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
```

#### Cómo correrlo a mano

El `019` es aditivo en datos (no borra filas ni columnas de `order_items`), pero reemplaza dos CHECKs y agrega FKs, así que se corre con la misma disciplina que `017`/`018`:

1. **Backup** del esquema o de la base (`pg_dump -Fc`).
2. Verificar que `017` y `018` ya están aplicados (F4/F4.1 commiteadas; `019` asume `menus`/`menu_categories` y el resto de las tablas). Los nombres de constraint por defecto (`order_items_unit_price_check`, `order_items_quantity_check`) se asumen como los genera PG de `001`; si la base difiere, ajustar antes de correr.
3. Correrlo **en una sola transacción**:
   ```bash
   psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/019_option_groups.sql
   ```
4. **Verificaciones posteriores** (sobre la base migrada):
   - `select count(*) from option_groups;` — `0` (no siembra datos).
   - `select count(*) from order_items where line_type <> 'product';` — `0` (los pedidos existentes quedan `product`).
   - `select conname from pg_constraint where conrelid = 'order_items'::regclass order by conname;` — incluye `ck_order_items_unit_price`, `ck_order_items_quantity`, `ck_order_items_parent`, `ck_order_items_line_type`, `ck_order_items_group_name`, `fk_order_items_parent`, `fk_order_items_group`, `fk_order_items_option`, y ya no `order_items_unit_price_check` ni `order_items_quantity_check`.
   - `select code from permissions where code like 'option_groups:%';` — cuatro códigos.
   - El cuerpo y el `ETag` del catálogo público de un local sin grupos asignados deben ser idénticos antes y después (los grupos viajan como `[]`).
   - Correrlo una segunda vez: no cambia nada (ninguna fila nueva, mismos constraints).

### 3.6 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ option_groups : "crea"
    option_groups ||--o{ options : "contiene"
    products ||--o{ product_option_groups : "asignado a"
    option_groups ||--o{ product_option_groups : "reutilizado en"
    order_items }o--|| orders : "pertenece"
    order_items ||--o{ order_items : "hija de (parent_line_number)"
    option_groups ||--o{ order_items : "trazable (SET NULL)"
    options ||--o{ order_items : "trazable (SET NULL)"

    option_groups {
        uuid group_id PK
        uuid tenant_id FK
        varchar name
        varchar kind "variant|modifier"
        varchar selection_type "single|multiple"
        smallint min_select "obligatorio = min >= 1"
        smallint max_select
    }
    options {
        uuid option_id PK
        uuid group_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        varchar name
        numeric price_delta ">= 0"
        boolean is_default
        smallint max_quantity "1..10"
        boolean is_active
        int sort_order
    }
    product_option_groups {
        uuid product_id PK "ON DELETE CASCADE"
        uuid group_id PK "ON DELETE RESTRICT"
        uuid tenant_id FK
        int sort_order
    }
    order_items {
        uuid order_id PK
        smallint line_number PK
        varchar line_type "product|option|combo_child"
        smallint parent_line_number "FK self, < line_number"
        uuid group_id "SET NULL"
        varchar group_name "snapshot"
        uuid option_id "SET NULL"
        varchar product_name "snapshot generico"
        numeric unit_price ">= 0"
        smallint quantity ">= 1"
    }
```

## 4. Backend

### 4.1 Módulo `option-groups` (nuevo)

`backend/src/option-groups/` con la estructura de capas de `products`/`menus` (api, application, domain, infraestructure, `option-groups.module.ts`). Registrarlo en `app.module.ts` (junto a `ProductsModule`/`MenusModule`/`OrdersModule`, `app.module.ts:56-60`).

- `OptionGroupsController` (rutas en la sección 5): `GET /option-groups`, `POST`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, con `@RequirePermissions('option_groups:*')` (patrón `menus.controller.ts:26-72`).
- Casos de uso: `list-option-groups`, `get-option-group`, `create-option-group`, `update-option-group`, `delete-option-group`.
- `IOptionGroupRepository`: `list(tenantId)`, `findOne(tenantId, groupId)`, `create(tenantId, data)`, `update(tenantId, groupId, data)`, `delete(tenantId, groupId)`. El borrado confía en `ON DELETE RESTRICT` de `product_option_groups.group_id` y traduce la violación de FK a 409 `OPTION_GROUP_IN_USE` (mismo patrón que `mapSkuConflict` de `postgre-product.repository.ts`).
- **Sincronización de opciones por identidad** (F5-N6; el lock y el trabajo por lote siguen el patrón de `replacePrices` de `postgre-product.repository.ts`): `PATCH /option-groups/:id` arranca su transacción con `SELECT group_id, kind FROM option_groups WHERE group_id = $1 AND tenant_id = $2 FOR UPDATE` (F3-D-6) y, dentro del lock, verifica que cada `option_id` enviado exista en el grupo y el tenant (si no, 400 sin `code`); después, en un solo `UPDATE ... FROM unnest(...)` actualiza las opciones con `option_id`, inserta por `unnest` las que no lo traen, borra las que no vienen en el arreglo y asigna el `sort_order` según la posición en el body. La opción borrada anula su `option_id` en los pedidos viejos por `ON DELETE SET NULL`, sin tocar el snapshot. El `FOR UPDATE` serializa dos `PATCH` concurrentes del mismo grupo y el último deja su conjunto completo.
- Validación (caso de uso, antes de la transacción): nombre no vacío (trim, 1 a 80), `kind`/`selection_type` de la lista permitida, `min_select <= max_select`, `single` con `max_select = 1`, `variant` con `single`/`min = 1`/`max = 1`, a lo sumo una opción `is_default`, hasta 20 opciones por grupo, cada opción con nombre 1 a 80, `price_delta` regex `PRICE`, `max_quantity` 1 a 10. Errores: 400 sin código (forma y topes, patrón menús) y 422 `INVALID_OPTION_GROUP` (regla semántica, patrón `invalidPrice`).

### 4.2 `products`

- `Product` gana `option_groups: OptionGroup[]` (`product.entity.ts:4-22`), con `OptionGroup { group_id, name, kind, selection_type, min_select, max_select, options: Option[] }` y `Option { option_id, name, price_delta, is_default, max_quantity, is_active, sort_order }`. `toProductResponse` lo normaliza a `[]` si falta (patrón `slots`/`prices`, `product.entity.ts:25-36`).
- `CreateProductData`/`UpdateProductData` ganan `option_group_ids?: string[]` (undefined = sin cambios, `[]` = quitar todos; espejo de `prices`, `product.repository.ts:14-42`).
- `postgre-product.repository.ts`:
  - `withDetails` carga los grupos + opciones por lote (dos consultas `ANY`, sin N+1) junto a tags/slots/prices (`:287-324`), de modo que `findAll` y `findOne` devuelven `option_groups` completos.
  - `create`/`update` llaman a `replaceProductOptionGroups(manager, tenantId, productId, ids)` tras reemplazar tags/slots/prices, con el orden del arreglo como `sort_order` (patrón `replaceTags`/`replaceSlots`, `:247-263`).
- `CreateProductUseCase`/`UpdateProductUseCase`: validan que cada `group_id` exista y sea del tenant (→ 404 `OPTION_GROUP_NOT_FOUND`), a lo sumo un grupo `variant` (→ 422 `VARIANT_GROUP_ALREADY_ASSIGNED`) y tope 10 grupos (→ 400). El `FOR UPDATE` de la fila del producto (ya existente, `postgre-product.repository.ts:210-216`) serializa la asignación concurrente.
- DTO: `CreateProductDto`/`UpdateProductDto` ganan `option_groups?: string[]` (`@IsArray`, `@IsUUID('all', { each: true })`, `@ArrayMaxSize(10)`; en `UpdateProductDto` con `IsDefinedIfSent` para que `null` dé 400, patrón `prices`, `product.dto.ts:108-113`).

### 4.3 Catálogo público

`GetPublicCatalogUseCase` agrega el cargador por lote `optionGroupsByProduct` (espejo de `pricesByProduct`): dos consultas nuevas (`findOptionGroupsByProductIds` y `findOptionsByGroupIds`) y el ensamblado en memoria. `PublicProduct` gana `option_groups`.

- Forma: `option_groups: [{ group_id, name, kind, selection_type, min_select, max_select, options: [{ option_id, name, price_delta, is_default, max_quantity, sort_order }] }]`; `[]` = producto sin grupos. El catálogo expone **solo las opciones activas**: el repositorio devuelve activas e inactivas y el caso de uso filtra (`option.is_active`) al armar `PublicProduct`.
- Orden canónico determinista para ETag estable: grupos por `product_option_groups.sort_order, group_id`; opciones por `sort_order, option_id`.
- Sin campos de tiempo: el ETag SHA-1 (`public-catalog.controller.ts:26`) y `max-age=5` quedan intactos; editar un grupo, una opción o una asignación cambia el ETag; avanzar el reloj no.
- Lecturas por lote (patrón de las lecturas de etiquetas y precios en `postgre-product.repository.ts`): `findOptionGroupsByProductIds(tenantId, productIds)` devuelve las asignaciones + el grupo, y `findOptionsByGroupIds(tenantId, groupIds)` las opciones **activas e inactivas**; el caso de uso descarta las inactivas. Sin N+1.

### 4.4 `orders`

#### `placeOrder` (núcleo compartido, `place-order.ts`)

`PlaceOrderInput.items` gana `options?: { option_id: string; quantity: number }[]` (ausente = `[]`). El algoritmo completo está en la sección 7. Cambios:

- `IOrderTransaction` gana dos lecturas por lote (`order.repository.ts`):
  - `findProductOptionGroups(tenantId, productIds): Promise<OrderProductOptionGroup[]>` — asignaciones + grupo (`group_id`, `name AS group_name`, `kind`, `selection_type`, `min_select`, `max_select`) ordenadas por `product_id, sort_order, group_id`.
  - `findOptions(tenantId, groupIds): Promise<OrderOption[]>` — `option_id`, `group_id`, `name`, `price_delta`, `is_active`, `max_quantity`, ordenadas por `group_id, sort_order, option_id`.
- `NewOrderItem` gana `line_type`, `parent_line_number?`, `group_id?`, `group_name?`, `option_id?` (`order.repository.ts:45-51`).
- `insertItems` pasa a un solo `INSERT ... SELECT unnest(...)` con arreglos alineados (patrón `replaceMenuItems` de F4.1 y `replaceSlots`), en lugar del bucle anterior (`postgre-order.repository.ts`). La respuesta 201 devuelve las líneas jerárquicas (sección 5).

#### Repositorio de órdenes

- `SUMMARY_SELECT` cambia el conteo a solo padres: `(SELECT count(*)::int FROM order_items i WHERE i.order_id = o.order_id AND i.line_type = 'product') AS items_count` (`postgre-order.repository.ts:113-125`).
- `findById` agrega a la lectura de items `line_type`, `parent_line_number`, `group_name`, `option_id` (`:186-191`); `OrderDetail.items` gana esos campos (`order.repository.ts:102-113`).

#### WhatsApp

`WhatsappLine` gana `line_type` y `parent_line_number` (o el mensaje recibe las líneas ya jerárquicas). `buildWhatsappParts` formatea las hijas indentadas bajo su padre (formato exacto en F5-N2). El algoritmo de partes de 1500 caracteres (`whatsapp-message.ts:18-40`) no cambia; un pedido con muchas opciones genera más partes (F5-D-10).

#### Métricas

`TOP_PRODUCTS_SQL` agrega `AND oi.line_type = 'product'` (`postgre-metrics.repository.ts:48-55`) para que las opciones no aparezcan como productos ni inflen cantidades/revenue. El revenue por producto queda como la suma de las líneas padre (los recargos no se atribuyen al producto en F5; limitación documentada). El resto de las métricas usa `orders.total` y no cambia.

#### Mercado Pago

Sin cambios: el checkout sigue enviando un único item con el total (C4, `create-mercadopago-checkout.use-case.ts:72-73`), que ya incluye los recargos porque el total es la suma de todas las líneas.

## 5. Contrato de API

Los errores de forma siguen el patrón actual (400 de validación sin `code`); los 404 uniformes por RNF-012.

### 5.1 Esquema `OptionGroup` / `Option`

```json
// Option (dentro de un grupo; en el backoffice incluye is_active)
{ "option_id": "8f1a…", "name": "Extra queso", "price_delta": "150.00",
  "is_default": false, "max_quantity": 2, "is_active": true, "sort_order": 0 }

// OptionGroup (listado/detalle del backoffice)
{ "group_id": "4e9b…", "name": "Tamaño", "kind": "variant", "selection_type": "single",
  "min_select": 1, "max_select": 1,
  "options": [ { "option_id": "…", "name": "Grande", "price_delta": "500.00", "is_default": true, "max_quantity": 1, "is_active": true, "sort_order": 0 } ],
  "created_at": "…", "updated_at": "…" }
```

### 5.2 `/option-groups` (nuevo; permisos `option_groups:*`)

- `GET /option-groups` — `option_groups:read`. 200 arreglo de `OptionGroup` (con sus opciones) ordenado por `name, group_id`.
- `POST /option-groups` — `option_groups:create`. Body:
  ```json
  { "name": "Tamaño", "kind": "variant", "selection_type": "single", "min_select": 1, "max_select": 1,
    "options": [ { "name": "Grande", "price_delta": "500.00", "is_default": true, "max_quantity": 1 } ] }
  ```
  201 `OptionGroup`. `options` ausente = `[]`; el orden del arreglo es el `sort_order` de las opciones. Errores: 400 (nombre vacío, `price_delta` inválido, `max_quantity` fuera de 1..10, más de 20 opciones), 422 `INVALID_OPTION_GROUP` (min > max, `single` con max > 1, `variant` sin single/1/1, más de un `is_default`).
- `GET /option-groups/:groupId` — `option_groups:read`. 200 `OptionGroup`. 404 `OPTION_GROUP_NOT_FOUND`.
- `PATCH /option-groups/:groupId` — `option_groups:update`. Body completo (reemplaza el grupo en una transacción que bloquea su fila y sincroniza las opciones por identidad):
  ```json
  { "name": "Tamaño", "kind": "variant", "selection_type": "single", "min_select": 1, "max_select": 1,
    "options": [ { "option_id": "8f1a…", "name": "Chica", "price_delta": "0.00", "is_default": true, "max_quantity": 1, "is_active": true },
                 { "name": "Grande", "price_delta": "500.00", "is_default": false, "max_quantity": 1 } ] }
  ```
  200 `OptionGroup`. Mismos errores que `POST` + 404 `OPTION_GROUP_NOT_FOUND`. **Identidad (F5-N6):** cada opción puede traer `option_id` de una opción del grupo y entonces se actualiza; sin `option_id` se crea; la que no viene se borra (su `option_id` en pedidos viejos pasa a `NULL`). `is_active` ausente vuelve la opción a activa, así que el editor lo reenvía siempre. El orden del arreglo es el `sort_order`. Un `option_id` que no pertenece al grupo (o es de otro tenant) y un `option_id` repetido responden **400 sin `code`**. **Cambio a variante (F5-N7):** pasar el grupo a `kind: "variant"` cuando algún producto que lo tiene asignado ya tiene otro grupo `variant` responde **422 `VARIANT_GROUP_ALREADY_ASSIGNED`**, validado bajo el mismo `FOR UPDATE`. **Nota (F5-D-1/D-10):** editar un grupo compartido afecta a todos sus productos; el editor lo advierte con la cantidad de productos que lo usan (el listado no la trae: el backoffice la deriva de `GET /products`).
- `DELETE /option-groups/:groupId` — `option_groups:delete`. 204. Si el grupo está asignado a productos, 409 `OPTION_GROUP_IN_USE` (F5-N1); se conservan las asignaciones. 404 `OPTION_GROUP_NOT_FOUND`.

Errores nuevos con nombre: `OPTION_GROUP_NOT_FOUND` (404), `OPTION_GROUP_IN_USE` (409), `INVALID_OPTION_GROUP` (422, con `details`) y `VARIANT_GROUP_ALREADY_ASSIGNED` (422).

### 5.3 `Product.option_groups`

- Lectura: `Product` (backoffice, GET/POST/PATCH) gana `option_groups: OptionGroup[]` (grupos completos con opciones, como `prices`); `[]` = sin grupos. Presente en listado y detalle.
- Escritura: `option_groups: string[]` (ids de grupo; el orden del arreglo es el `sort_order` por producto), con reemplazo de conjunto:
  - `POST /products`: ausente = `[]` (sin grupos).
  - `PATCH /products`: ausente = sin cambios; `[]` = quitar todos; `null` = 400 (patrón `IsDefinedIfSent`).
  - Validaciones: grupo de otro tenant → 404 `OPTION_GROUP_NOT_FOUND`; más de un grupo `variant` → 422 `VARIANT_GROUP_ALREADY_ASSIGNED`; más de 10 grupos → 400.

### 5.4 Catálogo público (`GET /public/stores/:storeSlug/catalog`)

`products[].option_groups` inline, solo opciones activas:

```json
{ "product_id": "7c2b…", "name": "Pizza", "price": "1500.00", "…": "…",
  "option_groups": [
    { "group_id": "4e9b…", "name": "Tamaño", "kind": "variant", "selection_type": "single",
      "min_select": 1, "max_select": 1,
      "options": [
        { "option_id": "8f1a…", "name": "Grande", "price_delta": "500.00", "is_default": true, "max_quantity": 1, "sort_order": 0 },
        { "option_id": "7c3d…", "name": "Mediana", "price_delta": "0.00", "is_default": false, "max_quantity": 1, "sort_order": 1 } ] },
    { "group_id": "5a0c…", "name": "Quitar ingredientes", "kind": "modifier", "selection_type": "multiple",
      "min_select": 0, "max_select": 3,
      "options": [ { "option_id": "1b2c…", "name": "Sin cebolla", "price_delta": "0.00", "is_default": false, "max_quantity": 1, "sort_order": 0 } ] }
  ] }
```

Un producto sin grupos lleva `"option_groups": []`. El ETag es estable en el tiempo y cambia al editar grupos/opciones/asignaciones. El cliente deriva "desde" cuando algún grupo es `kind = 'variant'` (F5-N3).

### 5.5 Body y respuesta de pedido (pública y backoffice)

Body (`POST /public/stores/:storeSlug/orders` y `POST /orders`): `items[]` gana `options` por línea; se elimina `@ArrayUnique` por `product_id` (`create-order.dto.ts:23`):

```json
{ "customer_name": "Ana", "note": "Sin picante",
  "items": [
    { "product_id": "7c2b…", "quantity": 2,
      "options": [ { "option_id": "8f1a…", "quantity": 1 } ] },
    { "product_id": "7c2b…", "quantity": 1,
      "options": [ { "option_id": "7c3d…", "quantity": 1 }, { "option_id": "1b2c…", "quantity": 1 } ] }
  ] }
```

- `options` ausente = `[]`; `quantity` de opción ausente = 1. El grupo se infiere de la opción; no se envía `group_id` ni precios (los `price_delta` del cliente se ignoran, whitelist del `ValidationPipe`).
- El mismo producto puede repetirse con opciones distintas; dos líneas con producto y conjunto de opciones **idénticos** → 400 `INVALID_OPTIONS` (duplicado exacto, clave canónica en sección 7.3).
- Topes: 50 líneas de producto (como hoy) y 500 líneas totales including hijas.

Respuesta 201: `items[]` gana `line_type`, `parent_line_number`, `group_name` (y `option_id`), con `unit_price`/`line_total` de cada hija:

```json
{ "order_id": "…", "order_number": 42, "status": "generada", "total": "5500.00", "…": "…",
  "items": [
    { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
      "product_id": "7c2b…", "product_name": "Pizza", "unit_price": "1500.00", "quantity": 2, "line_total": "3000.00" },
    { "line_number": 2, "line_type": "option", "parent_line_number": 1, "group_name": "Tamaño",
      "product_id": null, "product_name": "Grande", "unit_price": "500.00", "quantity": 2, "line_total": "1000.00" },
    { "line_number": 3, "line_type": "product", "parent_line_number": null, "group_name": null,
      "product_id": "7c2b…", "product_name": "Pizza", "unit_price": "1500.00", "quantity": 1, "line_total": "1500.00" },
    { "line_number": 4, "line_type": "option", "parent_line_number": 3, "group_name": "Tamaño",
      "product_id": null, "product_name": "Mediana", "unit_price": "0.00", "quantity": 1, "line_total": "0.00" },
    { "line_number": 5, "line_type": "option", "parent_line_number": 3, "group_name": "Quitar ingredientes",
      "product_id": null, "product_name": "Sin cebolla", "unit_price": "0.00", "quantity": 1, "line_total": "0.00" }
  ] }
```

Los pedidos sin opciones conservan la forma actual más los campos nuevos en valores neutros (`line_type: 'product'`, `parent_line_number: null`, `group_name: null`), mismo criterio de normalización que F3 (`toProductResponse`). La respuesta 201 incluye además `group_id` en cada línea (el `INSERT` y la respuesta comparten `NewOrderItem`); el detalle del backoffice (5.6) expone `group_name` y `option_id`, no `group_id`.

### 5.6 Detalle de pedido en backoffice (`GET /orders/:orderId`)

`items[]` gana los mismos campos (`line_type`, `parent_line_number`, `group_name`, `option_id`); la lectura sigue `ORDER BY line_number` y el cliente indenta las hijas bajo su padre. `items_count` (del listado y del detalle) sigue contando solo líneas `product`.

### 5.7 Errores de pedido

- **400 `INVALID_OPTIONS`** (violación estructural, no guarda nada):
  ```json
  { "statusCode": 400, "error": "Bad Request", "code": "INVALID_OPTIONS",
    "details": [ { "line_index": 1, "option_id": "…", "reason": "option_not_assigned" } ] }
  ```
  Razones (`reason`): `option_not_found` (inexistente o de otro tenant; también cuando el grupo de la opción no está asignado a ningún producto del pedido), `option_not_assigned` (no pertenece a un grupo del producto), `group_missing` (grupo obligatorio ausente, incluida la variante), `selection_min`/`selection_max` (mín/máx violados), `quantity_range` (cantidad fuera de 1..`max_quantity`), `option_duplicated` (opción repetida en la línea), `line_duplicated` (dos líneas con el mismo producto y la misma configuración exacta, sin mirar el orden ni la cantidad del padre) y `lines_limit` (más de 500 líneas totales). `line_index` es el índice de la línea del body **0-based** y falta en `lines_limit`; los detalles de opción traen `option_id` y los de grupo, `group_id`.
- **409 `PRODUCTS_UNAVAILABLE`** con `reason: 'option_unavailable'` (opción inactiva al confirmar, con `option_id`) además de `not_found`/`unavailable`/`out_of_schedule`; carrito intacto, sin consumir número. Fases excluyentes: primero menú/agotado, luego selecciones (400), luego opción inactiva + horario (409).

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas.

### 6.1 Tipos y normalización (`api.ts` y `admin-api.ts`, E3/E2)

- `api.ts`: `PublicProduct` gana `option_groups: PublicOptionGroup[]`; `PublicOptionGroup { group_id, name, kind, selection_type, min_select, max_select, options: PublicOption[] }`; `PublicOption { option_id, name, price_delta, is_default, max_quantity, sort_order }`. Normalización defensiva en `getPublicCatalog` (espejo de `normalizePrices`/`normalizeSlots`, `api.ts:290-303`): `option_groups` ausente → `[]`; un grupo sin `group_id` o `name`, con `kind`/`selection_type` desconocidos o con `min_select`/`max_select` inválidos se descarta; una **opción** malformada (sin `option_id` o `name`, o con `price_delta` fuera de `PRICE_RE`) se descarta y **el grupo se conserva**, así que un grupo obligatorio puede quedar sin opciones activas; el orden canónico se respeta tal como llega. En la hoja, un grupo obligatorio sin opciones activas se informa como "Sin opciones disponibles: el producto no se puede pedir" y el botón Agregar queda deshabilitado; el editor de producto muestra el aviso no bloqueante equivalente.
- `OrderInput.items` gana `options?: { option_id: string; quantity: number }[]`; `OrderResponse.items` gana `line_type`, `parent_line_number`, `group_name` (tipos con los neutros `line_type: 'product'`, `parent_line_number: null`, `group_name: null`).
- `admin-api.ts`: `Product` gana `option_groups: OptionGroup[]` (tipos espejo del backend, con `is_active`); `ProductInput` gana `option_groups?: string[]`; `createProduct`/`updateProduct` lo envían. `OrderItem` gana `line_type`, `parent_line_number`, `group_name`; `CreatedOrder.items` idem. Nuevos: `listOptionGroups`, `createOptionGroup`, `getOptionGroup`, `updateOptionGroup`, `deleteOptionGroup` y el tipo `OptionGroupInput`.

### 6.2 Reglas puras (E2/E3)

- `cart-rules.ts` (`mobile/src/lib/cart-rules.ts:9-116`): `CartLine` gana `options: { option_id: string; quantity: number }[]` (canónica, ordenada por `option_id`). La identidad de línea pasa a `productId + clave canónica de opciones`: `addLine` solo fusiona configuraciones idénticas (`:36-39`); `setQuantity`/`changeQuantity`/`removeLine` operan por línea (clave compuesta), no por `productId`. `priceCents` congela precio vigente + sum(deltas); `reevaluatePrices` recalcula base vigente + deltas contra el catálogo (`:76-88`); `toOrderItems` envía `options` (`:97-99`); `quantityByProduct` suma cantidades de todas las configuraciones del producto (para el stepper de la tarjeta, `:93-95`); `parseCart` acepta carritos viejos sin `options` como `options: []` (`:109-116`).
- Nueva `option-rules.ts` (reglas puras + tests): clave canónica (`canonicalOptionKey`), validación de selección espejo del servidor (pertenencia, mín/máx, obligatorio, cantidad por `max_quantity`, sin repetidas) para pre-validar la hoja, y los mensajes `optionGroupErrorMessage` (códigos del CRUD y de la asignación) e `invalidOptionsMessage` (400 `INVALID_OPTIONS` con la línea); el 409 `option_unavailable` se muestra con el tratamiento de los 409 actuales.
- `admin-order-rules.ts`: `createOrderErrorMessage` gana el manejo de `INVALID_OPTIONS` (señala la línea) y `option_unavailable` (como los 409 actuales, `:179-191`); `newOrderReducer`/`new-order-*` congelan base vigente + deltas y manejan la identidad compuesta.

### 6.3 Backoffice (E2)

- **CRUD de grupos**: pantalla nueva en el tab Catálogo (`catalogo/grupos/…`, junto a `catalogo/menus/`), visible para owner/root (permiso `option_groups:*`): listado de grupos con cantidad de opciones y de productos asignados, alta, edición (nombre, kind, selección, mín/máx, opciones con reorden y recargo), y borrado con confirmación; 409 `OPTION_GROUP_IN_USE` se muestra con la cantidad de productos que lo usan. La variante se edita como un grupo `kind = 'variant'`.
- **Editor de producto** (`product-editor.tsx`): sección nueva "Opciones" (junto a Información/Precios/Imagen/Etiquetas/Horarios, `:328,366,448,469,509`): selector de grupos del tenant con orden (reemplazo de conjunto `option_groups: string[]`) y acceso al CRUD de grupos; aviso de que un grupo compartido afecta a todos sus productos.
- **Alta de órdenes** (`new-order-*`): la hoja de selección gana los grupos del producto (leídos de `GET /products?store_id`, que ahora incluye `option_groups`); el reducer congela precio vigente + deltas; la línea se identifica por configuración (mismo producto, distintas opciones = líneas distintas).
- **Detalle de pedido** (`order-card.tsx:99-119`): las líneas hijas se muestran indentadas bajo su padre; `items_count` sigue contando solo productos (`:70`).

### 6.4 Autopedido (E3)

- **Hoja de detalle** (`product-detail-sheet.tsx:16-31,76,156-163`): gana los grupos del producto con pre-selección de defaults (o la primera opción si no hay default); para variantes, no deja agregar sin variante elegida; el precio mostrado se recalcula base vigente + delta al cambiar la selección; stepper por opción cuantificable (`max_quantity > 1`).
- **Tarjeta** (`product-card.tsx:14,188`): producto con grupo `variant` muestra el precio con prefijo "desde" (F5-N3).
- **Carrito** (`cart.tsx:67-68`): identidad compuesta (no fusiona configuraciones distintas), reevaluación de base + deltas cada 60 s y al enfocar (incluido el persistido), y persistencia de la nueva forma.
- **Confirm** (`confirm.tsx`): maneja `INVALID_OPTIONS` (señala la línea) y 409 `option_unavailable` (carrito intacto, mismo criterio que los 409 actuales); un carrito persistido viejo sin `options` se envía con `options: []` y, si el producto ahora exige grupos, el servidor lo rechaza con error claro.
- `CatalogDataContext.tsx:27-35` (fetch único): deuda conocida; un cambio de grupos/opciones no llega al cliente abierto hasta recargar, pero el servidor protege el cobro (igual que F2/F3).

## 7. Flujos

### 7.1 `placeOrder` paso a paso (dentro de la transacción)

```mermaid
flowchart TD
    A[items con options] --> B[findProducts por menu + agotado]
    B --> C{producto en menu y no agotado?}
    C -- no --> D[409 PRODUCTS_UNAVAILABLE: not_found / unavailable]
    C -- si --> E[carga por lote: franjas + precios + grupos + opciones]
    E --> F[validar selecciones por linea]
    F --> G{estructura valida?}
    G -- no --> H[400 INVALID_OPTIONS con details por linea]
    G -- si --> I{opcion inactiva?}
    I -- si --> J[409 option_unavailable]
    I -- no --> K{franjas F2 del producto/categoria?}
    K -- fuera --> L[409 out_of_schedule]
    K -- dentro --> M[calcular padre vigente F3 + hijas delta x cantidad]
    M --> N[numerar depth-first y total en centavos]
    N --> O[insertar orders y order_items por lote unnest]
    O --> P[201 con lineas jerarquicas]
```

Pasos en código (extiende `place-order.ts:32-129`):

1. `findProducts` (menú + agotado, sin cambios, `:33-47`): `not_found`/`unavailable` → 409.
2. Carga por lote en el `Promise.all` existente (`:52-57`) sumando `findProductOptionGroups` y `findOptions` a franjas y precios. Se ensamblan en memoria: `groupsByProduct: Map<productId, Group[]>`, `optionsByGroup: Map<groupId, Option[]>`.
3. **Validación de selecciones** por línea (antes de calcular precio), acumulando `INVALID_OPTIONS.details`:
   - cada `option_id` existe, es del tenant y está en un grupo **asignado a ese producto** (→ `option_not_found` / `option_not_assigned`);
   - por grupo: cantidad de opciones distintas entre `min_select` y `max_select`; `single` con a lo sumo una; grupo obligatorio presente; grupo `variant` presente exactamente una vez (→ `group_missing` / `selection_min` / `selection_max`);
   - cantidad por opción entre 1 y `max_quantity`; `max_quantity = 1` con cantidad 1 (→ `quantity_range`);
   - sin opciones repetidas dentro de la misma línea (→ `option_duplicated`);
   - total de líneas (padres + hijas) ≤ 500 (→ `lines_limit`).
   - Si hay detalles → 400 `INVALID_OPTIONS`.
4. **Carreras 409**: opción `is_active = false` → `option_unavailable`; luego franjas F2 como hoy (`:67-80`) → `out_of_schedule`. Ambas acumulan en `PRODUCTS_UNAVAILABLE.details`.
5. **Cálculo**: padre `unit_price = effectivePriceAmount(product.price, prices, localDate, dayBit, time)` (F3 intacto, `:84-90`); una hija por opción con `unit_price = option.price_delta` y `quantity = cantidad_opción × quantity_padre`; `product_name` de la hija = nombre de la opción, `group_name` = nombre del grupo, `product_id = null`, `parent_line_number` = línea del padre.
6. **Numeración depth-first** y `total` = suma de `line_total` de todas las líneas en centavos (`:100`).
7. `insertOrder` + `insertItems` por lote (`unnest`), y respuesta 201 con `items` jerárquicos (sección 5.5).

### 7.2 Guardado del editor de grupos (concurrencia)

```mermaid
flowchart TD
    A[PATCH /option-groups/:id] --> B["transaccion: SELECT ... FOR UPDATE fila del grupo"]
    B --> C{existe y es del tenant?}
    C -- no --> D[404 OPTION_GROUP_NOT_FOUND]
    C -- si --> E[validar reglas y <=20 opciones / <=1 default]
    E --> F["sincronizar: borra ausentes, actualiza existentes, inserta nuevas"]
    F --> G[commit: guardado completo; el ultimo gana]
```

### 7.3 Clave canónica del duplicado exacto (F5-D-9)

`clave = product_id + '|' + options.map(o => o.option_id + ':' + o.quantity).sort().join(',')`. Dos líneas del body con la misma clave → 400 `INVALID_OPTIONS` (duplicado exacto). El carrito fusiona esas líneas antes de enviar, así el duplicado solo aparece por un bug del cliente. La `quantity` del padre no participa (pertenece a la línea, no a la configuración): dos líneas `{A, qty 2, opts []}` y `{A, qty 1, opts []}` no son "duplicado exacto", pero el cliente las envía ya fusionadas.

### 7.4 Casos borde

- Producto con grupo obligatorio sin opciones activas: queda imposible de pedir (400/409 al confirmar); aviso no bloqueante en el editor (F5-D-6); la tarjeta no se deshabilita automáticamente.
- Borrar un producto: sus `product_option_groups` caen por `CASCADE`; los pedidos históricos se leen por snapshot (`order_items.group_id/option_id` → `SET NULL`, snapshot intacto).
- Borrar un grupo en uso: 409 `OPTION_GROUP_IN_USE` (F5-N1); no se borran asignaciones.
- Editar un grupo compartido: afecta a todos sus productos; el editor lo advierte (F5-D-1).
- Dos `PATCH /option-groups/:id` concurrentes: el `FOR UPDATE` serializa; el último deja su conjunto completo.
- Pedido viejo (sin `line_type` por defecto ya aplicado): líneas `product` sin hijas; WhatsApp/detalle/métricas lo tratan como hoy.

## 8. Pruebas

### Backend

- `backend/test/option-groups/` (nuevo): CRUD con repositorio simulado; 400/422 de reglas (min > max, `single` con max > 1, `variant` inválido, más de un `is_default`, más de 20 opciones); 404 `OPTION_GROUP_NOT_FOUND`; 409 `OPTION_GROUP_IN_USE` al borrar en uso; `FOR UPDATE` en `PATCH`; sincronización por identidad de las opciones (conserva, actualiza, inserta y borra).
- `backend/test/products/`: `create-product`/`update-product` con `option_groups` (reemplazo de conjunto, orden = `sort_order`); 404 `OPTION_GROUP_NOT_FOUND` (grupo de otro tenant); 422 `VARIANT_GROUP_ALREADY_ASSIGNED` (segundo variant); tope 10; `get-public-catalog` con `option_groups` inline (solo activas, orden canónico, ETag estable al avanzar el reloj y cambiante al editar grupos/opciones/asignaciones); lecturas por lote sin N+1.
- `backend/test/orders/`: `place-order` con opciones y variantes — validación de selecciones (400 `INVALID_OPTIONS` por cada `reason`), 409 `option_unavailable`, cálculo padre vigente + hijas `delta × cantidad`, numeración depth-first, total = suma de todas las líneas (integridad RNF-001 con reloj fijo), duplicado exacto 400, tope 500 líneas; `insertItems` por lote (`unnest`) sin `line_total`; `items_count` solo padres; detalle con líneas jerárquicas; pedidos viejos sin backfill (líneas `product`).
- `backend/test/orders/whatsapp-message.spec.ts`: hijas indentadas (F5-N2), partes de 1500 caracteres con muchas opciones.
- `backend/test/metrics/postgre-metrics.repository.spec.ts`: `TOP_PRODUCTS` filtra `line_type = 'product'` (las opciones no aparecen ni inflan revenue).
- `backend/test/roles/route-permissions.spec.ts`: `option_groups:*` por rol y por tenant (root/owner sí, employee no).

### Mobile

- `cart-rules.test.ts`: identidad compuesta (no fusiona configuraciones distintas), `reevaluatePrices` con deltas, `parseCart` con carrito viejo sin `options`, `toOrderItems` con `options`.
- `option-rules.test.ts` (nueva): clave canónica, validación espejo del servidor, `optionErrorMessage`.
- `admin-api.test.ts`: tipos y normalización de `option_groups` (producto, catálogo, pedido) defensiva.
- `admin-order-rules.test.ts` y `new-order-reducer.test.ts`: congelar base + deltas, identidad compuesta, manejo de errores nuevos.
- La UI (hoja, editor de grupos, detalle indentado) queda manual (revisión visual a 360 px).

### `docs/testing.md`

Proponer `HU-39` (variantes y modificadores) y los `TC-358` a `TC-374` (feliz, negativa, límite, estrés; manuales marcados). Manuales: script `019` dos veces sobre base limpia y con datos (pedidos existentes quedan `product`, ETag idéntico), contrato con backend y base real, UI del editor de grupos y de la hoja de opciones, concurrencia `FOR UPDATE` (grupo y producto), y fixtures con productos con variantes y modificadores multi-línea.

## 9. Archivos

- **Database**: `database/scripts/019_option_groups.sql` (nuevo).
- **Backend nuevos**: `src/option-groups/` (api, application, domain, infraestructure, `option-groups.module.ts`); tests `test/option-groups/`.
- **Backend modificados**: `orders/application/place-order.ts`, `orders/domain/order.repository.ts` (`OrderProduct`/`NewOrderItem`/`OrderDetail.items`/`IOrderTransaction`), `orders/infraestructure/postgre-order.repository.ts` (`findProductOptionGroups`, `findOptions`, `insertItems` por lote, `SUMMARY_SELECT` filtrado, `findById`), `orders/domain/whatsapp-message.ts`, `orders/api/dto/create-order.dto.ts` (`options`, quitar `@ArrayUnique`), `orders/domain/order.errors.ts` (`invalidOptions`, `option_unavailable` en `UnavailableProduct`); `products/domain/product.entity.ts`, `products/domain/product.repository.ts` (`CreateProductData`/`UpdateProductData`/`IProductRepository`), `products/infraestructure/postgre-product.repository.ts` (`withDetails`, `replaceProductOptionGroups`, `findOptionGroupsByProductIds`, `findOptionsByGroupIds`), `products/api/dto/product.dto.ts`, `products/application/{create-product,update-product,get-public-catalog}.use-case.ts`; `metrics/infraestructure/postgre-metrics.repository.ts` (`TOP_PRODUCTS_SQL`); `app.module.ts` (registrar `OptionGroupsModule`).
- **Mobile nuevos**: `src/lib/option-rules.ts` y tests; `src/lib/money-rules.ts` (parseo y formato de montos compartidos por la hoja y el editor); `src/components/admin/option-picker-sheet.tsx` (hoja de opciones del alta de órdenes); `src/app/admin/(tabs)/catalogo/grupos/…` (listado y editor).
- **Mobile modificados**: `src/lib/api.ts` (tipos + normalización del catálogo y pedido), `src/lib/admin-api.ts` (tipos + CRUD de grupos), `src/lib/cart-rules.ts`, `src/lib/cart-availability.ts` (configuraciones que ya no se pueden pedir y tope de líneas), `src/lib/admin-order-rules.ts`, `src/lib/new-order-reducer.ts`, `src/components/product-editor.tsx` (sección "Opciones"), `src/components/order-card.tsx` (detalle indentado), `src/components/admin/new-order-*.tsx` (selección de opciones), `src/components/ui/mostrador/product-detail-sheet.tsx` (hoja con grupos), `src/components/ui/mostrador/product-card.tsx` (precio "desde"), `src/app/[tenantSlug]/[storeSlug]/cart.tsx`, `confirm.tsx`.

### Docs a actualizar (E4)

- `docs/api.md`: sección nueva de grupos de opciones; `Product` y catálogo público; body y respuesta de pedido (9.6 y 11); detalle de pedido (9.2); métricas (9.5); permisos (12).
- `docs/modelo-datos.md`: secciones nuevas 6.23–6.25 (`option_groups`, `options`, `product_option_groups`), actualización de 6.6 (`order_items`), 7 (índices) y 8 (script `019`).
- `docs/testing.md`: HU-39 y TC-358+.
- `docs/pendientes/catalogo-avanzado.md`: marcar F5 en las entregas y cerrar las decisiones aprobadas.

### Entregas (F5-D-11)

1. **E1 — Backend + DB**: script `019`, módulo `option-groups`, `Product.option_groups`, catálogo público, `placeOrder` con opciones, DTO de pedido, `insertItems` por lote, `items_count`/detalle/WhatsApp/métricas, tests backend.
2. **E2 — Backoffice mobile**: CRUD de grupos, sección "Opciones" del editor, alta de órdenes con opciones, detalle jerárquico, manejo de errores, tests espejo.
3. **E3 — Autopedido mobile**: hoja con grupos/variantes/defaults, carrito con identidad compuesta y reevaluación, confirm con errores nuevos, tarjeta "desde", tests espejo.
4. **E4 — Documentación**: `api.md`, `modelo-datos.md`, `testing.md`, `catalogo-avanzado.md`.

Despliegue: `019` a mano antes del backend nuevo; el body es aditivo (items sin `options` siguen válidos para productos sin grupos), así que backend y mobile no exigen despliegue simultáneo; aun así se recomienda E1–E3 juntas para que un cliente viejo no deje productos con grupos obligatorios sin poder pedir (F5-D-11).

## 10. Riesgos, alternativas descartadas y decisiones nuevas

### Decisiones nuevas (APPROVED)

| ID | Decisión | Estado actual | Causa | Alternativas | Recomendación | Efectos | Impacto | Riesgos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F5-N1 | Qué hace `DELETE /option-groups/:id` con un grupo asignado a productos | APPROVED | El análisis (sección 8) lo deja "a resolver en diseño". Un grupo es un recurso compartido; borrarlo afecta a todos sus productos. | (a) **409 `OPTION_GROUP_IN_USE` con FK `group_id ON DELETE RESTRICT`** (patrón categorías con productos); (b) borrar asignaciones en cascada (`ON DELETE CASCADE`) en silencio. | (a): protege un grupo compartido igual que `CATEGORY_HAS_PRODUCTS`; un borrado en silencio puede desconfigurar varios productos (incluida una variante que deja el producto imposible de pedir). Consistente con el código: `menus` usa CASCADE para composición derivada, `categories` usa RESTRICT para recursos editables compartidos. | El borrado de un grupo en uso responde 409 y no cambia nada; hay que desasignarlo de sus productos primero. | Bajo en backend (traducción de violación de FK); medio en UI (confirmación con cantidad de productos). | Sin alternativa (a), un error del usuario desconfigura productos en silencio. |
| F5-N2 | Formato de las líneas hijas en WhatsApp | APPROVED | El análisis (sección 8) deja el "formato exacto a resolver en diseño". Hay que fijar el texto que ve el local. | (a) Hijas indentadas: opción con recargo `  + Queso extra ×2 — $400,00`, opción sin recargo `  · Sin cebolla — $0,00`; (b) todo con `+` (pierde la distinción "cobrado vs gratis"); (c) solo indent sin prefijo (menos legible). | (a): distingue visualmente el recargo del "quitar/opción incluida" y reutiliza el formato de cantidad y total existente. La cantidad de la hija es la ya multiplicada (opción × padre). | El mensaje gana una línea por opción con el prefijo según `price_delta`; más opciones = más partes de 1500. | Bajo (solo `whatsapp-message.ts` y tests). | Ninguno relevante; es texto legible, no afecta cobro ni datos. |
| F5-N3 | Precio "desde" en la tarjeta: derivar del cliente o agregar un campo al contrato | APPROVED | Un producto con variantes muestra "desde" (análisis sección 3), pero el catálogo no dice explícitamente que hay variantes. | (a) **El cliente deriva "desde" si algún `option_groups[].kind === 'variant'`** (sin campo nuevo); (b) el servidor agrega `price_from`/`has_variants` al `PublicProduct`. | (a): sin cambio de contrato ni de ETag; el `kind` ya viaja inline y es la única señal necesaria. | La tarjeta calcula el prefijo con una regla pura (`product-rules`/`catalog-rules`); la hoja exige variante y recalcula el precio. | Solo mobile (E3). | Ninguno; si más adelante el "desde" exige el precio mínimo real, se reabre con (b). |
| F5-N4 | Dónde se valida "a lo sumo un grupo variant por producto" | APPROVED | No hay índice de base que cruce `product_option_groups` con `option_groups.kind` (depende del grupo, mutable). | (a) **En el caso de uso, bajo el `FOR UPDATE` de la fila del producto** (reemplazo de conjunto, el último guardado gana); (b) índice parcial/trigger en base. | (a): espejo de F4.1-D-2 para el nombre efectivo; la regla se valida antes de la transacción y el `FOR UPDATE` serializa. | Asignar un segundo grupo `variant` responde 422 `VARIANT_GROUP_ALREADY_ASSIGNED`. | Bajo. | Una carrera de dos `PATCH /products` concurrentes la resuelve el `FOR UPDATE`; sin él, dos variant podrían coexistir. |
| F5-N5 | `option_groups` completos en el listado `GET /products` o solo en el detalle | APPROVED | La alta de órdenes del backoffice necesita los grupos (para la hoja de selección) y lee `GET /products?store_id`; el editor lee `GET /products/:id`. Incluir grupos+opciones en todo listado aumenta el payload del backoffice. | (a) **Incluir `option_groups` en listado y detalle** (consistentes con `prices`, que ya viaja en ambos); (b) solo en el detalle y un endpoint extra para el alta de órdenes. | (a): sin rutas nuevas y con un costo acotado (topes 10×20; el listado es autenticado, no está bajo el presupuesto Lighthouse del catálogo público). | `withDetails` carga grupos+opciones por lote en `findAll` y `findOne`. | Bajo (backend y mobile). | Un tenant con 200 productos × 10 grupos × 20 opciones genera un listado grande; mitigación: es backoffice autenticado y se mide en E1 si incomoda. |
| F5-N6 | Identidad de las opciones al editar un grupo | APPROVED | Surgida en la revisión de E1 (DEF-3): el `PATCH /option-groups/:id` borraba y recreaba las opciones con ids nuevos, lo que anulaba `order_items.option_id` y rompía carritos abiertos (`option_not_found`). | (a) **El PATCH conserva la identidad: cada opción del body trae `option_id` opcional; con id existente del grupo se actualiza, sin id se crea, la que falta se borra**; (b) mantener el reemplazo con ids nuevos y documentarlo. | (a): conserva la trazabilidad de pedidos y no invalida carritos por un cambio de nombre o recargo. | El body del PATCH gana `options[].option_id`; un id que no pertenece al grupo es 400; el backoffice (E2) reenvía `option_id` e `is_active`. | Backend (caso de uso, repositorio, DTO, tests) y E2. | Borrar una opción sigue anulando `option_id` en pedidos viejos (snapshot intacto). |
| F5-N7 | Cambio de `kind` a `variant` de un grupo ya asignado | APPROVED | Surgida en la revisión de E1 (DEF-2): la regla de un solo grupo `variant` por producto solo se validaba al asignar. | (a) **Rechazar con 422 `VARIANT_GROUP_ALREADY_ASSIGNED` el PATCH que pasa un grupo a `variant` si algún producto que lo tiene asignado ya tiene otro grupo `variant`, validado bajo el `FOR UPDATE` del grupo**; (b) documentar la limitación. | (a): mantiene la invariante de F5-D-2 en todos los caminos de escritura. | El PATCH del grupo puede responder 422. | Backend (caso de uso o repositorio y tests). | Carrera residual entre asignar un variant a un producto y cambiar el kind de otro grupo a la vez; ventana mínima, documentada. |
| F5-N8 | Agregar `order_items.note` (nota libre por línea) en el `019` | REJECTED | Relevado en la planificación de F6 (`catalogo-avanzado.md`, temas a evaluar): el `019` era la última oportunidad de sumar la columna sin otra migración de `order_items`. | (a) solo la columna, sin UI ni API; (b) nota completa en F5; (c) no hacer nada. | El usuario eligió (c): por ahora no es necesaria. | Sin cambios en `019` ni en el contrato. | Ninguno en F5. | Si se pide más adelante, requiere una migración nueva de `order_items` (excepción explícita a D8/F5-D-5). |

Notas de diseño (consecuencias de decisiones ya aprobadas, no PENDIENTE):

- La variante no tiene SKU ni precio absoluto: el delta viaja como línea hija; el `products.price` sigue siendo el de referencia (base = variante más chica), convención a documentar (F5-D-2).
- El servidor no aplica defaults: la pre-selección es responsabilidad del cliente; un grupo obligatorio sin selección es 400 (F5-D-6).
- `options.price_delta` ignora los deltas enviados por el cliente; el servidor lee el delta vigente (RNF-001, F5-D-6).
- El revenue por producto en Ventas no incluye los recargos de opciones (limitación documentada, F5-D-10-d diferido).
- `order_items.group_id`/`option_id` son trazabilidad (`SET NULL`); el snapshot de nombre y precio hace que el pedido histórico no dependa de esas tablas (F5-D-5).
- `combo_child` se reserva en el CHECK de `line_type` pero no se usa en F5; F6 no requerirá otra migración de `order_items` (F5-D-4/D-5).

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Payload del catálogo crece con grupos inline | Latencia y presupuesto Lighthouse (≤ 2 MB, `perf/README.md:38`) | Topes 10×20; solo lo asignado; lecturas por lote; medición k6/Lighthouse en E1; alternativa lazy documentada (F5-D-9) |
| Cambiar `order_items` rompe pedidos históricos o consumidores | Reportes, WhatsApp y detalle ilegibles | Snapshots completos; default `line_type = 'product'`; tests con pedidos viejos; `items_count` y métricas filtrados en la misma entrega |
| Nombres de constraint por defecto difieren de lo esperado en la base real | `019` falla o deja CHECKs viejos | Verificar `pg_constraint` antes de correr; `DROP CONSTRAINT IF EXISTS` + `ADD` idempotente; backup y `--single-transaction` |
| Cantidad hija supera el CHECK actual (50 × 10) | Inserción rechazada | `019` relaja `quantity >= 1` con topes en aplicación; tests de borde |
| Recargo 0 choca con `unit_price > 0` | Opciones de quitar imposibles | `019` relaja a `>= 0`; `orders.total > 0` sigue garantizado (el base es > 0) |
| Carrera: opción desactivada entre catálogo abierto y confirmación | Pedido rechazado o cobro incorrecto | Validación dentro de la transacción; 409 `option_unavailable`; carrito intacto; fetch único es deuda conocida (F2/F3) |
| Grupo obligatorio sin opciones activas | Producto imposible de pedir | Aviso no bloqueante en el editor; 400/409 claro al confirmar |
| Editar un grupo compartido afecta a todos sus productos | Cambios inesperados en varios productos | El editor advierte la cantidad de productos asignados; sin overrides por producto (F5-D-1) |
| E1 desplegada sin E2/E3 | Cliente viejo no puede pedir productos con grupos obligatorios | Despliegue conjunto recomendado (F5-D-11); el body sin `options` sigue válido para productos sin grupos |
| `017`/`018` no aplicados en el entorno de F5 | `019` y el backend asumen F4/F4.1 | Aplicar `017` y `018` antes de `019` |

### Deuda conocida (E4)

Limitaciones del código implementado que se documentan en vez de corregirse en F5:

| Tema | Qué pasa | Tratamiento |
| --- | --- | --- |
| Tope de unidades por producto | La tarjeta permite hasta 50 unidades **en total** de un producto sumando todas sus configuraciones (`MAX_QUANTITY - quantityByProduct`), pero el carrito admite hasta 50 **por línea** y el servidor no limita por producto: el body admite 50 líneas de producto y 500 líneas totales, así que un pedido puede superar 50 unidades del mismo producto editando líneas o por el alta del backoffice. | Consistente con el contrato previo (el tope de 50 es por línea). Si el negocio quiere un tope por producto, se agrega en el servidor y en el carrito con su caso de prueba; no cambia el modelo. |
| `option_not_found` vs `option_not_assigned` | El servidor carga las opciones de la unión de grupos de los productos **del pedido**. Si el grupo de la opción no está asignado a ningún producto del pedido, la opción no se carga y se informa `option_not_found` aunque exista; `option_not_assigned` solo aparece cuando el grupo está en otro producto del mismo pedido. | Es una imprecisión de diagnóstico, no de validación (el pedido se rechaza igual). El cliente solo muestra el mensaje; se puede afinar cargando las opciones por `option_id` si molesta. |
| Borrar una opción anula `option_id` en pedidos viejos | El `PATCH` que quita una opción la borra y `order_items.option_id` pasa a `NULL` por `ON DELETE SET NULL`; el snapshot de nombre y precio queda intacto. | Aceptado por F5-N6: se prioriza conservar la identidad al renombrar o recargar. La trazabilidad fina de una opción borrada se pierde; el pedido sigue legible. |
| Carrera residual de F5-N7 | Cambiar el `kind` de un grupo a `variant` se valida bajo el `FOR UPDATE` del **grupo**, pero asignar un grupo `variant` a un producto toma el `FOR UPDATE` del **producto**. Dos operaciones concurrentes (asignar una variante a un producto mientras otro grupo que ese producto usa pasa a `variant`) podrían dejar el producto con dos grupos `variant`; la ventana es mínima. | Documentada y aceptada en F5-N7. Cerrarla exigiría un lock común (por ejemplo, del producto) en el `PATCH` del grupo o un índice/trigger que no depende de una columna mutable. |
| Payload del catálogo sin medir | Los grupos viajan inline con sus opciones (topes 10 grupos × 20 opciones); no se midió el peor caso con k6 ni Lighthouse (sin staging), así que el presupuesto de 2 MB de `perf/README.md` sigue sin verificar. | Medición pendiente en E1/staging. Si el peor caso se acerca al presupuesto, se reducen los topes o se pasa al endpoint lazy descartado en F5-D-9. |

### Alternativas descartadas

- Entidad propia `product_variants` con precio absoluto: rechazada (F5-D-2-b), duplica precio/disponibilidad/etiquetas.
- Deltas negativos: rechazados (F5-D-3-b), sin caso concreto y complican los CHECKs del total.
- JSON de opciones en la línea padre: rechazado (D8), complica métricas y oculta reglas de precio.
- Tabla separada `order_item_options`: rechazada (D8), dos tablas sincronizadas y total ya no es suma de una tabla.
- Renombrar `product_name` a `item_name`: rechazado (F5-D-5-d), churn en todos los consumidores sin necesidad.
- Endpoint lazy de opciones del catálogo: rechazado (F5-D-9-b), rompe el fetch único y agrega una ida por producto.
- `option_store_sold_out` + endpoint por local desde F5: diferido (F5-D-7-b), sin caso concreto confirmado.
- Override de grupos por menú: rechazado (F5-D-8-b), agrega una dimensión de configuración sin pedido del plan.

## 11. Criterios de aceptación

1. Script `019` idempotente y seguro de correr a mano (`--single-transaction`): crea `option_groups`, `options` y `product_option_groups` con CHECKs nombrados, FKs (`CASCADE`/`RESTRICT` según F5-N1), índices y comentarios; agrega las columnas de `order_items` con defaults y sus CHECKs/FKs; reemplaza `unit_price` a `>= 0` y `quantity` a `>= 1`; siembra `option_groups:*` (root/owner). Correrlo dos veces no cambia nada; los pedidos existentes quedan como líneas `product` sin hijas y el catálogo de un local sin grupos mantiene cuerpo y ETag idénticos.
2. CRUD `/option-groups` con permisos nuevos; sincronización de opciones por identidad bajo `FOR UPDATE`; grupo de otro tenant → 404 `OPTION_GROUP_NOT_FOUND`; reglas inválidas → 400/422 documentados; borrar un grupo en uso → 409 `OPTION_GROUP_IN_USE` (F5-N1).
3. `POST`/`PATCH /products` aceptan y devuelven `option_groups` (lectura: grupos completos; escritura: `string[]` con reemplazo de conjunto, `null` → 400, orden del arreglo = `sort_order`); grupo de otro tenant → 404; segundo `variant` → 422; tope 10 → 400.
4. Catálogo público: `option_groups` por producto (solo activas), orden canónico, ETag estable al avanzar el reloj y cambiante al editar grupos/opciones/asignaciones; lecturas por lote sin N+1.
5. Pedido (pública y backoffice): el servidor valida pertenencia, mín/máx, obligatorio, única/múltiple, cantidades y actividad; calcula padre = vigente F3 e hijas = delta × (opción × padre); total = suma de todas las líneas en centavos; precios/deltas del body descartados; mismo producto con opciones distintas aceptado, duplicado exacto 400; 400 `INVALID_OPTIONS` y 409 `option_unavailable`; carrito intacto ante 409.
6. `order_items`: líneas hijas con snapshot de grupo/opción, `parent_line_number` válido, numeración depth-first; `items_count` solo padres; detalle y WhatsApp jerárquicos; Mercado Pago sin cambios; métricas solo líneas `product`.
7. Autopedido: hoja con grupos/variantes/defaults; carrito con identidad compuesta y reevaluación de base + deltas; confirm maneja los errores nuevos; tarjeta "desde" en productos con variantes.
8. Backoffice: CRUD de grupos, sección "Opciones" del editor, alta de órdenes con opciones y precio vigente + deltas, detalle jerárquico; el empleado lee grupos vía `products:read` y no puede editarlos.
9. Tests unit backend y espejo mobile, casos de uso con reloj fijo e integridad del total (RNF-001) con opciones y variantes; `docs/testing.md` con HU-39 y TC-358+; lo que requiere base real, concurrencia o revisión visual queda marcado como manual.
10. F6 puede implementar combos y sus hijos con sus propios modificadores sin otra migración de `order_items`: `line_type = 'combo_child'`, `product_id`, recargo, cantidad y profundidad 2 ya cubiertos (verificación de diseño).
