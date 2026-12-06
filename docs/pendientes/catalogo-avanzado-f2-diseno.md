# Catálogo avanzado, F2: diseño de disponibilidad por días y horarios (producto y categoría)

Estado: diseño aprobado por el usuario (F2-D-1 a F2-D-10, F2-N1 y F2-N5 aprobadas; F2-N2 y F2-N4 aceptadas como mecánicas; F2-N3 anulada). Implementado y revisado en las entregas 1 a 3 (backend y DB, backoffice mobile, autopedido mobile); commiteado en backend `0e5abe2` y mobile `ce04c5a`. Pendiente de validación del usuario, de correr el script `015` contra una base real y de la pasada visual a 360 px. El análisis está en `docs/pendientes/catalogo-avanzado-f2-analisis.md` y el plan general en `docs/pendientes/catalogo-avanzado.md`.

## 1. Objetivo y alcance

Permitir que un producto y una categoría tengan disponibilidad por días de la semana y franjas horarias, con una zona horaria por local. La disponibilidad efectiva combina el agotado manual (`is_available`), las franjas de la categoría y las del producto. El servidor sigue siendo la única fuente de verdad al crear el pedido (RNF-001); el catálogo público envía las franjas y la zona, y el cliente evalúa con su reloj.

### Incluido

- `stores.timezone` (IANA, default `America/Argentina/Buenos_Aires`) en el script `015`, editable en Ajustes.
- Tablas `product_availability_slots` y `category_availability_slots` (de `product_id`/`category_id` + `tenant_id`, nunca `store_id`).
- `slots` en producto y categoría, en `POST`/`PATCH /products` y `PATCH /categories/:id`.
- Catálogo público con `store.timezone` y `slots` por producto y categoría (payload independiente del tiempo).
- Pedido: `reason: 'out_of_schedule'` en el 409 `PRODUCTS_UNAVAILABLE`, en alta pública y backoffice.
- Backoffice: sección "Horarios" en el producto, editor de categoría, badge "Fuera de horario", `keepOrderable` por disponibilidad efectiva, selector de zona horaria.
- Autopedido: evaluación en cliente con reevaluación periódica y al enfocar, estado deshabilitado con la ventana efectiva, marcado de líneas fuera de horario y bloqueo de "Continuar".
- Helpers puros compartidos (backend) y espejo (mobile), con tests cruzados.

### Excluido

- Cruzar medianoche en una sola franja: se expresa con dos franjas y el atajo de UI.
- Cambios a la agenda de pantallas (sigue evaluando con el reloj del dispositivo, sin zona del local) y `24:00` en pantallas.
- Corrección del desvío de reloj del cliente por header `Date` (F2-N2, fuera de F2).
- Override "vender fuera de horario" para el backoffice (futuro).
- `is_available = false` sigue ocultando del catálogo exactamente como antes.
- Precios por horario (F3), menús (F4), variantes/modificadores/combos (F5/F6).

## 2. Decisiones

Las diez decisiones de fase y las nuevas están resueltas en el análisis (sección "Decisiones aprobadas"). En resumen: forma de franja espejo de pantallas más `24:00` como fin; regla de intersección; evaluación en cliente con payload estable; fuera de horario deshabilitado; 409 aditivo y validación en ambas altas; columna de zona por local; caché intacta; dos tablas y helpers compartidos; superficies de edición en producto y categoría; badge informativo y `keepOrderable` efectivo.

## 3. Modelo de datos

### 3.1 `stores.timezone`

`ALTER TABLE stores ADD COLUMN IF NOT EXISTS timezone VARCHAR(64) NOT NULL DEFAULT 'America/Argentina/Buenos_Aires';`

`NOT NULL` con default completa las filas existentes sin migración de datos; la semilla de desarrollo usa columnas explícitas y no se rompe. Se guarda el string IANA tal cual y la validación definitiva es la aplicación (`isValidTimeZone`).

### 3.2 `product_availability_slots` y `category_availability_slots`

