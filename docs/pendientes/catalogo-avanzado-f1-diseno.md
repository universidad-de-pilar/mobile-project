# Catálogo avanzado, F1: diseño de etiquetas y alérgenos

Estado: diseño aprobado por el usuario, incluidas F1-D-1 a F1-D-4 con su recomendación. Implementado y revisado (aprobado con observaciones); pendiente de validación del usuario, de correr el script `014` y de la verificación visual a 360 px. El análisis (decisiones aprobadas) está en `docs/pendientes/catalogo-avanzado-f1-analisis.md` y el plan general en `docs/pendientes/catalogo-avanzado.md`.

## 1. Objetivo y alcance

Reemplazar y generalizar `gluten_free` por una lista cerrada de etiquetas de plataforma (`sin_tacc`, `vegano`, `vegetariano`, `picante`, `nuevo`, `mas_vendido`), persistida en la base y expuesta en el catálogo público con metadatos (etiqueta, icono, token de color) y en el backoffice para asignarlas a cada producto.

### Incluido

- Tablas `tags` (referencia global de plataforma, como `permissions`) y `product_tags` (vínculo por producto y tenant), en el script `014`.
- Migración de `gluten_free = true` a la etiqueta `sin_tacc` y eliminación de la columna `gluten_free` (sin ventana de compatibilidad: el proyecto está en desarrollo y no hay consumidores externos).
- `tags` en la respuesta de producto y en `POST` / `PATCH /products`; `GET /tags` para el backoffice.
- `tags` por producto y el mapa de metadatos en el catálogo público.
- Renderizado de etiquetas en la tarjeta (4 variantes) y en la hoja de detalle; selector de etiquetas en el editor.
- Corrección de la deuda documental: `docs/api.md:541-542` (campos copiados por error en `POST /categories`) y tabla 6.2 de `docs/modelo-datos.md` (documentar estado final).

### Excluido

- CRUD de etiquetas por tenant, permisos nuevos y pantalla de administración de etiquetas (se abre en una fase posterior sin cambiar el contrato).
- Etiquetas en categorías.
- Cálculo automático de "nuevo" y "más vendido" (requiere datos de ventas; en F1 son manuales).
- Variantes, modificadores, combos, precios, disponibilidad y menús (fases F2 a F6).

## 2. Modelo de datos

### 2.1 `tags` (referencia global de plataforma)

`tags` es una tabla de referencia global, sin `tenant_id`, igual que `permissions`. Se documenta como excepción explícita a la regla "toda tabla de negocio lleva `tenant_id`" (sección 4 de `docs/modelo-datos.md`). `product_tags`, en cambio, sí lleva `tenant_id`.

Clave natural: el `code` es la clave primaria. Justificación: el código estable es el contrato público (el catálogo devuelve códigos y el mapa de metadatos se indexa por código); `product_tags` guarda el código directamente y no requiere join para resolverlo. Esto además mantiene idéntico el formato del payload cuando, en una fase posterior, las etiquetas se abran a tenants. Alternativa descartada: clave sustituta `tag_id UUID` como `permissions` (se analiza en la sección 11).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `code` | VARCHAR(32) | no | | PK; CHECK `ck_tags_code_format`: `code ~ '^[a-z0-9_]+$'` | Código estable de plataforma, sin acentos ni mayúsculas; es el valor que viaja en el contrato (`sin_tacc`, `vegano`, `picante`...). |
| `label_es` | VARCHAR(80) | no | | CHECK `length(btrim(label_es)) >= 1` | Etiqueta visible en español que pintan el menú y el editor. |
| `icon` | VARCHAR(40) | sí | `NULL` | CHECK `ck_tags_icon`: `icon IS NULL OR icon IN ('leaf','nutrition','flame','sparkles','trending_up')` | Token de icono de una lista permitida. `NULL` solo en `sin_tacc`, que se pinta con su imagen PNG oficial. |
| `color` | VARCHAR(20) | no | `'accent'` | CHECK `ck_tags_color`: `color IN ('accent','success','danger')` | Familia de color semántica del tema (nunca un valor libre). El cliente la resuelve a su par `{soft, text}` con contraste AA. En `sin_tacc` no se pinta (usa el PNG). |
| `sort_order` | INTEGER | no | `0` | | Orden estable de presentación (y de prioridad cuando se recorta la tarjeta). |
| `is_active` | BOOLEAN | no | `TRUE` | | `FALSE` = la etiqueta deja de ofrecerse en el editor; los productos que ya la tienen la siguen mostrando. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices: la PK `tags_pkey` (sobre `code`) es el único índice necesario. No hay listados por otra clave ni búsquedas parciales.

Semilla (idempotente, `INSERT ... ON CONFLICT (code) DO NOTHING`):

| code | label_es | icon | color | sort_order | is_active |
| --- | --- | --- | --- | --- | --- |
| `sin_tacc` | Sin TACC | NULL (PNG) | accent | 1 | true |
| `vegano` | Vegano | leaf | success | 2 | true |
| `vegetariano` | Vegetariano | nutrition | success | 3 | true |
| `picante` | Picante | flame | danger | 4 | true |
| `nuevo` | Nuevo | sparkles | accent | 5 | true |
| `mas_vendido` | Más vendido | trending_up | accent | 6 | true |

### 2.2 `product_tags` (vínculo producto ↔ etiqueta)

