# Catálogo avanzado, F5: análisis de variantes y modificadores (grupos de opciones)

Estado: análisis aprobado; decisiones F5-D-1 a F5-D-11 aprobadas por el usuario con la recomendación de cada una. Diseño aprobado e implementado en E1–E4 (código revisado por una revisión independiente, sin commitear; pendiente de validación del usuario). Plan general en `docs/pendientes/catalogo-avanzado.md`; F5 depende de F3 (precios condicionados, implementada y commiteada) y se apoya en F4/F4.1 (menús por tenant, implementadas, revisadas y commiteadas: F4 en `514c5c8`, `6567b7c`, `522f587` y `c7a0a8a`; F4.1 en `386e943`, `5c0338f` y `0ad52f6`). Reutiliza la forma de análisis de F2, F3, F4 y F4.1. Tamaño preliminar del plan: L-XL (`catalogo-avanzado.md:58`).

Nota sobre la aplicación de scripts: los scripts SQL se aplican **a mano** (no con `db:apply`), con backup previo y `psql -v ON_ERROR_STOP=1 --single-transaction` (`docs/modelo-datos.md:958-976`). El último aplicado es `018_menu_categories.sql` (`docs/modelo-datos.md:974`); el próximo libre es `019`. El runner compara checksum SHA-256 y prohíbe editar scripts aplicados (`backend/scripts/db/plan-scripts.ts:9-25`, citado en F4), así que `019` no toca ningún script anterior.

Nota sobre el contrato de handoff: no existe `AGENTS.md` en la raíz del repo (solo `mobile/AGENTS.md`, que es de pautas Expo). El reporte YAML final usa los campos listados en la consigna de la tarea (sección 6 referida por el orquestador).

## 1. Situación actual (HECHOS verificados antes de F5)

### Catálogo, precios y menús

- `Product` es entidad de tenant: `product_id`, `category_id`, `name`, `description`, `price` (base), `image_path`, `sku`, `tags`, `slots`, `prices`, `sold_out?` (`backend/src/products/domain/product.entity.ts:4-22`). F4 quitó `store_id`, `is_available` y `sort_order` (`docs/modelo-datos.md:973`).
- El precio base sigue en `products.price NUMERIC(12,2) NOT NULL CHECK (price > 0)` (`database/scripts/001_schema.sql:117`); los condicionados viven en `product_prices`/`product_price_slots` (script `016`, `docs/modelo-datos.md:972`). El helper `effectivePriceAmount` devuelve el condicionado que aplica o el base; `groupPricesByProduct` agrupa las lecturas por lote (`backend/src/orders/application/place-order.ts:3,62,84-90`). D4: a lo sumo un condicionado aplica por producto y momento (`catalogo-avanzado.md:87`).
- Disponibilidad F2: franjas de producto y categoría con forma `{days,start,end}`, `[start,end)`, zona IANA del local; `placeOrder` las evalúa con `isAvailableAtLocalParts` y la hora local calculada una sola vez (`place-order.ts:2,51-61,64-77`).
- Menús F4/F4.1: el catálogo público lee `findCatalog` con `JOIN menu_stores/menu_items/products/categories`, `LEFT JOIN menu_categories` (nombre y orden efectivos por `COALESCE`) y `LEFT JOIN product_store_sold_out` excluyendo agotados (`backend/src/products/infraestructure/postgre-product.repository.ts:85-98`). Tope de 200 productos por menú en `PUT /menus/:id/items` (`backend/src/menus/api/dto/menu.dto.ts:30-36`, `docs/modelo-datos.md:973`).
- Agotado por local: `product_store_sold_out`, ausencia de fila = disponible (`docs/modelo-datos.md:908-925`); `placeOrder` descuenta el producto agotado con `reason: 'unavailable'` y el que no está en el menú con `reason: 'not_found'` (`place-order.ts:37-47`; `backend/src/orders/infraestructure/postgre-order.repository.ts:14-26`).
- SKU único por tenant sin distinguir mayúsculas: `ux_products_tenant_sku (tenant_id, lower(sku)) WHERE sku IS NOT NULL` (`database/scripts/003_products_gluten_free_sku.sql:8`). No hay SKU por variante ni por opción.
- Catálogo público: `PublicProduct` = `product_id, name, description, price, image_url, tags, slots, prices` (`backend/src/products/application/get-public-catalog.use-case.ts:11-15`); etiquetas, franjas y precios se cargan en lecturas por lote separadas, sin N+1 (`:42-53,91-161`). El payload no depende del tiempo.
- ETag del catálogo: SHA-1 del cuerpo JSON, `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug`, 304 con `If-None-Match` (`backend/src/products/api/public-catalog.controller.ts:10,26-34`). Contrato documentado en `docs/api.md:1314-1355`.
- Permisos: el empleado tiene `stores:read`, `categories:read`, `products:read`, `orders:read`, `orders:update` (`database/scripts/001_schema.sql:394-400`) más `orders:create` y `products:availability` sembrados después (`010`, `017_menus.sql:136-154`). Los módulos nuevos siembran sus permisos en su propio script y el controlador los exige con `@RequirePermissions` (patrón `backend/src/menus/api/menus.controller.ts:26-72`).
- Validación de producto: DTO con regex de precio `^[0-9]{1,7}(\.[0-9]{1,2})?$` y `IsDefinedIfSent` para que `null` en `PATCH` dé 400 (`backend/src/products/api/dto/product.dto.ts:11,13,107-113`); los casos de uso validan precios, franjas y etiquetas antes de la transacción (`create-product.use-case.ts:23-44`, `update-product.use-case.ts:32-74`); la edición bloquea la fila del producto con `SELECT ... FOR UPDATE` (F3-D-6, `docs/pendientes/catalogo-avanzado-f3-diseno.md:308-314`).

### Pedidos y `order_items`

- `order_items` es plana: PK compuesta `(order_id, line_number SMALLINT >= 1)`, `tenant_id`, `product_id UUID NULL` con FK `ON DELETE SET NULL`, `product_name VARCHAR(80) NOT NULL` (snapshot), `unit_price NUMERIC(12,2) NOT NULL CHECK (unit_price > 0)`, `quantity SMALLINT CHECK (quantity BETWEEN 1 AND 50)`, `line_total GENERATED ALWAYS AS (unit_price * quantity) STORED` (`database/scripts/001_schema.sql:209-220`; `docs/modelo-datos.md:581-600`). No admite opciones ni líneas hijas.
- `placeOrder` (núcleo compartido del alta pública y del backoffice) corre en una transacción: valida menú/agotado, luego franjas, calcula `unit_price` vigente por línea, `line_total` en centavos enteros y `total` como suma (`place-order.ts:32-100`); inserta las líneas sin `line_total` (columna generada) una por una en un bucle (`postgre-order.repository.ts:101-110`). Los precios del body se descartan (RNF-001, `docs/api.md:1390`).
- Body de creación: `items` de 1 a 50 líneas, `quantity` entera de 1 a 50, **`@ArrayUnique` por `product_id`** (un mismo producto no puede repetirse) (`backend/src/orders/api/dto/create-order.dto.ts:7-26`; `docs/api.md:1379,1192`). El alta de backoffice agrega `store_id` y comparte las reglas (`create-order.dto.ts:51-54`).
- 409 `PRODUCTS_UNAVAILABLE` con `details[].reason: 'not_found' | 'unavailable' | 'out_of_schedule'`, fases excluyentes, sin guardar ni consumir número (`docs/api.md:1431-1439`; `place-order.ts:37-80`).
- `items_count` del listado cuenta **todas** las filas de `order_items` (`postgre-order.repository.ts:115`); el detalle lee las líneas planas ordenadas por `line_number` (`:186-191`; `backend/src/orders/domain/order.repository.ts:102-113`).

### Consumidores del snapshot