Espejo de `screen_playlists`, sin la fila "por defecto" (`days IS NULL`): "sin franjas = siempre disponible" se modela con ausencia de filas.

| Columna | Tipo | Nulo | Default | Restricción |
| --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK |
| `product_id` / `category_id` | UUID | no | | FK al dueño `ON DELETE CASCADE` |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade (no se borra un tenant en cascada desde estas tablas) |
| `days` | SMALLINT | no | | CHECK `days BETWEEN 1 AND 127` |
| `start_time` | TIME | no | | CHECK combinado `end_time > start_time` |
| `end_time` | TIME | no | | ídem; admite `TIME '24:00:00'` |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | |

CHECKs nombrados: `ck_product_availability_slots_schedule` y `ck_category_availability_slots_schedule`, ambos `days BETWEEN 1 AND 127 AND end_time > start_time`. Índices: `ix_product_availability_slots_product (product_id)` y `ix_category_availability_slots_category (category_id)`, que sirven la lectura por lote `ANY` y la comprobación `CASCADE`. El solape y el tope de 50 los valida la aplicación.

`tenant_id` se repite en la franja para cumplir RNF-012 (aislar sin join al dueño), no para seleccionar filas: `product_id`/`category_id` es UUID único por fila.

### 3.3 Script `015`

`database/scripts/015_availability_slots.sql`: agrega la columna, crea las dos tablas, sus índices y `COMMENT ON` repetibles. Usa `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS` y `CREATE INDEX IF NOT EXISTS`; no edita ningún script anterior (el runner compara checksum) y no siembra datos.

### 3.4 Diagrama entidad-relación

```mermaid
erDiagram
    tenants ||--o{ product_availability_slots : "aisla"
    products ||--o{ product_availability_slots : "franjas"
    tenants ||--o{ category_availability_slots : "aisla"
    categories ||--o{ category_availability_slots : "franjas"

    stores {
        uuid store_id PK
        varchar timezone "IANA, default Buenos Aires"
    }
    product_availability_slots {
        uuid slot_id PK
        uuid product_id FK
        uuid tenant_id FK
        smallint days "lunes=1 ... domingo=64"
        time start_time
        time end_time "fin exclusivo, admite 24:00"
    }
    category_availability_slots {
        uuid slot_id PK
        uuid category_id FK
        uuid tenant_id FK
        smallint days
        time start_time
        time end_time
    }
```

## 4. Backend

### 4.1 Módulo compartido (`backend/src/shared/`)

- `domain/schedule.ts`: `AvailabilitySlot`, `TIME_RE` (00:00 a 23:59), `END_TIME_RE` (00:00 a 23:59 o 24:00), `MAX_SLOTS_PER_OWNER = 50`, `isValidSlot` (la regla de pantallas, sin regex y sin `24:00`), `isValidAvailabilitySlot` (agrega formato y `24:00` como fin), `slotsOverlap`, `findOverlap`, `validateSlots` (forma y solape; el tope lo aplica el DTO), `compareSlots`, `toLocalParts` (Intl nativo, `hourCycle: 'h23'`) e `isWithinSlots` (lista vacía = siempre; `[start,end)` por comparación de texto).
- `domain/availability.ts`: `AvailabilityInput` e `isAvailableAtLocalParts` (la regla de intersección); `isAvailableNow` la envuelve con `toLocalParts`.
- `domain/time-zone.ts`: `isValidTimeZone` (Intl), movido desde métricas.
- `domain/schedule.errors.ts`: `invalidSlot` y `slotOverlap`; `domain/time-zone.errors.ts`: `invalidTimeZone`.
- `api/availability-slot.dto.ts`: `AvailabilitySlotDto` (`days` 1 a 127, `start` con `TIME_RE`, `end` con `END_TIME_RE`); la semántica (`end > start`, solape) la valida el caso de uso.
- `screens/domain/screen-schedule.ts` reexporta `isValidSlot`/`slotsOverlap`/`findOverlap`; `metrics/domain/time-zone.ts` y `metrics/domain/metrics.errors.ts` reexportan `isValidTimeZone`/`invalidTimeZone`. Sin cambios de comportamiento.

