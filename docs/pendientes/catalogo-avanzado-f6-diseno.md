# Catálogo avanzado, F6: diseño de combos y sus hijos

Estado: diseño aprobado. F6 implementada y revisada en las cuatro entregas (E1 script `020` y backend; E2 backoffice mobile; E3 autopedido mobile; E4 documentación), sin commitear, pendiente de validación del usuario. Basado en las decisiones aprobadas del análisis `docs/pendientes/catalogo-avanzado-f6-analisis.md` (F6-D-1 a F6-D-11 APPROVED; F6-D-3 aprobada con modificación) y en las decisiones nuevas de este documento (F6-N1 a F6-N9 APPROVED; F6-N7 aprobada con modificación). Este documento baja esas decisiones a detalle (script `020`, contratos, algoritmo de `placeOrder`, mobile, archivos, pruebas y riesgos) sin reabrirlas. Reutiliza la forma de diseño de F5 (`catalogo-avanzado-f5-diseno.md`) y su código ya implementado (backend `e795e20`, mobile `8d9cd23`, docs `7294c85`). Plan general en `docs/pendientes/catalogo-avanzado.md`.

Nota de aplicación de scripts: se corren a mano (no con `db:apply`), con backup y `psql -v ON_ERROR_STOP=1 --single-transaction` (`docs/modelo-datos.md`, sección 8). El último aplicado es `019`; el próximo libre es `020`. Los scripts son idempotentes, sin `BEGIN/COMMIT` dentro del archivo, y no se editan los ya aplicados.

## 1. Objetivo y alcance

Agregar combos al catálogo: un combo es un producto (`products.product_type = 'combo'`) compuesto por hijos referenciados en dos tablas de tenant (`combo_slots`, `combo_slot_items`). Un slot es `fixed` (composición cerrada, un único hijo expandido por el servidor) o `choice` (el cliente elige items distintos entre `min_select` y `max_select`). El "agrandar" (upgrade) es un slot `choice` con una opción preseleccionada (`is_default`), no un modificador F5. El precio del combo es su precio vigente F3 más los recargos (`price_delta`) de los items elegidos y los deltas de los modificadores F5 del combo y de cada hijo. `order_items` ya está listo (`line_type = 'combo_child'` reservado en `019`): no requiere otra migración.

### Incluido

- Script `020`: `products.product_type`, tablas `combo_slots`/`combo_slot_items` (con `is_default`), índices, comentarios y actualización del comentario de `order_items.line_type`. Sin migración de `order_items`.
- `Product` gana `product_type` (lectura/escritura) y `combo` (estructura completa con slots e items, en lectura y en escritura con reemplazo atómico).
- Catálogo público con `combo` inline (solo items no agotados, combos bloqueados por agotado excluidos, orden canónico, ETag intacto, lecturas por lote).
- `placeOrder` con expansión de slots fijos, validación de slots de elección y opciones de hijos y del combo, cálculo de tres niveles (combo → hijo → opción), numeración depth-first, conteo extendido de 500 líneas y errores nuevos.
- DTO de pedido con `children` por línea; clave canónica y duplicado exacto extendidos.
- WhatsApp jerárquico a profundidad 2; detalle de pedido jerárquico; métricas con filtro `line_type = 'product'`; `items_count` y Mercado Pago sin cambios.
- Borrado de producto protegido: `DELETE /products/:id` de un hijo en uso → 409 `PRODUCT_IN_COMBO_USE`.
- Backoffice mobile (editor de combo dentro del editor de producto, alta de órdenes con configuración de combo, detalle a tres niveles) y autopedido (hoja de combo, `CartLine.children`, identidad compuesta, reevaluación, confirm con errores nuevos, tarjeta "Desde").
- Documentación (E4): `api.md`, `modelo-datos.md`, `testing.md`, `catalogo-avanzado.md`.

### Excluido

- Reemplazo de hijo (swap con semántica de reemplazo), venta parcial de un combo, atribución recursiva del precio del combo a los hijos en métricas, cantidad elegida por el cliente por slot ("elegí 4 empanadas", extensión futura), modificadores anidados más allá de la profundidad 2.
- Estación de cocina / ruteo, IVA por producto, modalidad de entrega, productos sugeridos, IDs externos y atributos de edad/tiempo: descartados o al backlog (sección 7 del análisis).
- Cambios a `menus`, `menu_stores`, `menu_items`, `menu_categories`, `option_groups`/`options`/`product_option_groups` (salvo su uso como modificadores del combo), Mercado Pago y el checkout de un único item (C4).

## 2. Decisiones

Las once decisiones de fase están aprobadas en el análisis. En resumen: el combo es un producto con `product_type` (D-1); estructura en dos tablas de tenant con FK `RESTRICT` al producto hijo y `is_default` como opción preseleccionada (D-2); el upgrade es un slot `choice` con `is_default`, no un modificador F5 (D-3, aprobada con modificación); cantidad (1..10) y recargo (>= 0) fijados por el comercio en la estructura, slots fijos expandidos por el servidor, en slots de elección el cliente elige producto (no cantidad), hijos solo `simple` y cantidades multiplicadas por la del combo (D-4); regla de combo no disponible cuando un hijo fijo está agotado/fuera de franja o un slot de elección no alcanza `min_select`, aplicada igual en catálogo y en `placeOrder` (409 `child_unavailable`), sin venta parcial ni reemplazos (D-5); orden de cálculo y errores de la sección 5, tope de 500 líneas conservado (D-6); catálogo público inline con ETag estable (D-7); estructura embebida en `/products` sin módulo ni permisos nuevos y borrado protegido (D-8); WhatsApp/detalle/métricas/MP (D-9); carrito con identidad compuesta y reevaluación (D-10); entregas E1–E4 con despliegue conjunto E1–E3 (D-11).

Las decisiones **nuevas** de este diseño están en la sección 10 (F6-N1 a F6-N7 APPROVED; F6-N7 modificada).

## 3. Modelo de datos

Dos tablas nuevas (de tenant) y una columna en `products`, en el script `020`. `order_items` **no cambia**: `line_type = 'combo_child'`, `product_id`, recargo (`unit_price >= 0`), cantidad (`>= 1`) y profundidad 2 ya están cubiertos por `019` (verificación en `catalogo-avanzado-f6-analisis.md`, sección 2).

### 3.1 `products.product_type`

Columna nueva, aditiva, sin backfill (el default deja las filas existentes en `simple`):

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `product_type` | VARCHAR(10) | no | `'simple'` | CHECK `ck_products_product_type`: `IN ('simple','combo')` |

- El tipo fijo/configurable **no** se guarda: se deriva de los slots (un combo con al menos un slot `choice` es configurable; con todos `fixed` es fijo). Evita un dato redundante que pueda contradecir a los slots (F6-D-1).
- Cambiar `product_type` a `simple` borra la estructura en la misma transacción; cambiar a `combo` sin estructura da 422 (sección 5.3). Cambiar a `combo` un producto que es hijo de otros combos responde 409 (F6-N1).

### 3.2 `combo_slots`

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK |
| `combo_id` | UUID | no | | FK `products(product_id)` `ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `name` | VARCHAR(80) | no | | CHECK `ck_combo_slots_name`: `length(btrim(name)) >= 1` |
| `kind` | VARCHAR(10) | no | `'choice'` | CHECK `ck_combo_slots_kind`: `IN ('fixed','choice')` |
| `min_select` | SMALLINT | no | `0` | CHECK `ck_combo_slots_min_select`: `>= 0` |
| `max_select` | SMALLINT | no | `1` | CHECK `ck_combo_slots_max_select`: `>= 1` |
| `sort_order` | INTEGER | no | `0` | |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

Reglas de integridad (CHECKs nombrados):

- `ck_combo_slots_min_le_max`: `min_select <= max_select`.
- `ck_combo_slots_fixed_rule`: `kind <> 'fixed' OR (min_select = 1 AND max_select = 1)`.

Un slot `fixed` es un slot degenerado: un único item, `min_select = max_select = 1`. El nombre del slot fijo se autocompleta con el nombre del hijo en el editor (el backend lo valida y lo fija). El nombre no es único (como `playlists.name`). Índice `ix_combo_slots_combo (combo_id)` para la lectura por lote y la comprobación `CASCADE`.

### 3.3 `combo_slot_items`

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `slot_item_id` | UUID | no | `gen_random_uuid()` | PK |
| `slot_id` | UUID | no | | FK `combo_slots(slot_id)` `ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `product_id` | UUID | no | | FK `products(product_id)` `ON DELETE RESTRICT` |
| `quantity` | SMALLINT | no | `1` | CHECK `ck_combo_slot_items_quantity`: `BETWEEN 1 AND 10` |
| `price_delta` | NUMERIC(12,2) | no | `0` | CHECK `ck_combo_slot_items_price_delta`: `>= 0` |
| `is_default` | BOOLEAN | no | `FALSE` | |
| `sort_order` | INTEGER | no | `0` | |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

- `price_delta` viaja como string de 2 decimales (misma regex `PRICE` que `products.price`, `product.dto.ts:14`). `0` = hijo incluido en el precio del combo.
- `quantity` es la cantidad del hijo **por unidad del combo** (1 a 10); la cantidad de la línea `combo_child` es `quantity × cantidad_del_combo` (F6-D-4). No es una cantidad elegida por el cliente.
- `is_default` marca la opción preseleccionada del slot (el mecanismo del upgrade, F6-D-3). Regla en la sección 3.5.
- `product_id ON DELETE RESTRICT`: un producto referenciado como hijo no se borra (409 `PRODUCT_IN_COMBO_USE`, F6-D-8); tampoco se puede cambiar a `combo` mientras sea hijo (F6-N1).
- Índices `ix_combo_slot_items_slot (slot_id)` (lectura por lote y `CASCADE`) e `ix_combo_slot_items_product (product_id)` (comprobación `RESTRICT`).