- WhatsApp: cada línea se formatea `"{quantity} x {product_name} — {line_total}"` (`backend/src/orders/domain/whatsapp-message.ts:53`), con división golosa en partes de 1500 caracteres (`:3,18-40`). No hay jerarquía.
- Mercado Pago: el checkout envía **un único item** con el total de la orden para que `total_amount` coincida con la suma de items (C4) (`backend/src/payments/application/create-mercadopago-checkout.use-case.ts:72-73`). No discrimina líneas.
- Métricas: `TOP_PRODUCTS_SQL` agrupa **todas** las filas de `order_items` por `product_name` y suma `quantity` y `line_total` (`backend/src/metrics/infraestructure/postgre-metrics.repository.ts:48-55,103-105`). El resto de las métricas usa `orders.total`, no las líneas.
- No hay KDS ni módulo de notificaciones que consuma `order_items`: búsqueda de `kds` y `notification` en el repo sin resultados relevantes (solo el webhook de Mercado Pago, que usa `orders`, no las líneas). Los consumidores son exactamente: repositorio de órdenes (inserción, conteo, detalle), métricas (top productos), WhatsApp y el mobile.
- Presupuesto de performance: k6 p95 < 500 ms y errores < 1% (`perf/README.md:3-10`); Lighthouse con peso total ≤ 2 MB y LCP ≤ 2,5 s (`perf/README.md:38`). Metas pendientes de medir (sin staging).

### Mobile

- Autopedido: `CartLine` = `{ productId, name, priceCents, imageUrl, quantity }` (`mobile/src/lib/cart-rules.ts:9-15`); `addLine` **fusiona por `productId`** (`:36-39`), congela `priceCents` al agregar (`:44`), `reevaluatePrices` reevalúa contra el catálogo y el reloj (`:76-88`), `quantityByProduct` indexa por `productId` (`:93-95`), `toOrderItems` envía solo `{product_id, quantity}` (`:97-99`) y `parseCart` valida la forma persistida en `localStorage` (`:101-116`). `MAX_QUANTITY = 50`, `MAX_LINES = 50` (`:6-7`).
- Hoja de detalle del autopedido: `DetailProduct` sin opciones; total = `price × quantity`; footer con stepper y botón Agregar (`mobile/src/components/ui/mostrador/product-detail-sheet.tsx:16-31,76,156-163`). La tarjeta recibe el precio vigente ya formateado (`mobile/src/components/catalog/catalog-view.tsx:95,113`; `mobile/src/components/ui/mostrador/product-card.tsx:14,188`).
- Carrito y confirm: el carrito muestra `priceCents × quantity` por línea (`mobile/src/app/[tenantSlug]/[storeSlug]/cart.tsx:67-68`); el total de "¡Listo!" sale de la respuesta 201 (F3, `docs/pendientes/catalogo-avanzado-f3-analisis.md:12`).
- Backoffice: `Product`/`ProductInput` espejo con `tags`, `slots`, `prices` (`mobile/src/lib/admin-api.ts:19-47`); `OrderItem` plano `{line_number, product_name, quantity, line_total}` (`:217`); el detalle de pedido renderiza las líneas planas y el listado muestra `items_count` (`mobile/src/components/order-card.tsx:70,101-109`). El editor de producto tiene secciones Información, Precios, Imagen, Etiquetas y Horarios (`mobile/src/components/product-editor.tsx:328,366-368,448,469,509-511`); el tab Catálogo tiene el toggle de agotado por local (`mobile/src/app/admin/(tabs)/catalogo/index.tsx:181`). El alta de órdenes reutiliza `cart-rules` con `newOrderReducer` y congela el precio vigente (`mobile/src/lib/new-order-reducer.ts:31-38`).
- Fetch único del catálogo: un cambio de configuración no llega a un cliente abierto hasta recargar (`mobile/src/context/CatalogDataContext.tsx:27-35`); deuda ya registrada en F2/F3.

### Tests y documentación

- Tests backend existentes relevantes: `backend/test/orders/{place-order,create-order.use-case,create-backoffice-order.use-case,create-order.dto,whatsapp-message,postgre-order.repository}.spec.ts`, `backend/test/products/{products.use-cases,postgre-product.repository,get-public-catalog.use-case,public-catalog-cache,price-dto}.spec.ts`, `backend/test/metrics/postgre-metrics.repository.spec.ts`, `backend/test/shared/{pricing,schedule,availability}.spec.ts`, `backend/test/menus/*`. Espejos mobile en `mobile/src/lib/*.test.ts` (`cart-rules`, `price-rules`, `admin-order-rules`, etc.).
- `docs/testing.md`: 357 casos definidos; último HU = HU-38 (F4.1), último TC = TC-357 (`docs/testing.md:150,530`). F5 propone HU-39 y TC-358+.
- `docs/modelo-datos.md` sección 8: scripts idempotentes, sin `BEGIN/COMMIT` interno, aplicados a mano; `018` es el último aplicado (`:974`).

### Deuda encontrada (preexistente, relevante para F5)

1. `insertItems` inserta una fila por consulta en un bucle (`postgre-order.repository.ts:102-110`): con líneas hijas la cantidad de filas por pedido se multiplica; conviene un `INSERT` por lote (`unnest`) en F5.
2. `items_count` cuenta todas las filas (`postgre-order.repository.ts:115`): con hijas contaría opciones como ítems; debe filtrar líneas padre.
3. `@ArrayUnique` por `product_id` (`create-order.dto.ts:23`): impide pedir el mismo producto con opciones distintas, requisito explícito de F5.
4. `CHECK (unit_price > 0)` (`001_schema.sql:215`): impide opciones de recargo 0 (quitar ingredientes, opciones incluidas).
5. `CHECK (quantity BETWEEN 1 AND 50)` (`001_schema.sql:216`): impide la cantidad de una línea hija cuando es `cantidad_opción × cantidad_padre` (p. ej. 50 × 2 = 100).
6. `TOP_PRODUCTS_SQL` sin filtro de tipo de línea (`postgre-metrics.repository.ts:48-55`): las opciones aparecerían como "productos más vendidos" con cantidades y revenue inflados.
7. Identidad de línea del carrito solo por `productId` (`cart-rules.ts:36,93-95`): fusiona configuraciones distintas.
8. WhatsApp y detalle de pedido con formato plano (`whatsapp-message.ts:53`, `order-card.tsx:101-109`): no muestran jerarquía.
9. Fetch único del catálogo (`CatalogDataContext.tsx:27-35`): cambios de grupos/opciones no llegan al cliente abierto; el servidor protege el cobro (igual que F2/F3).

## 2. Modelo propuesto de grupos y opciones (RECOMENDACIÓN, sujeta a F5-D-1 a F5-D-4)

Tres tablas nuevas, todas de tenant (como el catálogo tras F4), en el script `019`:

- `option_groups (group_id UUID PK, tenant_id UUID NOT NULL FK sin cascade, name VARCHAR(80), kind VARCHAR(10) CHECK IN ('variant','modifier'), selection_type VARCHAR(10) CHECK IN ('single','multiple'), min_select SMALLINT >= 0, max_select SMALLINT >= 1, created_at, updated_at)`. Reglas: `min_select <= max_select`; `single` implica `max_select = 1`; **obligatorio se deriva de `min_select >= 1`** (sin columna `is_required` que pueda contradecir a `min_select`). `kind = 'variant'` fuerza `single` y `min_select = max_select = 1` (ver sección 3).
- `options (option_id UUID PK, group_id UUID NOT NULL FK ON DELETE CASCADE, tenant_id UUID NOT NULL FK sin cascade, name VARCHAR(80), price_delta NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (price_delta >= 0), is_default BOOLEAN NOT NULL DEFAULT FALSE, max_quantity SMALLINT NOT NULL DEFAULT 1 CHECK (max_quantity BETWEEN 1 AND 10), is_active BOOLEAN NOT NULL DEFAULT TRUE, sort_order INTEGER NOT NULL DEFAULT 0, created_at, updated_at)`. `price_delta` viaja como string de 2 decimales (misma regex que `price`). A lo sumo una opción `is_default` por grupo (validado en la aplicación). `max_quantity = 1` = opción no cuantificable; `> 1` = se puede pedir hasta esa cantidad por unidad del padre ("cantidad por opción").
- `product_option_groups (product_id UUID FK ON DELETE CASCADE, group_id UUID FK ON DELETE CASCADE, tenant_id UUID FK sin cascade, sort_order INTEGER, PK (product_id, group_id))`: asignación reutilizable con orden por producto. El orden del arreglo al guardar es el `sort_order` (patrón `menu_items`). Sin overrides de reglas por producto en F5 (las reglas viven en el grupo; si un producto necesita otras reglas, se crea otro grupo).

Índices: `ix_option_groups_tenant (tenant_id)` para el listado del backoffice; `ix_options_group (group_id)` e `ix_product_option_groups_group (group_id)` para lecturas por lote y comprobación `CASCADE`/`RESTRICT`. Comentarios `COMMENT ON` repetibles como en `015`–`018`.

