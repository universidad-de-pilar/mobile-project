# Catálogo avanzado, F6: análisis de combos y sus hijos

Estado: análisis aprobado; decisiones F6-D-1 a F6-D-11 APPROVED; F6-D-3 aprobada con modificación. F6 implementada y revisada en las cuatro entregas (E1 script `020` y backend; E2 backoffice mobile; E3 autopedido mobile; E4 documentación), sin commitear, pendiente de validación del usuario. Plan general en `docs/pendientes/catalogo-avanzado.md`; F6 depende de F5 (variantes y modificadores, implementada y commiteada: backend `e795e20`, mobile `8d9cd23`, docs `7294c85`) y reutiliza D1 (combos e hijos son productos, `catalogo-avanzado.md:86`) y D8 (líneas jerárquicas en `order_items`, `catalogo-avanzado.md:94`), ambas aprobadas. Reutiliza la forma de análisis de F2 a F5 (`catalogo-avanzado-f5-analisis.md`). Tamaño preliminar del plan: XL (`catalogo-avanzado.md:59`).

Nota sobre la aplicación de scripts: los scripts SQL se aplican **a mano** (no con `db:apply`), con backup previo y `psql -v ON_ERROR_STOP=1 --single-transaction` (`docs/modelo-datos.md:1076-1098`). El último documentado es `019_option_groups.sql` (`docs/modelo-datos.md:1093-1098`); el próximo libre es `020`. El runner compara checksum SHA-256 y prohíbe editar scripts aplicados (`backend/scripts/db/plan-scripts.ts`, citado en F4/F5), así que `020` no toca ningún script anterior.

Nota sobre el contrato de handoff: no existe `AGENTS.md` en la raíz del repo (solo `mobile/AGENTS.md`, que es de pautas Expo; verificado con búsqueda de archivos). El reporte YAML final usa los campos pedidos por la consigna de la tarea (sección 6 referida por el orquestador), igual que hizo el análisis de F5 (`catalogo-avanzado-f5-analisis.md:7`).

Hallazgo de estado (no se corrige en este análisis): la línea de estado del plan dice que F5 está "sin commitear, pendiente de validación del usuario" (`catalogo-avanzado.md:3` y `:180`), pero F5 está commiteada en `develop` (`git log`: `e795e20`, `8d9cd23`, `7294c85`). Los encabezados de `catalogo-avanzado-f5-analisis.md:3` y `catalogo-avanzado-f5-diseno.md:3` repiten el estado desactualizado. `catalogo-avanzado.md` tiene además cambios sin commitear del usuario (+66 líneas: la sección "Temas a evaluar en el análisis de F6" y el registro de F7 con D11–D18); este análisis no modifica ese archivo ni ningún otro existente. Durante la lectura se observaron ediciones concurrentes de otra sesión sobre docs y tests de F5 (`docs/api.md`, `docs/testing.md`, análisis/diseño de F5 y specs de backend); las citas de línea de este documento corresponden al árbol de trabajo al momento de la lectura y los hechos citados no cambian con esas ediciones.

## 1. Situación actual (HECHOS verificados antes de F6)

### Catálogo y productos

- `Product` es entidad de tenant: `product_id`, `category_id` (obligatorio), `name`, `description`, `price` (base), `image_path`, `sku`, `tags`, `slots`, `prices`, `option_groups`, `sold_out?` (`backend/src/products/domain/product.entity.ts:5-25`). No existe ningún campo de tipo de producto ni estructura de combo: `products` no tiene `product_type` ni tablas de componentes (`database/scripts/001_schema.sql:110-123`, `017_menus.sql:125-130`, `019_option_groups.sql`).
- `products.price NUMERIC(12,2) NOT NULL CHECK (price > 0)` (`001_schema.sql:117`) y `category_id UUID NOT NULL` con FK `ON DELETE RESTRICT` (`001_schema.sql:114`). Un combo, como producto, necesita precio base mayor que 0 y categoría; un hijo conserva su propio precio y categoría, que no se cobran dentro del combo (ver sección 5).
- F3: el precio vigente sale de `effectivePriceAmount` (base + condicionados sin superposición, D4); `placeOrder` lo calcula por línea (`backend/src/orders/application/place-order.ts:3,204-210`). Los grupos de opciones de F5 suman `price_delta >= 0` como líneas hijas (`place-order.ts:224-239`).
- F2: franjas de producto y categoría con forma `{days,start,end}`, `[start,end)`, zona IANA del local; `placeOrder` las evalúa con `isAvailableAtLocalParts` y la hora local calculada una sola vez (`place-order.ts:2,106-108,182-192`).
- F4/F4.1: el catálogo público lee `findCatalog` con `JOIN menu_stores/menu_items/products/categories`, `LEFT JOIN menu_categories` y `LEFT JOIN product_store_sold_out` **excluyendo agotados** (`backend/src/products/infraestructure/postgre-product.repository.ts:95-108`, filtro en `:104`). Tope de 200 productos por menú (`backend/src/menus/domain/menu.ts:2`, `replace-menu-items.use-case.ts:49`). Los hijos de combo que no se venden sueltos simplemente no se incluyen en el menú (D1, `catalogo-avanzado.md:86`): hoy no hay forma de referenciarlos desde otro producto.
- Agotado por local: `product_store_sold_out`, ausencia de fila = disponible (`database/scripts/017_menus.sql:57-64`; `docs/modelo-datos.md:960-977`). `placeOrder` descuenta el producto agotado con `reason: 'unavailable'` y el que no está en el menú con `reason: 'not_found'` (`place-order.ts:62-72`; `backend/src/orders/infraestructure/postgre-order.repository.ts:15-26`). **`findProducts` solo devuelve productos del menú del local** (JOIN `menu_items`): un hijo fuera del menú no se devuelve y hoy no existe lectura de productos por id sin menú en el núcleo del pedido.
- Grupos de opciones F5: `option_groups` (kind `variant`/`modifier`, reglas mín/máx), `options` (texto + `price_delta >= 0`, sin `product_id`), `product_option_groups` (asignación con orden) (`database/scripts/019_option_groups.sql:8-92`). Las opciones son hojas de texto: en las líneas `option` el `product_id` es siempre NULL (`docs/modelo-datos.md:638`). Topes: 10 grupos por producto, 20 opciones por grupo, `max_quantity` 1 a 10 (`backend/src/option-groups/domain/option-group.entity.ts:9-11`).
- Catálogo público: `PublicProduct` = `product_id, name, description, price, image_url, tags, slots, prices, option_groups` (`backend/src/products/application/get-public-catalog.use-case.ts:24-30`); etiquetas, franjas, precios y grupos se cargan en lecturas por lote separadas, sin N+1 (`:63-69,108-211`). Solo opciones activas, orden canónico determinista, payload sin campos de tiempo (`:181-211`).
- ETag del catálogo: SHA-1 del cuerpo JSON, `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug`, 304 con `If-None-Match` (`backend/src/products/api/public-catalog.controller.ts:10,26-34`). Contrato en `docs/api.md:1401-1455`.
- Escritura de producto: DTO con regex de precio `^[0-9]{1,7}(\.[0-9]{1,2})?$` y `IsDefinedIfSent` para que `null` en `PATCH` dé 400 (`backend/src/products/api/dto/product.dto.ts:12-14,123-128`); los casos de uso validan precios, franjas, etiquetas y grupos antes de la transacción (`create-product.use-case.ts:24-52`); la edición bloquea la fila del producto con `SELECT ... FOR UPDATE` y reemplaza conjuntos de forma atómica (`postgre-product.repository.ts:252-291`, `replaceProductOptionGroups` en `:339-350`). `DELETE /products/:id` borra en cascada menú, agotados, etiquetas, franjas, precios y asignaciones de grupos (`docs/api.md:687-688`; `postgre-product.repository.ts:399-406`).
- Permisos: el empleado tiene `products:read`, `orders:create`, `products:availability`, etc.; los módulos nuevos siembran sus permisos en su propio script y el controlador los exige con `@RequirePermissions` (patrón `backend/src/option-groups/api/option-groups.controller.ts:33-65`). El empleado lee los grupos de opciones vía `products:read` (el campo viaja en el listado y el detalle de productos, `docs/api.md:647`).

### Pedidos y `order_items` (D8 implementado en F5)

- `order_items` es jerárquico: PK compuesta `(order_id, line_number SMALLINT >= 1)`, `line_type VARCHAR(15) NOT NULL DEFAULT 'product'` con CHECK `IN ('product','option','combo_child')` (`019_option_groups.sql:95,101-102`), `parent_line_number SMALLINT` con FK compuesta self-referencial `ON DELETE CASCADE` y CHECK `parent_line_number IS NULL OR parent_line_number < line_number` (`019:96,104-105,121-123`), `group_id`/`option_id` con FK `ON DELETE SET NULL` y `group_name` con CHECK `line_type <> 'option' OR group_name IS NOT NULL` (`019:97-99,107-108,125-131`).
- `unit_price >= 0` (`ck_order_items_unit_price`, `019:112-114`) y `quantity >= 1` (`ck_order_items_quantity`, `019:116-118`); `line_total GENERATED ALWAYS AS (unit_price * quantity) STORED` (`001_schema.sql:217`). `product_id UUID NULL` con FK `ON DELETE SET NULL` (`001:213`); `product_name` es el snapshot genérico de nombre (`docs/modelo-datos.md:639`).
- `placeOrder` (núcleo compartido del alta pública y del backoffice) corre en una transacción: valida menú/agotado (`place-order.ts:58-72`), carga por lote franjas, precios, grupos y opciones (`:77-84`), valida la estructura de la selección con 400 `INVALID_OPTIONS` (`:110-170`), evalúa carreras 409 (`option_unavailable`, `out_of_schedule`) (`:172-195`), calcula padre = vigente F3 e hijas = delta × (cantidad opción × cantidad padre) con numeración depth-first (`:197-240`), total = suma de todas las líneas en centavos (`:241`) e inserta por lote `unnest` ordenado por `line_number` (`:257-269`; `postgre-order.repository.ts:126-149`).
- Body de creación: `items` de 1 a 50 líneas, `quantity` entera de 1 a 50, `options: [{option_id, quantity?}]` por línea; el mismo producto puede repetirse con opciones distintas; duplicado exacto (clave canónica) → 400 (`backend/src/orders/api/dto/create-order.dto.ts:9-46`; `place-order.ts:48-50,117-124`). **No existe campo para hijos de combo** (`OrderItemDto` solo tiene `product_id`, `quantity`, `options`).
- Tope total de líneas: `MAX_ORDER_LINES = 500` (`backend/src/orders/domain/order-limits.ts:2`); el conteo actual suma `1 + options.length` por línea del body (`place-order.ts:112`), sin hijos de combo.
- Errores: 400 `INVALID_OPTIONS` con `details[].reason` (`option_not_found`, `option_not_assigned`, `group_missing`, `selection_min`, `selection_max`, `quantity_range`, `option_duplicated`, `line_duplicated`, `lines_limit`) y 409 `PRODUCTS_UNAVAILABLE` con `reason: 'not_found' | 'unavailable' | 'out_of_schedule' | 'option_unavailable'`, fases excluyentes (`backend/src/orders/domain/order.errors.ts:4,15-32`; `docs/api.md:1541-1566`).
- `items_count` cuenta solo `line_type = 'product'` (`postgre-order.repository.ts:154`); el detalle lee las líneas jerárquicas ordenadas por `line_number` (`:225-229`; `backend/src/orders/domain/order.repository.ts:132-147`). `NewOrderItem` ya tipa `line_type: 'product' | 'option' | 'combo_child'` (`order.repository.ts:66-78`).
- `orders` no registra modalidad de entrega: columnas de `001_schema.sql:190-207` más las de pago de `011`/`013` (`docs/modelo-datos.md:591-613`); búsqueda de `modalidad|delivery|takeaway|dine_in|order_type|channel` en `database/scripts` sin resultados. `total NUMERIC(12,2) CHECK (total > 0)` (`001:200`).