### 4.2 `stores`

`StoreRow` y `StorePatch` ganan `timezone`; `COLUMNS` y `UPDATABLE` la incluyen. `UpdateStoreDto` la acepta (`@IsDefinedIfSent`, recorte, máximo 64); `UpdateStoreUseCase` valida con `isValidTimeZone` y, si falla, lanza 400 `INVALID_TIME_ZONE` antes de tocar la base. `GET /stores` y `GET /stores/:id` la devuelven. `findActiveStoreBySlug` agrega `timezone` a su `SELECT` para el catálogo público.

### 4.3 `products`

- `Product` gana `slots`; `toProductResponse` lo devuelve (`[]` si falta) y `CreateProductData`/`UpdateProductData` lo aceptan (`undefined` = sin cambios en `PATCH`; `[]` = quitar todas).
- `IProductRepository` gana `findSlotsByProductIds` y `findSlotsByCategoryIds`; el segundo vive en el repositorio de producto porque el catálogo público necesita las franjas de las categorías de sus líneas sin acoplar `products` a `categories` (desvío aceptado, sección 10).
- `create` y `update` reemplazan el conjunto en la misma transacción del producto con `DELETE` + `INSERT ... unnest` (alias `s`/`e` para no usar `end`, que es palabra reservada). `findAll`/`findOne` cargan etiquetas y franjas en un lote cada uno (`findSlotsByProductIds`), ordenadas con `compareSlots`.
- Los casos de uso `CreateProductUseCase`/`UpdateProductUseCase` validan con `validateSlots`; el DTO aplica `@ArrayMaxSize(50)`.

### 4.4 `categories`

- `Category` gana `slots`; `UpdateCategoryData` gana `slots` (undefined = sin cambios). `PATCH /categories/:id` valida con `validateSlots` y reemplaza el conjunto en la misma transacción de la categoría; `findAll` carga las franjas por lote y `update` devuelve la categoría con sus franjas.
- El alta (`POST /categories`) sigue sin franjas: devuelve `slots: []`.
- `ICategoryRepository` gana `findSlotsByCategoryIds` (lo usa además el repositorio de categorías para sus propias lecturas; el catálogo público usa el del repositorio de producto).

### 4.5 `orders`

- `UnavailableProduct.reason` gana `'out_of_schedule'`; `OrderStore` gana `timezone`; `OrderProduct` gana `category_id`.
- `IOrderTransaction` gana `findProductSlots` y `findCategorySlots` (por lote `ANY`, dentro de la transacción); `findStoreBySlug`/`findStoreById` y `findProducts` agregan `timezone`/`category_id`.
- `placeOrder` gana `now: Date = new Date()`. Tras el chequeo actual de existencia y `is_available`, carga las franjas de productos y de categorías y evalúa cada ítem con `isAvailableAtLocalParts` y la hora local del local calculada una sola vez; si alguno queda fuera, lanza `productsUnavailable(details)` con `out_of_schedule` sin guardar nada ni consumir número.
- `CreateOrderUseCase` y `CreateBackofficeOrderUseCase` no cambian: comparten el núcleo.

## 5. Contrato de API

La forma y la semántica de `slots` están en `docs/api.md`, sección 1.7. Resumen:

- Franja `{ days, start, end }`; `days` bitmask 1 a 127; `[start,end)`; `end > start`; no cruza medianoche; `24:00` solo como `end` en disponibilidad; `[]` = sin restricción; ausente en `PATCH` = sin cambios; máximo 50 (400 de validación); orden por `days`, `start`, `end`.
- `Store` gana `timezone`; `PATCH /stores/:id` la acepta y 400 `INVALID_TIME_ZONE` si no es IANA.
- `Product` gana `slots` en `GET`, `POST` y `PATCH`; los errores de forma responden 400 de validación y la semántica 422 `INVALID_SLOT`/`SLOT_OVERLAP`.
- `Category` gana `slots` en `GET` y `PATCH`; `POST` las ignora (whitelist); la forma responde 400 y la semántica los mismos 422.
- Catálogo público: `store.timezone`, `categories[].slots` y `products[].slots`; el servidor no evalúa horario y el payload no tiene campos de tiempo, por lo que el ETag es estable en el tiempo y cambia cuando cambia cualquier dato del cuerpo (catálogo, franjas, etiquetas, tema, datos del local o del comercio). `Cache-Control: public, max-age=5`, `Vary` y 304 siguen igual.
- Pedido: 409 `PRODUCTS_UNAVAILABLE` con `details[].reason` `unavailable` | `not_found` | `out_of_schedule`; borde por minuto en la zona del local; misma respuesta en pública y backoffice.