Cuelga de `product_id` y `tenant_id`, nunca de `store_id` (D2: las tablas nuevas de F1 no se tocan cuando el catálogo pase al tenant en F4).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1), FK `products(product_id)` `ON DELETE CASCADE` | Al borrar el producto se borran sus vínculos. |
| `tag_code` | VARCHAR(32) | no | | PK (parte 2), FK `tags(code)` `ON DELETE RESTRICT` | Implementa "una etiqueta no se borra mientras está en uso"; además la PK compuesta impide etiquetas repetidas por producto a nivel de base. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` | Aislamiento sin join a `products` (RNF-012). Siempre coincide con el tenant del producto (lo valida la aplicación). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `product_tags_pkey` | PK (`product_id`, `tag_code`) | Impide etiquetas repetidas por producto y sirve la lectura de etiquetas por producto (la consulta del catálogo público filtra `product_id = ANY(...)`). También es el índice de la FK a `products`. |
| `ix_product_tags_tag` | (`tag_code`) | Hace barata la comprobación `RESTRICT` de la FK a `tags` cuando, en el futuro, se borre una etiqueta (mismo patrón que `ix_playlist_items_media`). |

La PK compuesta hace redundante un índice `(tenant_id, product_id)`: `product_id` es UUID único por fila y el predicado `tenant_id` solo se agrega para cumplir RNF-012, no para seleccionar filas.

### 2.3 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ product_tags : "aisla"
    products ||--o{ product_tags : "etiquetado"
    tags ||--o{ product_tags : "aplicada"

    products {
        uuid product_id PK
        uuid tenant_id FK
        uuid store_id FK
        uuid category_id FK
        varchar name
        varchar description
        numeric price
        varchar image_path
        boolean is_available
        int sort_order
        varchar sku
    }
    tags {
        varchar code PK
        varchar label_es
        varchar icon
        varchar color
        int sort_order
        boolean is_active
    }
    product_tags {
        uuid product_id PK
        varchar tag_code PK
        uuid tenant_id FK
        timestamptz created_at
    }
```

### 2.4 Script `014` y pasos idempotentes

`database/scripts/014_product_tags.sql`. Sigue las convenciones de la sección 8 de `docs/modelo-datos.md` (`CREATE TABLE IF NOT EXISTS`, `COMMENT ON` repetible, `INSERT ... ON CONFLICT DO NOTHING`, `CREATE [UNIQUE] INDEX IF NOT EXISTS`, `DROP ... IF EXISTS`). No edita ningún script anterior (el runner compara checksum en `backend/scripts/db/plan-scripts.ts`).

Pasos, en orden, cada uno no-op al reejecutarse:

1. `CREATE TABLE IF NOT EXISTS tags (...)` con sus CHECK nombrados.
2. `COMMENT ON TABLE/COLUMN/INDEX` de `tags`.
3. `INSERT INTO tags (...) VALUES (...) ON CONFLICT (code) DO NOTHING` para las 6 etiquetas.
4. `CREATE TABLE IF NOT EXISTS product_tags (...)` con PK compuesta y FKs.
5. `CREATE INDEX IF NOT EXISTS ix_product_tags_tag ON product_tags (tag_code)`.
6. `COMMENT ON TABLE/COLUMN/INDEX` de `product_tags`.
7. Migración de `gluten_free = true` a `sin_tacc`, solo si la columna todavía existe, dentro de un bloque `DO $$ ... $$`:

```sql
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'products' AND column_name = 'gluten_free'
    ) THEN
        INSERT INTO product_tags (product_id, tenant_id, tag_code)
        SELECT p.product_id, p.tenant_id, 'sin_tacc'
        FROM products p
        WHERE p.gluten_free = true
        ON CONFLICT (product_id, tag_code) DO NOTHING;
    END IF;
END $$;
```

8. `ALTER TABLE products DROP COLUMN IF EXISTS gluten_free;`

Idempotencia: en la segunda corrida las tablas ya existen (`IF NOT EXISTS`), las semillas no duplican (`ON CONFLICT DO NOTHING`), los índices y comentarios se repiten sin error, el bloque `DO` no ejecuta la migración (la columna ya no existe, o `ON CONFLICT DO NOTHING` ignora filas ya insertadas) y `DROP COLUMN IF EXISTS` es no-op. Se verifica corriendo el script dos veces sobre una base limpia y sobre una base con datos: la segunda corrida no cambia nada. También es no-op si la columna ya fue eliminada manualmente antes de correr.

## 3. Backend

### 3.1 Ubicación: dentro del módulo `products`

Las etiquetas viven dentro del módulo `products`, no en un módulo nuevo. Justificación: toda la funcionalidad es (a) leer la lista de referencia (para el editor y el catálogo público) y (b) asignar/reemplazar etiquetas dentro del alta y edición de producto. No hay entidad de negocio propia, ni casos de uso aislados, ni rutas fuera del alcance de producto. Un módulo nuevo sumaría un controlador, un repositorio y un módulo sin ganancia; la lista se puede extraer a un módulo propio solo si en el futuro se abre el CRUD por tenant.

### 3.2 Dominio

Nuevo archivo `backend/src/products/domain/product-tag.ts`:

- `Tag` (tipo) con `code`, `label_es`, `icon: string | null`, `color: 'accent' | 'success' | 'danger'`, `sort_order`, `is_active`.
- Constantes cerradas duplicadas a propósito (como el catálogo del tema en `catalog-theme/domain/theme.ts`): `TAG_ICONS = ['leaf','nutrition','flame','sparkles','trending_up']`, `TAG_COLORS = ['accent','success','danger']`, `MAX_TAGS_PER_PRODUCT = 5`.
- `validateTagCodes(codes: string[], tags: Tag[], current: string[]): string[]` — función pura que normaliza (recorta, descarta vacíos) y lanza los errores de la sección 3.5; devuelve los códigos válidos. `current` son los códigos ya asignados al producto (vacío en el alta): una etiqueta inactiva se acepta solo si ya estaba en `current`. Ser la única fuente de validación permite testearla aislada.