Semántica propuesta:

- **Selección única/múltiple**: `single` = a lo sumo una opción del grupo por unidad del padre; `multiple` = hasta `max_select` opciones distintas. `min_select` cuenta opciones distintas elegidas (no cantidades).
- **Recargo**: `price_delta >= 0`. "Quitar ingrediente" es una opción normal con `price_delta = 0` (p. ej. "Sin cebolla" en un grupo múltiple "Quitar ingredientes"), sin tipo especial de grupo. Los negativos quedan excluidos en F5 (ver F5-D-3).
- **Opción por defecto**: `is_default` es una conveniencia de UI (pre-selección en la hoja); el servidor **no** completa selecciones faltantes: el body debe traer todas las elecciones explícitas (ver F5-D-6).
- **Opción inactiva**: `is_active = false` la oculta del catálogo público y el servidor la rechaza al pedir; se conserva para no romper la edición ni el historial (el snapshot de `order_items` ya es independiente).
- **Texto libre vs referencia a producto**: las opciones de F5 son texto + recargo, sin `product_id`. D1 (combos e hijos son productos) se satisface en F6 con la estructura de combos y con `line_type = 'combo_child'` ya previsto en `order_items` (ver F5-D-4 y sección 4).
- **Topes propuestos** (DTO, 400): 10 grupos por producto, 20 opciones por grupo, `max_quantity` 1 a 10, nombres de 1 a 80 caracteres con trim. Acotan el payload del catálogo y la cantidad de líneas hijas por pedido.

## 3. Variantes (RECOMENDACIÓN, sujeta a F5-D-2)

- **Variante = grupo de opciones especial**, no entidad propia: `kind = 'variant'`, selección única y obligatoria (`min_select = max_select = 1`), a lo sumo **un** grupo de variantes por producto (validado al asignar). Reutiliza toda la maquinaria de grupos, opciones, asignación, snapshot y líneas hijas; una entidad propia duplicaría reglas y contratos (mismo argumento de D1 para combos).
- **Precio diferencial, no absoluto**: `products.price` sigue siendo el precio de referencia (F3-D-1 intacto) y cada variante suma su `price_delta >= 0`. El comercio carga el base como el precio de la variante más chica (o la de referencia) y las demás como diferenciales. El precio de la variante = precio vigente del producto (F3) + delta.
- **Interacción con F3/D4**: el happy hour y los promocionales siguen siendo por producto y aplican al base; el delta de la variante se suma después. Ejemplo: base 1500, happy hour 900, grande +500 → se cobra 1400. D4 no se toca (a lo sumo un condicionado por producto y momento); no hay precios condicionados por variante en F5. La alternativa (precio absoluto por variante) obligaría a modelar condicionados por opción o a ignorarlos en las variantes, rompiendo la predictibilidad de D4.
- **Interacción con SKU**: el SKU sigue siendo único por tenant a nivel producto (`003:8`); las variantes no tienen SKU propio en F5. Si el comercio necesita SKU por tamaño, es una extensión posterior (no se propone ahora).
- **Tarjeta y hoja**: la tarjeta de un producto con variantes muestra el precio vigente de referencia con prefijo "desde" (copy a definir en E3); la hoja abre con la variante por defecto pre-seleccionada (o la primera si no hay default) y no deja agregar sin variante elegida. El precio mostrado en la hoja se recalcula al cambiar la variante.

## 4. Forma de `order_items` según D8 (RECOMENDACIÓN, sujeta a F5-D-5)

D8 aprobada (`catalogo-avanzado.md:91`): líneas padre e hijas en la misma tabla, cada opción elegida y cada hijo de combo es una línea que apunta a su padre, con snapshot de nombre y precio; total = suma de líneas; pedidos viejos quedan como líneas sin hijas. Se diseña completo en F5 (opciones **y** combos) para cambiar `order_items` una sola vez.

Columnas nuevas (script `019`, todas `ADD COLUMN IF NOT EXISTS`):

| Columna | Tipo | Nulo | Restricción | Uso |
| --- | --- | --- | --- | --- |
| `line_type` | VARCHAR(15) | no, DEFAULT `'product'` | CHECK `IN ('product','option','combo_child')` | Discrimina la línea. Las filas existentes quedan `'product'` por el default. `combo_child` queda reservado para F6 (sin uso en F5). |
| `parent_line_number` | SMALLINT | sí | FK compuesta `(order_id, parent_line_number)` → `order_items(order_id, line_number)` `ON DELETE CASCADE`; CHECK `parent_line_number IS NULL OR parent_line_number < line_number` | Línea padre. NULL = línea de producto (o combo en F6). El CHECK impide ciclos y garantiza que el padre se numera antes que sus hijas. |
| `group_id` | UUID | sí | FK `option_groups` `ON DELETE SET NULL` | Trazabilidad del grupo; el snapshot viaja en `group_name`. |
| `group_name` | VARCHAR(80) | sí | CHECK `line_type <> 'option' OR group_name IS NOT NULL` | Snapshot del nombre del grupo. |
| `option_id` | UUID | sí | FK `options` `ON DELETE SET NULL` | Trazabilidad de la opción; el nombre se snapshotiza en `product_name`. |

Cambios a columnas existentes:

- `unit_price`: reemplazar el CHECK `> 0` por `>= 0` (opciones de recargo 0). El nombre por defecto de la constraint en `001` es `order_items_unit_price_check` (CHECK sin nombre, `001_schema.sql:215`); `019` la elimina con `DROP CONSTRAINT IF EXISTS` y agrega una nombrada (`ck_order_items_unit_price`), patrón del bloque `DO` de `014`.
- `quantity`: reemplazar `BETWEEN 1 AND 50` por `>= 1` (`order_items_quantity_check` → `ck_order_items_quantity`). El tope 1 a 50 de las líneas de producto lo sigue imponiendo el DTO (`create-order.dto.ts:11-14`); las hijas pueden superarlo porque su cantidad es `cantidad_opción × cantidad_padre` (tope acotado por aplicación: 50 × 10 = 500).
- `product_name` **conserva el nombre de columna** y pasa a ser el snapshot genérico de nombre: del producto en líneas `product`/`combo_child`, de la opción en líneas `option`. Renombrarla a `item_name` tocaría todos los consumidores sin necesidad concreta; se actualiza el `COMMENT ON`.
- `line_total` sigue siendo `GENERATED ALWAYS AS (unit_price * quantity) STORED`: sirve para los tres tipos de línea y nunca se desfasa.

Semántica de cálculo y numeración:

- **Línea padre (`product`)**: `unit_price` = precio vigente del producto (F3, **sin** el delta de variante); `quantity` = la del body (1 a 50); `product_id` y `product_name` como hoy.
- **Línea hija (`option`)**: una por cada opción elegida (la variante incluida). `unit_price` = `price_delta` snapshot; `quantity` = `cantidad_elegida_de_la_opción × quantity_del_padre` (semántica por unidad: 2 pizzas con doble queso → hija con cantidad 4); `product_name` = nombre de la opción; `group_name` = nombre del grupo; `product_id` NULL. `line_total` = delta × cantidad hija.
- **Total** = suma de `line_total` de **todas** las líneas (padre + hijas), en centavos enteros como hoy (`place-order.ts:17-19,100`). El delta de la variante se cobra vía su línea hija, no en el padre: no hay doble conteo.
- **Numeración depth-first**: padre `n`, sus hijas `n+1..n+k`, siguiente padre `n+k+1`. La lectura `ORDER BY line_number` (ya existente) agrupa naturalmente cada padre con sus hijas; WhatsApp, detalle y métricas no necesitan joins recursivos.
- **Profundidad**: F5 usa un nivel (producto → opción). F6 podrá usar dos (combo → hijo → opción, porque los hijos tienen sus propios modificadores, `catalogo-avanzado.md:33`); el CHECK `parent < line` ya lo permite y la aplicación valida la profundidad máxima. No se agrega columna de profundidad.
- **Hijo de combo (F6, reservado)**: `line_type = 'combo_child'`, `product_id` = producto hijo (D1), `unit_price` = recargo del hijo (0 si incluido), `quantity` = cantidad del hijo × cantidad del combo, `parent_line_number` = línea del combo. Las opciones del hijo cuelgan de la línea del hijo. **No haría falta otra migración de `order_items` en F6**: las columnas y CHECKs ya lo cubren; F6 solo agrega las tablas de estructura de combos.
- **Pedidos viejos**: quedan con `line_type = 'product'`, `parent_line_number NULL`, `group_*`/`option_*` NULL; se leen exactamente como hoy. Sin backfill de datos.
- **`items_count`** pasa a contar solo `line_type = 'product'` (`postgre-order.repository.ts:115`): el significado "cantidad de ítems pedidos" no cambia con las hijas.
- **Inserción por lote**: `insertItems` pasa a un solo `INSERT ... SELECT unnest(...)` (patrón `replaceSlots` de F2) en lugar del bucle actual, porque las filas por pedido se multiplican.
- **Tope de líneas por pedido** (propuesto, DTO 400): 50 líneas de producto (como hoy) y 500 líneas totales including hijas; `line_number SMALLINT` queda muy por debajo de su límite.