El `tenant_id` de slots e items se valida contra el del combo y del producto en la aplicación (no hay CHECK cruzado en la base, patrón `019`).

### 3.4 `order_items`: sin cambios

No se agregan columnas ni constraints. `combo_child` ya está en `ck_order_items_line_type` (`019:102`). Las líneas de hijo llevan `product_id` (el hijo, FK `ON DELETE SET NULL`), `product_name` (snapshot), `unit_price` (recargo), `quantity` (item × combo) y `parent_line_number` (la línea del combo). Las opciones del hijo son líneas `option` con `parent_line_number` = línea del hijo (`group_name` obligatorio, `product_id` NULL). La profundidad máxima (2) la valida la aplicación, no la base. `020` actualiza el `COMMENT ON order_items.line_type` (repetible), sin tocar nada más.

### 3.5 Reglas de dominio y validación exactas

- **Slot fijo (`fixed`)**: un único item (cantidad 1 a 10, recargo 0 o mayor), `min_select = max_select = 1`. El servidor lo expande de forma determinista al pedir (el body no elige producto); opcionalmente el cliente puede enviar una entrada `{ slot_id, options }` en `children` para configurar los modificadores F5 del hijo (F6-N7). El nombre se fija al del hijo.
- **Slot de elección (`choice`)**: el cliente elige items **distintos** entre `min_select` y `max_select` (cuenta items, no cantidades, igual que F5). `min_select` 0 a 20, `max_select` 1 a 20, `min_select <= max_select`.
- **`is_default` (regla definida y justificada)**: a lo sumo **una** opción `is_default` por slot, validada en la aplicación al normalizar la estructura (antes de la transacción). Regla equivalente a "exactamente uno": el cliente pre-selecciona el item marcado `is_default`; si un slot de elección obligatorio (`min_select >= 1`) no tiene default, pre-selecciona el primer item activo (espejo exacto de `option-rules.defaultSelection`, `mobile/src/lib/option-rules.ts:60-65`). El servidor **nunca** completa selecciones faltantes (F5-D-6). Se elige "a lo sumo uno + fallback del cliente" y no "exactamente uno" porque: (1) es consistente con `options.is_default` de F5, ya implementado y testeado; (2) no obliga a marcar un default en un slot opcional (`min_select = 0`), donde una pre-selección forzada sumaría un recargo que nadie pidió; (3) mantiene al servidor libre de completar selecciones.
- **Un combo no puede ser hijo**: el producto hijo debe ser `product_type = 'simple'` (validado al guardar → 422, y al pedir → 400). Garantiza la profundidad máxima 2 (F6-D-4).
- **Un producto combo no puede**: (1) ser hijo de otro combo (recién dicho); (2) referenciarse a sí mismo como hijo (un `slot_item.product_id` distinto de `combo_id` → 422); (3) no tener slots (combo vacío, no pedible → 422); (4) tener un hijo de otro tenant (→ 404 `PRODUCT_NOT_FOUND`).
- **Topes** (DTO, 400): 8 slots por combo, 20 items por slot, `quantity` de item 1 a 10, `price_delta >= 0`, nombres de 1 a 80 con trim. Acotan el payload del catálogo y las líneas por pedido (F6-D-6).
- **Recargo del hijo vs precio del hijo**: el precio base del hijo (`products.price`) **no se cobra** dentro del combo; el combo cobra su precio vigente F3 + recargos. Cambiar el precio del hijo suelto no cambia el combo (convención documentada en el editor).
- **Modificadores de los hijos**: el hijo conserva sus grupos F5 (`product_option_groups`). Los items de elección llevan opciones en `children[].options`; los hijos **fijos** pueden llevar opciones de forma opcional con una entrada `{ slot_id, options }` (el servidor sigue expandiendo el hijo fijo; la entrada solo aporta sus opciones). Las opciones se validan contra los grupos F5 del hijo como cualquier producto: grupo obligatorio sin elección (o sin entrada para ese hijo fijo) → 400, con `child_index`/`slot_id`; el cliente pre-selecciona el default, el servidor no completa (F5-D-6).

### 3.6 Script `020`

`database/scripts/020_combos.sql`. Crea la columna, las dos tablas, índices y comentarios; actualiza el comentario de `order_items.line_type`. Idempotente y **sin** `BEGIN/COMMIT`. Orden de pasos (cada uno idempotente por sí mismo):

1. `products.product_type` con `ADD COLUMN IF NOT EXISTS` + default `'simple'`, y su CHECK con `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`.
2. `combo_slots` y `combo_slot_items` con `CREATE TABLE IF NOT EXISTS`, CHECKs nombrados, FKs (`CASCADE` al combo y al slot; `RESTRICT` al producto hijo; tenant sin cascade) e índices.
3. `COMMENT ON` de tablas, columnas e índices.
4. `COMMENT ON order_items.line_type` (repetible; no cambia la estructura).
5. Sin siembra de permisos: reutiliza `products:*` (F6-D-8). No se siembran datos (los productos existentes quedan `simple` por el default).

#### DDL completo del script `020`

```sql
-- combos y sus hijos (F6); idempotente

-- F6-D-1: products.product_type ('simple'|'combo'); el tipo fijo/configurable se deriva de los slots.
-- F6-D-2: combo_slots (fixed/choice) + combo_slot_items (hijo, cantidad, recargo, is_default).
-- F6-D-3: el upgrade ("agrandar") es un slot choice con una opcion preseleccionada (is_default).
-- F6-D-4: hijos solo product_type='simple' (profundidad maxima 2), cantidad 1..10, recargo >= 0.
-- order_items NO cambia: line_type='combo_child' ya reservado en 019 (solo se actualiza su comentario).

-- products.product_type
alter table products add column if not exists product_type VARCHAR(10) NOT NULL DEFAULT 'simple';
alter table products drop constraint if exists ck_products_product_type;
alter table products add constraint ck_products_product_type check (product_type in ('simple', 'combo'));
comment on column products.product_type is 'simple = producto comun; combo = producto compuesto por hijos (combo_slots). El tipo fijo/configurable se deriva de los slots';

create table if not exists combo_slots (
    slot_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    combo_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    name VARCHAR(80) NOT NULL,
    kind VARCHAR(10) NOT NULL DEFAULT 'choice',
    min_select SMALLINT NOT NULL DEFAULT 0,
    max_select SMALLINT NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_combo_slots_name CHECK (length(btrim(name)) >= 1),
    CONSTRAINT ck_combo_slots_kind CHECK (kind IN ('fixed', 'choice')),
    CONSTRAINT ck_combo_slots_min_select CHECK (min_select >= 0),
    CONSTRAINT ck_combo_slots_max_select CHECK (max_select >= 1),
    CONSTRAINT ck_combo_slots_min_le_max CHECK (min_select <= max_select),
    CONSTRAINT ck_combo_slots_fixed_rule CHECK (kind <> 'fixed' OR (min_select = 1 AND max_select = 1)),
    CONSTRAINT fk_combo_slots_combo FOREIGN KEY (combo_id) REFERENCES products(product_id) ON DELETE CASCADE
);

create index if not exists ix_combo_slots_combo on combo_slots (combo_id);

comment on table combo_slots is 'Slot de un combo: fixed (composicion cerrada, un item) o choice (el cliente elige items distintos entre min_select y max_select). El upgrade es un slot choice con item is_default (F6-D-3)';
comment on column combo_slots.combo_id is 'Combo al que pertenece el slot; el borrado del combo borra su estructura (ON DELETE CASCADE)';
comment on column combo_slots.tenant_id is 'Comercio dueno; aislar sin join a products (RNF-012)';
comment on column combo_slots.name is 'Nombre visible del slot; no es unico. En los fijos se autocompleta con el nombre del hijo';
comment on column combo_slots.kind is 'fixed = un unico item (composicion cerrada, min=max=1); choice = el cliente elige items distintos';
comment on column combo_slots.min_select is 'Minimo de items distintos a elegir (>= 0); cuenta items, no cantidades. fixed fuerza 1';
comment on column combo_slots.max_select is 'Maximo de items distintos (>= 1); fixed fuerza 1';
comment on column combo_slots.sort_order is 'Orden del slot dentro del combo; el orden del arreglo al guardar es el sort_order';
comment on index ix_combo_slots_combo is 'Sirve la lectura por lote combo_id = ANY(...) y la comprobacion CASCADE';

create table if not exists combo_slot_items (
    slot_item_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slot_id UUID NOT NULL,
    tenant_id UUID NOT NULL REFERENCES tenants(tenant_id),
    product_id UUID NOT NULL,
    quantity SMALLINT NOT NULL DEFAULT 1,
    price_delta NUMERIC(12,2) NOT NULL DEFAULT 0,
    is_default BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT ck_combo_slot_items_quantity CHECK (quantity BETWEEN 1 AND 10),
    CONSTRAINT ck_combo_slot_items_price_delta CHECK (price_delta >= 0),
    CONSTRAINT fk_combo_slot_items_slot FOREIGN KEY (slot_id) REFERENCES combo_slots(slot_id) ON DELETE CASCADE,
    CONSTRAINT fk_combo_slot_items_product FOREIGN KEY (product_id) REFERENCES products(product_id) ON DELETE RESTRICT
);

create index if not exists ix_combo_slot_items_slot on combo_slot_items (slot_id);
create index if not exists ix_combo_slot_items_product on combo_slot_items (product_id);

comment on table combo_slot_items is 'Item de un slot: referencia un producto hijo con cantidad y recargo propios. El precio base del hijo NO se cobra dentro del combo';
comment on column combo_slot_items.slot_id is 'Slot al que pertenece el item; el borrado del slot borra sus items (ON DELETE CASCADE)';
comment on column combo_slot_items.tenant_id is 'Comercio; siempre coincide con el tenant del combo y del producto (lo valida la aplicacion)';
comment on column combo_slot_items.product_id is 'Producto hijo (debe ser product_type=simple). ON DELETE RESTRICT: un producto en uso como hijo no se borra (409 PRODUCT_IN_COMBO_USE)';
comment on column combo_slot_items.quantity is 'Cantidad del hijo por unidad de combo (1..10). La cantidad de la linea combo_child es cantidad x cantidad del combo';
comment on column combo_slot_items.price_delta is 'Recargo del hijo (>= 0); 0 = incluido. Viaja como string de 2 decimales';
comment on column combo_slot_items.is_default is 'Opcion preseleccionada del slot choice (a lo sumo una por slot); es el mecanismo del upgrade (F6-D-3)';
comment on column combo_slot_items.sort_order is 'Orden del item dentro del slot; el orden del arreglo al guardar es el sort_order';
comment on index ix_combo_slot_items_slot is 'Sirve la lectura por lote slot_id = ANY(...) y la comprobacion CASCADE';
comment on index ix_combo_slot_items_product is 'Hace barata la comprobacion RESTRICT al borrar o cambiar un producto hijo';

-- order_items no cambia: actualizar solo el comentario (repetible).
comment on column order_items.line_type is 'Discrimina la linea: product (padre), option (hija) o combo_child (hijo de combo, F6). Las filas existentes quedan product por el default';
```