## 6. Mobile (Expo SDK 57)

Sin bibliotecas nuevas: `Intl.DateTimeFormat` nativo.

### 6.1 Tipos y normalización

- `mobile/src/lib/api.ts`: `AvailabilitySlot`; `PublicProduct.slots`, `CatalogCategory.slots` y `PublicCatalog.store.timezone`; `DEFAULT_STORE_TIME_ZONE`; `getPublicCatalog` normaliza franjas (descarta malformadas, ordena) y resuelve una zona inválida o ausente al default; `ApiError` gana `unavailableReasons` (deduplicados del `details`).
- `mobile/src/lib/admin-api.ts`: `Product`/`ProductInput` ganan `slots`, `Category` gana `slots`, `Store` gana `timezone`, `updateStore` acepta `timezone` y se agrega `updateCategory`; las respuestas sin `slots` se normalizan a `[]`.

### 6.2 Helper espejo y ventana efectiva

`mobile/src/lib/availability-rules.ts` es el espejo puro del backend (`TIME_RE`, `END_TIME_RE`, `isValidAvailabilitySlot`, `slotsOverlap`, `findOverlap`, `compareSlots`, `sortSlots`, `toLocalParts`, `isWithinSlots`, `isAvailableAtLocalParts`, `isAvailableNow`), con comentario cruzado y tests espejo. Agrega:

- `slotsIntersect(a, b)` para el aviso de F2-N1.
- `availabilityText(slots)`: texto corto; `null` sin franjas; "Disponible de 08:00 a 12:00", con días parciales y "(y N horarios más)".
- `effectiveSlots(categorySlots, productSlots)`: intersección (días AND, `start` máximo, `end` mínimo).
- `effectiveAvailabilityText(...)`: texto de la ventana efectiva; `null` si ninguna capa restringe y "No disponible por ahora" si ambas restringen sin intersección.
- `nightSlots(days, start, end)`: par con fin `24:00` y madrugada en el día rotado un bit (domingo 64 pasa a lunes 1); `nightEndOptions`, `slotsFromSelection` y `slotLimitMessage`.

`mobile/src/lib/catalog-availability.ts` calcula el estado por categoría y producto para un instante (una sola conversión local), `catalogHasSlots`, `productIndex` y `scheduleLabels` (ventana efectiva formateada).

### 6.3 Reevaluación

`useAvailabilityNow(enabled)` devuelve un `Date` que se actualiza al montar, cada 60 s y al volver a la app (`AppState` `active`; también `window.focus` en web). No re-pide el catálogo. Se activa solo si el catálogo tiene franjas. El tab Catálogo del backoffice usa el mismo criterio para el badge.

### 6.4 Tarjeta, hoja y categoría