Cambios en `product.entity.ts` y `product.repository.ts`:

- `Product` gana `tags: string[]` (códigos ordenados por `tags.sort_order`) y pierde `gluten_free`.
- `toProductResponse` devuelve `tags` (ordenado) y deja de exponer `gluten_free`.
- `CreateProductData` / `UpdateProductData`: reemplazan `gluten_free` por `tag_codes?: string[]` (en `UpdateProductData`, `undefined` = sin cambios).
- `CatalogLine`: pierde `gluten_free` (las etiquetas se cargan por separado, sección 5).
- `IProductRepository` gana:
  - `listTags(): Promise<Tag[]>` — lista completa (activas e inactivas), para `GET /tags`, la validación y el mapa de metadatos del catálogo.
  - `findTagsByProductIds(tenantId: string, productIds: string[]): Promise<{ product_id: string; tag_code: string }[]>` — etiquetas de un conjunto de productos, sin orden (el orden lo aplica el caso de uso con `tags.sort_order`).
  - `create`/`update` reciben `tag_codes` y reemplazan el conjunto dentro de la misma transacción.

### 3.3 Aplicación (casos de uso)

- `CreateProductUseCase` / `UpdateProductUseCase`: validan `tags` con `validateTagCodes` contra `listTags()` (desconocido, inactivo en asignación, duplicado, más de 5) y pasan `tag_codes` al repositorio. `tags` es opcional; ausente = `[]` en create y "sin cambios" en update.
- `ListProductsUseCase`, `GetProductUseCase`: sin cambios de lógica; devuelven el producto con `tags` (los carga el repositorio).
- `GetPublicCatalogUseCase`: además del catálogo y el tema, pide `listTags()` y `findTagsByProductIds(tenantId, productIds)` y arma (a) `tags: string[]` por producto y (b) el mapa `tags` en la raíz con solo los códigos usados (sección 4.2).
- Nuevo `ListTagsUseCase`: trivial, devuelve `listTags()` mapeado a la forma de respuesta de `GET /tags` (sección 4.3).

### 3.4 Infraestructura (repositorio)

`PostgreProductRepository`:

- `listTags()`: `SELECT code, label_es, icon, color, sort_order, is_active FROM tags ORDER BY sort_order, code`.
- `findTagsByProductIds(tenantId, ids)`: `SELECT product_id, tag_code FROM product_tags WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])` (sin N+1; usa la PK).
- `findOne`/`findAll`: cargan `tags` con una consulta extra por método (para `findAll`, una sola consulta por lote con `ANY`; para `findOne`, una consulta por el `product_id`).
- `create`/`update`: envuelven la escritura del producto y el reemplazo de etiquetas en `this.productDb.manager.transaction(...)`. El reemplazo es atómico por SQL:

```sql
DELETE FROM product_tags WHERE product_id = $1 AND tenant_id = $2;
INSERT INTO product_tags (product_id, tenant_id, tag_code)
SELECT $1, $2, unnest($3::varchar[]) WHERE $3 IS NOT NULL;
```

`unnest` sobre un arreglo vacío no inserta filas (reemplazo a conjunto vacío). La transacción garantiza que el producto y sus etiquetas se persisten o se revierten juntos.

`ProductOrmEntity`: se elimina la columna mapeada `gluten_free`. `product_tags` no se mapea como entidad ORM (los ORM entities solo mapean tablas y aquí el SQL crudo es más simple, igual que `findCatalog`/`skuTaken`). No se agregan dependencias.

### 3.5 Validación y códigos de error

Todos son 400 (la validación es del body), con código estable. `message` y `details` son informativos; el cliente decide por `code`.

| Código | Cuándo | Detalle |
| --- | --- | --- |
| `TAG_NOT_FOUND` | Código que no existe en `tags`. | `details: { "code": "..." }` |
| `TAG_INACTIVE` | Código existente con `is_active = false` en la asignación (no se puede agregar de nuevo; se puede conservar si ya estaba asignado). | `details: { "code": "..." }` |
| `TAG_DUPLICATED` | Código repetido en el mismo envío. | `details: { "code": "..." }` |
| `TOO_MANY_TAGS` | Más de 5 códigos tras deduplicar. | `details: { "limit": 5, "count": "..." }` |

Se agregan a la lista de códigos de error de `docs/api.md` (sección 1.4).

### 3.6 Aislamiento multi-tenant

- `tags` es global (como `permissions`): se lee sin filtro de tenant.
- Toda lectura/escritura de `product_tags` filtra por `tenant_id` y, en el caso de uso, por el producto resuelto dentro del tenant (un producto de otro tenant responde 404). El `tenant_id` de inserción sale siempre del tenant resuelto, nunca del body.
- La batería RNF-012 se amplía: `POST`/`PATCH /products` de un producto de otro tenant responde 404, y el catálogo público de un tenant no incluye etiquetas de productos ajenos.

## 4. Contrato de API

### 4.1 Producto del backoffice

Esquema `Product` (reemplaza `gluten_free` por `tags`; el resto no cambia):

```json
{
  "product_id": "7c2b…", "store_id": "9d3e…", "category_id": "3f1a…", "name": "Agua 500 ml",
  "description": "Sin gas", "price": "1500.00", "image_url": "/media/c1a2…/products/8e9f….webp",
  "is_available": true, "sort_order": 0, "sku": "AGUA-500",
  "tags": ["sin_tacc", "nuevo"],
  "created_at": "…", "updated_at": "…"
}
```

`tags` es un arreglo de códigos ordenado por `tags.sort_order` (vacio si el producto no tiene etiquetas). `sku` y la nota sobre su nulidad se mantienen.