#### Cómo correrlo a mano

`020` es aditivo en datos (no borra filas ni columnas), así que se corre con la misma disciplina que `017`–`019`:

1. **Backup** de la base (`pg_dump -Fc`).
2. Verificar que `017`, `018` y `019` ya están aplicados (F4/F4.1/F5 commiteadas; `020` asume `order_items` con las columnas y constraints de `019`).
3. Correrlo **en una sola transacción**:
   ```bash
   psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/020_combos.sql
   ```
4. **Verificaciones posteriores** (sobre la base migrada):
   - `select count(*) from products where product_type <> 'simple';` — `0` (migración: todos quedan `simple`).
   - `select count(*) from combo_slots; select count(*) from combo_slot_items;` — `0` (no siembra datos).
   - `select conname from pg_constraint where conrelid = 'order_items'::regclass order by conname;` — **idéntico** a después de `019` (ninguna constraint nueva ni quitada en `order_items`).
   - `select count(*) from order_items;` — sin cambios.
   - El cuerpo y el `ETag` del catálogo público de un local sin combos deben ser idénticos antes y después (los combos viajan como `combo: null` cuando se despliegue el backend; con el script solo, nada cambia en el payload).
   - Correrlo una segunda vez: no cambia nada.

### 3.7 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ combo_slots : "crea"
    products ||--o{ combo_slots : "combo (CASCADE)"
    combo_slots ||--o{ combo_slot_items : "contiene"
    products ||--o{ combo_slot_items : "hijo (RESTRICT)"
    order_items }o--|| orders : "pertenece"
    order_items ||--o{ order_items : "hija de (parent_line_number)"

    combo_slots {
        uuid slot_id PK
        uuid combo_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        varchar name
        varchar kind "fixed|choice"
        smallint min_select "fixed = 1"
        smallint max_select "fixed = 1"
        int sort_order
    }
    combo_slot_items {
        uuid slot_item_id PK
        uuid slot_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        uuid product_id FK "ON DELETE RESTRICT"
        smallint quantity "1..10"
        numeric price_delta ">= 0"
        boolean is_default "opcion preseleccionada"
        int sort_order
    }
    order_items {
        uuid order_id PK
        smallint line_number PK
        varchar line_type "product|option|combo_child"
        smallint parent_line_number "FK self, < line_number"
        uuid product_id "hijo en combo_child; SET NULL"
        varchar product_name "snapshot"
        numeric unit_price ">= 0"
        smallint quantity ">= 1"
    }
```

## 4. Backend

Sin módulo ni permisos nuevos: el combo se administra dentro de `products` (reutiliza `products:*`). Solo cambian `products`, el catálogo público y `orders`.

### 4.1 `products`

- `Product` gana `product_type: 'simple' | 'combo'` y `combo: ProductCombo | null` (`product.entity.ts:5-25`), con `ProductCombo { slots: ProductSlot[] }`, `ProductSlot { slot_id, name, kind, min_select, max_select, sort_order, items: ProductSlotItem[] }` y `ProductSlotItem { slot_item_id, product_id, name, quantity, price_delta, is_default, sort_order }` (el `name` del item se lee del producto hijo por lote, patrón `withDetails`). `toProductResponse` normaliza `combo` a `null` si no hay estructura y a `null` en los simples (`product.entity.ts:28-40`).
- `CreateProductData`/`UpdateProductData` ganan `product_type?` y `combo?: ComboStructure | null` (ausente en `POST` = simple sin estructura; ausente en `PATCH` = sin cambios; `null` = 400 con `IsDefinedIfSent`; `[]` de slots = quitar la estructura, válido solo si se pasa a `simple`) (`product.repository.ts:15-47`).
- `postgre-product.repository.ts`:
  - `withDetails` carga la estructura por lote (slots + items + nombres de hijos), sin N+1, junto a tags/slots/prices/option_groups (`:287-324`), para que `findAll` y `findOne` devuelvan `combo` completo.
  - `create`/`update` llaman a `replaceCombo(manager, tenantId, productId, combo)` tras reemplazar los demás conjuntos, bajo el `FOR UPDATE` existente de la fila del producto (`:252-291`), patrón `replacePrices`/`replaceProductOptionGroups`.
  - `replaceCombo` conserva la identidad de slots/items (F6-N5): actualiza por `slot_id`/`slot_item_id` existentes, inserta los que no traen id y borra los ausentes; el orden del arreglo es el `sort_order`.
  - Lecturas por lote nuevas para el catálogo y el pedido: `findComboStructuresByProductIds` (slots + items de los combos) y `findProductsByIds` (hijos por id con agotado, **sin JOIN al menú**).
- Casos de uso `create-product`/`update-product`: validan la forma, los topes (400) y la estructura con sus hijos (hijo inexistente o de otro tenant → 404 `PRODUCT_NOT_FOUND`; hijo `combo`, auto-referencia, combo sin slots, slot `fixed` con reglas inválidas o más de un `is_default` por slot → 422 `INVALID_COMBO`) **antes** de abrir la transacción. Ya bajo el `FOR UPDATE` del producto validan la identidad de `slot_id`/`slot_item_id` (400) y cuentan los combos que usan el producto como hijo para F6-N1 (409 `PRODUCT_IN_COMBO_USE`). `DELETE /products/:id` de un hijo en uso → 409 `PRODUCT_IN_COMBO_USE` por la FK `RESTRICT` (se traduce la violación, patrón `mapSkuConflict`).
- DTO (`product.dto.ts`): `CreateProductDto`/`UpdateProductDto` ganan `product_type?: 'simple' | 'combo'` y `combo?: ComboStructureDto` con validación anidada (`@ValidateNested`, `@ArrayMaxSize(8)` slots, `@ArrayMaxSize(20)` items por slot), `price_delta` con `@Matches(PRICE)`, `quantity` `@Min(1) @Max(10)`. En `UpdateProductDto`, `combo` con `IsDefinedIfSent` (null → 400).

### 4.2 Catálogo público

`GetPublicCatalogUseCase` agrega el cargador por lote `comboByProduct` (espejo de `optionGroupsByProduct`, `get-public-catalog.use-case.ts:181-211`): consulta la estructura de los combos, y por lote los productos hijos con agotado y las franjas de hijo y de su categoría. `PublicProduct` gana `combo: PublicCombo | null`.

- Forma (`PublicCombo`): `combo: { slots: [{ slot_id, name, kind, min_select, max_select, sort_order, items: [{ slot_item_id, product_id, name, image_url, quantity, price_delta, is_default, sort_order, slots, category_slots, option_groups }] }] }`. `null` en productos simples. `option_groups` son los grupos F5 activos del hijo, con la misma forma que `option_groups` del producto (F6-N8), para que el autopedido ofrezca los modificadores de hijos que no se venden sueltos. `slots` y `category_slots` son las franjas F2 del hijo y de su categoría para que el cliente evalúe el horario del hijo con su reloj (payload sin tiempo, ETag estable).
- Solo items cuyo producto **no** está agotado en el local (`product_store_sold_out`); un combo bloqueado por agotado (hijo fijo agotado o slot `choice` que no alcanza `min_select` con los items disponibles) **se excluye** del catálogo, igual que un producto agotado (`postgre-product.repository.ts:104`). También se excluye un combo con un **hijo fijo con un grupo F5 obligatorio sin opciones activas** (condición estática, ETag estable; misma regla de F5 `unpickableRequiredGroups`, `option-rules.ts:264-276`).
- Orden canónico determinista para ETag estable: slots por `sort_order, slot_id`; items por `sort_order, slot_item_id` (patrón F5).
- Sin campos de tiempo: el ETag SHA-1 (`public-catalog.controller.ts:26`) y `max-age=5` quedan intactos; editar la estructura, un hijo (nombre, imagen, franjas) o su agotado cambia el ETag; avanzar el reloj no. El despliegue de E1 cambia el cuerpo una vez (`combo: null` en todos los productos), como hizo F5 con `option_groups: []`.
- Lecturas por lote, sin N+1. Tamaño: crece solo en combos (topes 8×20; en la práctica 1 a 4 slots con 2 a 6 items). Presupuesto Lighthouse ≤ 2 MB (`perf/README.md:38`): la deuda de medición de F5 continúa; medir en E1 (F6-D-7).

### 4.3 `orders`

#### `placeOrder` (núcleo compartido, `place-order.ts`)

`PlaceOrderItem` gana `children` (ausente = `[]`), con dos formas de entrada: `{ slot_item_id, options? }` para items de slots de elección y `{ slot_id, options? }` para hijos fijos (solo opciones, sin elegir producto). Los hijos fijos se expanden de la estructura vigente; su entrada es opcional y solo aporta opciones. Las opciones del propio combo (modificadores genéricos) siguen en `items[].options`. Los precios/cantidades de hijos del body se descartan (whitelist).

Cambios en `IOrderTransaction` (`order.repository.ts:81-96`):
- `findComboStructures(tenantId, productIds): Promise<OrderCombo[]>` — slots + items de los combos del pedido, ordenados por `combo_id, slot.sort_order, slot_id, item.sort_order, slot_item_id`.
- `findProductsByIds(tenantId, storeId, productIds): Promise<OrderChildProduct[]>` — productos hijos por id + agotado por local, **sin JOIN al menú** (un hijo puede no estar en el menú, D1). Devuelve `product_id`, `name`, `category_id`, `sold_out`, `product_type`.
- Las franjas de hijo y de su categoría se leen con las lecturas existentes `findProductSlots`/`findCategorySlots` (se suman los ids de hijos y sus categorías); los grupos/opciones de los hijos se leen con `findProductOptionGroups`/`findOptions` (se suman los ids de hijos a la consulta de grupos). **No** se leen los precios de los hijos (su base no se cobra, sección 3.5).

`NewOrderItem` ya tipa `combo_child` (`order.repository.ts:69`); no se agregan columnas.

El algoritmo completo está en la sección 7.

#### Repositorio de órdenes

Sin cambios estructurales: `insertItems` por lote `unnest` ya inserta padres antes que hijas por `ORDER BY line_number` (`postgre-order.repository.ts:126-149`); `findById` ya devuelve las líneas jerárquicas ordenadas (`:210-231`); `SUMMARY_SELECT` ya filtra `line_type = 'product'` (`:154`). Solo se agregan las lecturas nuevas de combos/hijos.

#### WhatsApp

`WhatsappLine` ya tipa `combo_child` (`whatsapp-message.ts:16`). `formatLine` (`:51-58`) gana el caso `combo_child` con indentación de hijo y, para las opciones del hijo (profundidad 2), un nivel más (F6-N2, sección 10). Ejemplo de una línea de combo (cantidad 1, hamburguesa fija + papas grandes con cheddar + upgrade a gaseosa, y un modificador "bacon" del combo):

```text
1 x Combo Mediodía — $4.900,00
  1 x Hamburguesa — $0,00
  1 x Papas grandes — $300,00
    · Cheddar — $0,00
  1 x Gaseosa — $100,00
  + Bacon ×1 — $50,00
```

El hijo con recargo se muestra con su total (`$300,00`); el hijo incluido con `$0,00`; las opciones del hijo repiten el prefijo `+`/`·` de F5-N2 un nivel más adentro. El algoritmo de partes de 1500 caracteres (`:26-48`) no cambia; un pedido con combos genera más partes.

#### Métricas y Mercado Pago

Sin cambios: `TOP_PRODUCTS_SQL` filtra `line_type = 'product'` (`postgre-metrics.repository.ts:48-55`), así que el combo aparece como producto vendido con su precio base × cantidad y los hijos no inflan el top ni el revenue (la atribución recursiva queda diferida, misma limitación que F5 para las opciones). Mercado Pago sigue enviando un único item con el total (`create-mercadopago-checkout.use-case.ts:72-73`), que ya incluye los recargos.

## 5. Contrato de API

Los errores de forma siguen el patrón actual (400 sin `code`); los 404 uniformes por RNF-012.

### 5.1 Esquema `ProductCombo` (backoffice)

```json
// Product (GET/POST/PATCH /products): product_type y combo (null en simples)
{ "product_id": "3f2a…", "name": "Combo Mediodía", "product_type": "combo", "price": "4500.00", "…": "…",
  "combo": {
    "slots": [
      { "slot_id": "a1b2…", "name": "Hamburguesa", "kind": "fixed", "min_select": 1, "max_select": 1, "sort_order": 0,
        "items": [ { "slot_item_id": "c3d4…", "product_id": "e5f6…", "name": "Hamburguesa", "quantity": 1, "price_delta": "0.00", "is_default": true, "sort_order": 0 } ] },
      { "slot_id": "b2c3…", "name": "Papas", "kind": "choice", "min_select": 1, "max_select": 1, "sort_order": 1,
        "items": [
          { "slot_item_id": "d4e5…", "product_id": "f6a7…", "name": "Papas medianas", "quantity": 1, "price_delta": "0.00", "is_default": true, "sort_order": 0 },
          { "slot_item_id": "e5f6…", "product_id": "a7b8…", "name": "Papas grandes", "quantity": 1, "price_delta": "300.00", "is_default": false, "sort_order": 1 } ] }
    ]
  } }
```

- Escritura: `combo` con reemplazo de conjunto bajo el `FOR UPDATE` del producto. `POST`: ausente = simple sin estructura; `product_type: "combo"` sin `combo` → 422. `PATCH`: ausente = sin cambios; `null` = 400; cambiar `product_type` a `simple` borra la estructura en la misma transacción. Identidad (F6-N5): `slot_id`/`slot_item_id` opcionales — con id existente se actualiza, sin id se crea, el ausente se borra.
- Errores: 400 (forma/topes: nombre vacío o > 80, `price_delta` inválido, `quantity` fuera de 1..10, más de 8 slots o 20 items por slot), 404 `PRODUCT_NOT_FOUND` (hijo inexistente o de otro tenant), 422 `INVALID_COMBO` con `details` (hijo `combo`, auto-referencia, combo sin slots, slot `fixed` con ≠ 1 item o reglas ≠ 1/1, `min_select > max_select`, más de un `is_default` por slot), 409 `PRODUCT_IN_COMBO_USE` (borrar o cambiar a `combo` un producto que es hijo, con la cantidad de combos que lo usan).

### 5.2 Catálogo público (`GET /public/stores/:storeSlug/catalog`)

`products[].combo` inline (null en simples):

```json
{ "product_id": "3f2a…", "name": "Combo Mediodía", "price": "4500.00", "…": "…",
  "combo": {
    "slots": [
      { "slot_id": "b2c3…", "name": "Papas", "kind": "choice", "min_select": 1, "max_select": 1, "sort_order": 1,
        "items": [
          { "slot_item_id": "d4e5…", "product_id": "f6a7…", "name": "Papas medianas", "image_url": "/media/…", "quantity": 1,
            "price_delta": "0.00", "is_default": true, "sort_order": 0,
            "slots": [], "category_slots": [ { "days": 127, "start": "09:00", "end": "23:00" } ] },
          { "slot_item_id": "e5f6…", "product_id": "a7b8…", "name": "Papas grandes", "image_url": null, "quantity": 1,
            "price_delta": "300.00", "is_default": false, "sort_order": 1, "slots": [], "category_slots": [] } ] }
    ] } }
```

Un producto simple lleva `"combo": null`. Solo items no agotados; combos bloqueados por agotado excluidos. Orden canónico y ETag estables (sección 4.2).

### 5.3 Body y respuesta de pedido (pública y backoffice)

Body (`POST /public/stores/:storeSlug/orders` y `POST /orders`): `items[]` gana `children` (hijos fijos opcionales con `slot_id` + `options`, hijos de elección con `slot_item_id` + `options`):

```json
{ "customer_name": "Ana",
  "items": [
    { "product_id": "3f2a…", "quantity": 2,
      "options": [ { "option_id": "…", "quantity": 1 } ],
      "children": [
        { "slot_id": "a1b2…", "options": [ { "option_id": "…", "quantity": 1 } ] },
        { "slot_item_id": "e5f6…", "options": [ { "option_id": "…", "quantity": 1 } ] } ] }
  ] }
```

La entrada `{ "slot_id": "a1b2…" }` configura las opciones del hijo fijo "Hamburguesa" (p. ej. "sin cebolla"); la entrada `{ "slot_item_id": "e5f6…" }` elige el item "Papas grandes" del slot de elección.

- `children` ausente = `[]`. Los items de los slots de elección se envían con `slot_item_id`; un hijo **fijo** puede enviarse opcionalmente con `{ slot_id, options }` para configurar sus modificadores (el servidor lo expande igual; la entrada solo aporta opciones). `options` de una entrada son los modificadores del hijo (F5); las opciones del propio combo siguen en `items[].options`.
- Topes: 50 líneas de producto, `quantity` 1 a 50, y 500 líneas totales incluyendo la expansión de hijos fijos (F6-D-6).
- Clave canónica del duplicado exacto extendida: `product_id + opciones + hijos` (items y opciones ordenados). Dos líneas con la misma configuración exacta → 400 `line_duplicated`.

Respuesta 201: `items[]` incluye líneas `combo_child` (con `product_id` del hijo, `product_name` snapshot, `unit_price` = recargo, `quantity` = item × combo, `parent_line_number` = línea del combo) y las opciones del hijo colgando de la línea del hijo:

```json
{ "order_id": "…", "order_number": 42, "status": "generada", "total": "9900.00", "…": "…",
  "items": [
    { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
      "product_id": "3f2a…", "product_name": "Combo Mediodía", "unit_price": "4500.00", "quantity": 2, "line_total": "9000.00" },
    { "line_number": 2, "line_type": "combo_child", "parent_line_number": 1, "group_name": null,
      "product_id": "e5f6…", "product_name": "Hamburguesa", "unit_price": "0.00", "quantity": 2, "line_total": "0.00" },
    { "line_number": 3, "line_type": "combo_child", "parent_line_number": 1, "group_name": null,
      "product_id": "a7b8…", "product_name": "Papas grandes", "unit_price": "300.00", "quantity": 2, "line_total": "600.00" },
    { "line_number": 4, "line_type": "option", "parent_line_number": 3, "group_name": "Aderezos",
      "product_id": null, "product_name": "Cheddar", "unit_price": "100.00", "quantity": 2, "line_total": "200.00" },
    { "line_number": 5, "line_type": "option", "parent_line_number": 1, "group_name": "Extras",
      "product_id": null, "product_name": "Bacon", "unit_price": "50.00", "quantity": 2, "line_total": "100.00" }
  ] }
```

Los pedidos sin combos conservan la forma actual. La respuesta 201 comparte `NewOrderItem` (la línea `combo_child` lleva `group_id`/`option_id` NULL, `slot_item_id`/`slot_id` **no** viajan: `order_items` no los guarda).

### 5.4 Detalle de pedido en backoffice (`GET /orders/:orderId`)

`items[]` ya expone `line_type`/`parent_line_number`/`group_name` (`order.repository.ts:132-144`); el cliente indenta los `combo_child` bajo su combo y sus `option` un nivel más. `items_count` sigue contando solo líneas `product`.

### 5.5 Errores de pedido

- **400 `INVALID_OPTIONS`** (violación estructural, no guarda nada), `details` ganan `slot_id` y `child_index` (0-based dentro de `children[]`, ausente en errores del combo o de la línea):
  ```json
  { "statusCode": 400, "error": "Bad Request", "code": "INVALID_OPTIONS",
    "details": [ { "line_index": 0, "child_index": 0, "slot_item_id": "e5f6…", "reason": "slot_item_not_assigned" } ] }
  ```
  Razones nuevas: `slot_item_not_found` (no existe o de otro tenant), `slot_item_not_assigned` (pertenece a otro slot/combo), `slot_missing` (slot de elección obligatorio sin selección), `slot_selection_min`/`slot_selection_max` (cantidad de items fuera de rango), `slot_item_duplicated` (item repetido); para entradas de hijo fijo (`{ slot_id }`): `slot_not_found` (no es un slot `fixed` de ese combo), `slot_duplicated` (entrada repetida) y, si la entrada trae `slot_item_id` y `slot_id` a la vez, 400 de forma. Otros campos (por ejemplo `product_id`) se descartan por la whitelist del `ValidationPipe`, igual que los montos del cliente (F6-N9). Las opciones del hijo (de elección o fijo) reutilizan las razones de F5 (`option_not_found`/`option_not_assigned`/`group_missing`/`selection_min`/`selection_max`/`quantity_range`/`option_duplicated`) con `child_index` y `slot_id`; un hijo fijo con grupo obligatorio sin entrada o sin la opción obligatoria → 400 (`group_missing`/`selection_min`). `line_duplicated` y `lines_limit` se extienden a la clave y al conteo con hijos.
- **409 `PRODUCTS_UNAVAILABLE`** con `reason: 'child_unavailable'` (hijo agotado en el local o fuera de sus franjas F2 al confirmar), `reason: 'out_of_schedule'` (el propio combo fuera de sus franjas) y `reason: 'option_unavailable'` (opción inactiva, del combo o de un hijo, con `option_id`). `child_unavailable` trae el `product_id`/`name` del combo y `child_product_id`/`child_name` del hijo bloqueante:
  ```json
  { "statusCode": 409, "error": "Conflict", "code": "PRODUCTS_UNAVAILABLE",
    "details": [ { "product_id": "3f2a…", "name": "Combo Mediodía", "reason": "child_unavailable",
                   "child_product_id": "a7b8…", "child_name": "Papas grandes" } ] }
  ```
  Carrito intacto, sin consumir número. Fases excluyentes: menú/agotado → selecciones (400) → carreras 409 (opción inactiva + horario + hijo agotado/fuera de franja).

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas.

### 6.1 Tipos y normalización (`api.ts` y `admin-api.ts`, E3/E2)

- `api.ts`: `PublicProduct` gana `combo: PublicCombo | null`; `PublicCombo { slots: PublicSlot[] }`; `PublicSlot { slot_id, name, kind, min_select, max_select, sort_order, items: PublicSlotItem[] }`; `PublicSlotItem { slot_item_id, product_id, name, image_url, quantity, price_delta, is_default, sort_order, slots, category_slots, option_groups }` (F6-N8). Normalización defensiva en `getPublicCatalog` (espejo de `normalizePrices`, `api.ts:290-303`): `combo` ausente o no objeto → `null`; un slot malformado (sin `slot_id`/`kind` conocido, `min`/`max` inválidos) se descarta; un item sin `slot_item_id`/`product_id`/`name` se descarta; si un slot obligatorio queda sin items, se conserva el slot (la hoja lo informa como "sin opciones disponibles"). `OrderInput.items` gana `children`; `OrderResponse.items` ya tipa `combo_child`.
- `admin-api.ts`: `Product` gana `product_type` y `combo` (tipos espejo del backend); `ProductInput` gana `product_type?` y `combo?`; `createProduct`/`updateProduct` lo envían.

### 6.2 Reglas puras (E2/E3)

- Nueva `combo-rules.ts` (reglas puras + tests): `canonicalChildrenKey` (clave canónica de hijos: items de elección por `slot_item_id` y entradas de hijo fijo por `slot_id`, con sus opciones), `comboUnitCents` (base vigente + Σ recargo de cada item elegido × cantidad + deltas de opciones de cada hijo), `validateComboSelection` (espejo del servidor: pertenencia del `slot_item_id` al slot de elección, mín/máx por slot, sin repetidos, entrada de hijo fijo por `slot_id`, opciones del hijo contra los grupos del hijo), `comboErrorMessage` (400 `INVALID_OPTIONS` con línea e hijo), `comboHasPremium` (algún item de elección con `price_delta > 0` o el combo con grupo `variant`, para el "Desde"), `comboChildrenLabel` (etiqueta corta de la configuración).
- `cart-rules.ts` (`mobile/src/lib/cart-rules.ts:18-27,40-43`): `CartLine` gana `children: ComboSelection[]` (items de elección y entradas de hijo fijo); `lineKey` pasa a `productId + clave de opciones + clave de hijos` (incluye las opciones de los hijos fijos); `addLine` solo fusiona configuraciones idénticas; `configuredUnitCents`/`reevaluatePrices` incluyen los recargos de hijos (reevalúa contra el catálogo; si la estructura cambió, conserva el precio congelado y marca la línea, patrón F5 `:135-152`); `orderLineCount` suma, por combo, `1 + hijos_fijos(derivados del catálogo) + hijos_elegidos + opciones_de_hijos + opciones_propias` (`:155-156`); `toOrderItems` envía `children` (`:176-182`); `parseCart` acepta carritos viejos sin `children` como `[]` (`:204-213`).
- `option-rules.ts` (`:296-329`): `OrderRow.depth` pasa a `0 | 1 | 2` y `orderRows` distingue `combo_child` (profundidad 1 bajo el combo) de `option` (profundidad 2 si su padre es un `combo_child`).
- `cart-availability.ts` (`:42-73`): gana las reglas de combo — un hijo fijo agotado o fuera de franja (con las franjas inline del hijo) o un slot que no alcanza `min_select` marca la línea; `unavailableOrderMessage` (`:81-104`) traduce `child_unavailable` nombrando el hijo.
- `money-rules.ts`: sin cambios (ya admite 0 para recargos, `parseMoney`, `money-rules.ts:13-27`).

### 6.3 Backoffice (E2)

- **Editor de producto** (`product-editor.tsx`): selector de tipo en la sección Información; sección nueva "Combo" (junto a Información/Precios/Opciones/Imagen/Etiquetas/Horarios) con slots fijos (producto + cantidad + recargo, nombre autocompletado) y slots de elección (nombre, mín/máx, items con producto, cantidad, recargo y default; picker de productos del tenant vía `GET /products` sin `store_id`, excluyendo combos). Avisos: el hijo es compartido con otros combos (derivado del listado), el precio del hijo suelto no afecta al combo, y un hijo con grupo obligatorio sin opciones activas deja el combo imposible de pedir (patrón `requiredGroupsWarning`, `option-rules.ts:269-276`). El upgrade se edita como slot de elección con `is_default` (no en la sección Opciones). Cambiar a `simple` pide confirmación (borra la estructura).
- **Alta de órdenes** (`new-order-*`): la hoja de selección gana la configuración del combo (slots de elección con defaults pre-seleccionados y modificadores de cada hijo); el reducer congela precio vigente del combo + recargos de hijos + deltas de opciones.
- **Detalle de pedido** (`order-card.tsx:99-119`): tres niveles de indentación (`combo` → `combo_child` → `option`); `items_count` sigue contando productos.

### 6.4 Autopedido (E3)

- **Hoja de combo** (`product-detail-sheet.tsx`): composición fija visible (hijos fijos con su cantidad y sus modificadores, configurables con pre-selección de defaults, patrón `defaultSelection`, `option-rules.ts:60-65`), slots de elección con pre-selección del default (o el primer item activo si el slot es obligatorio y no hay default), modificadores por hijo (sub-sección), upgrade como slot con alternativas, precio recalculado al cambiar la configuración.
- **Tarjeta** (`product-card.tsx`): "Desde" cuando `comboHasPremium` (algún item de elección con recargo > 0 o el combo con grupo `variant`), patrón F5-N3; distintivo de combo opcional (copy a definir en E3).
- **Carrito** (`cart.tsx`): identidad compuesta (no fusiona configuraciones distintas), reevaluación completa cada 60 s y al enfocar, persistencia de la nueva forma.
- **Confirm** (`confirm.tsx`): maneja `INVALID_OPTIONS` (señala línea e hijo) y los 409 (`child_unavailable`, `option_unavailable`, `out_of_schedule`); un carrito viejo sin `children` se envía con `[]` y el servidor rechaza el combo configurable (o un hijo fijo con grupo obligatorio) con error claro si ahora exige selección.
- `CatalogDataContext.tsx` (fetch único): deuda conocida; el servidor protege el cobro.

## 7. Flujos

### 7.1 `placeOrder` paso a paso (dentro de la transacción)

```mermaid
flowchart TD
    A[items con children] --> B[findProducts por menu + agotado del combo]
    B --> C{combo en menu y no agotado?}
    C -- no --> D[409 PRODUCTS_UNAVAILABLE: not_found / unavailable]
    C -- si --> E[carga por lote: franjas + precios + grupos + estructura de combos + hijos + franjas de hijos]
    E --> F[validar seleccion por linea: slots y opciones de hijos y del combo]
    F --> G{estructura valida?}
    G -- no --> H[400 INVALID_OPTIONS con line_index/child_index/slot_id]
    G -- si --> I{hijo agotado/fuera de franja u opcion inactiva?}
    I -- si --> J[409 child_unavailable / option_unavailable / out_of_schedule]
    I -- no --> K[calcular: combo vigente F3 + recargos de items + deltas de opciones]
    K --> L[expandir fijos, numerar depth-first y total en centavos]
    L --> M[insertar orders y order_items por lote unnest]
    M --> N[201 con lineas jerarquicas]
```

Pasos en código (extiende `place-order.ts:54-284`):

1. `findProducts` (menú + agotado del **combo**, sin cambios, `:58-72`): el combo debe estar en el menú y no agotado; los hijos no se validan contra el menú.
2. Carga por lote en el `Promise.all` existente (`:77-84`) sumando `findComboStructures` (para los combos) y `findProductsByIds` (hijos por id + agotado, sin menú). Se suman los ids de hijos a `findProductSlots`/`findCategorySlots` y los ids de hijos a `findProductOptionGroups`/`findOptions` (para validar las opciones del hijo). **No** se leen los precios de los hijos.
3. **Validación estructural** (400, antes de carreras y precios):
   - duplicado exacto con clave `product_id + opciones + hijos` (F5-D-9 extendida);
   - por línea combo, dos formas de entrada en `children`: (i) elección `{ slot_item_id }` — cada `slot_item_id` existe, es del tenant y pertenece a un slot de elección **de ese combo** (`slot_item_not_found`/`slot_item_not_assigned`), sin repetidos (`slot_item_duplicated`); por slot de elección, cantidad de items distintos entre `min_select` y `max_select` (`slot_missing`/`slot_selection_min`/`slot_selection_max`); (ii) hijo fijo `{ slot_id }` — opcional, el `slot_id` referencia un slot `fixed` de ese combo (`slot_not_found` si no), sin repetidos (`slot_duplicated`) y sin `slot_item_id`/producto (→ 400);
   - opciones del hijo (de elección o fijo): reglas de F5 contra los grupos del hijo, con `child_index`/`slot_id`; un hijo fijo con grupo obligatorio sin entrada o sin la opción obligatoria → 400 (`group_missing`/`selection_min`); opciones del combo: reglas de F5 contra los grupos del combo;
   - tope de 500 líneas contando la expansión real: por combo `1 + Σ_items(1 + opciones_hijo) + opciones_combo` (los hijos fijos expandidos cuentan aunque no viajen en el body) (`lines_limit`).
4. **Carreras 409** (`PRODUCTS_UNAVAILABLE`, fases excluyentes): opción inactiva (combo o hijo) → `option_unavailable`; franjas del combo → `out_of_schedule`; hijo fijo agotado en el local o fuera de sus franjas F2 (producto ∩ categoría del hijo) → `child_unavailable`; slot de elección cuyos items disponibles no alcanzan `min_select` → `child_unavailable`.
5. **Cálculo y numeración depth-first (tres niveles)**:
   - línea del combo (`product`): `unit_price` = vigente F3 del combo (`effectivePriceAmount`, D4 intacto), `quantity` = la del body, `product_id` = combo;
   - línea de hijo (`combo_child`): una por hijo, en orden de slots (`sort_order, slot_id`) e items (`sort_order, slot_item_id`) — fijos expandidos y elegidos intercalados (un hijo fijo con entrada en `children` emite sus opciones bajo su línea). `unit_price` = `price_delta` del item (snapshot), `quantity` = `quantity_del_item × quantity_del_combo`, `product_id` = hijo, `product_name` = nombre del hijo, `parent_line_number` = línea del combo;
   - línea de opción del hijo (`option`): `unit_price` = delta de la opción, `quantity` = `cantidad_opción × quantity_de_la_línea_hija` (= opción × item × combo), `parent_line_number` = línea del hijo, `group_name` obligatorio;
   - línea de opción del combo (`option`): como F5, `quantity` = `cantidad_opción × quantity_del_combo`, `parent_line_number` = línea del combo;
   - numeración: combo `n`, sus hijos y las opciones de cada hijo a continuación (depth-first), opciones propias del combo después; el CHECK `parent < line` se cumple en los tres niveles.
6. `total` = suma de `line_total` de todas las líneas en centavos (`:241`); `insertOrder` + `insertItems` por lote sin cambios; respuesta 201 con líneas jerárquicas.

### 7.2 Guardado del editor de combo (concurrencia)

`PATCH /products/:id` valida la forma, los topes y los hijos (404/422/400) antes de abrir la transacción; ya dentro, arranca con el `FOR UPDATE` existente de la fila del producto (`postgre-product.repository.ts:252-291`) y, bajo el lock, valida la identidad de `slot_id`/`slot_item_id`, cuenta los combos que usan el producto (F6-N1) y reemplaza slots/items por identidad (F6-N5). El `FOR UPDATE` serializa dos `PATCH` concurrentes del mismo combo; el último deja su conjunto completo. Cambiar `product_type` a `simple` borra la estructura en la misma transacción.

### 7.3 Clave canónica del duplicado exacto (extiende F5-D-9)

`clave = product_id + '|' + opciones_ordenadas + '|' + hijos_ordenados`, con cada hijo = `slot_item_id` + sus opciones ordenadas, y los hijos ordenados por `slot_item_id`. Dos líneas con la misma clave → 400 `line_duplicated`. La `quantity` del padre no participa.

### 7.4 Casos borde

- Combo como hijo (profundidad 3): 422 al guardar y 400 al pedir; hijos solo `simple` (F6-D-4).
- Hijo agotado o fuera de franja: combo no disponible en catálogo y 409 `child_unavailable` al pedir (F6-D-5).
- Slot de elección sin items disponibles suficientes: combo excluido del catálogo; aviso en el editor.
- Hijo fijo con grupo obligatorio sin opciones activas: el combo queda no pedible (el hijo exige una opción que no se puede elegir). Aviso no bloqueante en el editor (lista los hijos bloqueados, patrón `requiredGroupsWarning`, `option-rules.ts:269-276`) y el combo se excluye del catálogo (sección 4.2, coherente con D-5 y con la regla F5 `unpickableRequiredGroups`). Al pedir, si llega igual → 400 (`group_missing`/`selection_min`).
- Borrar o cambiar a `combo` un producto hijo en uso: 409 `PRODUCT_IN_COMBO_USE`; pedidos históricos con snapshot intacto.
- Cambiar la composición fija con carritos abiertos: se cobra lo vigente al registrar; el carrito reevalúa y marca la línea si la estructura cambió.
- Cantidad hija y de opción multiplicadas: peor caso 10 × 50 = 500 (hijo) y 10 × 500 = 5000 (opción), dentro de SMALLINT.
- Tope de 500 líneas con combos: conteo extendido en servidor y cliente; `lines_limit`.
- Payload del catálogo: topes 8×20, solo lo asignado, medición en E1 (deuda de F5 continúa).
- Pedido viejo (sin `children`): un combo fijo sigue siendo pedible (el servidor expande); uno configurable se rechaza con `slot_missing`.

## 8. Pruebas

### Backend

- `backend/test/products/`: estructura de combo en `POST`/`PATCH` (reemplazo por identidad, orden = `sort_order`, `null` → 400, cambiar a `simple` borra la estructura); validaciones (hijo de otro tenant → 404, hijo combo → 422, auto-referencia → 422, combo sin slots → 422, slot fijo inválido → 422, más de un `is_default` → 422, topes → 400); borrado y cambio de tipo de un hijo en uso → 409; borrado de combo cascadea estructura; `get-public-catalog` con `combo` inline (solo items no agotados, combos bloqueados excluidos, orden canónico, ETag estable al avanzar el reloj y cambiante al editar estructura/hijos/agotado); lecturas por lote sin N+1.
- `backend/test/orders/`: `place-order` con combos — expansión de fijos, validación de slots (400 por cada razón nueva, incluida la entrada `{ slot_id }` de hijo fijo: `slot_not_found`/`slot_duplicated`, y `group_missing`/`selection_min` por grupo obligatorio del hijo fijo sin selección), opciones de hijos (de elección y fijos) y del combo, cálculo de tres niveles con reloj fijo (integridad RNF-001: total = suma de líneas), numeración depth-first con `parent < line`, duplicado exacto con hijos, tope 500 con expansión, 409 `child_unavailable` (hijo agotado y fuera de franja), 409 `out_of_schedule` del combo y `option_unavailable` del hijo, fases excluyentes; `insertItems` por lote con profundidad 2; `items_count` cuenta el combo como un ítem; detalle jerárquico; pedidos viejos sin backfill.
- `backend/test/orders/whatsapp-message.spec.ts`: hijos indentados, opciones de hijo a profundidad 2, partes de 1500 con combos (F6-N2).
- `backend/test/metrics/`: top productos incluye combos (líneas `product`) y excluye hijos y opciones; revenue del combo = base × cantidad.
- `backend/test/roles/route-permissions.spec.ts`: sin permisos nuevos; el empleado lee la estructura vía `products:read` y no puede editar combos.

### Mobile

- `combo-rules.test.ts` (nueva): clave canónica de hijos (items de elección y entradas de hijo fijo), unitario completo, validación espejo de slots y opciones de hijos (fijos y de elección), `comboHasPremium`, `orderRows` profundidad 0/1/2.
- `cart-rules.test.ts`: identidad compuesta con hijos (incluidas las opciones de hijos fijos), reevaluación con estructura cambiada, conteo de líneas con fijos expandidos, `parseCart` con carrito viejo, `toOrderItems` con `children` (entradas `slot_item_id` y `slot_id`).
- `cart-availability.test.ts`: hijo agotado/fuera de franja (franjas inline) y slot sin mínimo.
- `admin-api.test.ts` y `api.test.ts`: tipos y normalización defensiva de `combo` (slot malformado se descarta, item sin producto se descarta, patrón F5).
- La UI (sección Combo del editor, hoja de combo, detalle a tres niveles) queda manual (revisión visual a 360 px).

### Manuales y documentación

- Script `020` dos veces sobre base limpia y con datos (productos existentes quedan `simple`, `order_items` sin cambios, catálogo de un local sin combos con cuerpo y ETag idénticos tras el script solo).
- Concurrencia: dos `PATCH /products` del mismo combo (lock de fila existente); borrado de hijo mientras se edita el combo.
- Medición k6/Lighthouse del catálogo con combos (peor caso de topes) antes de cerrar E1.
- `docs/testing.md`: HU-40 y TC-375+ (feliz, negativa, límite, estrés; manuales marcados: base real, concurrencia, UI, medición).

## 9. Archivos

- **Database**: `database/scripts/020_combos.sql` (nuevo).
- **Backend modificados**: `products/domain/product.entity.ts` (`product_type`, `combo`, tipos `ProductCombo`/`ProductSlot`/`ProductSlotItem`), `products/domain/product.repository.ts` (`CreateProductData`/`UpdateProductData`, lecturas `findComboStructuresByProductIds`/`findProductsByIds`), `products/infraestructure/postgre-product.repository.ts` (`withDetails`, `replaceCombo`, lecturas por lote, traducción `PRODUCT_IN_COMBO_USE`), `products/api/dto/product.dto.ts` (`product_type`, `combo`), `products/application/{create-product,update-product,get-public-catalog}.use-case.ts`; `orders/application/place-order.ts` (expansión, validación, cálculo, numeración, conteo), `orders/domain/order.repository.ts` (`findComboStructures`, `findProductsByIds`, `PlaceOrderItem.children`), `orders/infraestructure/postgre-order.repository.ts` (lecturas nuevas), `orders/domain/order.errors.ts` (`child_unavailable`, razones nuevas, `child_index`/`slot_id`), `orders/domain/whatsapp-message.ts` (`formatLine` con `combo_child`), `orders/api/dto/create-order.dto.ts` (`children`).
- **Mobile nuevos**: `src/lib/combo-rules.ts` y tests.
- **Mobile modificados**: `src/lib/api.ts`, `src/lib/admin-api.ts`, `src/lib/cart-rules.ts`, `src/lib/option-rules.ts` (`orderRows` 0/1/2), `src/lib/cart-availability.ts`, `src/components/product-editor.tsx` (sección "Combo"), `src/components/order-card.tsx` (tres niveles), `src/components/admin/new-order-*.tsx` (configuración de combo), `src/components/ui/mostrador/product-detail-sheet.tsx` (hoja de combo), `src/components/ui/mostrador/product-card.tsx` ("Desde"), `src/app/[tenantSlug]/[storeSlug]/cart.tsx`, `confirm.tsx`.

### Docs a actualizar (E4)

- `docs/api.md`: sección 6 (productos, `product_type`/`combo`, borrado protegido), 6.3 no cambia, 9.6 (`POST /orders` con `children`), 9.2 (detalle), 9.5 (métricas), 11 (catálogo público y alta pública con errores nuevos).
- `docs/modelo-datos.md`: 6.2 (`products.product_type`), 6.6 (semántica de `combo_child`), 6.26–6.27 (`combo_slots`, `combo_slot_items`), 7 (índices), 8 (script `020`).
- `docs/testing.md`: HU-40 y TC-375+.
- `docs/pendientes/catalogo-avanzado.md`: marcar F6 en las entregas y cerrar las decisiones aprobadas (respetando los cambios sin commitear del usuario).

### Entregas (F6-D-11)

1. **E1 — Backend + DB**: script `020`, `Product.product_type`/`combo`, catálogo público inline, `placeOrder` con expansión/validación/cálculo, DTO de pedido con `children`, errores nuevos, WhatsApp profundidad 2, detalle jerárquico, métricas, borrado protegido, tests backend.
2. **E2 — Backoffice mobile**: tipos/normalización `admin-api`, selector de tipo y sección "Combo" del editor, alta de órdenes con configuración de combo, detalle a tres niveles, manejo de errores, tests espejo.
3. **E3 — Autopedido mobile**: `api.ts` con estructura de combo y normalización defensiva, hoja de combo, carrito con identidad compuesta y reevaluación, confirm con errores nuevos, tarjeta "Desde", tests espejo.
4. **E4 — Documentación**: `api.md`, `modelo-datos.md`, `testing.md`, `catalogo-avanzado.md`.

Despliegue: `020` a mano antes del backend nuevo. El body es aditivo (items sin `children` siguen válidos para simples y combos fijos, que el servidor expande), pero los combos configurables requieren E1–E3; se recomienda desplegar **E1–E3 juntas** (F6-D-11).

## 10. Riesgos, alternativas descartadas y decisiones nuevas

### Decisiones nuevas (APPROVED)

| ID | Decisión | Situación actual | Causa | Alternativas | Recomendación | Efectos | Impacto | Riesgos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F6-N1 | Qué pasa al cambiar a `combo` un producto que ya es hijo de otros combos | APPROVED | El análisis (F6-D-8) cubre el borrado, no el cambio de tipo de un hijo en uso; cambiar el tipo a `combo` no viola la FK `RESTRICT` pero rompe la invariante "hijos solo `simple`". | (a) **409 `PRODUCT_IN_COMBO_USE`** (quitar de los combos primero, espejo del borrado); (b) permitirlo y dejar la estructura hija inconsistente; (c) convertir en cascada (rompe la composición en silencio). | (a): consistente con el borrado protegido y con la invariante de F6-D-4; sin camino nuevo. | `PATCH /products/:id` con `product_type: "combo"` sobre un hijo en uso responde 409. | Bajo (backend + test). | Sin (a), un combo quedaría referenciando un producto que ahora es combo (profundidad 3). |
| F6-N2 | Formato de las líneas `combo_child` y sus opciones en WhatsApp | APPROVED | `formatLine` trata `combo_child` como línea plana (`whatsapp-message.ts:51-58`); F5-N2 solo definió la profundidad 1. | (a) Hijo indentado `  {qty} x {nombre} — ${line_total}` y opción del hijo un nivel más con `+`/`·` según recargo; (b) hijo sin indentar (menos legible); (c) solo el nombre sin total. | (a): reutiliza el patrón de F5-N2 y mantiene legible la comanda a tres niveles; el total de cada hijo es el recargo × cantidad. | El mensaje gana una línea por hijo y una por opción de hijo; más partes de 1500. | Bajo (solo `whatsapp-message.ts` y tests). | Ninguno relevante; es texto, no afecta cobro ni datos. |
| F6-N3 | Derivar "Desde" en la tarjeta de un combo | APPROVED | Un combo con items de elección con recargo muestra un precio mínimo distinto del base; el catálogo no dice "desde" explícitamente. | (a) **El cliente deriva "desde" si `comboHasPremium`** (algún item de elección con `price_delta > 0` o el combo con grupo `variant`), sin campo nuevo; (b) el servidor agrega `price_from`/`has_combo_premium`. | (a): sin cambio de contrato ni de ETag; el recargo ya viaja inline (patrón F5-N3). | La tarjeta calcula el prefijo con una regla pura; la hoja recalcula el precio. | Solo mobile (E3). | Si más adelante se exige el precio mínimo real (con franjas de hijos), se reabre con (b). |
| F6-N4 | Permitir grupos `variant` de F5 sobre combos | APPROVED | F5 dejó la maquinaria genérica; con el "agrandar" ahora en un slot, una variante sobre el combo (ej. "combo chico/grande") coexiste con los slots y puede confundir. | (a) **Permitir sin promover** (la maquinaria es genérica; documentar que el "agrandar" va por slot); (b) prohibir `variant` en combos (422 al asignar). | (a): evita una regla nueva y un caso especial; el combo con variante cobra el delta como línea hija igual que cualquier producto. | Sin validación nueva; copy en el editor si incomoda. | Ninguno en backend; UI a cuidar. | Si la UI de la hoja (variante + slots + modificadores de hijos) queda confusa, se reabre con (b). |
| F6-N5 | Identidad de slots/items en el `PATCH /products` | APPROVED | Un reemplazo completo que recrea slots/items con ids nuevos rompería carritos abiertos (`slot_item_not_found`), igual que F5-N6 con las opciones. | (a) **Conservar identidad** (`slot_id`/`slot_item_id` opcionales: con id se actualiza, sin id se crea, el ausente se borra); (b) reemplazo completo con ids nuevos. | (a): conserva la estabilidad de los `children` de los carritos y es espejo de F5-N6; `order_items` no guarda `slot_item_id`, así que no hay trazabilidad que preservar por esa vía. | El body del `PATCH` gana `slot_id`/`slot_item_id` opcionales; un id ajeno al combo es 400. | Backend (caso de uso, repositorio, DTO, tests) y E2. | Borrar un item sigue invalidando los carritos que lo referencian (snapshot del pedido intacto). |
| F6-N6 | Código del 422 para reglas semánticas de la estructura | APPROVED | Hay varias violaciones semánticas (hijo combo, auto-referencia, combo sin slots, slot fijo inválido, más de un default) que necesitan código. | (a) **`INVALID_COMBO` único con `details`** (patrón `INVALID_OPTIONS`/`INVALID_OPTION_GROUP`); (b) códigos específicos por regla. | (a): una sola superficie de error para violaciones análogas, menos manejo en el cliente. | `PATCH`/`POST` responden 422 `INVALID_COMBO` con `details[].reason`. | Bajo (backend + mobile). | Ninguno relevante. |
| F6-N7 | Opciones en hijos fijos | APPROVED (modificada) | El body solo envía los items de elección (`children`); los fijos se expanden, así que no hay dónde enviar sus opciones. | (a) **Permitir una entrada opcional `{ slot_id, options }` en `children` para cada hijo fijo** (el servidor sigue expandiendo el hijo de forma determinista; la entrada solo aporta sus opciones); (b) hijos fijos sin opciones (se incluyen tal cual); (c) forzar slot de elección de un solo item para los configurables. | (a) — aprobada modificada por el usuario. Cubre el caso típico "hamburguesa fija sin cebolla" y el alcance aprobado "hijos con sus propios modificadores" sin obligar a slots de elección de un solo item. Las opciones se validan contra los grupos F5 del hijo: grupo obligatorio sin elección (o sin entrada) → 400; entrada con `slot_id` inexistente, repetida o con `slot_item_id`/producto → 400. | El body gana `{ slot_id, options }` opcionales; el carrito incluye esas opciones en su identidad; un hijo fijo con grupo obligatorio sin opciones activas deja el combo no pedible (aviso en editor, combo excluido del catálogo). | Bajo (validación en placeOrder, DTO, hoja y carrito). | Un hijo fijo con grupo obligatorio sin opciones activas bloquea el combo; se resuelve en el editor o con opciones activas. |
| F6-N8 | Grupos de opciones del hijo en el catálogo público | APPROVED | Surgida en la revisión de E1: `PublicComboItem` no traía los grupos F5 del hijo, y un hijo que no se vende suelto no aparece en `categories[].products`, así que el autopedido no podía ofrecer sus modificadores (N7). | (a) **Agregar `option_groups` (solo grupos activos) a cada item del combo**, con la misma forma que el producto; (b) no ofrecer modificadores de hijos en el autopedido. | (a): cumple N7 y el alcance "hijos con sus propios modificadores". | Cambia una vez el cuerpo del catálogo y su `ETag` (como F5). | Backend (catálogo público, E1) y mobile (`api.ts`, E3). | Payload algo mayor; lectura por lote sin N+1. |
| F6-N9 | Campos extra en entradas de `children` | APPROVED | Surgida en la revisión de E1 (DEF-4): el `ValidationPipe` con whitelist descarta campos no declarados, como `product_id`, antes de llegar a `placeOrder`. | (a) **Aceptar el descarte y documentarlo en `docs/api.md`**; (b) forzar 400 con una validación específica. | (a): mismo mecanismo que descarta los montos del cliente (RNF-001); sin riesgo de cobro porque el hijo sale siempre de la estructura. | Solo se mantiene el 400 cuando la entrada trae `slot_item_id` y `slot_id` a la vez o ninguno. | Documentación (E4). | Un cliente podría creer que reemplazó el hijo fijo; se mitiga documentándolo. |

### Notas de diseño (consecuencias de decisiones aprobadas, no PENDIENTE)

- El servidor no aplica defaults de slots: la pre-selección (`is_default`) es responsabilidad del cliente; un slot obligatorio sin selección es 400 `slot_missing` (F5-D-6).
- El `price_delta` del item y los deltas de opciones enviados por el cliente se descartan; el servidor lee los vigentes (RNF-001).
- `order_items` no guarda `slot_id`/`slot_item_id`: la línea `combo_child` lleva `product_id` + snapshot; la trazabilidad fina al slot item se pierde al editar la estructura (aceptable: el snapshot es completo).
- El revenue del combo en Ventas es su precio base × cantidad; los recargos de hijos no se atribuyen (limitación documentada, igual que F5).
- El `is_default` se define "a lo sumo uno por slot + fallback del cliente" (sección 3.5), no "exactamente uno": justificado por consistencia con F5 y por no forzar default en slots opcionales.

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Payload del catálogo crece con la estructura inline | Latencia y presupuesto Lighthouse (≤ 2 MB) | Topes 8×20; solo lo asignado; lecturas por lote; medición k6/Lighthouse en E1 |
| Cambiar la estructura de un combo con carritos abiertos | `slot_item_not_found` al confirmar | F6-N5 (identidad conservada); validación en transacción; carrito reevalúa y marca |
| Hijo compartido por muchos combos se agota | Todos esos combos no disponibles | Regla de F6-D-5; aviso en el editor con la cantidad de combos que lo usan |
| Tope de 500 líneas con combos | Pedido rechazado por `lines_limit` | Conteo extendido en servidor y cliente; topes de estructura acotados |
| Hijo fijo con grupo obligatorio sin opciones activas | Combo no pedible | Aviso no bloqueante en el editor y exclusión del catálogo (sección 4.2); 400 al pedir (F6-N7) |
| Carrera: hijo agotado o estructura editada entre catálogo abierto y confirmación | Pedido rechazado o cobro incorrecto | Validación dentro de la transacción; 409 con carrito intacto; fetch único es deuda conocida |
| E1 desplegada sin E2/E3 | Cliente viejo no puede pedir combos configurables | Despliegue conjunto E1–E3; los fijos sí se piden (expansión en servidor) |
| `017`–`019` no aplicados en el entorno de F6 | `020` y el backend asumen F4/F4.1/F5 | Aplicar en orden antes de `020`; verificar `pg_constraint` de `order_items` |

## 11. Criterios de aceptación

1. Script `020` idempotente y seguro de correr a mano (`--single-transaction`): crea `combo_slots` y `combo_slot_items` con CHECKs nombrados, FKs (`CASCADE` al combo, `RESTRICT` al producto hijo, tenant sin cascade), índices y comentarios; agrega `products.product_type` con default `simple`; no toca `order_items` salvo el comentario; correrlo dos veces no cambia nada; los productos existentes quedan `simple` y `order_items` intacto.
2. `POST`/`PATCH /products` aceptan y devuelven `product_type` y `combo`; reemplazo por identidad bajo el `FOR UPDATE`; `null` en `PATCH` → 400; hijo de otro tenant → 404; hijo combo/auto-referencia/combo sin slots/slot fijo inválido/más de un default → 422 `INVALID_COMBO`; topes → 400; cambiar a `simple` borra la estructura; borrar o cambiar a `combo` un hijo en uso → 409 `PRODUCT_IN_COMBO_USE`.
3. Catálogo público: `combo` inline (null en simples), solo items no agotados, combos bloqueados por agotado excluidos, orden canónico, payload sin campos de tiempo, ETag estable al avanzar el reloj y cambiante al editar estructura/hijos/agotado; lecturas por lote sin N+1.
4. Pedido (pública y backoffice): el servidor expande los slots fijos (aceptando opcionalmente una entrada `{ slot_id, options }` para los modificadores del hijo fijo), valida slots de elección y opciones de hijos (fijos y de elección) y del combo, calcula combo = vigente F3, hijo = recargo × (cantidad item × cantidad combo), opción = delta × cantidad de su padre inmediato; total = suma de todas las líneas en centavos; precios/cantidades del body descartados; duplicado exacto con hijos → 400; 400 `INVALID_OPTIONS` extendido y 409 `child_unavailable` documentados; carrito intacto ante 409; tope 500 con conteo de expansión.
5. `order_items`: líneas `combo_child` con `product_id` del hijo y snapshot, opciones del hijo bajo la línea del hijo, numeración depth-first de tres niveles sin nueva migración; `items_count` cuenta el combo como un ítem; detalle y WhatsApp muestran la jerarquía; Mercado Pago sin cambios; métricas solo líneas `product`.
6. Autopedido: hoja de combo con composición fija (hijos fijos con sus modificadores configurables y defaults pre-seleccionados), slots de elección (defaults), modificadores por hijo y upgrade; carrito con identidad compuesta (incluye las opciones de hijos fijos), reevaluación completa y persistencia; confirm maneja los errores nuevos; tarjeta "Desde" cuando hay recargos premium.
7. Backoffice: selector de tipo, sección "Combo" del editor con avisos de hijo compartido y de hijos bloqueados, alta de órdenes con configuración de combo y precio congelado completo, detalle a tres niveles; el empleado lee la estructura vía `products:read` y no puede editarla.
8. Tests unit backend y espejo mobile, casos de uso con reloj fijo e integridad del total (RNF-001) con combos fijos, configurables y upgrade; `docs/testing.md` con HU-40 y TC-375+; lo que requiere base real, concurrencia o revisión visual queda marcado como manual.
