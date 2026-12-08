# Catálogo avanzado, F4.1: diseño de orden, nombre y composición de categorías por menú

Estado: diseño aprobado e implementado en las tres entregas (E1 script `018` y backend; E2 editor de menús; E3 documentación), revisado y sin commitear, pendiente de validación del usuario. El análisis (`docs/pendientes/catalogo-avanzado-f4.1-analisis.md`) y las decisiones F4.1-D-1 a F4.1-D-7 y F4.1-N1 a F4.1-N3 están aprobadas. Extiende a F4 (menús por tenant asociados a locales). Plan general en `docs/pendientes/catalogo-avanzado.md`. Reutiliza la forma de diseño de F4 (`catalogo-avanzado-f4-diseno.md`).

Nota de aplicación de scripts: los scripts se corren a mano (no con `db:apply`); el procedimiento está en `docs/modelo-datos.md`, sección 8. El script `018` sigue la convención de `014`–`017` (idempotente, sin `BEGIN/COMMIT` dentro del archivo) y la sección 3.2 documenta cómo correrlo.

## 1. Objetivo y alcance

Agregar al editor de menús tres capacidades por menú, sin tocar el modelo por tenant: orden de categorías propio, nombre de categoría propio y quitar una categoría del menú. Todo lo que se consulta por local pasa a usar el orden y el nombre efectivos del menú; lo consultado por tenant no cambia.

### Incluido

- Tabla `menu_categories` en el script `018`, con índice, comentarios, backfill, poda de huérfanos y el `comment on index` pendiente.
- `PUT /menus/:id/items` con la forma nueva `{ categories: [...] }` (sin compatibilidad con `{ product_ids }`); `MenuDetail` gana `categories`.
- Catálogo público y `GET /categories?store_id` con nombre y orden efectivos (`COALESCE`); lecturas por tenant intactas.
- Editor de menús: flechas por categoría, campo de nombre con el del tenant como referencia y botón quitar categoría con confirmación; `menu-rules` y `admin-api` con la forma nueva.

### Excluido

- Menús con horario (sigue en F2), varios menús por local (F4 lo descarta), secciones propias del menú, producto en varias categorías.
- UI para reordenar el catálogo del tenant (`categories.sort_order` sigue siendo del tenant y no se toca desde el editor de menús).
- Cambios a `placeOrder`, al autopedido, a `orders` o a cualquier lectura por tenant: no cambian de código.

## 2. Decisiones

Las siete decisiones de fase están resueltas en el análisis (F4.1-D-1 a F4.1-D-7). En resumen: tabla `menu_categories` por `(menu_id, category_id)` con orden y nombre propios por menú, manteniendo `categories.sort_order` como orden del tenant; `display_name` opcional normalizado a NULL; nombre efectivo único dentro del menú validado en el caso de uso antes de la transacción de reemplazo (el `FOR UPDATE` del reemplazo garantiza que el último guardado gana); lecturas por local con `COALESCE` y por tenant intactas; `PUT /menus/:id/items` solo con la forma nueva; script `018` con backfill idempotente; categoría nueva al final; entregas E1 (script + backend), E2 (mobile) y E3 (docs) con E1 y E2 juntas.

Las decisiones **nuevas** de este diseño (F4.1-N1 a F4.1-N3) están en la sección 10, con alternativas y recomendación.

## 3. Modelo de datos

### 3.1 `menu_categories`