- `product-card.tsx`: nuevas props `disabled`, `availabilityLabel` y `reserveAvailabilityRow`; con `disabled` el "+" queda inactivo (`disabled`, `accessibilityState`) y anuncia "No disponible ahora"; la fila de disponibilidad muestra el texto y el `accessibilityLabel` de la **tarjeta** anuncia el horario. Fila fija de una línea para que el alto no dependa del estado.
- `product-detail-sheet.tsx`: "Agregar" deshabilitado, aviso "Fuera de horario · …" y la lista de franjas efectivas; la hoja no reinicia la cantidad cuando solo cambia la disponibilidad (identidad por `productId`).
- `catalog-view.tsx`: calcula disponibilidad con `catalogAvailability`, pasa props a tarjeta y hoja, muestra una línea "Fuera de horario · …" para la categoría activa; la vista previa (`interactive: false`) lo hereda.
- `category-nav.tsx` y `chip.tsx`: la categoría fuera de horario se ve atenuada (nunca solo color: también tipografía), con su etiqueta visible en lista/grilla y en el `accessibilityLabel`, pero sigue navegable.
- `cart.tsx` y `confirm.tsx`: `cartAvailability` marca las líneas fuera de horario ("Fuera de horario · Disponible de …"), bloquea "Continuar"/"Confirmar" y muestra el aviso; ante un 409, `unavailableOrderMessage` distingue el motivo conservando el carrito intacto.

### 6.5 Editor de producto y F2-N1

`product-editor.tsx` gana la sección "Horarios" con `AvailabilitySlotList` (lista con quitar y botón "Agregar horario" que abre `SlotSheet` sin playlist). El solape bloquea el guardado con aviso local; si producto y categoría tienen franjas y no intersectan, muestra un aviso **no bloqueante** (F2-N1). Las franjas viajan en el mismo `POST`/`PATCH`.

### 6.6 Editor de categoría

`category-editor-sheet.tsx` (nuevo) edita nombre y franjas desde el tab Catálogo (solo con `categories:update`). El alta de franja es un paso dentro del mismo modal (`SlotFields`), con solape y tope validados en cliente; guarda con `updateCategory` y maneja `CATEGORY_NAME_TAKEN` con `categoryErrorMessage`.

### 6.7 Ajustes y zona horaria

`ajustes.tsx` agrega el campo "Zona horaria" con selector de lista curada más búsqueda (`timezones.ts`, zonas de América) y "Usar zona del dispositivo" (`deviceTimeZone`). Guarda con `updateStore`; `INVALID_TIME_ZONE` tiene mensaje propio. Si `GET /stores/:id` falla en el backoffice (catálogo y alta de órdenes), se evalúa con `America/Argentina/Buenos_Aires` (`DEFAULT_TIME_ZONE`), el mismo default de la base.

### 6.8 Reuso de `SlotSheet` y atajo nocturno

`SlotSheet` acepta `hidePlaylist` (variante disponibilidad, sin playlist, `onSave` emite `AvailabilitySlot[]` y `maxSlots` limita el par nocturno). `SlotFields` concentra días, horas y el interruptor "Termina al día siguiente": con el interruptor activo, "Hasta" ofrece horas de madrugada anteriores al inicio y el guardado genera las dos franjas con días rotados; sin él, "Hasta" llega hasta `24:00`. La agenda de pantallas mantiene su variante (sin `24:00` ni cruce).

### 6.9 `keepOrderable` y alta de órdenes

`admin-order-rules.ts` gana `createAvailabilityCheck` (partes locales una vez por lote) y `isProductOrderable`. `buildOrderableCatalog` acepta la zona y el reloj y deja afuera lo que está fuera de horario; `keepOrderable` filtra por disponibilidad efectiva. `new-order-form.tsx` lee la zona del local y depura el carrito con ese criterio tras un 409. `new-order-reducer` pasa el contexto de disponibilidad.

## 7. Errores y casos borde

- `slots` ausente en `POST` = `[]`; ausente en `PATCH` = sin cambios; `[]` quita todas; `null` en `PATCH` = 400. Los errores de **forma** (campo faltante, `days` fuera de 1 a 127, hora con formato inválido —el fin admite `24:00`—, más de 50 franjas) responden 400 de validación; con forma válida, `end <= start` (incluida una franja nocturna en un solo tramo) responde 422 `INVALID_SLOT` y el solape 422 `SLOT_OVERLAP` con `details.slots`.
- Producto con franjas fuera de la ventana de su categoría: se guarda igual, queda efectivamente no disponible y el editor avisa (F2-N1).
- Zona inválida en `PATCH /stores` → 400 `INVALID_TIME_ZONE`; DST se resuelve con `Intl` (hora ambigua elige el offset canónico; hora inexistente nunca matchea).
- Cliente con reloj desviado: muestra un horario incorrecto; el 409 del servidor es la red. Carrera de borde: el 409 es la red diseñada y el carrito queda intacto.
- Borrar producto/categoría borra sus franjas por `CASCADE`; dueño de otro tenant = 404 y las lecturas filtran `tenant_id`.
- Empleado sin `stores:update`/`categories:update` no edita zona ni franjas de categoría (403).
- Pantallas no cambia: reloj del dispositivo, sin zona del local y sin `24:00`.

