# Catálogo avanzado, F3: análisis de precios con fechas y horario

Estado: implementado y revisado en las entregas 1 a 3, sin commitear; pendiente de validación del usuario. El análisis de decisiones de fase (F3-D-1 a F3-D-7; F3-N1 rechazada) está aprobado; el diseño está en `docs/pendientes/catalogo-avanzado-f3-diseno.md`. Plan general en `docs/pendientes/catalogo-avanzado.md`; forma de franjas heredada de `docs/pendientes/catalogo-avanzado-f2-analisis.md` y `docs/pendientes/catalogo-avanzado-f2-diseno.md`.

## Situación actual (verificada antes de F3)

- `products.price NUMERIC(12,2) NOT NULL CHECK (price > 0)` es la única fuente del precio (`database/scripts/001_schema.sql:117,266`). En el contrato viaja como string de 2 decimales (`backend/src/products/domain/product.entity.ts:9`); el DTO usa la regex `^[0-9]{1,7}(\.[0-9]{1,2})?$` (`backend/src/products/api/dto/product.dto.ts:14`) y `assertPositivePrice` (`product.errors.ts:10-12`).
- Pedido: `placeOrder` (núcleo compartido por el alta pública y la de backoffice) lee `price` dentro de la transacción y calcula en centavos enteros; ya tiene `now` inyectable y calcula la hora local del local una sola vez (`backend/src/orders/application/place-order.ts:17-18,29,61,83-88`). Los precios del body se descartan (RNF-001, `docs/api.md:1267`).
- WhatsApp, Mercado Pago y métricas usan el snapshot de `order_items`/`orders.total`, no `products.price` (`orders/domain/whatsapp-message.ts:53`, `payments/application/create-mercadopago-checkout.use-case.ts:73`, `metrics/infraestructure/postgre-metrics.repository.ts:49,54`). F3 no los toca; `order_items` tampoco (D8 se diseña en F5).
- F2 reutilizable tal cual: forma `{days,start,end}`, `[start,end)`, `end` admite `24:00`, helpers en `backend/src/shared/domain/schedule.ts` (`isValidAvailabilitySlot`, `slotsOverlap`, `findOverlap`, `validateSlots`, `compareSlots`, `isWithinSlots`, `toLocalParts`), `AvailabilitySlotDto`, lecturas por lote `ANY`, reemplazo atómico `DELETE` + `INSERT unnest` (`postgre-product.repository.ts:108-120,200-244`), ETag SHA-1 estable en el tiempo (`backend/test/products/public-catalog-cache.spec.ts:49-55`). En mobile: espejo `mobile/src/lib/availability-rules.ts`, reloj `use-availability-now.ts` (60 s y al enfocar), `AvailabilitySlotList`/`SlotSheet`/`SlotFields`.
- Huecos: `toLocalParts` devuelve día y hora pero no la fecha calendario local (`schedule.ts:47-53`); `slotsIntersect` a nivel de listas existe solo en mobile (`availability-rules.ts:79-80`); no hay helper de precio vigente ni de solape con fechas.
- Carrito: congela `priceCents` al agregar (`mobile/src/lib/cart-rules.ts:42`), se persiste en `localStorage` en web y no detecta cambios de precio; el total de "¡Listo!" sale de la respuesta 201 (`done.tsx:95`). Confirm muestra el aviso "El precio final lo calcula el local al registrar la orden." (`confirm.tsx:187-189`).
- Backoffice: editor con campo Precio (`product-editor.tsx:222-230`), listado con `formatPrice(product.price)` (`product-row.tsx:53,81`), alta de órdenes con `product.price` y `priceCents` congelado (`new-order-reducer.ts:35`, `new-order-row.tsx:28`). No hay filtro ni orden por precio en ninguna superficie.
- Validación de franjas de F2 en el caso de uso antes de la transacción, y reemplazo `DELETE` + `INSERT` sin bloqueo de la fila del producto: dos `PATCH` concurrentes pueden dejar la unión de ambos conjuntos (`create-product.use-case.ts:46`, `update-product.use-case.ts:61-63`).
- Próximo script libre: `016`. El runner compara checksum y prohíbe editar scripts aplicados (`backend/scripts/db/plan-scripts.ts:9-25`).

Deuda encontrada:

1. Fetch único del catálogo (`mobile/src/context/CatalogDataContext.tsx:27-35`): un cambio de precios del comercio no llega a un cliente abierto hasta recargar. Igual que en F2; el servidor protege el cobro.
2. Desvío del reloj del cliente (F2-N2, no implementado): en bordes de franja o fecha el cliente puede mostrar un precio distinto del cobrado. Para el precio no hay 409; la red es el recálculo del servidor, el aviso de confirm y el total de "¡Listo!".
3. Carrera del reemplazo de franjas y etiquetas de F2 (ver arriba); F3 la corrige (F3-D-6).
4. La semilla `database/seeds/dev_local1.sql` inserta productos sin `sku` (NOT NULL desde `004`). No está en uso; no se corrige (F3-N1).

## Decisiones aprobadas