- `POST /products`: body igual al actual, con `tags` opcional (ausente = `[]`). Errores nuevos: 400 `TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED`, `TOO_MANY_TAGS`.
- `PATCH /products/:productId`: body acepta `tags` (opcional; cuando viaja reemplaza todo el conjunto, como las imágenes del tema). Mismos errores.
- `GET /products` y `GET /products/:productId`: devuelven `Product` con `tags`.

### 4.2 Catálogo público

`GET /public/stores/:storeSlug/catalog` agrega `tags` por producto y el mapa `tags` en la raíz; elimina `gluten_free`:

```json
{
  "tenant": { "name": "UNPILAR", "slug": "unpilar" },
  "store": { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo" },
  "categories": [
    { "category_id": "3f1a…", "name": "Bebidas",
      "products": [
        { "product_id": "7c2b…", "name": "Agua 500 ml", "description": "Sin gas",
          "price": "1500.00", "image_url": "/media/c1a2…/products/8e9f….webp",
          "tags": ["sin_tacc", "vegano"] }
      ] }
  ],
  "tags": {
    "sin_tacc": { "label": "Sin TACC", "icon": null, "color": "accent" },
    "vegano":  { "label": "Vegano", "icon": "leaf", "color": "success" }
  },
  "theme": { "…": "…" }
}
```

- `tags` (raíz) es un objeto indexado por código con `label`, `icon` (`null` en `sin_tacc`) y `color`; incluye **solo los códigos usados** en el catálogo (objeto vacío si no hay etiquetas).
- `icon` y `color` son tokens (nunca rutas ni hex). La resolución token → glifo y token → par `{soft, text}` es del cliente (sección 6.4).

ETag y caché: sin cambios de mecanismo. El `ETag` sigue siendo el SHA-1 del JSON completo (`public-catalog.controller.ts:26`), por lo que cualquier cambio en `tags` o en el mapa lo invalida automáticamente; `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug` y el 304 se mantienen. No se agrega encabezado ni lógica nueva.

### 4.3 `GET /tags` (backoffice)

Necesario: el editor debe mostrar la lista completa de etiquetas disponibles (activas para ofrecer e inactivas para mostrar las ya asignadas). No se puede derivar de la respuesta de producto (un producto no trae las etiquetas que no tiene). Se expone:

- Ruta: `GET /tags`. Auth: JWT. Permiso: `products:read` (reutilizado; no se crea permiso nuevo — el editor ya exige `products:read`/`products:create`/`products:update`, y la lista de etiquetas no es sensible). Pertenece al módulo `products` (sección 3.1), en un controlador propio `backend/src/products/api/tags.controller.ts` (`@Controller('tags')`), porque `ProductsController` está montado en `products` (`products.controller.ts:21`).
- Respuesta **200**: arreglo ordenado por `sort_order`:

```json
[
  { "code": "sin_tacc", "label": "Sin TACC", "icon": null, "color": "accent", "sort_order": 1, "is_active": true },
  { "code": "vegano", "label": "Vegano", "icon": "leaf", "color": "success", "sort_order": 2, "is_active": true }
]
```

- Incluye etiquetas inactivas (con `is_active: false`) para que el editor muestre las ya asignadas a un producto.
- Errores: solo los comunes (401, 403 si no es miembro o no tiene permiso). No es `@Public()`.

## 5. Consulta del catálogo público (sin N+1 y sin degradar índices)

La consulta caliente actual (`findCatalog`, con `JOIN categories` y el índice `ix_products_store_available`) **no se modifica**. Las etiquetas se cargan en dos consultas adicionales:

1. `listTags()` — las 6 filas de `tags` (o la cantidad que haya), para el mapa de metadatos y el orden.
2. `findTagsByProductIds(tenantId, productIds)` — un solo `SELECT ... WHERE tenant_id = $1 AND product_id = ANY($2::uuid[])` sobre la PK de `product_tags`.

El caso de uso agrupa los códigos por `product_id` (con `ORDER BY sort_order` del mapa) y arma el mapa de metadatos con los códigos usados. Total: 3 consultas (catálogo, etiquetas globales, vínculos) sin importar el tamaño del catálogo; no hay una consulta por producto. La consulta de vínculos no toca `ix_products_store_available` ni agrega joins al plan del catálogo. Con el tope de 200 productos por local, `product_ids` es como máximo 200 UUIDs en una cláusula `ANY`.

Alternativa considerada y descartada: `LEFT JOIN LATERAL` con `array_agg` en la misma consulta del catálogo. Evita una ida y vuelta pero encarece y vuelve frágil el SQL caliente; las dos consultas extra mantienen el SQL de catálogo intacto y son trivialmente sin N+1.

## 6. Mobile (Expo SDK 57)

No se proponen bibliotecas nuevas: iconos de `@expo/vector-icons` (Ionicons), imagen con `expo-image`, todo ya en `package.json` (verificado: `expo` `~57.0.31`, `@expo/vector-icons` `^15.0.2`, `expo-image` `~57.0.5`).

### 6.1 Tipos

- `mobile/src/lib/api.ts`: `PublicProduct` reemplaza `gluten_free: boolean` por `tags: string[]`; `PublicCatalog` gana `tags: Record<string, TagMeta>` (mapa de metadatos) y el tipo `TagMeta = { label: string; icon: string | null; color: 'accent' | 'success' | 'danger' }`.
- `mobile/src/lib/admin-api.ts`: `Product` y `ProductInput` reemplazan `gluten_free` por `tags: string[]`; se agregan `Tag = TagMeta & { code: string; sort_order: number; is_active: boolean }` y `listTags(): Promise<Tag[]>` (llama a `GET /tags`).
- `getPublicCatalog` ya normaliza el `theme`; se agrega la resolución del mapa `tags` (lo atraviesa sin transformar colores: los tokens viajan igual).