### Consumidores del snapshot

- WhatsApp: `formatLine` trata `option` con indentación y prefijo `+`/`·` según recargo; **cualquier otro tipo (incluido `combo_child`) cae en el formato plano** `{quantity} x {product_name} — {line_total}` (`backend/src/orders/domain/whatsapp-message.ts:50-58`). `WhatsappLine` ya tipa `combo_child` (`:16`). División golosa en partes de 1500 caracteres (`:26-48`).
- Mercado Pago: el checkout envía **un único item** con el total de la orden (C4) (`backend/src/payments/application/create-mercadopago-checkout.use-case.ts:72-73`). No discrimina líneas.
- Métricas: `TOP_PRODUCTS_SQL` agrupa por `product_name` con filtro `oi.line_type = 'product'` (`backend/src/metrics/infraestructure/postgre-metrics.repository.ts:48-55`). El resto de las métricas usa `orders.total`. No hay atribución recursiva de recargos (limitación documentada en F5, `catalogo-avanzado-f5-diseno.md:712`).
- No hay KDS, facturación ni notificaciones que consuman `order_items`: búsqueda de `kds|factur|iva|tax_rate|alícuota|prep_time|preparation|age_restricted|external_id|external_ref` en `backend/src` sin resultados relevantes (solo `external_reference` de Mercado Pago, que es el `order_id`). Los consumidores son exactamente: repositorio de órdenes, métricas, WhatsApp y el mobile.
- Presupuesto de performance: k6 p95 < 500 ms y errores < 1% (`perf/README.md:3`); Lighthouse con peso total ≤ 2 MB y LCP ≤ 2,5 s (`perf/README.md:38`). Metas pendientes de medir (sin staging); el peor caso del payload con grupos de F5 tampoco se midió (`catalogo-avanzado-f5-diseno.md:741`).

### Mobile

- Autopedido: `CartLine` = `{productId, name, priceCents, imageUrl, quantity, options}` (`mobile/src/lib/cart-rules.ts:18-27`); identidad de línea = `productId + clave canónica de opciones` (`:40-43`); `addLine` solo fusiona configuraciones idénticas (`:56-77`); `reevaluatePrices` recalcula base vigente + deltas y conserva el precio congelado si la configuración ya no es válida (`:135-152`); `orderLineCount` cuenta `1 + options.length` por línea (`:155-156`); `toOrderItems` envía `{product_id, quantity, options?}` (`:176-182`); `parseCart` acepta carritos viejos sin `options` como `[]` (`:204-213`). `MAX_QUANTITY = 50`, `MAX_LINES = 50`, `MAX_ORDER_LINES = 500` (`:13-16`).
- Reglas de opciones: `option-rules.ts` tiene clave canónica, validación espejo del servidor, `lineUnitCents` (base + deltas) y `orderRows` para el detalle con **profundidad limitada a `0 | 1`** (`mobile/src/lib/option-rules.ts:42-47,139-182,212-224,296-329`). `OrderLine` ya tipa `combo_child` (`:299`) pero `orderRows` lo trata como hija de profundidad 1 sin distinguirlo de una opción (`:316-329`).
- Disponibilidad del carrito: `cartAvailability` cruza líneas con el catálogo (horario, configuración inválida, grupo obligatorio sin opciones) y `unavailableOrderMessage` traduce los 409 (`mobile/src/lib/cart-availability.ts:42-73,81-104`). `catalogAvailability` evalúa franjas y precio vigente por producto con el reloj del cliente (`mobile/src/lib/catalog-availability.ts:90-110`).
- Hoja de detalle del autopedido: `DetailProduct` con `optionGroups`; la hoja renderiza grupos con pre-selección de defaults, stepper por opción cuantificable y precio recalculado (`mobile/src/components/ui/mostrador/product-detail-sheet.tsx:30-47,83-107,167-249`). No hay composición de combo ni selección anidada.
- Tarjeta: el prefijo "Desde" se deriva en el cliente cuando algún grupo es `variant` (`mobile/src/components/catalog/catalog-view.tsx:116`; `product-card.tsx:135`; regla `hasVariantGroup` en `option-rules.ts:72-73`).
- Carrito y confirm: el carrito muestra `priceCents × quantity` y la etiqueta de configuración (`mobile/src/app/[tenantSlug]/[storeSlug]/cart.tsx:67-88`); confirm maneja `INVALID_OPTIONS` y `option_unavailable` (`confirm.tsx:109-120`).
- Backoffice: `Product`/`ProductInput` espejo con `option_groups` (`mobile/src/lib/admin-api.ts:45-77`); el editor de producto tiene secciones Información, Precios, Opciones, Imagen, Etiquetas y Horarios (`mobile/src/components/product-editor.tsx:382,422,504,604,625,667`); la sección Opciones asigna grupos con orden y advierte grupos compartidos (`:504-602`). El alta de órdenes reutiliza `cart-rules` con `newOrderReducer` (`mobile/src/lib/new-order-reducer.ts:16-49`); el detalle de pedido renderiza `orderRows` con un solo nivel de indentación (`mobile/src/components/order-card.tsx:102-110,183-184`).
- Montos: `parseMoney` admite 0 (recargos) y `parsePrice` exige mayor que 0 (precio base) (`mobile/src/lib/money-rules.ts:13-33`).
- Fetch único del catálogo: un cambio de configuración no llega a un cliente abierto hasta recargar (`mobile/src/context/CatalogDataContext.tsx`, deuda registrada en F2/F3/F5); el servidor protege el cobro.

### Tests y documentación

- Tests backend relevantes: `backend/test/orders/{place-order,create-order.dto,whatsapp-message,postgre-order.repository}.spec.ts`, `backend/test/products/*`, `backend/test/option-groups/*`, `backend/test/metrics/postgre-metrics.repository.spec.ts`, `backend/test/shared/{pricing,schedule,availability}.spec.ts`. Espejos mobile en `mobile/src/lib/*.test.ts` (`cart-rules`, `option-rules`, `cart-availability`, `new-order-reducer`, etc.).
- `docs/testing.md`: 374 casos definidos; último HU = HU-39 (F5), último TC = TC-374 (`docs/testing.md:150,531-547`). F6 propone HU-40 y TC-375+.
- `docs/modelo-datos.md`: 6.6 documenta `order_items` jerárquico con `combo_child` reservado (`:624-652`); 6.23–6.25 documentan las tablas de F5 (`:1002-1066`); sección 8 documenta `019` y su aplicación manual (`:1093-1098`). Deuda conocida: la FK self-referencial no tiene índice del lado que referencia (`:652`).
- `docs/api.md`: productos (`:627-688`), grupos de opciones (`:860-927`), `POST /orders` (`:1260-1286`), catálogo público (`:1401-1455`) y alta pública con errores (`:1462-1567`).

### Deuda encontrada (preexistente, relevante para F6)

1. `formatLine` de WhatsApp no distingue `combo_child`: hoy lo formatearía como línea plana de producto (`whatsapp-message.ts:51-58`). F6 debe darle formato jerárquico propio y profundidad 2 para las opciones del hijo.
2. `orderRows` del mobile limita la profundidad a `0 | 1` (`option-rules.ts:307-329`) y `order-card` tiene un solo estilo de indentación (`order-card.tsx:183-184`): con combos hay tres niveles.
3. El conteo de líneas totales suma solo padres + opciones (`place-order.ts:112`; `cart-rules.ts:155-156`): F6 debe incluir hijos (y los hijos fijos expandidos por el servidor, que no viajan en el body).
4. `findProducts` del pedido exige pertenencia al menú (`postgre-order.repository.ts:15-26`): los hijos referenciados por un combo pueden no estar en el menú (D1) y necesitan una lectura nueva por id con agotado por local.
5. `findCatalog` excluye agotados a nivel producto (`postgre-product.repository.ts:104`): no evalúa hijos de combo; un combo con un hijo agotado quedaría visible e inconsistente.
6. El payload del catálogo con grupos de F5 no se midió contra el presupuesto de 2 MB (`catalogo-avanzado-f5-diseno.md:741`); los combos suman estructura inline y la deuda continúa.
7. La FK self-referencial de `order_items` no tiene índice del lado que referencia (`docs/modelo-datos.md:652`); con más líneas por pedido la deuda se agranda, pero el borrado de pedidos sigue cubierto por el CASCADE de `orders`.
8. Estado del plan desactualizado (ver hallazgo inicial): F5 figura "sin commitear" cuando está commiteada; los encabezados de análisis y diseño de F5 también.

## 2. Viabilidad de D8 sin nueva migración de `order_items` (verificación)

La consigna pide verificar si `line_type = 'combo_child'`, `product_id`, recargo, cantidad y profundidad 2 alcanzan con el esquema actual. Verificación contra `019_option_groups.sql` y `001_schema.sql`:

| Necesidad de F6 | Constraint actual | ¿Cabe? |
| --- | --- | --- |
| Línea de hijo de combo | `ck_order_items_line_type IN ('product','option','combo_child')` (`019:102`) | Sí, valor ya reservado. |
| Combo → hijo → opción (profundidad 2) | `ck_order_items_parent`: `parent < line` (`019:105`); FK self compuesta (`019:122-123`). No hay límite de profundidad en la base | Sí. La profundidad máxima la valida la aplicación (como definió F5, `catalogo-avanzado-f5-analisis.md:120`). |
| Hijo con producto referenciado | `product_id UUID NULL` FK `ON DELETE SET NULL` (`001:213`); `product_name` snapshot genérico (`docs/modelo-datos.md:639`) | Sí. El hijo lleva `product_id` y nombre snapshot; las líneas `option` siguen con `product_id` NULL. |
| Recargo del hijo (0 si incluido) | `ck_order_items_unit_price >= 0` (`019:114`) | Sí. |
| Cantidad del hijo = cantidad estructura × cantidad combo | `ck_order_items_quantity >= 1` (`019:118`); SMALLINT hasta 32767 | Sí. Peor caso propuesto: 10 × 50 = 500 en el hijo; 10 × 500 = 5000 en la opción del hijo, muy por debajo del límite. |
| Opciones del hijo con su grupo | `ck_order_items_group_name`: obligatorio solo en líneas `option` (`019:108`); `group_id`/`option_id` con SET NULL (`019:125-131`) | Sí. Las opciones del hijo son líneas `option` con `parent_line_number` = línea del hijo. |
| Total = suma de líneas | `line_total` generada (`001:217`); `orders.total > 0` (`001:200`) | Sí. El precio base del combo es mayor que 0, así que el total nunca queda en 0. |
| Inserción padres antes que hijas | `insertItems` por lote `ORDER BY line_number` (`postgre-order.repository.ts:126-149`) | Sí. La numeración depth-first de F5 se extiende a tres niveles sin cambio de mecanismo. |
| `items_count` y métricas | Cuentan/filtran `line_type = 'product'` (`postgre-order.repository.ts:154`; `postgre-metrics.repository.ts:52`) | Sí. El combo cuenta como un ítem; los hijos no inflan el conteo. |

