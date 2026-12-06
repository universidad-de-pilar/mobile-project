# Catálogo avanzado, F2: análisis de disponibilidad por días y horarios (producto y categoría)

Estado: análisis completo y decisiones de fase aprobadas (F2-D-1 a F2-D-10, F2-N1 y F2-N5 aprobadas; F2-N2 y F2-N4 aceptadas como mecánicas; F2-N3 anulada). Implementado y revisado en las entregas 1 a 3; commiteado en backend `0e5abe2` y mobile `ce04c5a`; pendiente de validación del usuario. Plan general en `docs/pendientes/catalogo-avanzado.md`; diseño en `docs/pendientes/catalogo-avanzado-f2-diseno.md`; modelo de formato en `docs/pendientes/catalogo-avanzado-f1-analisis.md`.

## Situación actual (verificada antes de F2)

- `products` solo tenía `is_available BOOLEAN NOT NULL DEFAULT TRUE`; el catálogo lo filtra en SQL y el pedido lo valida en la transacción. `categories` era plana, sin horarios. `stores` no tenía zona horaria (la agrega el script `015`).
- Forma de franjas ya probada en la agenda de pantallas: `days` bitmask 1 a 127 (lunes=1 … domingo=64), `start`/`end` `HH:MM`, intervalo `[start,end)`, sin cruzar medianoche, solape validado en aplicación con 422 `INVALID_SLOT`/`SLOT_OVERLAP` (`database/scripts/001_schema.sql`, `backend/src/screens/domain/screen-schedule.ts`). F2 reutiliza la forma y extrae los helpers puros a `backend/src/shared/domain/`.
- Catálogo público: ETag SHA-1 del cuerpo, `Cache-Control: public, max-age=5`, `Vary: X-Tenant-Slug`, 304; errores sin encabezados (`backend/src/products/api/public-catalog.controller.ts`). El autopedido pide el catálogo una sola vez (`mobile/src/context/CatalogDataContext.tsx`), sin polling.
- Pedido: núcleo compartido `placeOrder` valida `is_available` y lanza 409 `PRODUCTS_UNAVAILABLE` con `reason: 'unavailable' | 'not_found'` sin guardar ni consumir número (`backend/src/orders/application/place-order.ts`, `backend/src/orders/domain/order.errors.ts`). WhatsApp y Mercado Pago usan el snapshot ya calculado y no dependen de la disponibilidad.
- Backoffice: editor de producto con un toggle "Disponible para pedir"; el tab Catálogo solo crea categorías (la API ya tenía `PATCH`/`DELETE` sin consumidor mobile); Ajustes edita nombre y WhatsApp. `keepOrderable` filtraba solo por `is_available`.
- Zona horaria: no había librerías de zonas; `Intl.DateTimeFormat` nativo sirve para validar zonas y obtener día/hora locales (precedente en métricas, con `now` inyectable para tests y 400 `INVALID_TIME_ZONE`). Próximo script libre: `015`; el runner compara checksum y prohíbe editar scripts aplicados.

Deuda encontrada (preexistente y relevante):

1. El cliente abierto nunca se entera de cambios de disponibilidad (fetch único); con horarios el problema se amplifica porque cambia sola durante el día. F2 la corrige para el horario evaluando en el cliente y reevaluando cada 60 s y al enfocar.
2. `keepOrderable` solo miraba `is_available`; la depuración del backoffice no quitaba productos fuera de horario.
3. No había UI de edición de categorías; el horario de categoría exige una superficie nueva.
4. `ProductCard` no tenía estado deshabilitado; hacía falta en las cuatro variantes y en la hoja, con accesibilidad y sin romper 360 px.
5. La agenda de pantallas usa el reloj del dispositivo sin zona horaria; convive con la zona del local del catálogo y debe documentarse que pantallas no cambia.

## Decisiones aprobadas

| ID | Decisión | Resolución |
| --- | --- | --- |
| F2-D-1 | Forma de la franja | `days` bitmask 1 a 127, `start`/`end` `HH:MM`, `[start,end)`, `end > start`, sin cruzar medianoche; varias franjas por dueño; 20:00–02:00 se expresa con dos franjas y un atajo de UI. `end` admite `24:00` (F2-N5). |
| F2-D-2 | Regla de combinación | Intersección (AND): disponible = `is_available` AND (categoría sin franjas OR ahora en una) AND (producto sin franjas OR ahora en una). Sin franjas = siempre disponible. |
| F2-D-3 | Dónde se evalúa "ahora" | El catálogo envía franjas de producto y categoría + `store.timezone`; el cliente evalúa con su reloj y reevalúa cada 60 s y al volver a la app. Payload independiente del tiempo; el servidor sigue siendo la autoridad al crear el pedido. |
| F2-D-4 | Qué ve el cliente fuera de horario | Deshabilitado con "Disponible de X a Y" (ventana efectiva producto ∩ categoría; vacía = "No disponible por ahora"). `is_available = false` sigue oculto. La categoría fuera de horario se ve atenuada pero es navegable. |
| F2-D-5 | Validación del pedido | 409 aditivo `PRODUCTS_UNAVAILABLE` con `details[].reason: 'out_of_schedule'`; borde `[start,end)` por minuto en la zona del local; reloj inyectable; `OrderStore` gana `timezone`; carrito intacto ante 409; `keepOrderable` por disponibilidad efectiva; aplica a alta pública y backoffice. |
| F2-D-6 | Zona horaria | Columna `stores.timezone VARCHAR(64) NOT NULL DEFAULT 'America/Argentina/Buenos_Aires'`; validación `isValidTimeZone`; 400 `INVALID_TIME_ZONE`; expuesta en `GET /stores/:id`, `PATCH /stores/:id` y catálogo público; editable en Ajustes. |
| F2-D-7 | Caché | Mecanismo intacto: ETag SHA-1 del cuerpo, `max-age=5`, `Vary`, 304; sin `server_now`; test de ETag estable al avanzar el reloj. |
| F2-D-8 | Tablas y helpers | Dos tablas espejo de `screen_playlists` (`product_availability_slots`, `category_availability_slots`), script `015` (incluye `stores.timezone`), helpers puros extraídos a `shared`, lecturas por lote `ANY` sin N+1. |
| F2-D-9 | Superficie de edición | Sección "Horarios" en el editor de producto y hoja de edición de categoría (nombre + franjas) desde el tab Catálogo; `SlotSheet` reutilizado sin selector de playlist. |
| F2-D-10 | Estado efectivo en el backoffice | Badge "Fuera de horario" informativo; toggle y filtro "Solo disponibles" conservan el significado manual; `keepOrderable` y el catálogo del alta de órdenes usan disponibilidad efectiva. |