| ID | Decisión | Resolución |
| --- | --- | --- |
| F3-D-1 | Dónde vive el precio base | `products.price` sigue siendo el precio base (único y obligatorio por estructura). Tabla nueva solo para precios condicionados. Sin backfill. Enmienda la línea de alcance del plan ("el precio sale de `products`"). |
| F3-D-2 | Fechas del precio | Fechas calendario inclusivas `[from, to]` en la zona IANA del local; `NULL` = abierto; `from <= to`; un precio vencido se conserva, nunca aplica y el editor lo marca "Vencido". |
| F3-D-3 | Horario del precio | Lista de franjas con la forma de F2 en tabla hija por precio. Topes: 10 franjas por precio y 20 precios condicionados por producto (DTO, 400). Dos precios se solapan si sus fechas se intersecan y algún par de franjas se solapa. |
| F3-D-4 | Evaluación y carrito | El catálogo público envía base + condicionados sin campos de tiempo; el cliente evalúa el vigente con su reloj (60 s y al enfocar); tarjeta, hoja y carrito muestran el vigente; el carrito reevalúa `priceCents` contra el catálogo; sin bloqueo de Confirmar por cambio de precio; se mantiene el aviso de confirm. El servidor es la autoridad. ETag estable. |
| F3-D-5 | Contrato | `price` sigue siendo el base; se suma `prices: [{ amount, from?, to?, slots? }]` en `Product` y en el catálogo público. Reemplazo de conjunto: en `PATCH` ausente = sin cambios, `[]` = quitar todos, `null` = 400; en `POST` ausente = `[]`. |
| F3-D-6 | Validación y concurrencia | 422 `INVALID_PRICE` (condicionado sin fechas ni franjas, `from > to`); 422 `PRICE_OVERLAP` con los índices del par; 422 `INVALID_SLOT` reutilizado; 400 por forma, monto o topes. `SELECT ... FOR UPDATE` de la fila del producto al inicio de la transacción, que serializa también franjas y etiquetas de F2. |
| F3-D-7 | Backoffice | Sección "Precios" en el editor de producto (base + condicionados con monto, fechas y franjas, reutilizando los componentes de F2); el solape bloquea el guardado con aviso local; badge "Vencido". El listado muestra el base. El alta de órdenes muestra el precio vigente con la zona y el reloj del local. |
| F3-N1 | Corregir la semilla | RECHAZADA: la semilla no está en uso. |

## Contratos afectados

- Base de datos: script `016` con la tabla de precios condicionados (`product_id` + `tenant_id`, nunca `store_id`, por D2) y la tabla hija de franjas del precio; CHECKs, FKs `ON DELETE CASCADE` al dueño, índices por dueño y comentarios. `products.price` no cambia.
- API de backoffice: `prices` en `Product` (GET/POST/PATCH) con reemplazo atómico y los errores de F3-D-6. Sin rutas nuevas.
- API pública: `products[].prices` en el catálogo; payload sin tiempo; el pedido no cambia de forma y no gana `reason` de precio.
- Mobile: tipos, normalización defensiva, helper espejo de precio vigente, tarjeta, hoja, carrito, confirm, editor de producto, alta de órdenes y mensajes de error.
- Documentación: `docs/api.md`, `docs/modelo-datos.md`, `docs/testing.md` y la línea de alcance de `docs/pendientes/catalogo-avanzado.md`.

## Criterios de aceptación

1. Script `016` idempotente: crea las tablas de precios condicionados y sus franjas; correrlo dos veces no cambia nada; checksums de `001`–`015` intactos; `products.price` intacto.
2. `POST`/`PATCH /products` aceptan y devuelven `prices`; reemplazo atómico; 422 `INVALID_PRICE`/`PRICE_OVERLAP`/`INVALID_SLOT`; 400 por forma, monto, `null` en `PATCH` o topes; producto de otro tenant → 404 (RNF-012).
3. Concurrencia: la transacción del producto bloquea su fila antes de reemplazar precios, franjas y etiquetas.
4. Regla de precio vigente con reloj fijo: sin condicionado aplicable → base; fechas inclusivas en la zona del local (incluido el cambio de día local distinto del UTC); fechas abiertas; vencidos nunca aplican; bordes `[start,end)`, `24:00`, franja nocturna en dos tramos y DST.
5. Pedido (alta pública y backoffice): `unit_price` es el precio vigente al crear el pedido; los precios del body se siguen descartando; WhatsApp, Mercado Pago y métricas sin cambios.
6. Catálogo público: `prices` por producto; payload sin campos de tiempo; ETag estable al avanzar el reloj y cambiante al editar precios; lecturas por lote sin N+1.
7. Autopedido: tarjeta, hoja y carrito muestran el precio vigente y se reevalúan cada 60 s y al enfocar; Confirmar no se bloquea por cambio de precio.
8. Backoffice: sección "Precios" con validación local de solape y badge "Vencido"; listado con el base; alta de órdenes con el precio vigente.
9. Tests unit backend y espejo mobile, casos de uso con reloj fijo, y `docs/testing.md` con casos feliz, negativos y de estrés; lo que requiere base real o revisión visual queda marcado como manual.