**Conclusión: VIABLE.** F6 no necesita otra migración de `order_items`; solo tablas nuevas de estructura de combo y una columna de tipo en `products` (script `020`, aditivo). Dos consecuencias que F6 debe resolver en la aplicación, no en la base:

- **Profundidad máxima 2**: un combo no puede ser hijo de otro combo (combo → hijo combo → nieto → opción sería profundidad 3). El esquema lo permitiría, pero el modelo reservado por F5 no; se valida al guardar la estructura y al pedir (ver F6-D-4).
- **Comentarios de columna**: los `COMMENT ON` de `order_items` dicen "combo_child (reservado F6)" (`019:133-140`). `020` puede actualizarlos (son repetibles); no es un cambio estructural.

## 3. Modelo propuesto de combos (APROBADA en F6-D-1 a F6-D-4)

### Tipo de producto

Columna nueva en `products` (script `020`): `product_type VARCHAR(10) NOT NULL DEFAULT 'simple'` con CHECK nombrado `ck_products_product_type IN ('simple','combo')`. Las filas existentes quedan `simple` por el default, sin backfill. D1 se cumple: el combo es un producto con precio base, categoría, SKU, etiquetas, imagen, franjas, precios condicionados y menús propios; los hijos son productos existentes referenciados por la estructura.

El "tipo" de combo (fijo o configurable) **se deriva de la estructura**: un combo con todos sus slots fijos es fijo; con al menos un slot de elección es configurable. No se propone columna `combo_kind` (evita un dato que puede contradecir a los slots); el upgrade no es un tipo estructural sino un slot de elección con `is_default` (sección 4, F6-D-3 aprobada con modificación).

### Estructura de hijos: dos tablas nuevas de tenant

- `combo_slots (slot_id UUID PK, combo_id UUID NOT NULL FK products ON DELETE CASCADE, tenant_id UUID NOT NULL FK sin cascade, name VARCHAR(80) NOT NULL, kind VARCHAR(10) CHECK IN ('fixed','choice'), min_select SMALLINT >= 0, max_select SMALLINT >= 1, sort_order INTEGER, created_at)`. Reglas: `min_select <= max_select`; `kind = 'fixed'` implica `min_select = max_select = 1` y exactamente un item (validado en la aplicación); el orden del arreglo al guardar es el `sort_order` (patrón `menu_items`/`product_option_groups`).
- `combo_slot_items (slot_item_id UUID PK, slot_id UUID NOT NULL FK combo_slots ON DELETE CASCADE, tenant_id UUID NOT NULL FK sin cascade, product_id UUID NOT NULL FK products ON DELETE RESTRICT, quantity SMALLINT CHECK BETWEEN 1 AND 10, price_delta NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK >= 0, is_default BOOLEAN NOT NULL DEFAULT FALSE, sort_order INTEGER, created_at)`. A lo sumo un `is_default` por slot (validado en la aplicación, patrón F5). `price_delta` viaja como string de 2 decimales (misma regex `PRICE`). El producto hijo debe ser `product_type = 'simple'` y del mismo tenant (validado en la aplicación; no hay CHECK cruzado en la base).

Índices: `ix_combo_slots_combo (combo_id)` para lecturas por lote; `ix_combo_slot_items_slot (slot_id)` para la lectura de items y el CASCADE; `ix_combo_slot_items_product (product_id)` para la comprobación RESTRICT al borrar un producto hijo. Comentarios `COMMENT ON` repetibles como en `015`–`019`.

Semántica propuesta:

- **Slot fijo (`fixed`)**: composición cerrada del combo. Un item con `quantity` (1 a 10) y `price_delta` (recargo, 0 si incluido). El servidor lo **expande automáticamente** al pedir: no es una elección del cliente sino la definición del producto, así que el body no lo envía (ver F6-D-4). El nombre del slot se autocompleta con el nombre del hijo en el editor.
- **Slot de elección (`choice`)**: el cliente elige items distintos entre `min_select` y `max_select` (cuenta items distintos, no cantidades, igual que F5). Cada item referencia un producto hijo con cantidad y recargo propios definidos en la estructura. `is_default` es conveniencia de UI (pre-selección); el servidor no completa selecciones faltantes (patrón F5-D-6).
- **Hijo con modificadores**: el producto hijo conserva sus grupos de opciones F5 (`product_option_groups`). Al pedir, las opciones elegidas del hijo se validan contra sus grupos con la maquinaria existente y viajan como líneas `option` bajo la línea `combo_child` (profundidad 2).
- **Recargo del hijo vs precio del hijo**: el precio base del hijo (`products.price`) **no se cobra** dentro del combo; el combo cobra su propio precio vigente más los recargos de la estructura. Cambiar el precio del hijo suelto no cambia el precio del combo (convención a documentar en el editor).
- **Topes propuestos** (DTO, 400): 8 slots por combo, 20 items por slot, `quantity` de item 1 a 10, nombres de 1 a 80 con trim. Acotan el payload del catálogo y las líneas por pedido; son valores de partida para el diseño, no requisitos del plan.

### Alternativa evaluada: reutilizar `option_groups` de F5

Se evaluó reutilizar grupos de opciones como slots con `options.product_id` nullable (migración aditiva prevista en F5-D-4, `catalogo-avanzado-f5-analisis.md:246-251`). Conflictos concretos con el esquema y el contrato implementados:

1. Las líneas `option` son hojas de texto con `product_id` NULL por contrato (`docs/modelo-datos.md:638`; `place-order.ts:233`). Un slot que referencia productos exigiría o bien líneas `option` con producto e hijas (rompe la semántica documentada y el formato de WhatsApp/métricas), o bien mapear opciones a líneas `combo_child` (dos modelos de línea para un mismo concepto).
2. Los hijos fijos no son elecciones: `option_groups` exige selección explícita con `min_select >= 1` (F5-D-6); un combo cerrado necesitaría expansión automática o selecciones forzadas en el body, agregando un camino especial a la maquinaria de F5.
3. Habría que segregar los grupos de combo de los grupos asignables a productos simples (un tercer `kind` en el CHECK de `option_groups`, validaciones de que las opciones con producto solo vivan en grupos de combo, y la sección "Opciones" del editor mezclando conceptos).
4. La cantidad del hijo semánticamente es "unidades del producto dentro del combo", no "recargo cuantificable por unidad del padre" (`max_quantity` de F5); reutilizarla confundiría dos conceptos ya documentados.

Conclusión: tablas propias (`combo_slots`/`combo_slot_items`) con `option_groups` intacto para los modificadores del combo y de los hijos. F5-D-4 lo anticipó: "slots propios que referencian productos" era la alternativa recomendada.

## 4. Los tres tipos de combo y el upgrade (APROBADA en F6-D-3)

- **Fijo (cerrado)**: combo con slots `fixed` únicamente. Ejemplo: "Combo Mediodía" = hamburguesa ×1 (recargo 0) + papas ×1 (recargo 0) + gaseosa ×1 (recargo 0), precio del combo 4500. El cliente no elige nada; el servidor expande la composición. El precio lo lleva el combo (`catalogo-avanzado.md:32`).
- **Configurable**: combo con al menos un slot `choice`. Ejemplo: hamburguesa fija + slot "Elegí tu bebida" (min 1, max 1) con items gaseosa (recargo 0), limonada (recargo 300), cerveza (recargo 800). Puede combinar slots fijos y de elección; el recargo premium es el `price_delta` del item.
- **Upgrade (agrandar por un adicional)**: se modela como un **slot de elección (`choice`) con una opción preseleccionada** (`is_default` en `combo_slot_items`, script `020`). Por ejemplo el slot "Papas": medianas $0 (`is_default = true`) y grandes +$300; el cliente arranca con la opción preseleccionada y puede cambiarla por una alternativa con recargo. Motivos: la cocina ve el **producto real** que prepara, las métricas por producto y el agotado por local (F6-D-5) funcionan sin reglas extra y se evita un tercer mecanismo. Los grupos `kind = 'modifier'` de F5 **siguen pudiendo asignarse al combo** para recargos genéricos (por ejemplo "extra bacon") que no reemplazan un producto. Aplica a combos fijos y configurables por igual (F6-D-3 aprobada con modificación).
- **Grupos de variantes en combos**: la maquinaria de F5 es genérica y no se propone prohibirla (un combo con grupo `variant` cobraría el delta como línea hija, igual que cualquier producto). No es un flujo promovido en F6: el "agrandar" del plan se cubre con un slot de elección con `is_default` (F6-D-3), no con modificadores. La UI de la hoja con variantes + slots + modificadores de hijos queda como complejidad a cuidar en el diseño.

## 5. Precio resultante y validación en el servidor (RNF-001) (APROBADA en F6-D-6)

Orden de cálculo propuesto dentro de la transacción de `placeOrder` (extiende el actual, `place-order.ts:54-284`):

1. Productos del menú del local + agotado, igual que hoy (`:58-72`): el **combo** debe estar en el menú y no agotado; los hijos no se validan contra el menú.
2. Carga por lote nueva (sin N+1), sumada al `Promise.all` existente (`:77-84`):
   - estructura de los combos del pedido (slots + items, con `product_type` de los hijos);
   - productos hijos por id (tenant + `product_store_sold_out` del local, **sin JOIN al menú**): nombre para snapshot y agotado;
   - franjas de producto y de categoría de los hijos (para la regla F2 del hijo);
   - grupos y opciones asignados a los hijos (reutiliza `findProductOptionGroups`/`findOptions` con los ids de hijos).
   - **No se leen los precios de los hijos**: su precio base no se cobra dentro del combo (sección 3).
3. Validación estructural (400 `INVALID_OPTIONS`, antes de carreras y precios):
   - cada `slot_item_id` existe, es del tenant y pertenece a un slot de **ese combo**; sin items repetidos en la línea;
   - por slot `choice`: cantidad de items distintos entre `min_select` y `max_select`; slot obligatorio presente;
   - opciones del hijo: mismas reglas de F5 contra los grupos del hijo (pertenencia, mín/máx, cantidad, repetidas);
   - opciones del propio combo (modificadores genéricos): reglas de F5 contra los grupos del combo;
   - claves canónicas y duplicado exacto extendidas con la configuración de hijos;
   - tope de 500 líneas totales contando la expansión real (padres + hijos fijos expandidos + hijos elegidos + opciones de todos los niveles).