Migración `019` (idempotente, sin `BEGIN/COMMIT`, a mano): crea las tres tablas de grupos con CHECKs nombrados, FKs (`CASCADE` a los dueños, tenant sin cascade), índices y comentarios; agrega las columnas de `order_items` con los defaults; reemplaza los dos CHECKs; siembra los permisos nuevos (ver sección 8); no siembra datos de catálogo. Correrlo dos veces no cambia nada; el cuerpo y ETag del catálogo de un local sin grupos asignados quedan idénticos (los grupos viajan como `[]`).

## 5. Precio resultante y validación en el servidor (RNF-001) (RECOMENDACIÓN, sujeta a F5-D-6)

Orden de cálculo propuesto dentro de la transacción de `placeOrder` (extiende el actual, `place-order.ts:32-100`):

1. Productos del menú del local + agotado (igual que hoy, `:33-47`).
2. Carga por lote (`ANY`, sin N+1) de las asignaciones producto↔grupo, los grupos y las opciones de los productos del pedido; se suman a las lecturas de franjas y precios ya existentes (`:52-62`).
3. Validación de selecciones por línea (antes de calcular precio):
   - cada `option_id` existe, es del tenant, pertenece a un grupo **asignado a ese producto** y está activa;
   - por grupo: cantidad de opciones distintas entre `min_select` y `max_select`; `single` con a lo sumo una; grupo obligatorio presente; grupo de variantes presente exactamente una vez;
   - cantidad por opción entre 1 y `max_quantity`; opción no cuantificable (`max_quantity = 1`) con cantidad 1;
   - sin opciones repetidas dentro de la misma línea.
4. Franjas de disponibilidad F2 (igual que hoy, `:64-80`). Las opciones no tienen franjas en F5 (sección 6).
5. Cálculo: `unit_price` del padre = `effectivePriceAmount` (F3 intacto); una línea hija por opción con `unit_price = price_delta` y `quantity = cantidad_opción × cantidad_padre`; `total` = suma de todas las líneas en centavos.
6. Inserción de `orders` y `order_items` por lote; respuesta 201 con las líneas jerárquicas.

Errores nuevos propuestos:

- **400 `INVALID_OPTIONS`** (estructura de la elección, análogo a los 400 de forma): opción inexistente o de otro tenant, opción que no pertenece al producto, grupo obligatorio ausente, mín/máx violados, cantidad fuera de rango, opción repetida, líneas totales > 500. `details` por línea (`line_index`, `option_id`, `reason`) para que el cliente señale la línea.
- **409 `PRODUCTS_UNAVAILABLE`** con `reason: 'option_unavailable'` (opción inactiva al momento del alta): carrera de configuración, mismo patrón que `unavailable`/`out_of_schedule`; carrito intacto, sin consumir número. Se mantiene la exclusividad de fases: primero menú/agotado, luego selecciones, luego horario.
- Los precios del body se siguen descartando (whitelist del `ValidationPipe`, `create-order.dto.ts:18`); los `price_delta` enviados por el cliente también se ignoran: el servidor lee el delta vigente de la opción.

Defaults: el servidor **no** aplica opciones por defecto implícitamente; si falta un grupo obligatorio, 400. La pre-selección es responsabilidad del cliente (hoja del autopedido y alta del backoffice). Esto mantiene el body auditable y el cálculo determinista.

## 6. Disponibilidad y agotado de opciones (PROPUESTA, no decidir; F5-D-7)

- **Franjas F2 por opción**: no se proponen en F5. Una opción con horario propio multiplicaría las lecturas y la evaluación del cliente sin un caso de uso concreto del plan; el horario del producto ya cubre "no se vende de noche".
- **Agotado por local de opciones**: hoy lo único por local es `product_store_sold_out` (D10/F4-D-1). Una opción agotada por local ("no queda queso en Palermo") necesitaría una tabla espejo `option_store_sold_out` y un endpoint propio. Se propone **diferirlo**: en F5 la opción se desactiva a nivel tenant (`is_active`) o se marca agotado el producto completo. Alternativa a evaluar por el usuario: tabla por local desde F5 (más superficie, pero evita una segunda migración de disponibilidad).
- **Grupo obligatorio sin opciones activas**: caso borde; el producto queda efectivamente imposible de pedir (400/409 al confirmar). Se propone aviso no bloqueante en el editor (patrón F2-N1) y que el catálogo muestre el grupo sin opciones; la tarjeta no se deshabilita automáticamente en F5 (decisión de UI menor, a resolver en diseño).

## 7. Menús F4/F4.1 (RECOMENDACIÓN, sujeta a F5-D-8)

Los grupos se ofrecen **por producto en todos los menús** del tenant: la asignación vive en `product_option_groups` (producto ↔ grupo, ambos de tenant) y no hay override por menú. El menú sigue eligiendo qué productos se ofrecen (`menu_items`) y el orden/nombre de categorías (`menu_categories`); F5 no toca `menus`, `menu_stores`, `menu_items` ni `menu_categories`. Un override por menú (mismo producto con grupos distintos según el menú) agregaría una tabla y una dimensión de configuración sin pedido concreto del plan; se descarta por simplicidad (AGENTS.md 2.1) y puede revisitarse si aparece el caso.

## 8. Contratos afectados (RECOMENDACIÓN, sujeta a F5-D-9 y F5-D-10)

### Catálogo público (`GET /public/stores/:storeSlug/catalog`)

- `products[].option_groups: [{ group_id, name, kind, selection_type, min_select, max_select, options: [{ option_id, name, price_delta, is_default, max_quantity, sort_order }] }]`; `[]` = producto sin grupos. Solo opciones activas; orden canónico determinista (asignación por `sort_order, group_id`; opciones por `sort_order, option_id`) para que el ETag sea estable.
- Lecturas por lote (tres consultas nuevas: asignaciones, grupos, opciones), sin N+1, mismo patrón que etiquetas/franjas/precios (`get-public-catalog.use-case.ts:42-53`).
- Payload sin campos de tiempo: el ETag SHA-1 y `max-age=5` quedan intactos (`public-catalog.controller.ts:10,26`). Editar un grupo, una opción o una asignación cambia el ETag; avanzar el reloj no.
- Tamaño: el payload crece solo en los productos con grupos. Peor caso con los topes propuestos (200 productos × 10 grupos × 20 opciones) es del orden de varios MB y rompería el presupuesto de Lighthouse (≤ 2 MB, `perf/README.md:38`); en la práctica la mayoría de los productos tiene 0 a 2 grupos. Mitigación: topes acotados, envío inline solo de lo asignado y medición k6/Lighthouse antes de cerrar E1 (alternativa lazy descartada en F5-D-9).

### Body de creación de pedido (pública y backoffice)

- `items[]` gana `options: [{ option_id, quantity? }]` (ausente = `[]`; `quantity` ausente = 1). El grupo se infiere de la opción; no se envía `group_id` ni precios.
- Se **elimina** `@ArrayUnique` por `product_id` (`create-order.dto.ts:23`): el mismo producto puede repetirse con opciones distintas. Dos líneas con producto y conjunto de opciones **idénticos** (mismo canonical key) → 400 (duplicado exacto); el carrito fusiona esas líneas antes de enviar.
- Se mantiene el tope de 50 líneas de producto y `quantity` 1 a 50; se agrega el tope de 500 líneas totales.
- Respuesta 201: `items[]` gana `line_type`, `parent_line_number`, `group_name` (y `unit_price`/`line_total` de cada hija). Los pedidos sin opciones conservan la forma actual más los campos nuevos en valores neutros (`line_type: 'product'`, `parent_line_number: null`, `group_name: null`), mismo criterio de normalización que F3 (`toProductResponse`).
- `POST /orders` (backoffice) comparte el mismo núcleo y las mismas reglas (`docs/api.md:1192-1199`).