### 6.2 Renderizado en tarjeta y hoja de detalle

Nuevo módulo `mobile/src/lib/product-tags.ts` (presentación pura, testeable):

- `TAG_ICONS: Record<string, ComponentProps<typeof Ionicons>['name']>` — mapea token → glifo Ionicons: `leaf` → `leaf-outline`, `nutrition` → `nutrition-outline`, `flame` → `flame-outline`, `sparkles` → `sparkles-outline`, `trending_up` → `trending-up-outline`. `sin_tacc` no tiene glifo (PNG).
- `TAG_COLORS: Record<'accent'|'success'|'danger', { soft: keyof CatalogColors; text: keyof CatalogColors }>` — mapea la familia a tokens del tema resueltos: `accent` → `{ accentSoft, cta }` (`cta` es el token de `CatalogColors` que resuelve a `palette.accentText`; `accentText` no existe en `CatalogColors`), `success` → `{ successSoft, successText }`, `danger` → `{ dangerSoft, dangerText }`. Son los pares ya verificados con contraste AA en `theme-contrast.test.ts`.
- `resolveProductTags(codes, metaMap)` → arreglo de etiquetas resueltas ordenado por `sort_order`.
- `cardTagLimit = 2` (ver sección 11, decisión pendiente).

Regla de cantidad: **la tarjeta muestra como máximo 2 etiquetas** (por `sort_order`); la hoja de detalle muestra **todas** (hasta 5). `sin_tacc` se pinta siempre con su PNG oficial y cuenta como una de las 2 en la tarjeta.

Forma de pintado (tarjeta, 4 variantes):

- `sin_tacc`: conserva la insignia PNG actual (`product-card.tsx:40-48`), con `accessibilityLabel="Sin TACC"`, en su posición actual (junto al precio en `row`/`large`/`compact`; superpuesta 32×32 en `grid`).
- Resto de etiquetas: chips compactos (pastilla con fondo `{soft}` y texto `{text}`, glifo Ionicons de 14 dp como prefijo + etiqueta en español), en una fila fija de una sola línea (24 dp) junto al precio (en `grid`, debajo), con `gap` pequeño, sin envolver y con elipsis en el texto. El número de chips está acotado por `cardTagLimit`, así que a 360 px no desbordan en ninguna variante (en `compact`, chips sin descripción no pisan el precio, que ya reserva `paddingRight` para el botón).
- Accesibilidad: los chips están dentro del `Pressable` de la tarjeta, que agrupa a sus hijos para el lector de pantalla; por eso el nombre accesible de la tarjeta incluye las etiquetas visibles (`cardAccessibilityLabel`: "Ver Milanesa, Sin TACC, Vegetariano"). En la hoja de detalle cada etiqueta se anuncia por separado. El texto del chip limita el escalado de fuente a 1,2 y la fila fija reserva ese alto (24 dp).
- Alto uniforme: `catalogHasCardChips(categories, metaMap)` indica si algún producto del catálogo completo tiene un chip (sin contar `sin_tacc`); `catalog-view.tsx` lo calcula una vez y lo pasa como `reserveTagRow` a cada tarjeta, que entonces reserva la fila aunque el producto no tenga chips.
- Tokens: todo el color sale de `useCatalogTokens()` (paleta y `THEME_STATUS`), nunca de valores fijos.

Hoja de detalle (`product-detail-sheet.tsx`): reemplaza la única imagen `sin_tacc` por una fila de chips que muestra todas las etiquetas (hasta 5), con `sin_tacc` como PNG (29×32 actual) seguido de los chips; `flexWrap` para que quepan a 360 px. Accesibilidad igual que en la tarjeta.

Cambios de componentes:

- `product-card.tsx`: prop `glutenFree?: boolean` → `tags?: ResolvedTag[]`; se elimina el `require` del PNG de su lógica de chip (queda dentro del render de etiquetas).
- `product-detail-sheet.tsx`: `DetailProduct.glutenFree` → `tags?: ResolvedTag[]`.
- `catalog-view.tsx`: `cardProps` y `detail` resuelven códigos → metadatos con `resolveProductTags` (usa `catalog.tags`).

### 6.3 Editor de producto

`product-editor.tsx`:

- Se elimina el interruptor único "Sin TACC" (`SwitchRow`/`Toggle`, líneas 237-245).
- Se agrega una sección "Etiquetas" con un selector de chips de múltiple selección. Carga `listTags()` junto con categorías/producto.
- Se ofrecen solo etiquetas `is_active`; si el producto ya tiene una etiqueta inactiva, se muestra como asignada y se puede quitar, pero una vez quitada no se puede volver a agregar.
- El envío incluye `tags: string[]` en el mismo `createProduct`/`updateProduct` (una sola petición; la imagen sigue yendo aparte). Se valida en el cliente solo el tope (≤ 5) con un aviso; la validación definitiva es del servidor.
- `validateProduct`/`product-rules.ts`: no requiere cambios de fondo (las etiquetas no tienen reglas de texto); se agrega `productErrorMessage` para los nuevos códigos (`TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED`, `TOO_MANY_TAGS`) con mensajes legibles.

### 6.4 Dónde viven el allowlist de iconos y el mapeo de tokens

- **Etiqueta y color** llegan como datos del servidor (mapa del catálogo público y `GET /tags`); no se duplican.
- **Token de icono → glifo** es presentación estática y vive en el cliente (`product-tags.ts`). El allowlist de tokens se duplica a propósito en el backend (CHECK `ck_tags_icon`) y en el cliente (mapa `TAG_ICONS`), igual que el catálogo cerrado del tema (`catalog-theme/domain/theme.ts` y `mobile/src/lib/theme.ts`): el cliente no depende del servidor para pintar un glifo. Se mantienen sincronizados con tests espejo (sección 8.3) y un comentario cruzado en ambos archivos. El token de **color** también se duplica como enumerado (`accent|success|danger`) en ambos lados, pero los valores hexadecimales viven solo en el tema del cliente.