4. Carreras 409 (`PRODUCTS_UNAVAILABLE`): hijo agotado en el local o fuera de sus franjas F2 → combo no disponible (ver sección 6); opción inactiva (del combo o de un hijo) → `option_unavailable`; franjas del propio combo → `out_of_schedule`. Se mantiene la exclusividad de fases de F5.
5. Cálculo y numeración depth-first (tres niveles):
   - **Línea del combo (`product`)**: `unit_price` = precio vigente F3 del combo (base o condicionado; D4 intacto), `quantity` = la del body (1 a 50), `product_id` = combo.
   - **Línea de hijo (`combo_child`)**: una por hijo (fijo expandido o elegido). `unit_price` = `price_delta` del item (recargo snapshot), `quantity` = `quantity_del_item × quantity_del_combo`, `product_id` = hijo, `product_name` = nombre del hijo (snapshot), `parent_line_number` = línea del combo.
   - **Línea de opción del hijo (`option`)**: `unit_price` = delta de la opción, `quantity` = `cantidad_opción × quantity_de_la_línea_hija` (es decir, opción × item × combo), `parent_line_number` = línea del hijo, `group_name` obligatorio.
   - **Línea de opción del combo (`option`, modificador genérico)**: como F5, `quantity` = `cantidad_opción × quantity_del_combo`, `parent_line_number` = línea del combo.
   - Numeración: combo `n`, sus hijos y las opciones de cada hijo a continuación (depth-first), opciones propias del combo después; el CHECK `parent < line` se cumple en los tres niveles.
6. `total` = suma de `line_total` de todas las líneas en centavos enteros (`:241`); inserción por lote existente sin cambios de mecanismo; respuesta 201 con las líneas jerárquicas.

Errores propuestos:

- **400 `INVALID_OPTIONS` extendido** (un solo código para violaciones estructurales, patrón F5): razones nuevas por hijo/slot (`slot_item_not_found`, `slot_item_not_assigned`, `slot_missing`, `slot_selection_min`, `slot_selection_max`, `slot_item_duplicated`, `child_option_*` o reutilización de las razones de opción con un `child_index` que identifique el hijo dentro de la línea). `details` gana `child_index` (0-based, ausente en errores del combo o de la línea) y `slot_id`. El diseño fija la lista exacta.
- **409 `PRODUCTS_UNAVAILABLE`** con `reason: 'child_unavailable'` (hijo agotado o fuera de franja al confirmar; el detail trae el `product_id` del combo y el `product_id`/nombre del hijo que lo bloquea). Alternativa a resolver en diseño: reutilizar `unavailable`/`out_of_schedule` sobre el combo sin razón nueva. Se propone razón nueva porque el cliente debe poder decir "el combo no está disponible porque X se agotó", no "el combo se agotó".
- Los precios, deltas y cantidades de hijos enviados por el cliente se descartan (whitelist del `ValidationPipe`); el servidor lee estructura y deltas vigentes (RNF-001).

## 6. Agotado y disponibilidad de los hijos (tema del plan; APROBADA en F6-D-5)

Regla propuesta (opción "el combo queda no disponible" del plan, `catalogo-avanzado.md:121`):

- **Hijo fijo agotado en el local** (`product_store_sold_out`) o **fuera de sus franjas F2** (producto ∩ categoría del hijo): el combo no se puede pedir.
- **Slot de elección**: se filtran los items cuyo producto está agotado en el local (igual que F5 filtra opciones inactivas). Si los items disponibles no alcanzan `min_select`, el combo no se puede pedir. Si alcanzan, el combo se ofrece con los items disponibles.
- **Catálogo público**: el agotado se evalúa en el servidor (como hoy con los productos: `findCatalog` excluye agotados, `postgre-product.repository.ts:104`); un combo bloqueado por agotado **se oculta** del catálogo, igual que un producto agotado. El horario se evalúa en el cliente (payload sin tiempo, ETag estable): la estructura inline incluye las franjas del hijo y de su categoría para que el cliente atenúe el combo con la ventana efectiva, igual que hace con los productos (F2).
- **`placeOrder`**: misma regla dentro de la transacción, con 409 `child_unavailable` (sección 5). Carrito intacto, sin consumir número.
- **Hijo fuera del menú**: no afecta al combo (D1: el hijo que no se vende suelto no se incluye en el menú). La pertenencia al menú solo se exige al combo.

Alternativas descartadas o diferidas:

- **Ofrecer el combo sin ese hijo**: rompe "el precio lo lleva el combo" (habría que descontar un precio que no está itemizado) y deja la composición ambigua; se descarta.
- **Reemplazo de un hijo por otro**: requiere una entidad de reglas de reemplazo y decisiones de precio; sin pedido concreto del plan, se descarta en F6 (puede revisitarse).
- **Ignorar la disponibilidad del hijo**: el combo se vendería con un componente que el local no puede preparar; viola la nota del plan ("debe aplicarse igual en el catálogo público y en `placeOrder`").

## 7. Temas del plan: resueltos o descartados explícitamente

La sección "Temas a evaluar en el análisis de F6" (`catalogo-avanzado.md:115-128`) exige resolver o descartar cada tema. Estado propuesto:

| Tema | Resolución | Fundamento |
| --- | --- | --- |
| Agotado y disponibilidad de los hijos | **RESUELTO como regla** (sección 6, F6-D-5): el combo queda no disponible; sin reemplazos ni venta parcial. | Es regla, no entidad; se aplica igual en catálogo y `placeOrder`. |
| Estación de cocina / ruteo de producción | **DESCARTADO en F6** (excluido en el alcance, `catalogo-avanzado.md:43`). Se verifica que el modelo permite agregarla después: las líneas `combo_child` llevan `product_id` del hijo y `line_type` propio, así que un KDS futuro puede rutear por producto sin rehacer `order_items`. No hay KDS hoy (búsqueda verificada). | La comanda de WhatsApp ya muestra los hijos indentados; el ruteo por estación sería un módulo posterior sobre las líneas existentes. |
| Alícuota de IVA por producto | **DESCARTADO en F6** (excluido, `catalogo-avanzado.md:43`). No hay módulo de facturación ni campo de IVA en el repo (búsqueda verificada). Es decisión de negocio: si el sistema va a facturar electrónicamente, el precio del combo deberá repartirse entre hijos con alícuotas distintas; el modelo de líneas con snapshot lo permite sin rehacerlo, pero requiere columna de alícuota y reglas de prorrateo. | Volvería como fase propia si el negocio confirma facturación. |
| Nota libre por línea del pedido | **YA RECHAZADA por el usuario**: F5-N8 REJECTED ("por ahora no es necesaria", `catalogo-avanzado-f5-diseno.md:705`). Fuera de F6. Si se pide más adelante, requiere una migración nueva de `order_items` (excepción explícita a D8/F5-D-5, registrada en F5-N8). | No se reabre; se cita la decisión existente. |
| Modalidad de entrega (salón, para llevar, delivery) | **DESCARTADO en F6; verificado que `orders` NO la registra** (`001_schema.sql:190-207` + columnas de pago de `011`/`013`; búsqueda de `modalidad|delivery|takeaway|dine_in|order_type|channel` en scripts sin resultados). Distinto del precio por canal (excluido). Requeriría columna en `orders`, campo en el body, UI y reglas de oferta por modalidad; sin pedido concreto, va al backlog. | Si el negocio lo pide, es una fase chica posterior; no bloquea combos. |
| Productos sugeridos (venta cruzada) | **DESCARTADO en F6; backlog**. Relación producto a producto sin pedido concreto del plan; no afecta el modelo de combos ni el pedido. | Podría evaluarse junto con promociones (D9, módulo propio). |
| IDs externos por producto | **DESCARTADO en F6**. Solo si hay una integración concreta; el lugar natural es F7 (D13 `external_ref`, `catalogo-avanzado.md:155`). El combo, como producto, ya tiene SKU único por tenant; slots e items no tienen clave externa (se resolverá en F7). | No se agrega superficie sin integrador confirmado. |
| Restricción de edad y tiempo de preparación | **DESCARTADO en F6; backlog**. Atributos chicos sin pedido del negocio (búsqueda de `age_restricted|prep_time|preparation` sin resultados). | Si se piden, son columnas aditivas en `products`; no chocan con combos. |

## 8. Contratos afectados (APROBADA en F6-D-7 a F6-D-10)

### Catálogo público (`GET /public/stores/:storeSlug/catalog`)

- `PublicProduct` gana `combo: PublicCombo | null` (`null` = producto simple; la presencia implica `product_type = 'combo'`, sin campo redundante). Forma propuesta:
  `combo: { slots: [{ slot_id, name, kind, min_select, max_select, sort_order, items: [{ slot_item_id, product_id, name, image_url, quantity, price_delta, is_default, sort_order, slots, category_slots }] }] }`.
  - `name`/`image_url` del hijo se leen del producto (join por lote); `slots` y `category_slots` son las franjas F2 del hijo y de su categoría, para que el cliente evalúe la disponibilidad con su reloj (payload sin tiempo, ETag estable).
  - Solo items cuyo producto no está agotado en el local; los combos bloqueados por agotado (hijo fijo agotado o slot que no alcanza `min_select`) se excluyen del catálogo en el servidor, igual que los productos agotados.
  - Orden canónico determinista: slots por `sort_order, slot_id`; items por `sort_order, slot_item_id` (patrón F5).
- Lecturas por lote nuevas (estructura, productos hijos con agotado, franjas de hijos y de sus categorías), sin N+1, mismo patrón que etiquetas/franjas/precios/grupos (`get-public-catalog.use-case.ts:63-69`).
- ETag SHA-1 y `max-age=5` intactos (`public-catalog.controller.ts:10,26-34`): editar la estructura de un combo, un hijo (nombre, imagen, franjas) o su agotado cambia el ETag; avanzar el reloj no. El despliegue de E1 cambia el cuerpo una vez (campo `combo: null` en todos los productos), como hizo F5 con `option_groups: []`.
- Tamaño: el payload crece solo en los combos. Peor caso con los topes propuestos (8 slots × 20 items por combo, hasta 200 productos por menú) es del orden de varios MB y rompería el presupuesto de Lighthouse (≤ 2 MB, `perf/README.md:38`); en la práctica un combo tiene 1 a 4 slots con 2 a 6 items. Mitigación: topes acotados, envío inline solo de lo asignado y medición k6/Lighthouse antes de cerrar E1 (la deuda de medición de F5 continúa, `catalogo-avanzado-f5-diseno.md:741`).

### Body de creación de pedido (pública y backoffice)

- `items[]` gana `children: [{ slot_item_id, options?: [{option_id, quantity?}] }]` (ausente = `[]`). El servidor expande los slots fijos de la estructura vigente; el cliente solo puede enviar sus opciones con una entrada `{ slot_id, options }` (F6-N7 del diseño, aprobada). Las opciones del propio combo (modificadores genéricos) siguen en `items[].options`. No se envían precios ni cantidades de hijos (los del cliente se descartan).
- Clave canónica del duplicado exacto extendida: `product_id + options + children` (items y opciones ordenados); dos líneas con la misma configuración exacta → 400 `line_duplicated` (patrón F5, `place-order.ts:48-50`).
- Se mantienen los topes de 50 líneas de producto y `quantity` 1 a 50; el tope de 500 líneas totales se conserva y su conteo incluye la expansión de hijos fijos (ver F6-D-6).
- Respuesta 201: `items[]` incluye líneas `combo_child` con `product_id` del hijo, `product_name` snapshot, `unit_price` = recargo, `quantity` = item × combo, `parent_line_number` = línea del combo; las opciones del hijo cuelgan de la línea del hijo. Los pedidos sin combos conservan la forma actual (normalización F5).
- `POST /orders` (backoffice) comparte el mismo núcleo y las mismas reglas (`docs/api.md:1260-1286`).