Orden y nombre de una categoría dentro de un menú. La fila existe solo mientras la categoría tenga al menos un producto en el menú; ausencia de fila = la categoría se muestra con el nombre y el orden del tenant.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1), FK `menus(menu_id) ON DELETE CASCADE` |
| `category_id` | UUID | no | | PK (parte 2), FK `categories(category_id) ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade |
| `sort_order` | INTEGER | no | `0` | |
| `display_name` | VARCHAR(80) | sí | NULL | CHECK `display_name IS NULL OR length(btrim(display_name)) >= 1` |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

- La PK compuesta `(menu_id, category_id)` impide repetir una categoría dentro del mismo menú. El borrado del menú borra sus filas (`ON DELETE CASCADE`); el borrado de la categoría borra sus filas (`ON DELETE CASCADE`).
- `display_name` NULL = usar el nombre del tenant; cualquier valor no vacío lo reemplaza en las lecturas por local. El CHECK rechaza un valor vacío o solo de espacios (la capa de aplicación lo normaliza a NULL antes de insertar).
- `sort_order` es el orden por menú; tras el backfill coincide con `categories.sort_order`, y tras un guardado con la forma nueva coincide con la posición de la categoría en el arreglo.
- `ix_menu_categories_category (category_id)` hace barata la comprobación `CASCADE` al borrar una categoría.
- No hay índice de unicidad sobre `lower(COALESCE(display_name, categories.name))` porque depende de `categories.name`, que puede cambiar por fuera del menú: la unicidad se valida en el caso de uso antes de la transacción del reemplazo; el reemplazo completo bajo `FOR UPDATE` garantiza que el último guardado gana (F4.1-D-2).

### 3.2 Script `018`

`database/scripts/018_menu_categories.sql`. Crea la tabla, su índice y comentarios; hace el backfill desde `menu_items`; poda huérfanos; agrega el `comment on index` pendiente. Idempotente y **sin** `BEGIN/COMMIT` dentro del archivo (convención de `014`–`017`). Pasos (cada uno idempotente por sí mismo):

1. Crear `menu_categories` con `CREATE TABLE IF NOT EXISTS`, su CHECK, `CREATE INDEX IF NOT EXISTS` y `COMMENT ON`.
2. **Backfill**: una fila por categoría distinta presente en los `menu_items`, con `sort_order = categories.sort_order` y `display_name` NULL, con `ON CONFLICT (menu_id, category_id) DO NOTHING`. Tras este paso, el catálogo público y `GET /categories?store_id` devuelven exactamente lo mismo que antes del `018` (el `COALESCE` degenera al valor del tenant).
3. **Poda de huérfanos**: borra las filas de `menu_categories` cuya categoría ya no tiene productos en el menú (por un borrado de producto que quitó el `menu_items` vía `CASCADE`).
4. **Comentario pendiente**: `comment on index uq_categories_tenant_name is 'Impone nombre de categoria unico por tenant sin distinguir mayusculas; reemplaza al indice por local';` (texto de `docs/modelo-datos.md`, sección 7).

#### DDL completo del script `018`

```sql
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
```

#### Cómo correrlo a mano

El `018` es aditivo (no borra columnas ni datos), pero se corre con la misma disciplina que `017`:

1. **Backup** del esquema o de la base (`pg_dump -Fc`).
2. Correrlo **en una sola transacción** para que el backfill y la poda queden atómicos:
   ```bash
   psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/018_menu_categories.sql
   ```
3. **Verificaciones posteriores** (sobre la base migrada):
   - `select count(*) from menu_categories;` — igual a la cantidad de pares distintos `(menu_id, category_id)` presentes en `menu_items` (sin huérfanos).
   - `select count(*) from menu_categories mc where not exists (select 1 from menu_items mi join products p on p.product_id = mi.product_id and p.tenant_id = mi.tenant_id where mi.menu_id = mc.menu_id and p.category_id = mc.category_id and mi.tenant_id = mc.tenant_id);` — `0`.
   - El cuerpo y el `ETag` del catálogo público de cada local deben ser idénticos antes y después del `018` (el `COALESCE` degenera al valor del tenant tras el backfill).

### 3.3 Diagrama entidad-relación

`menu_categories` se relaciona con `menus` y `categories` por FK; con `menu_items` hay una **invariante lógica** (no una FK): las claves de `menu_categories` son exactamente las categorías distintas de los productos presentes en `menu_items`.

```mermaid
erDiagram
    menus ||--o{ menu_categories : "ordena/renombra (PK menu_id)"
    categories ||--o{ menu_categories : "personalizada (PK category_id)"
    menus ||--o{ menu_items : "contiene"
    products ||--o{ menu_items : "incluido en"
    menu_categories }o--o{ menu_items : "misma categoria (invariante, sin FK)"

    menu_categories {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid category_id PK "ON DELETE CASCADE"
        uuid tenant_id FK "sin cascade"
        int sort_order "orden por menu"
        varchar display_name "NULL = nombre del tenant"
    }
    menus {
        uuid menu_id PK
        uuid tenant_id FK
    }
    categories {
        uuid category_id PK
        uuid tenant_id FK
        varchar name "nombre del tenant"
        int sort_order "orden del tenant"
    }
    menu_items {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid product_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
        int sort_order
    }
```

## 4. Backend

### 4.1 Módulo `menus`

- `menu.ts` gana `MenuCategory { category_id; name; display_name; sort_order }` y `MenuDetail` gana `categories: MenuCategory[]`. `MenuItem`, `MenuStore` y el resto no cambian.
- `menu.errors.ts` gana: `menuCategoryNameTaken()` → 409 `MENU_CATEGORY_NAME_TAKEN`; `menuCategoryNotFound()` → 404 `CATEGORY_NOT_FOUND` (mismo `code` que ya usan productos y categorías). Los demás errores de forma —categoría repetida, producto repetido, grupo sin productos, producto cuya categoría no coincide con el `category_id` del grupo y más de 200 productos en total— son **400 sin `code`**, con el mismo patrón `{ statusCode, message, error }` de los demás errores de forma del proyecto: no existen `MENU_DUPLICATE_CATEGORY`, `MENU_DUPLICATE_PRODUCT`, `MENU_EMPTY_CATEGORY`, `MENU_CATEGORY_MISMATCH` ni `MENU_ITEM_LIMIT_REACHED`.
- `menu.repository.ts`: `replaceItems` cambia de firma a `replaceItems(tenantId, menuId, groups: { category_id: string; display_name: string | null; product_ids: string[] }[]): Promise<boolean>`. Se agregan lecturas por lote: `findProductsByIds(tenantId, productIds): Promise<{ product_id: string; category_id: string }[]>` (sustituye a `findOwnedProductIds`), `findOwnedCategories(tenantId, categoryIds): Promise<{ category_id: string; name: string }[]>` (existencias y nombre del tenant en una sola consulta; el nombre hace falta para validar el nombre efectivo repetido) y `listMenuCategories(tenantId, menuId): Promise<MenuCategory[]>`.
- `get-menu.use-case.ts` pasa a resolver `categories` con `listMenuCategories` junto a `items` y `stores` (misma lectura en `Promise.all`).

#### Reconciliación en `replaceItems` (transacción, bajo `FOR UPDATE`)

```sql
-- 1. lock del menu (existente)
SELECT menu_id FROM menus WHERE menu_id = $1 AND tenant_id = $2 FOR UPDATE;

-- 2. reemplazo completo: se borran items y categorias y se reinsertan juntos (la invariante se cumple por construccion)
DELETE FROM menu_items WHERE menu_id = $1 AND tenant_id = $2;
DELETE FROM menu_categories WHERE menu_id = $1 AND tenant_id = $2;

-- 3. items en orden plano: categorias en orden y, dentro de cada una, sus productos
--    $3 = product_ids ya aplanados en orden canonico (el caso de uso los concatena)
INSERT INTO menu_items (menu_id, product_id, tenant_id, sort_order)
SELECT $1, v.product_id, $2, (v.position - 1)::int
FROM unnest($3::uuid[]) WITH ORDINALITY AS v(product_id, position);

-- 4. categorias con sort_order = posicion del grupo y display_name ya normalizado (NULL si sin override)
--    $4 = category_ids en orden, $5 = display_name alineado por posicion
INSERT INTO menu_categories (menu_id, category_id, tenant_id, sort_order, display_name)
SELECT $1, g.category_id, $2, (g.position - 1)::int, g.display_name
FROM unnest($4::uuid[], $5::text[]) WITH ORDINALITY AS g(category_id, display_name, position);

UPDATE menus SET updated_at = now() WHERE menu_id = $1 AND tenant_id = $2;
```

El reemplazo completo (borrar y reinsertar `menu_items` y `menu_categories` juntos) mantiene la invariante por construcción y evita diffs. La poda de huérfanos del script `018` cubre el caso en que un producto se borra directo (su `menu_items` cae por `CASCADE` pero `menu_categories` no); el próximo `replaceItems` los limpia.

#### Validación en `ReplaceMenuItemsUseCase` (orden)

1. `findOne` → 404 `MENU_NOT_FOUND` si no existe.
2. **Forma** (puro, sin base): categorías repetidas → 400 sin código; producto repetido (dentro o entre grupos) → 400 sin código (F4.1-N1); grupo sin `product_ids` → 400 sin código (F4.1-N3); total de productos (suma de `product_ids`) > 200 → 400 sin código (F4.1-N2).
3. `findProductsByIds` sobre todos los `product_ids` → algún faltante → 404 `PRODUCT_NOT_FOUND`.
4. `findOwnedCategories` sobre todos los `category_id` → algún faltante → 404 `CATEGORY_NOT_FOUND` (categoría de otro tenant).
5. Desajuste: algún producto cuya `category_id` no coincide con el `category_id` de su grupo → 400 sin código.
6. Nombre efectivo: `lower(COALESCE(display_name, c.name))` (resuelto contra los nombres de categoría del tenant) repetido dentro del menú → 409 `MENU_CATEGORY_NAME_TAKEN`.
7. `replaceItems` (transacción con `FOR UPDATE`) y devolución de `MenuDetail`.

La unicidad de nombre efectivo se valida en el caso de uso **antes** de la transacción: el `FOR UPDATE` serializa el reemplazo completo y el último guardado gana. Un renombre concurrente de una categoría del tenant puede colarse hasta el próximo guardado del menú (F4.1-D-2).

### 4.2 Catálogo público

`findCatalog` (postgre-product.repository.ts) agrega el `LEFT JOIN menu_categories` y usa `COALESCE`:

```sql
SELECT c.category_id, COALESCE(mc.display_name, c.name) AS category_name, p.product_id, p.name, p.description, p.price, p.image_path
FROM menu_stores ms
JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
LEFT JOIN menu_categories mc ON mc.menu_id = ms.menu_id AND mc.category_id = c.category_id AND mc.tenant_id = ms.tenant_id
LEFT JOIN product_store_sold_out so ON so.product_id = p.product_id AND so.store_id = ms.store_id
WHERE ms.tenant_id = $1 AND ms.store_id = $2 AND so.product_id IS NULL
ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id, mi.sort_order, p.name, p.product_id
```

- Tras el backfill todo menú tiene su fila en `menu_categories`, así que `COALESCE(mc.sort_order, c.sort_order)` y `COALESCE(mc.display_name, c.name)` devuelven exactamente lo que había antes: cuerpo y `ETag` idénticos. La categoría sin fila (huérfana o recién creada por fuera del flujo) cae al nombre y orden del tenant.
- El `ETag` SHA-1 (`public-catalog.controller.ts:26`) sigue estable; cambia al reordenar, renombrar o quitar categorías del menú.

### 4.3 `categories`

`findAll(tenantId, storeId)` (postgre-category.repository.ts) con `store_id` pasa a usar el nombre y el orden efectivos, manteniendo la forma del `Category` del backoffice (`name` y `sort_order` ya llevan el valor efectivo):

```sql
SELECT c.category_id, c.tenant_id,
       COALESCE(mc.display_name, c.name) AS name,
       COALESCE(mc.sort_order, c.sort_order) AS sort_order,
       c.created_at, c.updated_at
FROM menu_stores ms
JOIN menu_items mi ON mi.menu_id = ms.menu_id AND mi.tenant_id = ms.tenant_id
JOIN products p ON p.product_id = mi.product_id AND p.tenant_id = mi.tenant_id
JOIN categories c ON c.category_id = p.category_id AND c.tenant_id = p.tenant_id
LEFT JOIN menu_categories mc ON mc.menu_id = ms.menu_id AND mc.category_id = c.category_id AND mc.tenant_id = ms.tenant_id
WHERE ms.tenant_id = $1 AND ms.store_id = $2
GROUP BY c.category_id, mc.display_name, mc.sort_order
ORDER BY COALESCE(mc.sort_order, c.sort_order), c.name, c.category_id
```

- `GROUP BY` ahora incluye `mc.display_name` y `mc.sort_order` (no son funcionalmente dependientes de `c.category_id`). El `c.*` sigue dependiendo de la PK `c.category_id`.
- Sin `store_id` (lectura por tenant) no cambia: sigue `ORDER BY sort_order, name` y el nombre del tenant.

### 4.4 `orders` y autopedido

Sin cambios. `placeOrder` usa la categoría solo para las franjas F2 (`place-order.ts:51-54,71`) y no usa nombre ni orden; el autopedido lee el catálogo público ya resuelto (`get-public-catalog.use-case.ts`), que hereda el nombre y orden efectivos sin tocar el contrato.

## 5. Contrato de API

### `MenuDetail`

```json
// MenuDetail = Menu + items + stores + categories (nuevo)
{ "menu_id": "a1b2…", "name": "Menú Palermo", "store_count": 1, "item_count": 27, "created_at": "…", "updated_at": "…",
  "items": [ { "product_id": "7c2b…", "name": "Agua 500 ml", "sort_order": 0 } ],
  "stores": [ { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo" } ],
  "categories": [ { "category_id": "3f1a…", "name": "Bebidas", "display_name": null, "sort_order": 0 } ] }
```

`categories` se ordena por `sort_order` (orden del menú); `name` es el nombre del tenant y `display_name` el override (`null` = usar el del tenant). `items` y `stores` no cambian.

### `PUT /menus/:id/items`

Permiso `menus:update`. Reemplaza items y categorías en una transacción con `FOR UPDATE`. Cuerpo (solo la forma nueva, sin compatibilidad con `{ product_ids }`):

```json
{ "categories": [
    { "category_id": "3f1a…", "display_name": "Bebidas sin alcohol", "product_ids": ["7c2b…", "9a8b…"] },
    { "category_id": "5d4e…", "product_ids": ["2f1c…"] }
] }
```

- El orden del arreglo `categories` es el `sort_order` por menú; el de `product_ids` es el orden interno de la categoría. `display_name` es opcional; omitido, `null` o vacío (tras trim) = usar el nombre del tenant.
- 200 `MenuDetail`.
- Errores: 400 sin código (categoría repetida, producto repetido, categoría vacía, desajuste producto/categoría, más de 200 productos en total); 404 `MENU_NOT_FOUND` / `PRODUCT_NOT_FOUND` / `CATEGORY_NOT_FOUND`; 409 `MENU_CATEGORY_NAME_TAKEN`.

### `GET /categories?store_id`

Sin cambio de forma: devuelve `Category` con `name` y `sort_order` ya efectivos del menú. Sin `store_id` sigue devolviendo las del tenant. Catálogo público y pedido: sin cambio de ruta ni de forma.

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas.

### 6.1 Tipos y normalización (`admin-api.ts`)

- `MenuCategory { category_id; name; display_name: string | null; sort_order }`; `MenuDetail` gana `categories: MenuCategory[]`.
- `MenuCategoryInput { category_id; display_name?: string | null; product_ids: string[] }`; `saveMenuItems(id, categories: MenuCategoryInput[])` envía `PUT /menus/:id/items` con `{ categories }` (antes `{ product_ids }`).

### 6.2 Reglas puras (`menu-rules.ts`)

`MenuItem`/`MenuStore` no cambian. `MenuGroup` gana `display_name` (el override del menú; `name` pasa a ser el nombre **efectivo** para mostrar). Nuevas y cambiadas (firmas):

```ts
export type MenuCategoryRef = Pick<MenuCategory, 'category_id' | 'name' | 'display_name' | 'sort_order'>;

// agrupa por el orden del MENU (menuCategories.sort_order), no por el del tenant; nombres efectivos
export function groupMenuItems(
  items: readonly MenuItem[],
  menuCategories: readonly MenuCategoryRef[],
  products: readonly Pick<Product, 'product_id' | 'category_id'>[],
): MenuGroup[];

// convierte los grupos en la forma nueva del PUT (el orden del arreglo = sort_order del menu)
export function toMenuItemsPayload(groups: readonly MenuGroup[]): MenuCategoryInput[];

// flechas por categoria: mueve una categoria completa arriba/abajo (los extremos no hacen nada)
export function moveMenuCategory(groups: readonly MenuGroup[], categoryId: string | null, direction: -1 | 1): MenuGroup[];

// quita una categoria completa (y sus productos); descarta el grupo si quedo vacio
export function removeMenuCategory(groups: readonly MenuGroup[], categoryId: string | null): MenuGroup[];

// setea el nombre propio del menu para una categoria (null/vacio = usar el del tenant)
export function setCategoryDisplayName(groups: readonly MenuGroup[], categoryId: string | null, displayName: string | null): MenuGroup[];

// nombre efectivo de una categoria del menu
export function effectiveCategoryName(category: Pick<MenuCategoryRef, 'name' | 'display_name'>): string;

// valida el nombre propio (trim, <=80); vacio = usar el del tenant
export function validateMenuCategoryName(name: string): string | null;
```

El resto de las funciones se mantiene, salvo `addProductsToMenu` y `flattenMenuGroups`, que el editor deja de usar y se eliminan como código muerto. `menuErrorMessage` gana `MENU_CATEGORY_NAME_TAKEN` y `CATEGORY_NOT_FOUND`; los 400 de forma llegan sin `code`, así que el editor muestra el `message` del backend (o un texto genérico) para esos casos.

### 6.3 Editor de menús (`[id].tsx`)

El estado deja de ser la lista plana `rows: MenuItem[]` y pasa a `groups: MenuGroup[]` (la categoría guarda `display_name` y su orden, que no están en `MenuItem`). La carga inicial arma los grupos desde `detail.categories` (orden y nombre del menú) + `detail.items` + el catálogo (para resolver `category_id` de cada producto). Cambios:

- **Orden por categoría**: flechas arriba/abajo en el encabezado de cada categoría (`moveMenuCategory`), en lugar de solo ordenar por el tenant.
- **Nombre por categoría**: campo de texto en el encabezado con el nombre del tenant como placeholder/referencia (`effectiveCategoryName`/`validateMenuCategoryName`; guardar `display_name` con `setCategoryDisplayName`).
- **Quitar categoría**: botón en el encabezado con `ConfirmPanel` que advierte que se quitan sus productos y su personalización (`removeMenuCategory`).
- Al guardar productos se envía `toMenuItemsPayload(groups)` (forma nueva); la sección "Agregar productos" sigue agrupando candidatos por las categorías del tenant (sin cambios).

## 7. Flujos

### 7.1 Guardado del editor de menús

```mermaid
flowchart TD
    A[grupos: MenuGroup[] con orden y display_name] --> B[toMenuItemsPayload]
    B --> C["PUT /menus/:id/items { categories }"]
    C --> D[validar forma: repetidos, vacios, tope 200]
    D -- error --> E[400 sin código]
    D -- ok --> F[findProductsByIds / findOwnedCategories]
    F -- faltante --> G[404 PRODUCT_NOT_FOUND / CATEGORY_NOT_FOUND]
    F -- ok --> H{desajuste producto/categoria?}
    H -- si --> I[400 sin código]
    H -- no --> J{nombre efectivo repetido? (antes de la transaccion)}
    J -- si --> K[409 MENU_CATEGORY_NAME_TAKEN]
    J -- no --> L[transaccion FOR UPDATE: reemplaza items + categorias; el ultimo guardado gana]
    L --> M[MenuDetail con categories]
```

### 7.2 Resolución del catálogo por local (con `menu_categories`)

```mermaid
flowchart TD
    A[store_id] --> B{menu_stores tiene fila?}
    B -- no --> C[catalogo vacio]
    B -- si --> D[menu_id]
    D --> E[menu_items en sort_order]
    E --> F[LEFT JOIN menu_categories por menu_id + category_id]
    F --> G["nombre = COALESCE(display_name, c.name); orden = COALESCE(mc.sort_order, c.sort_order)"]
    G --> H[agrupar por categoria en ese orden]
```

### 7.3 Casos borde

- **Categoría vacía** (grupo sin `product_ids`): 400 sin código (F4.1-N3). El editor nunca la envía (quitar una categoría quita también sus productos).
- **Producto borrado** (directo, fuera del editor): su `menu_items` cae por `CASCADE`; la fila de `menu_categories` queda huérfana hasta la próxima reconciliación y **no se muestra** porque las lecturas derivan de productos presentes (F4.1-D-1).
- **Producto que cambia de categoría** (`PATCH /products` fuera del editor): `menu_categories` se reconcilia en el próximo guardado del menú. Mientras tanto, la categoría nueva usa el orden y el nombre del tenant (`COALESCE`) y la fila vieja de `menu_categories` no se muestra porque las lecturas derivan de productos presentes (F4.1-D-1).
- **Renombre del tenant que colisiona**: renombrar una categoría del tenant no revalida menús (F4.1-D-2). Un menú que usaba el nombre heredado pasa a mostrar el nuevo nombre; si eso produce dos categorías con el mismo nombre efectivo dentro de un menú, se detecta recién en el próximo guardado de ese menú (409).
- **Categoría nueva** en el menú: entra al final (F4.1-D-6), porque se agrega al final del arreglo `categories` y el `sort_order` sigue la posición.
- **Dos guardados concurrentes**: el `FOR UPDATE` de la fila del menú serializa; el último deja su conjunto completo (igual que F4).

## 8. Pruebas

### Backend

- `backend/test/menus/`: `replace-menu-items` con la forma nueva — agrupa y aplana en el orden correcto, reconcilia `menu_categories`, valida los 400 sin código (categoría repetida, producto repetido, categoría vacía, desajuste producto/categoría, más de 200 productos en total), 404 (`PRODUCT_NOT_FOUND`, `CATEGORY_NOT_FOUND`), 409 `MENU_CATEGORY_NAME_TAKEN` (incluido el choque entre `display_name` propio y el nombre heredado de otra categoría) y `FOR UPDATE`; `get-menu` devuelve `categories` ordenadas y con `display_name`.
- `backend/test/products/`: `findCatalog` con `COALESCE` (nombre y orden efectivos; fila ausente cae al tenant) y `ETag` estable/estable tras el backfill.
- `backend/test/categories/`: `findAll` con `store_id` devuelve `name`/`sort_order` efectivos y sin `store_id` sin cambios.

### Mobile

- `menu-rules.test.ts`: `groupMenuItems` por el orden del menú, `toMenuItemsPayload`, `moveMenuCategory`, `removeMenuCategory`, `setCategoryDisplayName`, `effectiveCategoryName`, `validateMenuCategoryName` y `menuErrorMessage` con los códigos nuevos.

### `docs/testing.md`

Proponer `HU-38` (orden, nombre y quitar categoría por menú) y los TC-346 en adelante. Manuales: script `018` dos veces sobre base limpia y con datos (backfill idempotente, poda, comentario), contrato con backend y base real, UI del editor (flechas, nombre, quitar con confirmación), concurrencia `FOR UPDATE` y fixtures con dos menús sobre las mismas categorías del tenant.

## 9. Archivos

- **Database**: `database/scripts/018_menu_categories.sql`.
- **Backend modificados**: `menus/domain/menu.ts` (`MenuCategory`, `MenuDetail.categories`), `menus/domain/menu.errors.ts`, `menus/domain/menu.repository.ts` (`replaceItems` con grupos, `findProductsByIds`, `findOwnedCategories`, `listMenuCategories`), `menus/infraestructure/postgre-menu.repository.ts`, `menus/application/replace-menu-items.use-case.ts`, `menus/application/get-menu.use-case.ts`; `products/infraestructure/postgre-product.repository.ts` (`findCatalog`); `categories/infraestructure/postgre-category.repository.ts` (`findAll` con `store_id`).
- **Mobile modificados**: `src/lib/admin-api.ts` (`MenuCategory`, `MenuCategoryInput`, `saveMenuItems`), `src/lib/menu-rules.ts` y sus tests, `src/app/admin/(tabs)/catalogo/menus/[id].tsx`.

### Docs a actualizar (E3)

- `docs/api.md`: `PUT /menus/:id/items` (forma nueva y errores), `MenuDetail` con `categories`, `GET /categories?store_id` (nombre y orden efectivos).
- `docs/modelo-datos.md`: sección nueva 6.22 (`menu_categories`), sección 7 (índices, incluido `ix_menu_categories_category`) y 8 (script `018`).
- `docs/testing.md`: HU-38 y TC-346+.
- `docs/pendientes/catalogo-avanzado.md`: marcar F4.1 en las entregas.

### Entregas sugeridas (F4.1-D-7)

1. **E1 — Backend + DB**: script `018`, cambios en `menus`/`products`/`categories`, tests backend.
2. **E2 — Backoffice mobile**: editor de menús (orden, nombre y quitar por categoría), `menu-rules` y `admin-api` con la forma nueva, tests.
3. **E3 — Documentación**: `api.md`, `modelo-datos.md`, `testing.md`, `catalogo-avanzado.md`. E1 y E2 se despliegan juntas (sin compatibilidad legacy).

## 10. Riesgos, alternativas descartadas y decisiones nuevas

### Decisiones nuevas (aprobadas)

| ID | Decisión | Estado actual | Causa | Alternativas | Recomendación | Efectos | Impacto | Riesgos |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| F4.1-N1 | Qué hace `PUT /menus/:id/items` ante un `product_id` repetido | APROBADA | La forma nueva agrupa productos por categoría; un `product_id` puede repetirse dentro de un grupo o entre grupos. El código actual colapsa duplicados con `[...new Set(productIds)]` (`replace-menu-items.use-case.ts:22`), válido en una lista plana pero ambiguo en grupos. | (a) **Rechazar con 400 sin código**; (b) colapsar a la primera aparición (como hoy). | (a). Con grupos, un repetido casi siempre es un bug del cliente (un producto pertenece a una sola categoría, así que repetirlo en grupos distintos es inconsistente); rechazar con 400 explícito evita guardar en silencio algo distinto de lo que el usuario ve. Consistente con la validación de "categorías repetidas" (400). | Un `product_id` repetido responde 400 y no se guarda nada. | Bajo (una comprobación más en el caso de uso). | Ninguno relevante. |
| F4.1-N2 | Dónde se valida el tope de 200 productos en total con la forma anidada | APROBADA | El `@ArrayMaxSize(200)` del DTO plano (`menu.dto.ts:15-20`) ya no aplica a una lista anidada; hay que sumar los `product_ids` de todos los grupos. | (a) **Validar en el caso de uso sumando los `product_ids`** → 400 sin código; (b) validador `class-validator` anidado con suma. | (a). Es una suma trivial y mantiene la validación junto a las demás reglas del reemplazo (que ya viven en el caso de uso), sin un validador custom en el DTO. | Más de 200 productos en total responde 400 y no se guarda nada. | Bajo. | Ninguno relevante. |
| F4.1-N3 | Qué hace el backend con un grupo sin `product_ids` (categoría vacía) | APROBADA | La invariante de `menu_categories` es "categorías de productos presentes"; un grupo vacío no tiene productos y crearía una fila huérfana. | (a) **Rechazar con 400 sin código**; (b) ignorar el grupo vacío (no crear fila). | (a). El editor nunca envía grupos vacíos (quitar una categoría quita también sus productos); un grupo vacío es un bug del cliente y rechazarlo explícito evita guardar algo distinto de lo que el usuario ve. | Un grupo sin `product_ids` responde 400. | Bajo. | Ninguno relevante. |

Notas de diseño (consecuencias de decisiones ya aprobadas):

- `MenuDetail.categories` se lee derivado de productos presentes (join desde `menu_items`), no directo de `menu_categories`: así los huérfanos por borrado de producto no se muestran (F4.1-D-1).
- `menu_items.sort_order` sigue siendo plano (0..n-1 en el menú); la forma anidada se aplana en orden de categoría y luego de producto, así que `items` no cambia.
- `display_name` vacío o solo de espacios se normaliza a NULL (usa el nombre del tenant); el CHECK de la tabla es la defensa final.
- Renombrar una categoría del tenant no revalida menús (F4.1-D-2): un menú que usaba el nombre heredado muestra el nombre nuevo de inmediato; la colisión de nombres efectivos dentro de un menú se detecta en el próximo guardado de ese menú.
- La unicidad de nombre efectivo no es un índice de base (depende de `categories.name`, mutable por fuera del menú); se valida en el caso de uso antes de la transacción del reemplazo, y el `FOR UPDATE` del reemplazo serializa para que el último guardado gane.
- Sin compatibilidad legacy en `PUT /menus/:id/items` (F4.1-D-4): E1 y E2 se despliegan juntas.

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| El backfill rompe el `ETag` del catálogo público | Revalidación inútil o cambios visibles sin causa | `COALESCE` idéntico al valor del tenant tras el backfill; verificación explícita de cuerpo y `ETag` (sección 3.2) |
| Colisión de nombres efectivos dentro de un menú por renombre del tenant | Dos categorías con el mismo nombre en el catálogo del local | Consecuencia documentada (F4.1-D-2); el próximo guardado lo detecta con 409 |
| Guardado concurrente deja `menu_categories` inconsistente | Categorías huérfanas o desordenadas | `FOR UPDATE` del menú + reemplazo completo (borrar y reinsertar) en una transacción |
| Consulta del catálogo más cara (un join más) | Latencia | `ix_menu_categories_category` y la PK `(menu_id, category_id)`; vigilar `perf/README.md` |

### Alternativas descartadas

- Índice único de base para el nombre efectivo por menú: rechazado (F4.1-D-2), porque depende de `categories.name`, mutable por fuera del menú; se valida en el caso de uso.
- Compatibilidad con `{ product_ids }` en `PUT /menus/:id/items`: rechazado (F4.1-D-4), duplicaría dos formas y forzaría una migración de clientes gradual.
- Poda proactiva de `menu_categories` en el borrado de producto: rechazado (F4.1-D-1 lo difiere a la próxima reconciliación y las lecturas derivan de productos presentes), evita acoplar el módulo de productos a `menu_categories`.
- Colapsar productos repetidos en silencio: rechazado (F4.1-N1), prefiere 400 explícito.
- Ignorar categorías vacías en silencio: rechazado (F4.1-N3), prefiere 400 explícito.

## 11. Criterios de aceptación

1. Script `018` idempotente y seguro de correr a mano (`--single-transaction`): crea `menu_categories` con CHECK, FKs (`ON DELETE CASCADE` a los dueños, FK de tenant sin cascade), índice `ix_menu_categories_category` y comentarios; backfill desde `menu_items` con `sort_order = categories.sort_order` y `display_name` NULL sin repetir filas; poda de huérfanos; agrega el `comment on index uq_categories_tenant_name` pendiente. Correrlo dos veces no cambia nada y el catálogo público mantiene cuerpo y `ETag` idénticos.
2. `PUT /menus/:id/items` acepta solo `{ categories: [...] }`; reemplaza items y reconcilia `menu_categories` en una transacción con `FOR UPDATE`; tope 200 en total (400 sin código); categoría de otro tenant → 404 `CATEGORY_NOT_FOUND`; categorías repetidas, producto repetido, categoría vacía y desajuste producto/categoría → 400 sin código; nombre efectivo repetido → 409 `MENU_CATEGORY_NAME_TAKEN`.
3. `MenuDetail` gana `categories` (`category_id`, `name` del tenant, `display_name`, `sort_order`); `items` y `stores` no cambian.
4. Catálogo público y `GET /categories?store_id` usan nombre y orden efectivos (`COALESCE`); las lecturas por tenant no cambian; `placeOrder` y el autopedido no cambian de código.
5. Editor de menús: flechas por categoría, campo de nombre con el del tenant como referencia y botón quitar categoría con confirmación; fuera del editor de menús, mobile no cambia.
6. Tests unit backend y espejo mobile (`menu-rules`), casos de uso con repositorios simulados y `docs/testing.md` con HU-38 y TC-346+; lo que requiere base real o revisión visual queda marcado como manual.