| ID | Decisión nueva | Estado y resolución |
| --- | --- | --- |
| F2-N1 | Aviso de no intersección producto/categoría | APROBADA: aviso no bloqueante en el editor de producto; el producto se guarda igual. |
| F2-N2 | Corrección del desvío de reloj por header `Date` | ACEPTADA (mecánica): **no** se implementa en F2; el 409 del servidor es la red. |
| F2-N3 | Tope y código `TOO_MANY_SLOTS` | ANULADA: no hay código propio; el tope de 50 lo valida el DTO con `@ArrayMaxSize(50)` y responde 400. |
| F2-N4 | `isValidTimeZone` en `shared` | ACEPTADA (mecánica): movido a `backend/src/shared/domain/time-zone.ts`; métricas reexporta. |
| F2-N5 | `24:00` como fin de franja | APROBADA: solo en franjas de disponibilidad (producto y categoría); pantallas sigue con tope `23:59` y sin `24:00`. |

## Contratos afectados

- Base de datos: `stores.timezone`; `product_availability_slots` y `category_availability_slots` (de `product_id`/`category_id` + `tenant_id`, nunca `store_id`, por D2) en el script `015`, con CHECK, FK del dueño `ON DELETE CASCADE`, FK de tenant sin cascade, índice por dueño y comentarios.
- API de backoffice: `timezone` en `Store` (GET/PATCH, 400 `INVALID_TIME_ZONE`); `slots` en `Product` (GET/POST/PATCH) y en `Category` (GET/PATCH), con reemplazo atómico; los errores de forma responden 400 y la semántica 422 `INVALID_SLOT`/`SLOT_OVERLAP`; el alta de categoría ignora `slots` (whitelist).
- API pública: `store.timezone`, `categories[].slots` y `products[].slots`; el payload no depende del tiempo; el pedido gana `reason: 'out_of_schedule'`.
- Mobile: tipos de `api.ts`/`admin-api.ts`, helper espejo de disponibilidad, reevaluación, tarjeta y hoja deshabilitadas, carrito bloqueado, editor de producto, editor de categoría, Ajustes y `keepOrderable`.
- Documentación: `docs/api.md`, `docs/modelo-datos.md` y `docs/testing.md`; pantallas no cambia (nota explícita de que sigue con el reloj del dispositivo).

## Criterios de aceptación

1. Script `015` idempotente: agrega `stores.timezone` con default y las dos tablas de franjas; correrlo dos veces no cambia nada; checksums de `001`–`014` intactos; la semilla sigue funcionando.
2. `PATCH /stores/:id` acepta `timezone`; zona inválida → 400 `INVALID_TIME_ZONE`; `GET /stores/:id` la devuelve; Ajustes la edita con `stores:update` (empleado 403).
3. `POST`/`PATCH /products` y `PATCH /categories/:id` aceptan y devuelven `slots`; reemplazo atómico en la transacción del dueño; 422 `INVALID_SLOT`/`SLOT_OVERLAP`; 400 de validación por forma o tope; dueño de otro tenant → 404 (RNF-012).
4. Regla efectiva verificada con reloj fijo: `is_available` manda; sin franjas = siempre; intersección categoría ∩ producto; bordes `[start,end)`, cambio de día, franja nocturna en dos tramos, zona distinta a la del servidor y DST.
5. Catálogo público: `store.timezone` + franjas; payload sin campos de tiempo; ETag estable al avanzar el reloj y cambiante al editar franjas; caché intacta; consultas por lote sin N+1.
6. Pedido fuera de horario (pública y backoffice): 409 `PRODUCTS_UNAVAILABLE` con `reason: 'out_of_schedule'`; no se guarda ni se consume número; carrito intacto.
7. Autopedido: tarjeta y hoja deshabilitadas con la ventana efectiva; categoría atenuada y navegable; "Continuar" bloqueado hasta quitar las líneas fuera de horario.
8. Backoffice: sección "Horarios", editor de categoría, badge informativo y `keepOrderable` efectivo; aviso no bloqueante de F2-N1.
9. Tests unit (backend y espejo mobile), casos de uso con reloj fijo, caché y `docs/testing.md` con feliz/negativa/estrés; los pendientes de base real y visual quedan marcados como manuales.