### Backoffice

- **Sin módulo nuevo ni permisos nuevos**: el combo se administra como producto (D1). `Product` (GET/POST/PATCH) gana `product_type` en lectura/escritura y `combo` (estructura completa con slots e items, incluyendo el nombre del hijo) en lectura; en escritura, `combo` con reemplazo de conjunto atómico bajo el `FOR UPDATE` existente de la fila del producto (`postgre-product.repository.ts:259-262`), patrón de `prices`/`option_groups`: ausente en `POST` = sin estructura; ausente en `PATCH` = sin cambios; `null` = 400 (`IsDefinedIfSent`); cambiar `product_type` a `simple` borra la estructura en la misma transacción.
- Validaciones propuestas: hijo de otro tenant → 404 `PRODUCT_NOT_FOUND`; hijo que es combo → 422 (profundidad máxima 2); slot `fixed` con más de un item o reglas distintas de 1/1 → 422; más de 8 slots o 20 items por slot, `quantity` fuera de 1..10, recargo inválido → 400; combo sin slots → 422 (un combo vacío no se puede pedir). Códigos exactos a fijar en el diseño.
- **Borrado de un producto hijo en uso**: `DELETE /products/:id` responde 409 con código nuevo (propuesto `PRODUCT_IN_COMBO_USE`) por la FK `ON DELETE RESTRICT` de `combo_slot_items.product_id`; hay que quitarlo de los combos antes de borrarlo (patrón F5-N1 para grupos). Cambio de contrato documentado: hoy el borrado de producto solo cascadea (`docs/api.md:687-688`). Borrar un **combo** borra su estructura en cascada; los pedidos históricos conservan snapshots (`product_id` de las líneas pasa a NULL).
- Editor de producto: selector de tipo en Información; sección nueva "Combo" (hijos fijos con producto, cantidad y recargo; slots de elección con nombre, mín/máx e items; acceso al picker de productos del tenant vía `GET /products` sin `store_id`, excluyendo combos). El upgrade se edita como slot de elección con `is_default` en la sección "Combo" (no en la sección "Opciones"). Avisos: el hijo es compartido con otros combos; el precio del hijo suelto no afecta al combo; un hijo con grupo obligatorio sin opciones activas deja el combo imposible de pedir (patrón F5, `option-rules.ts:264-276`).
- Alta de órdenes: la hoja de selección gana la configuración del combo (slots de elección y modificadores de cada hijo); el reducer congela precio vigente del combo + recargos de hijos + deltas de opciones. Detalle de pedido: tres niveles de indentación (`orderRows` con profundidad 0/1/2).
- El empleado lee la estructura vía `products:read` (la necesita para cargar pedidos); no se le otorgan permisos nuevos.

### WhatsApp, Mercado Pago, métricas

- WhatsApp: los hijos se muestran indentados bajo el combo con cantidad y nombre (p. ej. `  2 x Hamburguesa — $0,00` o con recargo), y las opciones del hijo un nivel más adentro; las opciones del propio combo (modificadores genéricos) mantienen el formato F5 (`+`/`·`). `formatLine` debe conocer la profundidad (hoy solo distingue `option`, `whatsapp-message.ts:51-58`); el formato exacto se resuelve en el diseño (patrón F5-N2). El algoritmo de partes de 1500 caracteres no cambia; un pedido con combos genera más partes.
- Mercado Pago: **sin cambios**; el checkout sigue enviando un único item con el total (C4, `create-mercadopago-checkout.use-case.ts:72-73`), que ya incluye recargos porque el total es la suma de todas las líneas.
- Métricas: `TOP_PRODUCTS_SQL` mantiene el filtro `line_type = 'product'`: el combo aparece como producto vendido con su precio base × cantidad; los hijos **no** aparecen en top productos y sus recargos no se atribuyen al combo (misma limitación documentada que F5 para las opciones, `catalogo-avanzado-f5-diseno.md:712`). La atribución recursiva (repartir el precio del combo entre hijos) queda diferida; el resto de las métricas usa `orders.total` y no cambia.
- `items_count`: sin cambios (cuenta líneas `product`; el combo cuenta como un ítem).

### Carrito del autopedido

- `CartLine` gana `children` (lista canónica `{slot_item_id, options}`); la identidad de línea pasa a ser `productId + clave de opciones + clave de hijos`: configuraciones distintas no se fusionan (extiende `lineKey`, `cart-rules.ts:40-43`).
- `priceCents` congela el unitario completo por unidad de combo: base vigente + deltas de opciones propias + Σ (recargo del hijo × cantidad del hijo + deltas de opciones del hijo × cantidad del hijo). `reevaluatePrices` recalcula contra el catálogo y el reloj; si la estructura cambió (item eliminado, slot desasignado), conserva el precio congelado y marca la línea (patrón F5, `cart-rules.ts:135-152`).
- `orderLineCount` incluye los hijos fijos que el servidor expandirá (se derivan de la estructura inline del catálogo) más los elegidos y sus opciones; sin catálogo, cuenta solo lo conocido y el servidor es la red final.
- `parseCart`: el carrito persistido viejo (sin `children`) se acepta con `children: []`; un producto que ahora es combo fijo sigue siendo pedible (el servidor expande); uno configurable sin selección se marca como inválido y el servidor lo rechaza con error claro (criterio F3/F5: no se bloquea ni se descarta silenciosamente).
- Hoja de detalle: composición fija visible, slots de elección con pre-selección de defaults, modificadores por hijo (sección anidada o sub-hoja, a resolver en diseño), upgrade como slot de elección con default, precio recalculado al cambiar la configuración. Tarjeta: "Desde" cuando algún item de elección tiene recargo mayor que 0 o el combo tiene grupo `variant` (derivación del cliente, patrón F5-N3); distintivo de combo opcional (copy a definir en E3).
- `cartAvailability` gana las reglas de combo (hijo agotado/fuera de franja, slot que no alcanza mínimo) y confirm maneja los errores nuevos con el tratamiento de los 409/400 actuales (`confirm.tsx:109-120`).

### Documentación

- `docs/api.md`: sección de combos (forma, reglas, errores), `Product` y catálogo público (secciones 6 y 11), body de pedido (9.6 y 11), detalle de pedido (9.2), métricas (9.5), borrado de producto en uso (6).
- `docs/modelo-datos.md`: secciones nuevas 6.26–6.27 (`combo_slots`, `combo_slot_items`), actualización de 6.2 (`products.product_type`), 6.6 (semántica de `combo_child` y comentarios), 7 (índices) y 8 (script `020`).
- `docs/testing.md`: HU-40 y TC-375+ (feliz, negativa, límite, estrés; manuales marcados).
- `docs/pendientes/catalogo-avanzado.md`: marcar F6 en las entregas y cerrar las decisiones aprobadas (en E4, respetando los cambios sin commitear del usuario).

## 9. Decisiones (aprobadas)

Formato de escalamiento: Decisión / Situación actual / Causa / Alternativas (incluida "no cambiar") / Recomendación / Efectos / Impacto / Riesgos.

### F6-D-1 — Tipo de producto combo

- **Decisión**: cómo se distingue un combo de un producto simple: columna `products.product_type` (`simple`/`combo`, default `simple`) en `020`; el tipo fijo/configurable se deriva de los slots (sin columna `combo_kind`).
- **Situación actual**: APPROVED. `products` no tiene tipo ni estructura de combo (`001_schema.sql:110-123`, `017:125-130`); D1 aprobada exige que el combo sea un producto (`catalogo-avanzado.md:86`).
- **Causa**: hay que fijar la identidad del combo antes del script `020` y del contrato de `Product`; el editor, el catálogo y el pedido necesitan distinguirlo.
- **Alternativas**: (a) columna `product_type` con default y CHECK nombrado, tipo fijo/configurable derivado de los slots — recomendado; (b) derivar todo de la existencia de estructura (sin columna): una consulta más por producto para saber el tipo y un estado implícito "combo vacío" difícil de editar; (c) columna `product_type` + columna `combo_kind` explícita: dato redundante que puede contradecir a los slots; (d) entidad `combo` propia: descartada por D1 (duplica precio, disponibilidad, etiquetas y menús); (e) no cambiar: viola el alcance.
- **Recomendación**: (a). Una sola fuente de verdad por dato; el default deja los productos existentes como `simple` sin backfill; la columna es aditiva y barata.
- **Efectos**: `020` agrega la columna; `Product` y el catálogo público ganan el campo; el editor gana el selector de tipo.
- **Impacto**: products (entidad, DTO, repositorio, casos de uso), catálogo público, mobile (admin-api, api, editor), docs.
- **Riesgos**: cambiar un producto simple a combo (o viceversa) con pedidos históricos: los snapshots ya protegen el historial; la UI debe confirmar el cambio de tipo porque borra la estructura.

### F6-D-2 — Estructura de hijos: tablas propias vs reutilizar grupos de F5

- **Decisión**: `combo_slots` (kind `fixed`/`choice`, mín/máx, orden) + `combo_slot_items` (producto hijo, cantidad, recargo, `is_default` — opción preseleccionada del slot —, orden), de tenant, con FK `CASCADE` al combo y `RESTRICT` al producto hijo. `is_default` es el mecanismo del upgrade (F6-D-3). Los modificadores genéricos del combo y de los hijos siguen siendo grupos F5; el "agrandar" no es un modificador sino un slot.
- **Situación actual**: APPROVED. No existe estructura de combo; `options` es texto + recargo sin `product_id` (`019:40-57`) y las líneas `option` son hojas con `product_id` NULL (`docs/modelo-datos.md:638`).
- **Causa**: el plan exige combos fijo/configurable con hijos que tienen cantidad, recargo y modificadores propios (`catalogo-avanzado.md:32-33`); F5-D-4 dejó la decisión de estructura para F6 con la información real (`catalogo-avanzado-f5-analisis.md:246-251`).
- **Alternativas**: (a) dos tablas propias con slot fijo como slot degenerado (un item, 1/1, expansión automática) — recomendado; (b) tres tablas (`combo_children` para fijos + `combo_slots`/`combo_slot_items` para elección): semántica más explícita pero duplica la forma de item y dos caminos de expansión; (c) reutilizar `option_groups`/`options` con `product_id` nullable y un tercer kind: choca con la semántica de línea `option` (hoja de texto, `product_id` NULL), con la selección explícita de F5-D-6 para hijos fijos y con la segregación de grupos (sección 3); (d) estructura JSON en `products`: oculta reglas de precio y complica métricas y validación (mismo argumento que D8 descartó para las opciones); (e) no cambiar: viola el alcance.
- **Recomendación**: (a). Un solo mecanismo para "qué contiene el combo"; el fijo es un slot degenerado, no una segunda entidad; `option_groups` queda intacto para modificadores genéricos (el upgrade va por slot de elección con `is_default`, F6-D-3).
- **Efectos**: script `020` con dos tablas, índices y comentarios; reemplazo atómico de la estructura bajo el `FOR UPDATE` del producto; estructura inline en el catálogo.
- **Impacto**: backend (products, orders, catálogo), mobile (editor, hoja, carrito), docs 6.26–6.27. Es la base de F6.
- **Riesgos**: el slot fijo con expansión automática es un camino especial que debe testearse (estructura cambiada entre agregar y confirmar); los topes 8×20 son valores de partida.