## 7. Manejo de errores y casos borde

- `tags` ausente en `POST`: conjunto vacío (producto sin etiquetas). En `PATCH`: sin cambios.
- `tags: null` en `PATCH`: 400 de validación (columna NOT NULL del vínculo).
- `tags` con código desconocido → 400 `TAG_NOT_FOUND`; inactivo en asignación → 400 `TAG_INACTIVE`; repetido → 400 `TAG_DUPLICATED`; más de 5 → 400 `TOO_MANY_TAGS`.
- Etiqueta inactiva ya asignada: se devuelve en `tags` y se sigue pintando; solo deja de ofrecerse en el editor.
- Borrar producto: los vínculos se eliminan por `ON DELETE CASCADE`; no hay etiqueta huérfana.
- Migración: un producto con `gluten_free = true` queda con `sin_tacc`; el resto, sin etiquetas. La columna `gluten_free` deja de existir y no aparece en ningún contrato.
- Catálogo sin etiquetas usadas: raíz `tags: {}`; productos con `tags: []`.
- Un empleado (sin `products:update`) puede llamar `GET /tags` (tiene `products:read`) y ver la lista; no puede asignarlas.
- Carrera en el reemplazo de etiquetas: la transacción y la PK compuesta impiden duplicados; el último escritor gana el conjunto completo.

## 8. Estrategia de pruebas

### 8.1 Backend (unit y casos de uso)

- `backend/test/products/products.use-cases.spec.ts`: reemplaza los casos de `gluten_free` por casos de `tags` en create/update: default `[]`, reemplazo atómico (se pasa `tag_codes` al repositorio), y los 4 errores (`TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED`, `TOO_MANY_TAGS`).
- `backend/test/products/get-public-catalog.use-case.spec.ts`: forma pública con `tags: string[]` por producto y el mapa `tags` en la raíz solo con códigos usados (objeto vacío sin etiquetas); orden por `sort_order`.
- `backend/test/products/update-dto-null.spec.ts`: `tags: null` rechazado en PATCH; `tags` opcional y array de strings en POST/PATCH; `gluten_free` ya no existe en los DTO.
- Nuevo `backend/test/products/product-tag.spec.ts` (unit de `validateTagCodes`): normalización (recorte/vacío), deduplicación, límite 5, código desconocido e inactivo.
- `backend/test/products/public-catalog-cache.spec.ts`: caso nuevo "cambia el ETag cuando cambian las etiquetas" (se agrega un código al mapa y cambia el hash); los casos existentes se ajustan al nuevo cuerpo.

### 8.2 Backend (integración)

- `supertest` e2e (batería de autorización, RNF-012): `POST`/`PATCH /products` con `tags`; `GET /tags` con `products:read` (dueño y root 200, empleado 200, sin token 401); producto de otro tenant → 404. La ejecución real del reemplazo en transacción y de `unnest` queda cubierta por estas pruebas (el repositorio usa SQL crudo, no hay unit del SQL).

### 8.3 Mobile (lib tests)

- Nuevo `mobile/src/lib/product-tags.test.ts`: mapeo icono→glifo, mapeo color→tokens, `resolveProductTags` (orden, metadatos faltantes → se ignora el código), y el tope de tarjeta (`cardTagLimit`).
- `mobile/src/lib/product-rules.test.ts`: ajustar el fixture (quitar `gluten_free`) y el mensaje de error de etiquetas.
- `mobile/src/lib/catalog-rules.test.ts`: ajustar el fixture de producto.
- Espejo de sincronización: un test en `product-tags.test.ts` recorre `TAG_ICONS` y `TAG_COLORS` (igual que `theme.test.ts` recorre paletas) para detectar tokens no definidos; del lado backend, `product-tag.spec.ts` recorre las mismas listas. El comentario cruzado remite a ambos archivos.

### 8.4 Script SQL (verificación manual)

- Correr `npm run db:apply` con `014` sobre una base limpia y sobre una base con datos; la segunda corrida no cambia nada.
- Verificar que un producto con `gluten_free = true` migró a `sin_tacc` y que la columna `gluten_free` ya no existe.
- Verificar que `001` a `013` no cambian (checksum intacto).

### 8.5 `docs/testing.md`

Actualizar los casos que mencionan `gluten_free`/SKU idempotencia (líneas 1075, 1086, 1109, 1115) y agregar casos para: `GET /tags`, asignación/reemplazo de etiquetas, los 4 errores, el mapa del catálogo público y la migración idempotente de `014`. La RTM debe cubrir el mínimo de feliz/negativa/estrés para la nueva regla de etiquetas.

## 9. Archivos que se modifican o crean

### Backend

- `database/scripts/014_product_tags.sql` — nuevo (tablas, semilla, migración, drop de columna).
- `backend/src/products/domain/product-tag.ts` — nuevo (Tag, allowlists, `validateTagCodes`, `MAX_TAGS_PER_PRODUCT`).
- `backend/src/products/domain/product.entity.ts` — `tags`, quitar `gluten_free`.
- `backend/src/products/domain/product.repository.ts` — `tag_codes` en create/update, `listTags`, `findTagsByProductIds`, quitar `gluten_free` de `CatalogLine`.
- `backend/src/products/domain/product.errors.ts` — errores de etiquetas.
- `backend/src/products/application/create-product.use-case.ts` — validar y pasar `tags`.
- `backend/src/products/application/update-product.use-case.ts` — idem.
- `backend/src/products/application/get-public-catalog.use-case.ts` — cargar etiquetas y armar el mapa.
- `backend/src/products/application/list-tags.use-case.ts` — nuevo.
- `backend/src/products/api/tags.controller.ts` — nuevo, `GET /tags`.
- `backend/src/products/api/dto/product.dto.ts` — `tags` en `CreateProductDto` y `UpdateProductDto`, quitar `gluten_free`.
- `backend/src/products/infraestructure/postgre-product.repository.ts` — implementar los métodos y el reemplazo en transacción.
- `backend/src/products/infraestructure/product.orm-entity.ts` — quitar `gluten_free`.
- `backend/src/products/products.module.ts` — registrar `TagsController` y `ListTagsUseCase`.