## 8. Pruebas

- Backend: `test/shared/schedule.spec.ts` y `availability.spec.ts` (forma, `24:00`, solape, bordes, cambio de día, nocturna, zona distinta, DST); casos de uso de producto, categoría y local; `place-order.spec.ts` con reloj fijo; altas pública y backoffice; repositorios de producto y categoría (lote, `24:00`, reemplazo atómico); catálogo público y ETag estable; DTO con `null`/tope; `screen-schedule` y métricas siguen verdes por los reexports.
- Mobile: `availability-rules.test.ts`, `catalog-availability.test.ts`, `cart-availability.test.ts`, `api-catalog-availability.test.ts`, `timezones.test.ts`, `admin-order-rules.test.ts`, `product-rules.test.ts`, `store-rules.test.ts`.
- Manual: script `015` dos veces sobre base limpia y con datos; contrato con backend y base real; UI del backoffice y del autopedido a 360 px; carrito intacto ante 409; k6 de bordes (TC-320) y supertest con base quedan pendientes.
- `docs/testing.md` documenta TC-311 a TC-321 y la sección de la regla de disponibilidad, con los pendientes marcados como manuales.

## 9. Archivos

- Database: `database/scripts/015_availability_slots.sql`.
- Backend nuevos: `src/shared/api/availability-slot.dto.ts`, `src/shared/domain/{schedule,availability,time-zone,schedule.errors,time-zone.errors}.ts`; tests `test/shared/*`, `test/orders/place-order.spec.ts`, `test/products/postgre-product.repository.spec.ts`, `test/categories/postgre-category.repository.spec.ts`.
- Backend modificados: `screens/domain/screen-schedule.ts` y `screen.errors.ts` (reexport), `metrics/domain/time-zone.ts` y `metrics.errors.ts` (reexport), `products/**` (entidad, repositorio, DTO, casos de uso, catálogo público), `categories/**`, `stores/**`, `tenants/**`, `orders/**`.
- Mobile nuevos: `src/lib/availability-rules.ts`, `src/lib/catalog-availability.ts`, `src/lib/cart-availability.ts`, `src/lib/use-availability-now.ts`, `src/lib/timezones.ts`, `src/components/admin/availability-slots.tsx`, `src/components/pantallas/slot-fields.tsx`, `src/components/catalog/category-editor-sheet.tsx`; tests `src/lib/*availability*.test.ts`, `timezones.test.ts`.
- Mobile modificados: `lib/api.ts`, `lib/admin-api.ts`, `lib/admin-order-rules.ts`, `lib/new-order-reducer.ts`, `lib/product-rules.ts`, `lib/store-rules.ts`, `lib/product-tags.ts`, `components/pantallas/slot-sheet.tsx`, `components/product-editor.tsx`, `components/ui/mostrador/{product-card,product-detail-sheet,chip}.tsx`, `components/catalog/{catalog-view,category-nav}.tsx`, `app/admin/(tabs)/{catalogo/index,ajustes}.tsx`, `components/admin/{new-order-form,product-row}.tsx`, `app/[tenantSlug]/[storeSlug]/{cart,confirm}.tsx`.

## 10. Desviaciones de implementación aceptadas