### F6-D-3 — Upgrade como slot de elección con opción preseleccionada

- **Decisión**: el upgrade ("agrandar por un adicional") es un **slot de elección (`choice`)** de la estructura con una opción preseleccionada (`is_default` en `combo_slot_items`, script `020`) y alternativas con recargo: por ejemplo el slot "Papas" con medianas ($0, `is_default = true`) y grandes (+$300). No es un modificador F5 ni un tipo estructural propio; los grupos `kind = 'modifier'` de F5 **siguen pudiendo asignarse al producto combo** para recargos genéricos (por ejemplo "extra bacon") que no reemplazan un producto.
- **Situación actual**: APPROVED con modificación del usuario. El plan lista el upgrade como tercer tipo de combo (`catalogo-avanzado.md:32`); F5 implementó grupos reutilizables con delta sobre el precio vigente.
- **Causa**: hay que definir si el upgrade necesita estructura propia o reutiliza la maquinaria existente, y qué significa "agrandar" (reemplazo físico del hijo vs adicional genérico).
- **Alternativas**: (a) slot de elección con opción preseleccionada (`is_default`) — elegida por el usuario; (b) grupo modificador F5 sobre el combo (adicional monetario textual): la cocina no ve el producto real que prepara y el agotado por local no aplica al upgrade; (c) reemplazo de hijo (swap: papas → papas grandes como producto): requiere semántica de reemplazo, precio diferencial y validaciones nuevas, sin pedido concreto del plan; (d) estructura propia de upgrade (tabla o slot especial): duplica reglas de selección, recargo y snapshot; (e) no ofrecer upgrade: viola el alcance.
- **Recomendación**: (a) — aprobada por el usuario. El upgrade es el caso natural de un slot de elección con default: la cocina ve el **producto real** que prepara, las métricas por producto y el agotado por local (F6-D-5) funcionan **sin reglas extra**, y se evita un tercer mecanismo; los modificadores F5 quedan para recargos genéricos. `is_default` es la pre-selección de UI; el cliente puede cambiarla por una alternativa y el servidor valida la selección como en cualquier slot.
- **Efectos**: la línea `combo_child` lleva el `product_id` real del item elegido (medianas o grandes) y su recargo como `unit_price`; el agotado y las franjas del hijo se evalúan con la regla de F6-D-5; los modificadores F5 sobre el combo siguen viajando como línea `option`.
- **Impacto**: bajo (reutiliza la estructura de slots de F6-D-2; `is_default` es la columna que esa decisión ya preveía). Copy del editor y de la hoja para que el comercio entienda que el default es la opción incluida y las alternativas tienen recargo.
- **Riesgos**: ninguno relevante nuevo; se documenta que lo habitual es que la opción preseleccionada tenga recargo 0 (la incluida) y las alternativas recargo mayor que 0, sin imponerlo como regla.

### F6-D-4 — Cantidad, recargo y expansión de los hijos; profundidad máxima

- **Decisión**: la cantidad del hijo (1 a 10) y su recargo (mayor o igual a 0) se definen en la estructura, no en el body; los slots fijos se expanden en el servidor sin envío del cliente; un combo no puede ser hijo de otro combo (profundidad máxima 2, validada al guardar y al pedir).
- **Situación actual**: APPROVED. D8 reservó `combo_child` con cantidad = cantidad del hijo × cantidad del combo (`catalogo-avanzado-f5-diseno.md:128`); el CHECK `parent < line` no limita profundidad en la base (`019:105`).
- **Causa**: hay que fijar quién define la cantidad del hijo, si el body envía los hijos fijos y cómo se garantiza la profundidad 2 que F5 diseñó.
- **Alternativas**: (a) cantidad y recargo en la estructura, expansión automática de fijos, hijos solo `simple` — recomendado; (b) cantidad elegida por el cliente por hijo (estilo `max_quantity` de F5): más flexible pero agrega una dimensión al body, al carrito y a la clave canónica sin pedido concreto del plan; (c) hijos fijos enviados explícitamente en el body (todo selección, sin expansión): uniforme con F5-D-6 pero convierte la composición cerrada en "configuración" del cliente, infla el body y el carrito, y invalida carritos abiertos ante cualquier cambio de composición; (d) permitir combos como hijos (profundidad 3): el esquema lo tolera pero rompe el modelo reservado por F5 y multiplica líneas y complejidad de UI; (e) no cambiar: viola el alcance.
- **Recomendación**: (a). La composición fija es definición del producto (como una receta), no una elección: expandirla en el servidor es determinista y auditable porque la estructura es la fuente de verdad; la distinción con F5-D-6 (el servidor no completa *selecciones* faltantes) se mantiene: los slots de elección sí exigen envío explícito.
- **Efectos**: el body de un combo fijo es `{product_id, quantity}` (más opciones propias si las tiene); el conteo de líneas incluye la expansión; la validación de profundidad rechaza hijos combo con 422 al guardar y 400 al pedir.
- **Impacto**: place-order (expansión y conteo), DTO, products (validación de estructura), carrito (identidad y conteo), docs.
- **Riesgos**: la expansión automática hace que un cambio de composición entre agregar y confirmar se refleje al confirmar (mismo criterio que el precio vigente F3: se cobra lo vigente al registrar); documentar. Un comercio que quiera "2 empanadas a elección" lo modela con un slot de elección (min 2, max 2) o un item con cantidad 2, no con cantidad libre del cliente.

### F6-D-5 — Agotado y disponibilidad de los hijos

- **Decisión**: regla de combo no disponible (sección 6): hijo fijo agotado o fuera de franja bloquea el combo; en slots de elección se filtran los items agotados y el combo se bloquea si no se alcanza `min_select`; se aplica igual en catálogo (ocultar por agotado en servidor, atenuar por horario en cliente) y en `placeOrder` (409 `child_unavailable`).
- **Situación actual**: APPROVED. Lo único por local es `product_store_sold_out` (D10, `017_menus.sql:57-64`); `findCatalog` excluye productos agotados (`postgre-product.repository.ts:104`) y `findProducts` exige menú (`postgre-order.repository.ts:15-26`).
- **Causa**: el plan exige resolver el tema (`catalogo-avanzado.md:121`): un hijo agotado o fuera de franja deja el combo inconsistente si no hay regla.
- **Alternativas**: (a) combo no disponible, sin venta parcial ni reemplazo — recomendado; (b) ofrecer el combo sin el hijo: rompe el precio cerrado y la composición; (c) reemplazo automático o elegido: entidad de reglas nueva, sin pedido concreto; (d) ignorar la disponibilidad del hijo: el local recibiría pedidos que no puede preparar; (e) no cambiar: el tema queda sin resolver y el combo se vende inconsistente.
- **Recomendación**: (a). Es la regla más simple que mantiene la consistencia entre catálogo y pedido, reutiliza los mecanismos de F2/F4 (agotado por local, franjas, fases excluyentes) y no agrega entidades.
- **Efectos**: lecturas nuevas de agotado y franjas de hijos en catálogo y pedido; el cliente atenúa combos con la ventana efectiva del hijo; 409 con razón nueva y detalle del hijo bloqueante.
- **Impacto**: products (catálogo), orders (place-order, errores), mobile (catalog-availability, cart-availability, hoja), docs.
- **Riesgos**: un hijo compartido por muchos combos los bloquea a todos en ese local (efecto esperado, pero el editor debe avisar cuántos combos usan el hijo); la evaluación de horario del hijo en el cliente requiere enviar sus franjas inline (payload).

### F6-D-6 — Validación y precio en el servidor; errores y topes

- **Decisión**: orden de cálculo de la sección 5; 400 `INVALID_OPTIONS` extendido con razones de hijo/slot y `child_index`; 409 `child_unavailable`; tope de 500 líneas totales conservado con conteo extendido (hijos fijos expandidos + elegidos + opciones); topes de estructura 8 slots × 20 items, cantidad de hijo 1 a 10.
- **Situación actual**: APPROVED. `placeOrder` valida opciones y calcula vigente + deltas (`place-order.ts:110-241`); `MAX_ORDER_LINES = 500` (`order-limits.ts:2`); F5 dejó anotado que el tope podría quedar chico para combos y se revisa en F6 (`catalogo-avanzado-f5-analisis.md:273`).
- **Causa**: RNF-001 exige que el servidor sea la única fuente del precio y de la validez; hay que fijar qué es 400 vs 409 y si el tope de líneas alcanza.
- **Alternativas**: (a) lo propuesto — recomendado; (b) código nuevo `INVALID_COMBO` separado de `INVALID_OPTIONS`: dos superficies de error para violaciones análogas, más manejo en el cliente; (c) subir el tope a 1000 líneas: barato en la base pero duplica el peor caso de respuesta y de partes de WhatsApp sin evidencia de necesidad (un pedido realista de 10 combos con 3 hijos y 2 opciones por hijo son ~100 líneas); (d) el servidor completa defaults de slots: body implícito, menos auditable (contradice F5-D-6); (e) no cambiar: cobra de menos o de más y acepta combos inválidos.
- **Recomendación**: (a). Mantiene el patrón de fases excluyentes y una sola superficie de error estructural; el tope de 500 sigue siendo una guarda razonable con los topes de estructura propuestos y se revisa con uso real.
- **Efectos**: `placeOrder` carga estructura/hijos/franjas por lote, expande fijos, valida y calcula tres niveles; errores nuevos documentados; el cliente señala línea e hijo.
- **Impacto**: orders (núcleo, DTO, errores, repositorio), mobile (manejo de errores en confirm y alta), docs/api.md, tests de integridad.
- **Riesgos**: el conteo de líneas del cliente debe derivar los hijos fijos del catálogo (sin catálogo, el servidor es la red); la lista exacta de razones nuevas se fija en el diseño y debe espejarse en el mobile.

### F6-D-7 — Catálogo público: estructura inline y ETag

- **Decisión**: `combo` inline en el catálogo público con slots e items (nombre e imagen del hijo, franjas del hijo y de su categoría), solo items no agotados, combos bloqueados por agotado excluidos, orden canónico, lecturas por lote y ETag intacto.
- **Situación actual**: APPROVED. El catálogo no tiene estructura de combo (`get-public-catalog.use-case.ts:24-30`); el payload no depende del tiempo y el ETag es SHA-1 del cuerpo (`public-catalog.controller.ts:26`).
- **Causa**: el cliente necesita la composición y las reglas para mostrar y configurar el combo sin idas extra; hay que preservar el fetch único y el presupuesto de perf.
- **Alternativas**: (a) inline con topes — recomendado; (b) endpoint lazy de estructura por combo: rompe el fetch único y agrega una ida por combo (mismo argumento que F5-D-9); (c) evaluar el horario de los hijos en el servidor: metería tiempo en el payload y rompería la estabilidad del ETag (contradice F2/F3); (d) no enviar franjas de hijos y validar solo al confirmar: el catálogo mostraría combos disponibles que el servidor rechaza, inconsistente con la nota del plan; (e) no cambiar: el cliente no puede mostrar ni configurar combos.
- **Recomendación**: (a). Mismo patrón que `prices` y `option_groups` (F3/F5): datos inline, sin tiempo, orden determinista, lecturas por lote.
- **Efectos**: catálogo más grande en combos; el ETag cambia al editar estructura, hijos o su agotado; el cliente evalúa horario de hijos con las franjas inline.
- **Impacto**: products (catálogo, repositorio), mobile (api.ts, catalog-availability, tarjeta, hoja), perf (medición k6/Lighthouse), docs/api.md.
- **Riesgos**: peor caso de payload (varios MB) rompería Lighthouse ≤ 2 MB; la deuda de medición de F5 continúa; mitigación: topes, medición en E1 y, si hiciera falta, reducir topes o pasar a (b) antes de cerrar el contrato.