### Backend tests

- `backend/test/products/product-tag.spec.ts` — nuevo.
- `backend/test/products/products.use-cases.spec.ts` — actualizar.
- `backend/test/products/get-public-catalog.use-case.spec.ts` — actualizar.
- `backend/test/products/public-catalog-cache.spec.ts` — actualizar.
- `backend/test/products/update-dto-null.spec.ts` — actualizar.
- Batería e2e de autorización (RNF-012) — ampliar.

### Mobile

- `mobile/src/lib/api.ts` — tipos públicos (`tags`, `TagMeta`, mapa raíz).
- `mobile/src/lib/admin-api.ts` — `Product`/`ProductInput` con `tags`, `Tag`, `listTags`.
- `mobile/src/lib/product-tags.ts` — nuevo (mapas de icono/color, resolución, tope).
- `mobile/src/lib/product-rules.ts` — mensajes de error de etiquetas (opcional).
- `mobile/src/components/catalog/catalog-view.tsx` — resolver códigos → metadatos para tarjeta y hoja.
- `mobile/src/components/ui/mostrador/product-card.tsx` — `tags` en lugar de `glutenFree`, chips.
- `mobile/src/components/ui/mostrador/product-detail-sheet.tsx` — `tags`, fila de chips.
- `mobile/src/components/product-editor.tsx` — selector de etiquetas, quitar interruptor "Sin TACC".

### Mobile tests

- `mobile/src/lib/product-tags.test.ts` — nuevo.
- `mobile/src/lib/product-rules.test.ts` — actualizar fixture.
- `mobile/src/lib/catalog-rules.test.ts` — actualizar fixture.

### Documentación

- `docs/modelo-datos.md` — secciones 6.12 `tags` y 6.13 `product_tags`, diagrama ER, corregir tabla 6.2 (agregar `sku`; `gluten_free` no se agrega porque F1 lo elimina), lista de índices, mención en sección 8 del estado de scripts.
- `docs/api.md` — esquema `Product` (quitar `gluten_free`, agregar `tags`), `POST`/`PATCH /products` (campo y errores), catálogo público (mapa `tags`), `GET /tags`, corregir `POST /categories` (quitar `sku` y `gluten_free`), lista de códigos de error.
- `docs/testing.md` — casos de etiquetas y actualización de los que citan `gluten_free`.

## 10. Actualizaciones de documentación

Resumen del estado final que debe quedar documentado:

- `docs/modelo-datos.md`: `products` ya no tiene `gluten_free`; gana `sku` (ya documentado por la corrección) y se relaciona con `tags` vía `product_tags`. `tags` se documenta como referencia global sin `tenant_id`, excepción explícita. Se agregan las tablas al diagrama ER y a la lista de índices (`ix_product_tags_tag`).
- `docs/api.md`: el campo `gluten_free` desaparece de `Product`, del catálogo público y de la tabla de `POST /categories` (donde estaba por error, junto con `sku`). Se documenta `tags` (arreglo por producto + mapa raíz) y `GET /tags` con permiso `products:read`. Se listan los 4 códigos de error nuevos.
- `docs/testing.md`: casos de etiquetas y la verificación de idempotencia de `014` (se deja de citar `003` como el script de SKU a re-correr; se mantiene la nota histórica si corresponde).

## 11. Riesgos, alternativas y decisiones nuevas

### Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| El `ETag` del catálogo público cambia para todos aunque nadie use etiquetas (el mapa `tags: {}` ya altera el hash). | Invalidación de caché una vez, sin efecto funcional. | Aceptado: el hash es del cuerpo completo; es una sola invalidación al desplegar F1. |
| Sobrecarga visual en la tarjeta a 360 px si se muestran más de 2 etiquetas. | Catálogo ilegible. | Tope de 2 en tarjeta, todas en la hoja de detalle; chips con `flexWrap` y tokens AA. |
| Divergencia backend/cliente en el allowlist de iconos o colores. | Icono o color sin resolver. | Allowlist duplicado a propósito con tests espejo y comentario cruzado (patrón del tema). |
| La migración de `gluten_free` rompe una base con la columna ya borrada o parcialmente migrada. | Script no idempotente. | Bloque `DO $$` condicionado por `information_schema` y `DROP COLUMN IF EXISTS`; se verifica corriendo dos veces. |
| Producto de otro tenant con etiquetas en el catálogo o en la edición. | Fuga entre tenants. | `tenant_id` en `product_tags` y batería RNF-012 ampliada. |

### Alternativas consideradas

- **Clave sustituta `tag_id UUID`** (como `permissions`): consistente con el patrón existente, pero obliga a un join para resolver el código y agrega indirección. Se elige clave natural `code` por simplicidad y porque el código es el contrato público. Si en el futuro se necesita renombrar un código, se migra (no se renombra en su lugar).
- **Módulo `tags` separado**: más ceremonia sin ganancia en F1 (sección 3.1). Se extrae si el CRUD por tenant llega a existir.
- **`LEFT JOIN LATERAL` en el catálogo**: una sola ida y vuelta, pero encarece el SQL caliente (sección 5).
- **Duplicar metadatos (etiquetas) en el cliente**: innecesario; el servidor es la fuente de la etiqueta y el color. Solo se duplica el mapeo de presentación (icono/color).
- **CRUD de etiquetas y permiso nuevo en F1**: descartado por decisión D5 (opción C).