| Desviación | Motivo |
| --- | --- |
| `findSlotsByCategoryIds` se implementa en el repositorio de producto (para el catálogo público) y también en el de categoría (para sus lecturas) | El catálogo público no debe acoplar `products` a `categories`; el repositorio de categoría necesita lo propio para `findAll`/`update`. |
| El editor de categoría usa un paso con `SlotFields` dentro del modal, no un `SlotSheet` superpuesto | Evita apilar dos modales; reutiliza los mismos campos y validaciones. |
| El atajo nocturno rotula "Termina al día siguiente" y genera el par con la madrugada en el día siguiente | Es el texto que entiende el comercio y evita cargar 20:00–02:00 como un solo tramo (422). |
| `24:00` se admite solo en disponibilidad; `isValidSlot` de pantallas queda sin regex y sin `24:00` | Conserva intactos el comportamiento y los tests de la agenda de pantallas. |
| El texto mostrado al cliente es la ventana efectiva producto ∩ categoría, y "No disponible por ahora" si es vacía | Es lo único que se puede pedir; mostrar solo la franja del producto confundiría. |
| La categoría fuera de horario se muestra atenuada y navegable (no se oculta) | El cliente ve qué vuelve y cuándo; ocultarla haría desaparecer la categoría del menú. |
| El badge del backoffice se recalcula cada 60 s y al volver a la app | La disponibilidad cambia sola en los bordes; no hace falta refetch del catálogo. |
| Si `GET /stores/:id` falla, el backoffice evalúa con `America/Argentina/Buenos_Aires` | Evita romper el badge y el alta de órdenes por un fallo de red; es el default de la base. |
| `slots` en `POST /products` acepta `null` como ausente; en `PATCH`, `null` es 400 | Comportamiento de `@IsOptional` en el alta; en la edición `null` es ambiguo. |

## 11. Criterios de aceptación

1. Script `015` idempotente: agrega `stores.timezone` (NOT NULL, default BA) y las dos tablas con CHECKs, FK del dueño `ON DELETE CASCADE`, FK de tenant sin cascade, índices y comentarios; correrlo dos veces no cambia nada; checksums de `001` a `014` intactos; semilla funcional.
2. `PATCH /stores/:id` acepta `timezone`; IANA inválida → 400 `INVALID_TIME_ZONE`; `GET /stores/:id` la devuelve; Ajustes la edita con `stores:update` (empleado 403).
3. `POST`/`PATCH /products` y `PATCH /categories/:id` aceptan y devuelven `slots`; reemplazo atómico en la transacción del dueño; 422 `INVALID_SLOT`/`SLOT_OVERLAP`; 400 por forma o tope; dueño de otro tenant → 404 (RNF-012).
4. Disponibilidad efectiva verificada con reloj fijo: `is_available` manda; sin franjas = siempre; intersección; borde `[start,end)` por minuto en la zona del local (start/end exactos, cambio de día, nocturna en dos tramos, zona distinta, DST).
5. Catálogo público con `store.timezone` y franjas por producto y categoría; payload sin campos de tiempo; ETag/304/`Cache-Control`/`Vary` intactos; el ETag no cambia al avanzar el reloj; consultas por lote sin N+1 y consulta caliente intacta.
6. `POST /orders` (pública y backoffice) con producto fuera de horario → 409 `PRODUCTS_UNAVAILABLE` con `reason: 'out_of_schedule'`; no se guarda ni se consume número; dentro de franja → 201 con total correcto (RNF-001).
7. Autopedido: líneas fuera de horario marcadas y "Continuar" bloqueado hasta quitarlas; tarjeta y hoja deshabilitadas con la ventana efectiva, accesibles, tokens AA, 360 px en las cuatro variantes; la vista previa hereda; ante 409 el carrito queda intacto.
8. Backoffice: sección "Horarios" en producto; editor de categoría desde el tab Catálogo; badge "Fuera de horario"; `keepOrderable` efectivo; aviso no bloqueante de F2-N1.
9. Tests unit (backend y espejo mobile), casos de uso con reloj fijo, caché y contrato al día; `docs/api.md`, `docs/modelo-datos.md` y `docs/testing.md` actualizados; nota de que pantallas sigue con el reloj del dispositivo.