### F6-D-8 — Backoffice: combo embebido en /products y borrado protegido

- **Decisión**: la estructura del combo se administra en `POST`/`PATCH /products` (reemplazo atómico bajo el `FOR UPDATE` existente), sin módulo ni permisos nuevos (reutiliza `products:*`); `DELETE /products/:id` de un hijo en uso responde 409 `PRODUCT_IN_COMBO_USE` (FK `RESTRICT`).
- **Situación actual**: APPROVED. El producto se edita con reemplazo de conjuntos bajo lock (`postgre-product.repository.ts:252-291`); el borrado de producto hoy solo cascadea (`docs/api.md:687-688`); F5-N1 protegió los grupos en uso con `RESTRICT` + 409.
- **Causa**: hay que definir la superficie de administración del combo y qué pasa al borrar un producto referenciado como hijo.
- **Alternativas**: (a) embebido en `/products` con `RESTRICT` y 409 — recomendado; (b) módulo `/combos` con permisos `combos:*`: duplica la superficie de un recurso que D1 define como producto y parte la edición en dos pantallas; (c) `CASCADE` al borrar el hijo: el combo pierde un hijo en silencio y puede quedar imposible de pedir (mismo argumento que F5-N1 descartó para grupos); (d) permitir el borrado y dejar el item huérfano: rompe la integridad de la estructura; (e) no cambiar: sin administración de combos.
- **Recomendación**: (a). El combo es un producto (D1): se edita donde se edita el producto, con los permisos existentes; el borrado protegido sigue el precedente de F5-N1 y de categorías con productos.
- **Efectos**: `Product` gana `product_type` y `combo`; el editor gana sección "Combo"; el borrado de un hijo en uso responde 409 con la cantidad de combos que lo usan (a derivar en el cliente o en el detail del error).
- **Impacto**: backend (products: DTO, casos de uso, repositorio, errores), mobile (admin-api, product-editor, catálogo del backoffice), docs/api.md.
- **Riesgos**: el cambio de tipo simple↔combo borra la estructura (confirmación en UI); la lista de combos que usan un hijo requiere una lectura nueva o derivarse del listado de productos.

### F6-D-9 — Consumidores: WhatsApp, detalle, métricas y Mercado Pago

- **Decisión**: WhatsApp con hijos indentados y opciones de hijo a profundidad 2 (formato exacto al diseño); detalle de backoffice y autopedido con tres niveles (`orderRows` 0/1/2); métricas mantienen el filtro `line_type = 'product'` (el combo aparece, los hijos no; atribución recursiva diferida); `items_count` y Mercado Pago sin cambios.
- **Situación actual**: APPROVED. `formatLine` trata `combo_child` como línea plana (`whatsapp-message.ts:51-58`); `orderRows` limita profundidad a 1 (`option-rules.ts:307-329`); `TOP_PRODUCTS_SQL` filtra `product` (`postgre-metrics.repository.ts:52`); MP envía un único item (C4).
- **Causa**: hay que definir cómo ven los combos los consumidores existentes sin romper pedidos viejos ni el cobro.
- **Alternativas**: (a) lo propuesto — recomendado; (b) contar hijos en top productos (cantidad sí, revenue no): mezcla unidades de productos sueltos con componentes de combos y confunde el reporte; (c) atribución recursiva del revenue del combo a los hijos: más correcto contablemente, mucho más complejo (prorrateo del precio cerrado), queda para después igual que en F5; (d) no cambiar consumidores: hijos invisibles en WhatsApp y detalle, combos planos; (e) cambiar MP a items discriminados: rompe C4 y no aporta (el total ya incluye todo).
- **Recomendación**: (a). Reutiliza los patrones de F5 (indentación, filtro de métricas, snapshot) y mantiene MP intacto; la limitación de atribución se documenta igual que en F5.
- **Efectos**: WhatsApp y detalle muestran la jerarquía completa; top productos muestra combos con su precio base × cantidad; los pedidos viejos se leen igual.
- **Impacto**: orders (whatsapp, detalle), metrics (tests de filtro), mobile (option-rules, order-card), docs.
- **Riesgos**: más partes de WhatsApp por combos profundos (algoritmo intacto, tests de partes); el revenue del combo sin recargos de hijos es una limitación visible en Ventas (documentar).

### F6-D-10 — Carrito y autopedido: identidad compuesta con hijos

- **Decisión**: `CartLine` gana `children` canónicos; identidad = producto + opciones + hijos; `priceCents` congela el unitario completo (base vigente + recargos de hijos + deltas de todos los niveles); reevaluación contra catálogo y reloj; `parseCart` acepta carritos viejos; hoja con composición, slots y modificadores por hijo; tarjeta "Desde" derivada; confirm maneja los errores nuevos.
- **Situación actual**: APPROVED. El carrito identifica por producto + opciones (`cart-rules.ts:40-43`), congela y reevalúa base + deltas (`:135-152`), y la hoja solo renderiza grupos F5 (`product-detail-sheet.tsx:167-249`).
- **Causa**: el combo es una línea compuesta: dos configuraciones distintas del mismo combo no deben fusionarse y el precio congelado debe incluir todos los niveles.
- **Alternativas**: (a) lo propuesto — recomendado; (b) entidad de carrito separada para combos: dos carritos que mantener sincronizados y un total partido; (c) no reevaluar combos (precio congelado siempre): el cliente vería precios viejos hasta confirmar (el servidor cobra el vigente, pero la UX es peor que el patrón F3/F5); (d) no cambiar: los combos no se pueden configurar ni pedir desde el autopedido.
- **Recomendación**: (a). Extiende los patrones de F5 sin mecanismo nuevo; el servidor sigue siendo la fuente del cobro (RNF-001).
- **Efectos**: carrito persistido con nueva forma; hoja de combo con selección anidada; tarjeta con "Desde" cuando hay recargos premium; confirm con mensajes por línea e hijo.
- **Impacto**: mobile (cart-rules, option-rules o módulo combo-rules nuevo, cart-availability, api.ts, hoja, tarjeta, carrito, confirm), tests espejo.
- **Riesgos**: la hoja de combo es la UI más compleja de F6 (tres niveles de selección en un modal a 360 px); el conteo de líneas del cliente depende del catálogo para los hijos fijos; la persistencia vieja debe degradar con mensaje claro, no en silencio.

### F6-D-11 — Partición en entregas y tamaño

- **Decisión**: cuatro entregas: E1 script `020` + backend completo + tests; E2 backoffice mobile; E3 autopedido mobile; E4 documentación. Tamaño total estimado XL (confirma el plan), con E1 L-XL, E2 L, E3 L, E4 S-M.
- **Situación actual**: APPROVED. F5 usó E1–E4 con el mismo criterio (`catalogo-avanzado-f5-analisis.md:319-337`); el plan estima F6 en XL (`catalogo-avanzado.md:59`).
- **Causa**: F6 toca esquema, contrato de producto, catálogo, pedido y todos los consumidores, más la UI de configuración anidada; conviene una entrega de docs explícita por el volumen de contratos.
- **Alternativas**: (a) E1–E4 como se propone — recomendado; (b) tres entregas con docs dentro de E3 (patrón F4): E3 quedaría muy grande; (c) partir E1 en "esquema + estructura" y "pedidos + consumidores": el backend queda a medias entre entregas y los tests de integridad se demoran; (d) una sola entrega: revisión imposible.
- **Recomendación**: (a). Orden de despliegue: `020` a mano antes del backend nuevo; el body es aditivo (items sin `children` siguen válidos para productos simples y para combos fijos, que el servidor expande), así que un cliente viejo puede pedir combos fijos pero no configurables; se recomienda desplegar E1–E3 juntas para que la experiencia sea completa.
- **Efectos**: cada entrega con sus tests y revisión; E4 cierra HU-40/TC-375+ y marca F6 en el plan.
- **Impacto**: planificación; F7 arranca después de F6 validada (dependencia de entidades completas, `catalogo-avanzado.md:60`).
- **Riesgos**: E1 es la de mayor blast radius (place-order + catálogo + consumidores); si E2/E3 se demoran, los combos configurables quedan imposibles de pedir desde el cliente viejo (despliegue conjunto mitiga); los combos fijos degradan mejor que los grupos obligatorios de F5 porque el servidor expande la composición.

## 10. Partición en entregas (APROBADA en F6-D-11)

| Entrega | Contenido | Tamaño |
| --- | --- | --- |
| E1 | Script `020` (tablas `combo_slots`/`combo_slot_items`, `products.product_type`, índices, comentarios, actualización de comentarios de `order_items`); `Product.product_type`/`combo` (lectura/escritura con reemplazo atómico); catálogo público con estructura inline, filtrado de agotados y ETag; `placeOrder` con expansión de fijos, validación de slots y opciones de hijos, cálculo de tres niveles y conteo extendido; DTO de pedido (`children`, clave canónica, topes); errores nuevos; WhatsApp jerárquico profundidad 2; detalle jerárquico; métricas con tests de filtro; borrado de producto protegido (409); tests backend (unit + repositorios simulados + integridad RNF-001). | L-XL |
| E2 | Backoffice mobile: tipos y normalización de `admin-api`; selector de tipo y sección "Combo" del editor (hijos fijos, slots de elección, picker de productos, avisos de hijo compartido); alta de órdenes con configuración de combo y precio congelado completo; detalle de pedido con tres niveles; manejo de errores nuevos (409 de borrado, 400/409 de pedido); tests espejo. | L |
| E3 | Autopedido mobile: `api.ts` con estructura de combo y normalización defensiva; hoja de combo (composición, slots, modificadores por hijo, upgrade); carrito con identidad compuesta, reevaluación, conteo de líneas y persistencia; confirm con errores nuevos; tarjeta "Desde" y distintivo de combo; tests espejo. | L |
| E4 | Docs: `api.md`, `modelo-datos.md` (6.2, 6.6, 6.26–6.27, 7, 8), `testing.md` (HU-40, TC-375+), `catalogo-avanzado.md` (estado de F6 y decisiones cerradas, respetando los cambios del usuario). | S-M |

## 11. Riesgos y casos borde