### Decisiones nuevas (APROBADAS con el diseño)

Estas son elecciones de diseño que el análisis dejó abiertas ("definir la cantidad en el diseño") o que introducen un valor concreto. Se presentan con alternativa y recomendación para confirmarlas antes de desarrollar; el resto del documento las asume como recomendadas.

| ID | Decisión | Alternativas | Recomendación |
| --- | --- | --- | --- |
| F1-D-1 | Cantidad de etiquetas en la tarjeta | 1, 2 o 3 | **2** (por `sort_order`); equilibra información y legibilidad a 360 px; todas en la hoja de detalle. |
| F1-D-2 | Familias de color semánticas para el token `color` | `{accent, success, danger}` o agregar más familias (p. ej. una cuarta "info") | **`{accent, success, danger}`**; son los pares `{soft, text}` ya verificados AA en el tema y cubren dietario/atributo/destacado. |
| F1-D-3 | Clave de `tags`: natural `code` vs sustituta `tag_id` | `code` PK (elegida) o `tag_id UUID` + `code` UNIQUE | **`code` PK**; más simple y alinea la clave con el contrato público. |
| F1-D-4 | Forma de las etiquetas no-Sin TACC en la tarjeta | Chips con etiqueta + icono (elegida) o solo icono | **Chips con etiqueta + icono**; el icono solo es ambiguo para "vegano"/"vegetariano"; el PNG de `sin_tacc` se mantiene. |

### Desviaciones de implementación aceptadas en la revisión

| Desviación | Motivo |
| --- | --- |
| `accent` usa el token `cta` en lugar de `accentText` | `accentText` no existe en `CatalogColors`; `cta` resuelve al mismo color, verificado AA. |
| En `row` y `compact` los chips van en una fila propia justo encima del precio; en `grid`, debajo del precio. Los chips viven en una fila fija de una sola línea, sin envolver, con elipsis. Si algún producto del catálogo tiene chips, todas las tarjetas reservan esa fila para tener la misma altura; en `grid` la tarjeta llena la celda. | A 360 px el precio, el PNG y dos chips no entran en una línea sin recortarse; la fila fija evita que la altura de la tarjeta dependa de sus etiquetas. |
| `getPublicCatalog` usa `[]` y `{}` si el servidor no envía `tags` | Defensa ante respuestas sin el campo. |
| `findAll` y `findOne` hacen dos consultas extra (vínculos y `listTags`) | Ordenar las etiquetas por `tags.sort_order`. El catálogo público sigue en 3 consultas. |
| Un `PATCH` que solo cambia etiquetas actualiza `products.updated_at` | `updated_at` sigue significando "última modificación del producto". |
| `POST` con `tags: null` equivale a ausente (`[]`); `PATCH` con `null` responde 400 | Comportamiento de `@IsOptional` en el alta; en la edición `null` es ambiguo. |
| La tarjeta incluye las etiquetas en su `accessibilityLabel` | Los chips están dentro del `Pressable` de la tarjeta, que agrupa a sus hijos para el lector de pantalla. |

## 12. Criterios de aceptación finales

1. El script `014` es idempotente: crea `tags` y `product_tags`, siembra las 6 etiquetas, migra `gluten_free = true` a `sin_tacc` y elimina la columna `gluten_free`; correrlo dos veces (base limpia y con datos) no cambia nada y no se modifica ningún script 001–013.
2. Toda lectura/escritura de `product_tags` filtra por `tenant_id`; un producto de otro tenant responde 404 en `POST`/`PATCH /products` y sus etiquetas nunca aparecen en el catálogo de otro tenant.
3. `POST` y `PATCH /products` aceptan y devuelven `tags`; `gluten_free` desaparece de la respuesta y de los DTO. Código desconocido, inactivo en asignación, repetido o más de 5 responden 400 con `TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED` o `TOO_MANY_TAGS` respectivamente.
4. `PATCH /products` con `tags` reemplaza el conjunto completo en la misma transacción del producto (sin productos con etiquetas a medias ante un fallo).
5. `GET /tags` (permiso `products:read`) devuelve la lista completa ordenada, incluidas las inactivas.
6. El catálogo público incluye `tags` por producto (códigos ordenados) y el mapa `tags` en la raíz solo con los códigos usados; `gluten_free` sale del contrato. El `ETag` cambia cuando cambian las etiquetas; `Cache-Control: public, max-age=5`, `Vary` y el 304 se mantienen.
7. La tarjeta muestra como máximo 2 etiquetas (con el PNG de `sin_tacc` contando como una) y la hoja de detalle muestra todas (hasta 5), sin romper el diseño a 360 px en las cuatro variantes, con etiquetas accesibles (`accessibilityLabel`) y colores de tokens del tema.
8. El editor de producto reemplaza el interruptor "Sin TACC" por un selector de etiquetas (solo activas, mostrando las inactivas ya asignadas) y guarda las etiquetas en el mismo envío.
9. Tests de backend y mobile actualizados y en verde, incluido el caso de cambio de `ETag` por etiquetas, la batería RNF-012 y los tests espejo del allowlist.
10. `docs/api.md` (producto, catálogo, `GET /tags`, errores, corrección de `POST /categories`), `docs/modelo-datos.md` (tablas 6.12/6.13, ER, corrección de 6.2) y `docs/testing.md` quedan actualizados al estado final.