### Backoffice

- Rutas nuevas `/option-groups` (CRUD + reemplazo de conjunto de opciones anidadas, patrón de `prices` en `PATCH /products`): `GET /option-groups` (listado del tenant con sus opciones), `POST`, `GET /:id`, `PATCH /:id` (nombre, kind, reglas y opciones; reemplazo atómico bajo `FOR UPDATE` de la fila del grupo), `DELETE /:id` (falla 409 si está asignado a productos, patrón de categorías con productos, o borra asignaciones en cascada: a resolver en diseño). Permisos nuevos `option_groups:read/create/update/delete` sembrados en `019` para root y owner (patrón `017_menus.sql:136-154`).
- `Product` (GET/POST/PATCH) gana `option_groups` en lectura (grupos completos con opciones, como `prices`) y acepta `option_groups: string[]` (ids de grupo; el orden del arreglo es el `sort_order` por producto) en escritura, con reemplazo de conjunto: ausente en `POST` = `[]`; ausente en `PATCH` = sin cambios, `[]` = quitar todos, `null` = 400 (patrón `IsDefinedIfSent`). Validaciones: grupo de otro tenant → 404; más de un grupo `variant` → 422; tope 10 grupos → 400.
- El empleado lee los grupos vía `products:read` (los necesita para cargar pedidos con opciones); no se le otorgan permisos de escritura de grupos.
- Editor de producto: sección nueva "Opciones" (selector de grupos del tenant con orden, y acceso al CRUD de grupos); la variante se edita como grupo `kind = 'variant'`. Alta de órdenes: la hoja de selección gana los grupos del producto y el reducer congela el precio vigente + deltas. Detalle de pedido: líneas hijas indentadas bajo su padre; `items_count` sigue contando solo productos.

### WhatsApp, Mercado Pago, métricas

- WhatsApp: las hijas se agregan indentadas bajo su padre, p. ej. `  + Queso extra x2 — $400,00` y `  · Sin cebolla — $0,00` (formato exacto a resolver en diseño); el algoritmo de partes de 1500 caracteres no cambia (`whatsapp-message.ts:18-40`), pero un pedido con muchas opciones genera más partes.
- Mercado Pago: **sin cambios**; el checkout sigue enviando un único item con el total (C4, `create-mercadopago-checkout.use-case.ts:72-73`), que ya incluye los recargos porque el total es la suma de todas las líneas.
- Métricas: `TOP_PRODUCTS_SQL` filtra `oi.line_type = 'product'` para que las opciones no aparezcan como productos ni inflen cantidades. El revenue por producto queda como la suma de las líneas padre (los recargos de opciones no se atribuyen al producto en F5; limitación documentada, atribución recursiva queda para después). El resto de las métricas no cambia (usa `orders.total`).

### Carrito del autopedido

- `CartLine` gana la selección de opciones (lista canónica `{option_id, quantity}`); la identidad de línea pasa a ser `productId + clave canónica de opciones`: **líneas iguales con distintas opciones no se fusionan**; `addLine` solo fusiona configuraciones idénticas. `priceCents` congela el precio vigente + deltas; `reevaluatePrices` recalcula base vigente + deltas contra el catálogo; `toOrderItems` envía `options`.
- `parseCart`: el carrito persistido viejo (sin `options`) se acepta con `options: []`; si el producto ahora exige grupos, el servidor rechaza al confirmar con error claro y el cliente revisa el carrito (mismo criterio que F3 con precios viejos: no se bloquea ni se descarta silenciosamente).
- `quantityByProduct` pasa a sumar cantidades de todas las configuraciones del producto (para el stepper de la tarjeta); la edición de cantidad del carrito opera por línea (clave compuesta), no por producto.

### Documentación

- `docs/api.md`: sección nueva de grupos de opciones (forma, reglas, errores), `Product` y catálogo público (secciones 6 y 11), body de pedido (9.6 y 11), detalle de pedido (9.2), métricas (9.5).
- `docs/modelo-datos.md`: secciones nuevas 6.23–6.25 (`option_groups`, `options`, `product_option_groups`), actualización de 6.6 (`order_items`), 7 (índices) y 8 (script `019`).
- `docs/testing.md`: HU-39 y TC-358+ (feliz, negativa, límite, estrés; manuales marcados).
- `docs/pendientes/catalogo-avanzado.md`: marcar F5 en las entregas y cerrar las decisiones aprobadas.

## 9. Decisiones (todas APPROVED con la recomendación)

Formato de escalamiento: Decisión / Estado actual / Causa / Alternativas (incluida "no cambiar") / Recomendación / Efectos / Impacto / Riesgos.

### F5-D-1 — Modelo de grupos y opciones reutilizables

- **Decisión**: forma de `option_groups`, `options` y `product_option_groups`; reglas mín/máx, obligatorio derivado de `min_select`, selección única/múltiple, asignación con orden por producto, sin overrides por producto.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). No existe nada de esto en el esquema ni en la API.
- **Causa**: el plan exige grupos reutilizables entre productos con mín/máx, obligatorio, única/múltiple (`catalogo-avanzado.md:31`); hay que fijar el modelo antes del script `019`.
- **Alternativas**: (a) tres tablas como en la sección 2, obligatorio derivado de `min_select`, sin overrides por producto — recomendado; (b) columna `is_required` explícita además de `min_select` (más campos que pueden contradecirse); (c) overrides de reglas por producto en la tabla de asignación (más flexible, más complejidad de validación y de UI sin caso concreto); (d) no cambiar (grupos embebidos por producto, sin reutilización: viola el alcance aprobado).
- **Recomendación**: (a). Simplicidad primero: una sola fuente de verdad por regla; la reutilización se logra con la tabla de asignación.
- **Efectos**: script `019` con tres tablas; módulo backend nuevo; sección "Opciones" en el editor; `option_groups` en el catálogo público.
- **Impacto**: backend (módulo nuevo + products + orders), mobile (backoffice y autopedido), docs. Es la base de F6.
- **Riesgos**: topes mal elegidos acotan el payload o la UI; grupos compartidos implican que editar un grupo afecta a todos sus productos (documentar en el editor).

### F5-D-2 — Variantes: grupo especial con precio diferencial

- **Decisión**: variantes como grupo `kind = 'variant'` (único, obligatorio, a lo sumo uno por producto) con `price_delta` diferencial sobre el precio vigente del producto; SKU sin cambios.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). `products.price` es el único precio base (F3-D-1); no hay variantes.
- **Causa**: el plan pide tamaños que cambian el precio base (`catalogo-avanzado.md:30`) y hay que definir la interacción con F3/D4 sin romper "a lo sumo un condicionado aplica".
- **Alternativas**: (a) grupo especial con delta >= 0 sobre el vigente, base = precio de referencia (la variante más chica) — recomendado; (b) entidad propia `product_variants` con precio absoluto (duplica precio/disponibilidad/etiquetas, mismo argumento que D1 descartó para combos); (c) precio absoluto por opción de variante con condicionados por variante (explosión de `product_prices`, rompe D4); (d) delta admitiendo negativos (base = variante de referencia, p. ej. mediana; más flexible pero exige CHECKs y validaciones de total con descuentos); (e) no cambiar (sin variantes: viola el alcance).
- **Recomendación**: (a). Reutiliza toda la maquinaria de F5, F3 queda intacto y el happy hour aplica al base + delta de forma predecible.
- **Efectos**: la tarjeta muestra "desde"; la hoja exige variante; el precio de variante = vigente + delta; el delta viaja como línea hija en el pedido.
- **Impacto**: products (validación de un solo grupo variant), place-order, catálogo, mobile (tarjeta/hoja/carrito), docs.
- **Riesgos**: el comercio debe cargar el base como la variante más chica (convención a documentar); si se quiere base = mediana, hace falta (d) y se reabre la discusión de negativos.

### F5-D-3 — Recargos, quitar ingredientes y cantidad por opción