| Riesgo / caso borde | Impacto | Mitigación |
| --- | --- | --- |
| Combo como hijo de otro combo (profundidad 3) | Rompe el modelo reservado por F5 y multiplica líneas | Validación al guardar (422) y al pedir (400); hijos solo `product_type = 'simple'` (F6-D-4) |
| Hijo agotado en el local o fuera de franja | Combo inconsistente o pedido que el local no puede preparar | Regla de combo no disponible en catálogo y `placeOrder` (F6-D-5); 409 `child_unavailable` con detalle del hijo |
| Slot de elección sin items disponibles suficientes | Combo imposible de pedir | Se oculta el combo si no se alcanza `min_select`; aviso en el editor (patrón F5 de grupo obligatorio sin opciones) |
| Hijo con grupo obligatorio sin opciones activas | El combo queda imposible de pedir (la deuda de F5 se propaga) | Aviso no bloqueante en el editor que liste los hijos bloqueados; 400/409 claro al confirmar |
| Borrar un producto hijo en uso | Combo desconfigurado en silencio | FK `RESTRICT` + 409 `PRODUCT_IN_COMBO_USE` (F6-D-8); pedidos históricos con snapshot intacto |
| Cambiar la composición fija con carritos abiertos | El cliente agregó una composición y el servidor expande otra | Se cobra lo vigente al registrar (criterio F3); el carrito reevalúa contra el catálogo y marca la línea si la estructura cambió |
| Precio del hijo suelto cambia | El comercio espera que cambie el combo | El combo cobra su precio + recargos de estructura; convención documentada en el editor (F6-D-2) |
| Cantidad hija y de opción multiplicadas | Inserción rechazada o desborde | Peor caso 10 × 50 = 500 (hijo) y 10 × 500 = 5000 (opción), dentro de SMALLINT; tests de borde (sección 2) |
| Tope de 500 líneas con combos | Pedido rechazado por `lines_limit` | Conteo extendido en servidor y cliente; topes de estructura acotados; se revisa con uso real (F6-D-6) |
| Payload del catálogo crece con estructura inline | Latencia y presupuesto Lighthouse (≤ 2 MB) | Topes 8×20; solo lo asignado; lecturas por lote; medición k6/Lighthouse en E1; la deuda de medición de F5 continúa |
| Carrera: hijo agotado o estructura editada entre catálogo abierto y confirmación | Pedido rechazado o cobro incorrecto | Validación dentro de la transacción; 409 con carrito intacto; fetch único es deuda conocida (F2/F3/F5) |
| WhatsApp con muchas partes por combos | Mensaje largo, más partes de 1500 | Algoritmo de split intacto; tests de partes; formato de hijos compacto (diseño) |
| E1 desplegada sin E2/E3 | Cliente viejo no puede pedir combos configurables | Despliegue conjunto recomendado; los combos fijos sí se pueden pedir (expansión en servidor) |
| Scripts `017`–`019` no aplicados en el entorno de F6 | `020` y el backend asumen F4/F4.1/F5 | Aplicar en orden antes de `020`; verificar `pg_constraint` de `order_items` (nombres de F5) |
| Estado del plan desactualizado | Confusión sobre qué está commiteado | Hallazgo registrado al inicio; E4 actualiza el estado respetando los cambios sin commitear del usuario |

## 12. Estrategia de pruebas preliminar

### Backend

- `backend/test/products/`: estructura de combo en `POST`/`PATCH` (reemplazo atómico, orden = `sort_order`, `null` → 400); validaciones (hijo de otro tenant → 404, hijo combo → 422, slot fijo con reglas inválidas → 422, topes → 400, combo sin slots → 422); borrado de hijo en uso → 409; borrado de combo cascadea estructura; `get-public-catalog` con estructura inline (solo items no agotados, combos bloqueados excluidos, orden canónico, ETag estable al avanzar el reloj y cambiante al editar estructura/hijos/agotado); lecturas por lote sin N+1.
- `backend/test/orders/`: `place-order` con combos — expansión de fijos, validación de slots (400 por cada razón nueva), opciones de hijos y del combo, cálculo de tres niveles con reloj fijo (integridad RNF-001: total = suma de líneas), numeración depth-first con `parent < line`, duplicado exacto con hijos, tope 500 con expansión, 409 `child_unavailable` (hijo agotado y fuera de franja) y fases excluyentes; `insertItems` por lote con profundidad 2; `items_count` cuenta el combo como un ítem; detalle jerárquico; pedidos viejos sin backfill.
- `backend/test/orders/whatsapp-message.spec.ts`: hijos indentados, opciones de hijo a profundidad 2, partes de 1500 con combos.
- `backend/test/metrics/`: top productos incluye combos (líneas `product`) y excluye hijos y opciones; revenue del combo = base × cantidad.
- `backend/test/roles/route-permissions.spec.ts`: sin permisos nuevos; el empleado lee estructura vía `products:read` y no puede editar combos.

### Mobile

- Reglas puras (extensión de `cart-rules`/`option-rules` o módulo nuevo de combos, a definir en diseño): identidad compuesta con hijos, unitario completo congelado, reevaluación con estructura cambiada, conteo de líneas con fijos expandidos, `parseCart` con carrito viejo, validación espejo de slots y opciones de hijos, `orderRows` con profundidad 0/1/2.
- `admin-api.test.ts` y `api.test.ts`: tipos y normalización defensiva de la estructura (slot malformado se descarta, item sin producto se descarta, etc., patrón F5).
- `new-order-reducer.test.ts` y `admin-order-rules.test.ts`: congelado completo, manejo de errores nuevos.
- La UI (sección Combo del editor, hoja de combo, detalle a tres niveles) queda manual (revisión visual a 360 px).

### Manuales y documentación

- Script `020` dos veces sobre base limpia y con datos (productos existentes quedan `simple`, pedidos existentes intactos, catálogo de un local sin combos con cuerpo y ETag idénticos tras el script solo).
- Concurrencia: dos `PATCH /products` del mismo combo (lock de fila existente); borrado de hijo mientras se edita el combo.
- Medición k6/Lighthouse del catálogo con combos (peor caso de topes) antes de cerrar E1.
- `docs/testing.md`: HU-40 y TC-375+ con el criterio de F5 (feliz, negativa, límite, estrés; manuales marcados: base real, concurrencia, UI, medición).

## 13. Supuestos explícitos (SUPUESTOS, a confirmar)

1. F5 está implementada y commiteada (verificado en `git log`: `e795e20`, `8d9cd23`, `7294c85`); F6 se analiza sobre ese código. El script `019` se asume aplicado en la base de desarrollo (aplicación manual documentada, `docs/modelo-datos.md:1096`); `020` lo asume.
2. "Upgrade" del plan se interpreta como slot de elección con opción preseleccionada (`is_default`), no como modificador F5 ni como reemplazo físico del hijo — RESUELTO en F6-D-3 (aprobada con modificación).
3. La cantidad del hijo la define el comercio en la estructura (1 a 10), no el cliente al pedir; se escala en F6-D-4. Si el negocio quiere cantidad libre por hijo, se reabre.
4. Un combo no puede ser hijo de otro combo (profundidad máxima 2); el plan excluye modificadores anidados y el modelo de F5 reservó profundidad 2 (`catalogo-avanzado-f5-analisis.md:120-121`).
5. Los hijos cuelgan del tenant (como el catálogo tras F4/D2); lo único por local sigue siendo el agotado (D10). No hay estructura de combo por local ni por menú (el combo se ofrece por menú como cualquier producto; sin override por menú, patrón F5-D-8).
6. No hay KDS, facturación, modalidad de entrega, sugeridos, IDs externos ni atributos de edad/tiempo en el repo (búsquedas verificadas); los temas se descartan o van al backlog (sección 7).
7. El próximo script libre es `020` y se aplica a mano antes de desplegar el backend nuevo; no se proponen permisos nuevos (reutiliza `products:*`).
8. Los topes propuestos (8 slots por combo, 20 items por slot, cantidad de hijo 1 a 10, 500 líneas totales) son valores de partida para el diseño, no requisitos del plan.
9. No existe `AGENTS.md` raíz; el contrato de handoff se toma de la consigna de la tarea (igual que F5).
10. La nota libre por línea está rechazada por el usuario (F5-N8) y no se reabre en F6.

## 14. Criterios de aceptación preliminares

1. Script `020` idempotente y seguro de correr a mano (`--single-transaction`): crea `combo_slots` y `combo_slot_items` con CHECKs nombrados, FKs (`CASCADE` al combo, `RESTRICT` al producto hijo, tenant sin cascade), índices y comentarios; agrega `products.product_type` con default `simple`; actualizar los comentarios de `order_items` es opcional y repetible; correrlo dos veces no cambia nada; los productos existentes quedan `simple`, los pedidos existentes se leen igual y el catálogo de un local sin combos mantiene cuerpo y ETag idénticos (con el script solo, sin el backend nuevo).
2. `POST`/`PATCH /products` aceptan y devuelven `product_type` y `combo`; reemplazo atómico bajo el `FOR UPDATE` existente; `null` en `PATCH` → 400; hijo de otro tenant → 404; hijo combo → 422; combo sin slots → 422; topes → 400; cambiar a `simple` borra la estructura.
3. `DELETE /products/:id` de un hijo referenciado por combos → 409 `PRODUCT_IN_COMBO_USE` sin tocar la estructura; borrar un combo borra su estructura en cascada y los pedidos históricos conservan snapshots.
4. Catálogo público: `combo` inline por producto (null en simples), solo items no agotados, combos bloqueados por agotado excluidos, orden canónico, payload sin campos de tiempo, ETag estable al avanzar el reloj y cambiante al editar estructura/hijos/agotado; lecturas por lote sin N+1; presupuesto de perf medido o deuda registrada.
5. Pedido (pública y backoffice): el servidor expande los slots fijos, valida slots de elección y opciones de hijos y del combo, calcula combo = vigente F3, hijo = recargo × (cantidad item × cantidad combo), opción = delta × cantidad de su padre inmediato; total = suma de todas las líneas en centavos; precios y cantidades del body descartados; duplicado exacto con hijos → 400; 400 `INVALID_OPTIONS` extendido y 409 `child_unavailable` documentados; carrito intacto ante 409; tope 500 con conteo de expansión.
6. `order_items`: líneas `combo_child` con `product_id` del hijo y snapshot de nombre, opciones del hijo bajo la línea del hijo, numeración depth-first de tres niveles sin nueva migración; `items_count` cuenta el combo como un ítem; detalle y WhatsApp muestran la jerarquía; Mercado Pago sin cambios; métricas de top productos solo líneas `product`.
7. Autopedido: hoja de combo con composición fija, slots de elección, modificadores por hijo y upgrade; carrito con identidad compuesta (no fusiona configuraciones distintas), reevaluación completa y persistencia; confirm maneja los errores nuevos; tarjeta "Desde" cuando hay recargos premium.
8. Backoffice: selector de tipo, sección "Combo" del editor con avisos de hijo compartido y de hijos bloqueados, alta de órdenes con configuración de combo y precio congelado completo, detalle a tres niveles; el empleado lee la estructura vía `products:read` y no puede editarla.
9. Tests unit backend y espejo mobile, casos de uso con reloj fijo e integridad del total (RNF-001) con combos fijos, configurables y upgrade; `docs/testing.md` con HU-40 y TC-375+; lo que requiere base real, concurrencia o revisión visual queda marcado como manual.
10. Los temas del plan quedan resueltos o descartados explícitamente (sección 7): disponibilidad de hijos como regla (F6-D-5); estación de cocina, IVA, sugeridos, IDs externos y edad/tiempo descartados con fundamento; nota por línea citada como F5-N8 rechazada; modalidad de entrega verificada como inexistente en `orders` y enviada al backlog.