- **Decisión**: `price_delta >= 0`; "quitar ingrediente" = opción con delta 0 sin tipo especial; `max_quantity` por opción (1 = no cuantificable) con semántica por unidad del padre; cantidad de la línea hija = `cantidad_opción × cantidad_padre`.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). `order_items.unit_price` tiene CHECK `> 0` y `quantity` 1 a 50 (`001_schema.sql:215-216`).
- **Causa**: el plan pide recargo, opción por defecto, cantidad por opción y opción para quitar ingredientes (`catalogo-avanzado.md:31`); "cantidad por opción" es ambiguo (cuantificable vs tope de elección) y hay que resolverlo.
- **Alternativas**: (a) delta >= 0, quitar = opción delta 0, `max_quantity` 1 a 10 por opción, hija = opción × padre — recomendado; (b) admitir deltas negativos (descuento por quitar) con CHECK `line_total >= 0` y riesgo de total 0/negativo contra `orders.total > 0` (`001_schema.sql:200`); (c) grupo `kind = 'removal'` con semántica especial (más tipos, más reglas); (d) cantidad de opción total por línea (no por unidad del padre): más simple de leer pero rompe la proporción al cambiar la cantidad del padre; (e) no cambiar (sin cantidad por opción ni quitar: viola el alcance).
- **Recomendación**: (a). Los negativos no tienen caso concreto en el plan y complican los CHECKs de integridad del total; "quitar" con delta 0 cubre el caso real.
- **Efectos**: `019` relaja los CHECKs de `unit_price` (>= 0) y `quantity` (>= 1, topes en aplicación); la hoja muestra stepper por opción cuantificable; el total incluye hijas con cantidad multiplicada.
- **Impacto**: script `019`, place-order, DTO de pedido, carrito, WhatsApp, detalle, tests de integridad del total (RNF-001).
- **Riesgos**: cantidad hija hasta 500 (50 × 10) exige relajar el CHECK sí o sí; un delta 0 mal interpretado como "gratis" en la UI (copy a cuidar en diseño).

### F5-D-4 — Opciones de texto libre vs referencia a producto (F6/D1)

- **Decisión**: las opciones de F5 son texto + recargo, sin `product_id`; la preparación para F6 vive en `order_items` (`line_type = 'combo_child'`, `product_id` ya existente), no en la tabla de opciones.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). D1 aprobada: combos e hijos son productos (`catalogo-avanzado.md:83`); D8 exige diseñar `order_items` completo en F5 (`:91`).
- **Causa**: hay que decidir si `options` referencia productos desde ya (para slots de combo configurable e hijos) o si F6 agrega esa referencia cuando exista la estructura de combos.
- **Alternativas**: (a) texto libre en F5; F6 agrega las tablas de combos y, si hace falta, un `product_id` nullable en `options` (migración aditiva) o slots propios que referencian productos — recomendada; (b) `options.product_id` nullable desde `019` (una columna sin consumidor en F5, validaciones extra de tenant/disponibilidad sin uso); (c) no cambiar nada pensando en F6 (viola D8: obligaría a tocar `order_items` dos veces).
- **Recomendación**: (a). D8 se cumple porque `order_items` ya soporta hijos de combo con producto, recargo, cantidad y opciones anidadas; la tabla de opciones no necesita cambiar en F6 para el combo fijo ni el upgrade, y el configurable se resuelve en el análisis de F6 con la información real.
- **Efectos**: `019` no agrega `product_id` a `options`; `order_items` queda con `line_type` de tres valores y CHECKs que permiten profundidad 2.
- **Impacto**: F6 hereda el contrato de líneas sin nueva migración de `order_items`.
- **Riesgos**: si F6 concluye que las opciones de combo deben ser las mismas filas de `options`, habrá una migración aditiva de `options` (no de `order_items`); aceptable y acotada.

### F5-D-5 — Forma de `order_items` y migración `019` (D8 completo)

- **Decisión**: columnas `line_type`, `parent_line_number` (FK compuesta self-referencial, CHECK `parent < line`), `group_id`/`group_name`/`option_id` con snapshot; `product_name` como snapshot genérico; `unit_price >= 0`; `quantity >= 1` con topes en aplicación; numeración depth-first; `items_count` solo padres; inserción por lote; pedidos viejos sin backfill.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). `order_items` plana (`001_schema.sql:209-220`); D8 aprobada en el plan.
- **Causa**: D8 exige cambiar `order_items` una sola vez cubriendo opciones y combos; los CHECKs actuales bloquean recargo 0 y cantidades hijas.
- **Alternativas**: (a) el diseño de la sección 4 — recomendado; (b) JSON de opciones en la línea padre (descartado por D8: complica métricas y oculta reglas de precio); (c) tabla separada `order_item_options` (dos tablas que mantener sincronizadas, total ya no es suma de una sola tabla, contradice D8); (d) renombrar `product_name` a `item_name` (más churn en todos los consumidores sin necesidad); (e) no cambiar (imposible cumplir el alcance).
- **Recomendación**: (a). Una sola tabla, total = suma de líneas, lectura jerárquica por `line_number` sin joins recursivos, y F6 sin nueva migración de `order_items`.
- **Efectos**: script `019` aditivo + reemplazo de dos CHECKs; `insertItems` por lote; `items_count` filtrado; detalle y WhatsApp jerárquicos; métricas filtradas.
- **Impacto**: orders (repositorio, place-order, DTO, detalle), metrics, whatsapp, mobile (order-card, admin-api), docs 6.6/7/8. Es el cambio de mayor blast radius de F5.
- **Riesgos**: constraint names por defecto de PG (`order_items_unit_price_check`, `order_items_quantity_check`) deben verificarse contra la base real antes de correr `019`; la FK self-referencial exige insertar padres antes que hijas (la numeración depth-first lo garantiza); pedidos históricos ilegibles si se rompe el snapshot (mitigado: snapshots NOT NULL donde aplica y tests con pedidos viejos).

### F5-D-6 — Validación y precio en el servidor; errores nuevos

- **Decisión**: orden de cálculo de la sección 5; defaults explícitos en el body (el servidor no completa); 400 `INVALID_OPTIONS` para violaciones estructurales y 409 `PRODUCTS_UNAVAILABLE` con `reason: 'option_unavailable'` para opción inactiva; topes 10 grupos/producto, 20 opciones/grupo, 50 líneas de producto y 500 totales.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). `placeOrder` valida menú/agotado/franjas y calcula el vigente (`place-order.ts:32-100`); no hay errores de opciones.
- **Causa**: RNF-001 exige que el servidor sea la única fuente del precio y de la validez de la elección; hay que fijar qué es 400 (contrato) vs 409 (carrera de configuración).
- **Alternativas**: (a) lo propuesto — recomendado; (b) el servidor aplica defaults cuando falta un grupo (menos errores para el cliente, pero body implícito y cálculo menos auditable); (c) todo como 409 `PRODUCTS_UNAVAILABLE` (unifica el manejo del cliente pero mezcla errores de contrato con carreras); (d) todo como 400 (simple pero una opción que se desactivó entre abrir el catálogo y confirmar daría un error que el cliente no puede corregir sin recargar); (e) no cambiar (sin validación de opciones: cobra de menos o de más).
- **Recomendación**: (a). Mantiene el patrón de fases excluyentes de F2/F4 y el carrito intacto ante 409.
- **Efectos**: `placeOrder` carga grupos/opciones por lote y valida antes de calcular; errores nuevos documentados; el cliente maneja `INVALID_OPTIONS` señalando la línea y `option_unavailable` como los 409 actuales.
- **Impacto**: orders, DTO, mobile (manejo de errores en confirm y alta de órdenes), docs/api.md, tests de integridad.
- **Riesgos**: grupo obligatorio cuyas opciones se desactivan todas deja el producto imposible de pedir (aviso en editor, sección 6); tope de 500 líneas podría quedar chico para combos profundos en F6 (se revisa en F6, el CHECK de base no lo impide).

### F5-D-7 — Disponibilidad y agotado de opciones por local

- **Decisión**: diferir franjas F2 y agotado por local de opciones; en F5 solo `is_active` a nivel tenant.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). Lo único por local es `product_store_sold_out` (D10, `docs/modelo-datos.md:908-925`).
- **Causa**: el pedido del usuario pide proponer (no decidir) si las opciones pueden estar no disponibles/agotadas por local.
- **Alternativas**: (a) diferir ambas; `is_active` tenant-level — recomendado; (b) `option_store_sold_out` + endpoint por local desde F5 (cubre "no queda queso en Palermo" sin desactivar para todo el tenant, pero agrega tabla, endpoint, UI y lecturas por local); (c) franjas F2 por opción (horario por ingrediente: sin caso concreto, multiplica la evaluación del cliente); (d) no cambiar nada (equivalente a (a) sin `is_active`: borrar la opción sería la única salida, peor para el historial de edición).
- **Recomendación**: (a) para F5, con (b) como candidato explícito si el usuario confirma el caso "agotado por local de un ingrediente". Es una decisión de producto, no técnica: se escala sin resolver.
- **Efectos**: si (a), el catálogo filtra opciones inactivas y el servidor rechaza con `option_unavailable`; si (b), se suma una tabla espejo y un endpoint en `019` (aún no aplicado, sin costo de segunda migración).
- **Impacto**: (a) acotado; (b) suma superficie de backoffice (toggle por local) y de catálogo (estado por local).
- **Riesgos**: diferir (b) puede obligar a una migración aditiva posterior (acotada, no toca `order_items`); el comercio con varios locales puede necesitar (b) antes de lo previsto.

### F5-D-8 — Grupos por producto en todos los menús (sin override por menú)

- **Decisión**: la asignación producto↔grupo aplica en todos los menús del tenant; sin personalización por menú en F5.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). F4/F4.1 personalizan por menú solo categorías (orden y nombre) y composición de productos (`docs/modelo-datos.md:927-948`).
- **Causa**: hay que definir si los grupos se ofrecen igual en todos los menús o si un menú puede ofrecer otros grupos/orden para el mismo producto.
- **Alternativas**: (a) sin override — recomendado; (b) tabla `menu_option_groups` con override por menú (mismo producto con grupos distintos según menú; más configuración y una dimensión extra en catálogo y pedido); (c) no cambiar (no aplica: no hay grupos hoy).
- **Recomendación**: (a). El plan no pide override; la composición del menú ya alcanza para ofrecer productos distintos por local.
- **Efectos**: el catálogo público deriva los grupos del producto, no del menú; `placeOrder` valida contra la asignación del producto.
- **Impacto**: ninguno sobre `menus`/`menu_items`/`menu_categories`; simplifica catálogo y pedido.
- **Riesgos**: un comercio que quiera "tamaños distintos en el menú de mediodía" debería duplicar el producto (mismo SKU no lo permite: habría que crear otro producto con otro SKU); documentar la limitación.

### F5-D-9 — Contratos públicos: catálogo inline, body de pedido y carrito

- **Decisión**: `option_groups` inline en el catálogo público con orden canónico y ETag intacto; body con `options` por línea, mismo producto repetible con opciones distintas, duplicado exacto 400; carrito con identidad compuesta y reevaluación de base + deltas; respuesta 201 jerárquica normalizada.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). Catálogo sin grupos (`get-public-catalog.use-case.ts:11-15`); body con `@ArrayUnique` por producto (`create-order.dto.ts:23`); carrito fusiona por producto (`cart-rules.ts:36`).
- **Causa**: el contrato del pedido y del catálogo cambia; hay que fijar la forma antes del diseño y evitar romper el ETag estable y el presupuesto de perf.
- **Alternativas**: (a) inline con topes — recomendado; (b) endpoint lazy `GET /public/.../products/:id/options` (payload inicial chico, pero rompe el fetch único del catálogo y agrega una ida por producto con opciones); (c) permitir duplicados exactos y fusionarlos en el servidor (tolerante, pero oculta errores del cliente y complica el carrito); (d) no cambiar el body (opciones como texto libre en `note`: viola RNF-001 y D8).
- **Recomendación**: (a). Mismo patrón que `prices` (F3): datos inline, sin tiempo, orden determinista, lecturas por lote.
- **Efectos**: catálogo más grande en productos con grupos; ETag cambia al editar grupos; el carrito persistido viejo se acepta con `options: []`; confirm maneja los errores nuevos.
- **Impacto**: products (catálogo), orders (DTO/respuesta), mobile (api.ts, cart-rules, hoja, carrito, confirm), perf (medición k6/Lighthouse), docs/api.md.
- **Riesgos**: peor caso de payload (varios MB) rompería Lighthouse ≤ 2 MB; mitigación: topes, medición en E1 y, si hiciera falta, reducir topes o pasar a (b) antes de cerrar el contrato.

### F5-D-10 — Backoffice: CRUD de grupos, permisos y consumidores (WhatsApp, métricas, detalle)

- **Decisión**: módulo `/option-groups` con permisos `option_groups:*` (root/owner) sembrados en `019`; `Product.option_groups` en lectura y `option_groups: string[]` en escritura; empleado lee vía `products:read`; WhatsApp con hijas indentadas; métricas filtrando `line_type = 'product'`; detalle jerárquico; Mercado Pago sin cambios.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). No hay CRUD de grupos; WhatsApp y detalle son planos; métricas agrupan todas las líneas.
- **Causa**: hay que definir la superficie de administración y cómo ven las opciones los consumidores existentes.
- **Alternativas**: (a) lo propuesto — recomendado; (b) grupos embebidos solo en `PATCH /products` sin CRUD propio (no hay reutilización real: cada producto duplicaría sus grupos); (c) permisos `option_groups:read` también para empleado con ruta de lectura dedicada (innecesario si `Product` ya trae los grupos); (d) métricas atribuyendo el revenue de las hijas al padre vía join recursivo (más correcto contablemente, más complejidad; queda para después); (e) no cambiar consumidores (opciones invisibles en WhatsApp y detalle, métricas corruptas).
- **Recomendación**: (a). Reutiliza los patrones de módulos existentes (menus, prices) y mantiene MP intacto (C4).
- **Efectos**: tab Catálogo o sección nueva para grupos; editor de producto con sección "Opciones"; alta de órdenes con selección; detalle y WhatsApp jerárquicos; top productos solo padres.
- **Impacto**: backend (módulo nuevo, products, orders, metrics, whatsapp), mobile (admin-api, product-editor, new-order-*, order-card), docs.
- **Riesgos**: borrar un grupo asignado a productos (409 vs cascada) debe resolverse en diseño; el revenue por producto sin recargos es una limitación visible en Ventas (documentar).

### F5-D-11 — Partición en entregas y tamaño

- **Decisión**: cuatro entregas: E1 script `019` + backend completo + tests; E2 backoffice mobile; E3 autopedido mobile; E4 documentación. Tamaño total estimado L-XL (confirma el plan), con E1 L, E2 L, E3 L, E4 S-M.
- **Estado actual**: APPROVED (recomendación aprobada por el usuario). F2/F3/F4 usaron tres entregas (E1 backend+DB, E2 backoffice, E3 autopedido/docs); F4.1 separó docs en E3.
- **Causa**: F5 toca más superficies que F3/F4 (módulo nuevo de grupos + cambio de `order_items` + todos los consumidores); conviene una entrega de docs explícita por el volumen de contratos.
- **Alternativas**: (a) E1–E4 como se propone — recomendado; (b) tres entregas con docs dentro de E3 (patrón F4, menos entregas pero E3 muy grande); (c) partir E1 en "esquema + grupos" y "pedidos + consumidores" (más chico por entrega, pero el backend queda a medias entre entregas y los tests de integridad se demoran); (d) no cambiar (una sola entrega gigante: revisión imposible).
- **Recomendación**: (a). Orden de despliegue: `019` a mano antes del backend nuevo (CHECKs y columnas); el body de pedido es aditivo (items sin `options` siguen siendo válidos para productos sin grupos), así que backend y mobile no exigen despliegue simultáneo como F4.1; aun así se recomienda desplegar E1–E3 juntas para que la experiencia sea completa.
- **Efectos**: cada entrega con sus tests y revisión; E4 cierra HU-39/TC-358+ y marca F5 en el plan.
- **Impacto**: planificación; F6 arranca después de F5 validada.
- **Riesgos**: E1 es la de mayor blast radius (order_items + métricas + WhatsApp); si E2/E3 se demoran, el catálogo público ya muestra grupos que el autopedido viejo ignora (los productos con grupos obligatorios quedarían imposibles de pedir desde el cliente viejo: desplegar juntas mitiga).

## 10. Partición en entregas (detalle propuesto, sujeto a F5-D-11)

| Entrega | Contenido | Tamaño |
| --- | --- | --- |
| E1 | Script `019` (tablas de grupos, columnas y CHECKs de `order_items`, permisos); módulo `option-groups` backend; `Product.option_groups` (lectura/escritura); catálogo público con grupos y ETag; `placeOrder` con validación y líneas hijas; DTO de pedido (options, repetidos, topes); `insertItems` por lote; `items_count` filtrado; detalle jerárquico; WhatsApp jerárquico; métricas filtradas; tests backend (unit + repositorios simulados + integridad RNF-001). | L |
| E2 | Backoffice mobile: tipos y normalización de `admin-api`; CRUD de grupos (pantalla nueva); sección "Opciones" del editor de producto; alta de órdenes con selección de opciones y precio vigente + deltas; detalle de pedido jerárquico en `order-card`; manejo de errores nuevos; tests espejo. | L |
| E3 | Autopedido mobile: `api.ts` con grupos y normalización defensiva; hoja de detalle con grupos/variantes/defaults/cantidades; carrito con identidad compuesta, reevaluación y persistencia; confirm con errores nuevos; tarjeta "desde"; tests espejo. | L |
| E4 | Docs: `api.md`, `modelo-datos.md` (6.6, 6.23–6.25, 7, 8), `testing.md` (HU-39, TC-358+), `catalogo-avanzado.md` (estado de F5 y decisiones cerradas). | S-M |

## 11. Riesgos

| Riesgo | Impacto | Mitigación |
| --- | --- | --- |
| Payload del catálogo crece con grupos inline | Latencia y presupuesto Lighthouse (≤ 2 MB) | Topes 10×20; solo lo asignado; lecturas por lote; medición k6/Lighthouse en E1; alternativa lazy documentada (F5-D-9) |
| Cambiar `order_items` rompe pedidos históricos o consumidores | Reportes, WhatsApp y detalle ilegibles | Snapshots completos; default `line_type = 'product'`; tests con pedidos viejos; `items_count` y métricas filtrados en la misma entrega |
| Cantidad hija supera el CHECK actual (50 × 10) | Inserción rechazada | `019` relaja `quantity >= 1` con topes en aplicación; tests de borde |
| Recargo 0 choca con `unit_price > 0` | Opciones de quitar imposibles | `019` relaja a `>= 0`; `orders.total > 0` sigue garantizado porque el base es > 0 |
| Carrera: opción desactivada entre catálogo abierto y confirmación | Pedido rechazado o cobro incorrecto | Validación dentro de la transacción; 409 `option_unavailable`; carrito intacto; fetch único es deuda conocida (F2/F3) |
| Grupo obligatorio sin opciones activas | Producto imposible de pedir | Aviso no bloqueante en el editor; 400/409 claro al confirmar; caso borde documentado |
| Editar un grupo compartido afecta a todos sus productos | Cambios inesperados en varios productos | El editor advierte la cantidad de productos asignados; sin overrides por producto (F5-D-1) |
| WhatsApp con muchas partes por opciones | Mensaje largo, más partes de 1500 | Algoritmo de split intacto; tests de partes; formato de hijas compacto |
| E1 desplegada sin E2/E3 | Cliente viejo no puede pedir productos con grupos obligatorios | Despliegue conjunto recomendado (F5-D-11); el body sin options sigue válido para productos sin grupos |
| Scripts `017`/`018` no aplicados en el entorno donde se despliegue F5 | `019` y el backend de F5 asumen las tablas de F4/F4.1 | Aplicar `017` y `018` antes de `019` (F4/F4.1 ya están commiteadas) |

## 12. Supuestos explícitos (SUPUESTOS, a confirmar)

1. F4 y F4.1 están implementadas y commiteadas (verificado en `git log`); F5 se analiza sobre ese código. Los scripts `017` y `018` deben estar aplicados antes de `019`.
2. "Cantidad por opción" del plan se interpreta como opción cuantificable (p. ej. "extra queso × 2"), no como tope de cuántas veces se elige la opción; se escala en F5-D-3.
3. El precio base de un producto con variantes es el de la variante más chica (o de referencia) y los deltas son >= 0; si el comercio quiere otra convención, se reabre F5-D-2/F5-D-3.
4. Las opciones cuelgan del tenant (como el catálogo tras F4/D2); no hay grupos por local. Lo único por local sigue siendo el agotado de productos (D10), salvo que F5-D-7 decida lo contrario.
5. No hay KDS, reportes ni notificaciones que consuman `order_items` más allá de los listados verificados (búsqueda sin resultados); si aparece un consumidor externo (p. ej. integración futura), el contrato jerárquico lo cubre.
6. El próximo script libre es `019` y se aplica a mano antes de desplegar el backend nuevo; los nombres de constraint por defecto de PG (`order_items_unit_price_check`, `order_items_quantity_check`) se verifican contra la base real en el diseño.
7. No existe `AGENTS.md` raíz; el contrato de handoff se toma de la consigna de la tarea.
8. Los topes propuestos (10 grupos/producto, 20 opciones/grupo, `max_quantity` 10, 500 líneas totales) son valores de partida para el diseño, no requisitos del plan.

## 13. Criterios de aceptación preliminares

1. Script `019` idempotente y seguro de correr a mano (`--single-transaction`): crea `option_groups`, `options` y `product_option_groups` con CHECKs nombrados, FKs (`CASCADE` a los dueños, tenant sin cascade), índices y comentarios; agrega las columnas de `order_items` con defaults; reemplaza los CHECKs de `unit_price` y `quantity`; siembra los permisos; correrlo dos veces no cambia nada; los pedidos existentes quedan como líneas `product` sin hijas y el catálogo de un local sin grupos mantiene cuerpo y ETag idénticos.
2. CRUD `/option-groups` con permisos nuevos; reemplazo atómico de opciones bajo `FOR UPDATE`; grupo de otro tenant → 404; reglas inválidas (min > max, single con max > 1, variant no único, más de un default) → 400/422 documentados; topes 10 grupos/producto y 20 opciones/grupo → 400.
3. `POST`/`PATCH /products` aceptan y devuelven `option_groups`; reemplazo de conjunto con el patrón de `prices`; `null` en `PATCH` → 400; asignación con orden por producto.
4. Catálogo público: `option_groups` por producto (solo opciones activas), orden canónico, payload sin campos de tiempo, ETag estable al avanzar el reloj y cambiante al editar grupos/opciones/asignaciones; lecturas por lote sin N+1; presupuesto de perf medido.
5. Pedido (pública y backoffice): el servidor valida pertenencia de opciones al producto, mín/máx, obligatorio, única/múltiple, cantidades y actividad; calcula padre = vigente F3 e hijas = delta × (cantidad opción × cantidad padre); total = suma de todas las líneas en centavos; los precios y deltas del body se descartan; mismo producto con opciones distintas aceptado, duplicado exacto 400; 400 `INVALID_OPTIONS` y 409 `option_unavailable` documentados; carrito intacto ante 409.
6. `order_items`: líneas hijas con snapshot de grupo/opción, `parent_line_number` válido, numeración depth-first; `items_count` cuenta solo padres; detalle de backoffice y WhatsApp muestran la jerarquía; Mercado Pago sin cambios (único item con el total); métricas de top productos solo líneas `product`.
7. Autopedido: hoja con grupos, variantes y defaults; carrito con identidad compuesta (no fusiona configuraciones distintas), reevaluación de base + deltas cada 60 s y al enfocar (incluido el persistido); confirm maneja los errores nuevos; tarjeta "desde" en productos con variantes.
8. Backoffice: CRUD de grupos, sección "Opciones" del editor, alta de órdenes con opciones y precio vigente + deltas, detalle jerárquico; el empleado lee grupos vía `products:read` y no puede editarlos.
9. Tests unit backend y espejo mobile, casos de uso con reloj fijo e integridad del total (RNF-001) con opciones y variantes; `docs/testing.md` con HU-39 y TC-358+ (feliz, negativa, límite, estrés); lo que requiere base real, concurrencia o revisión visual queda marcado como manual.
10. F6 puede implementar combos (fijo, configurable, upgrade) e hijos con sus propios modificadores **sin otra migración de `order_items`**: `line_type = 'combo_child'`, `product_id`, recargo, cantidad y profundidad 2 ya cubiertos por el diseño de F5 (verificación de diseño, no de implementación en F5).