# Mostrador: contrato de API (R1)

Contrato HTTP para el MVP del 02/11/2026 (R1). Es la referencia compartida entre las tres pistas de trabajo: backend, backoffice (Expo) y web (autopedido y reproductor de pantalla). Los nombres de campos coinciden con las columnas de `docs/modelo-datos.md`; los identificadores RF-xxx y HU-xx son los de `docs/requerimientos.xlsx` y `docs/funcional.md`.

Regla de oro: si el código y este documento difieren, se corrige el que esté equivocado **en el mismo cambio** y se avisa a las otras pistas. La sección 15 lista las diferencias conocidas hoy.

## 1. Convenciones

### 1.1 URL base y formato

| Entorno | URL base |
| --- | --- |
| Desarrollo | `http://localhost:3000` (el backend escucha en `PORT`, por defecto 3000) |
| Producción | `https://api.mostrador.io` (el API vive en su propio origen; el sitio web es `https://mostrador.io` y el detalle del despliegue es R2) |

- Las rutas de este documento son las del backend, sin prefijo global (como hoy: `POST /auth/login`).
- Cuerpos y respuestas en JSON (`Content-Type: application/json`), salvo las subidas de archivos (`multipart/form-data`) y los archivos estáticos.
- Los campos JSON van en `snake_case`, igual que los DTO existentes (`first_name`, `access_token`) y que las columnas.
- El backend usa `ValidationPipe({ whitelist: true, transform: true })`: los campos desconocidos del body se descartan sin error (no hay `forbidNonWhitelisted`).
- Los identificadores son UUID. Los campos `*_url` de archivos son rutas relativas a la URL base (`/media/...`).

### 1.2 Resolución del tenant

Toda ruta, salvo `/auth/*`, `GET /me/tenants` y las del contexto admin (ver abajo), necesita un tenant. El backend lo resuelve así (RF-002):

1. Se lee el encabezado `X-Tenant-Slug: local1` y ese `slug` se busca en `tenants.slug`. El API no mira el Host. Quién arma el encabezado depende de la audiencia:
   - **Rutas públicas** (`/{tenantSlug}/screen/*` y `/{tenantSlug}/{storeSlug}/*`): el cliente toma el primer segmento de la ruta (`mostrador.io/local1`, en desarrollo `localhost:8081/local1`) y lo reenvía en el encabezado.
   - **Backoffice**: la URL no lleva el slug (hay un solo backoffice en `/admin/*`, con login en `/admin/login` para cualquier usuario); el cliente envía el **comercio activo** que la persona eligió después del login (`GET /me/tenants`). Ese comercio vive en el estado del cliente, no en la ruta.
2. Responde **404** con `code: "TENANT_NOT_FOUND"` si el encabezado falta, el slug no existe, está en la lista reservada (`www`, `api`, `app`, `screen`, `assets`, `inspector`, `manifest`, `public`, `expo-dev-plugins`) o tiene formato inválido. Si el tenant existe pero está suspendido (`is_active = false`) responde **503** con `code: "TENANT_SUSPENDED"` en todas sus rutas, incluidos `/auth/*`: nadie entra ni confirma pedidos hasta reactivarlo. El contexto `admin` no se ve afectado. El backoffice no envía el encabezado hasta tener un comercio activo (login y `GET /me/tenants` van sin él), así que un comercio suspendido no bloquea el ingreso: aparece deshabilitado en el selector si la persona tiene otro comercio activo, o el selector muestra el estado vacío si no tiene ninguno.
3. **Contexto admin (plataforma):** el slug reservado `admin` (`X-Tenant-Slug: admin`, que el sitio web envía en la raíz `/admin`) no es un tenant: no se adjunta ninguna fila de `tenants` y la solicitud queda marcada como contexto de administrador de la plataforma. En ese contexto solo responden `/auth/*`, `/me`, `/tenants*`, `/users*`, `/audit*` y `/metrics/platform`; cualquier otra ruta (`/stores`, `/public/*`, `/metrics/orders`, `/media/*`, etc.) da 404 `TENANT_NOT_FOUND`, así que el contexto admin nunca expone datos de un tenant.

El tenant resuelto es el único `tenant_id` que usa cualquier consulta (ver aislamiento en `docs/modelo-datos.md`, sección 4).

### 1.3 Tres audiencias y su autenticación

| Audiencia | Quién | Autenticación | Prefijo de rutas |
| --- | --- | --- | --- |
| Backoffice | Dueño y empleado, app Expo (Android y web) | `Authorization: Bearer <access_token>` (JWT del login existente) | `/me`, `/stores`, `/categories`, `/products`, `/menus`, `/content`, `/playlists`, `/screens`, `/orders`, `/payment-methods` |
| Administrador de la plataforma | Usuario con rol `root`, en la raíz `/admin` (`X-Tenant-Slug: admin`) | `Authorization: Bearer <access_token>` | `/me`, `/tenants`, `/users`, `/audit`, `/metrics/platform` (y `/auth/*` para entrar) |
| Pantalla | Televisor con el reproductor `/{tenant}/screen/:token` | El token de la pantalla en la ruta; sin login | `/player/:token/...` |
| Cliente público | Persona que escanea el QR | Anónimo; tenant por `X-Tenant-Slug` | `/public/...` y archivos en `/media/...` |

- Backoffice: el guard JWT es global y ya existe; las rutas públicas lo omiten con `@Public()`. Las rutas del backoffice usan `@RequirePermissions('<codigo>')` (códigos en la sección 12). Además de un JWT válido, el usuario debe ser **miembro activo del tenant resuelto**: fila en `users_tenants` con `user_id = sub`, `tenant_id` resuelto e `is_active = true`; si no, 403 `NOT_A_MEMBER`. El rol `root` es la excepción: pasa el guard de pertenencia y el de permisos en **cualquier** tenant (administra todo), y es el único usuario aceptado en el contexto admin, donde no hay tenant.
- El backoffice tiene una sola sesión: el token se guarda en una clave única del cliente (`mostrador.token`, `localStorage` en web y `SecureStore` en nativo) y el comercio activo en otra (`mostrador.active-tenant`). Cambiar de comercio no cambia el token, solo el encabezado `X-Tenant-Slug` de las siguientes solicitudes.
- Las rutas `/player/*`, `/public/*`, `/media/*` y `/auth/*` son `@Public()`.

### 1.4 Formato de errores

El backend devuelve el formato por defecto de NestJS, y así se mantiene:

```json
{ "statusCode": 400, "message": ["email must be an email"], "error": "Bad Request" }
```

- `message` es un `string` (excepciones lanzadas con texto, por ejemplo `"Las credenciales no son correctas"`) o un `string[]` (errores de validación de `class-validator`).
- Extensión de R1, compatible con lo anterior: algunos errores agregan `code` (texto estable para que el cliente decida) y `details` (datos del error). El cliente no debe depender de `message`, solo de `statusCode` y `code`.

```json
{ "statusCode": 409, "message": "Hay productos no disponibles", "error": "Conflict",
  "code": "PRODUCTS_UNAVAILABLE", "details": [ { "product_id": "…", "name": "…", "reason": "unavailable" } ] }
```

Errores comunes a todas las rutas del backoffice (no se repiten en cada endpoint):

| Estado | Cuándo |
| --- | --- |
| 400 | Falla de validación del body, la query o un parámetro de ruta que no es UUID. |
| 401 | Falta el encabezado `Authorization`, el esquema no es `Bearer`, el token es inválido o venció. |
| 403 | El usuario no tiene el permiso requerido; o `code: "NOT_A_MEMBER"` si no es miembro del tenant resuelto (en el contexto admin, si no es `root`). |
| 404 | `code: "TENANT_NOT_FOUND"` (ver 1.2). Un identificador que no existe **o es de otro tenant** también da 404 (RNF-012). |

Códigos de error de R1: `TENANT_NOT_FOUND`, `NOT_A_MEMBER`, `STORE_NOT_FOUND`, `SCREEN_NOT_FOUND`, `CONTENT_NOT_FOUND`, `CONTENT_LIST_MISMATCH`, `DURATION_NOT_ALLOWED`, `EMPTY_UPDATE`, `CATEGORY_NAME_TAKEN`, `CATEGORY_HAS_PRODUCTS`, `PRODUCTS_UNAVAILABLE`, `INVALID_STATUS_TRANSITION`, `MEDIA_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `VIDEO_TOO_LONG`, `MEDIA_UNREADABLE`, `ADMIN_ALREADY_EXISTS`, `USER_NOT_FOUND`, `EMAIL_TAKEN`, `INVALID_SLUG`, `SLUG_TAKEN`, `TENANT_SUSPENDED` (503, R2).

Nota histórica: `PRODUCT_LIMIT_REACHED` (422) se usó en R1 para el tope de 200 productos por local. F4 lo retiró: el tope es por menú y responde 400 de validación en `PUT /menus/:id/items` (desde F4.1 lo valida el caso de uso, sin `code`; sección 6.2).

El pedido por ubicación (RF-037) fue descartado por el usuario porque es incompatible con el envío: no existen los códigos `OUT_OF_RANGE`, `LOCATION_REQUIRED` ni `LOCATION_INACCURATE`, y `location` no forma parte del contrato.

Códigos de error de R2 para métricas de ventas: `INVALID_RANGE` (400), `INVALID_TIME_ZONE` (400).

Códigos de error de R2 del panel root: `USER_IS_ROOT` (403, no se resetea la contraseña de un `root`).

Códigos de error de R2 de la personalización del catálogo (HU-31): `INVALID_THEME_PLACE` (400); las imágenes del tema reutilizan `MEDIA_TOO_LARGE` (413), `UNSUPPORTED_MEDIA_TYPE` (415) y `MEDIA_UNREADABLE` (422).

Códigos de error de la base de pagos (entrega 1 de `docs/pendientes/metodos-de-pago.md`, HU-33): `INVALID_PAYMENT_TRANSITION` (409, `details: { "from", "to" }`), `AT_LEAST_ONE_PAYMENT_METHOD` (409), `PAYMENT_METHOD_REQUIRED` (400) y `PAYMENT_METHOD_NOT_OFFERED` (400, `details: { "payment_method" }`).

Códigos de error de etiquetas del catálogo avanzado F1 (sin RF): `TAG_NOT_FOUND`, `TAG_INACTIVE` y `TAG_DUPLICATED` (400, `details: { "code" }`) y `TOO_MANY_TAGS` (400, `details: { "limit", "count" }`). Se usan en `POST` y `PATCH /products` (sección 6).

Códigos de error de disponibilidad por días y horarios del catálogo avanzado F2 (sin RF): los errores de **forma** del DTO (campo faltante, `days` fuera de 1 a 127, hora de inicio o fin con formato inválido —el fin admite además `24:00`— o más de 50 franjas) responden **400 de validación**, sin `code` propio. `INVALID_SLOT` (**422**) se usa solo cuando la forma es válida y `end` es igual o anterior a `start`, incluida una franja nocturna cargada como un solo tramo; `SLOT_OVERLAP` (**422**, `details: { "slots": [i, j] }`) cuando dos franjas comparten día y se cruzan. Ambos se reutilizan de la agenda de pantallas en `POST`/`PATCH /products` y `PATCH /categories/:id` (sección 1.7); `INVALID_TIME_ZONE` (400, ya usado por métricas) se reutiliza en `PATCH /stores/:id`.

Códigos de error de precios condicionados del catálogo avanzado F3 (sin RF): los errores de **forma** del DTO (monto que no cumple la regex de dinero, fecha que no es `YYYY-MM-DD` o no es calendario real —`2026-02-30`—, franja malformada, más de 20 precios o más de 10 franjas por precio, `prices: null` en `PATCH`) y el monto menor o igual a 0 responden **400**, sin `code` propio (el monto ≤ 0 sale de `assertPositivePrice`, igual que `price`). `INVALID_PRICE` (**422**, `details: { "price_index": i }`) cuando un condicionado no tiene fechas ni franjas o su `from` es posterior a `to`. `PRICE_OVERLAP` (**422**, `details: { "prices": [i, j] }`) cuando dos condicionados se solapan por fechas y por horario. Los `INVALID_SLOT` y `SLOT_OVERLAP` de las franjas de un precio conservan su forma (`details.slots`) y suman `details.price_index` (F3-N4). Se usan en `POST`/`PATCH /products` (sección 1.8).

Códigos de error de menús y agotado por local del catálogo avanzado F4 (sin RF): `MENU_NOT_FOUND` (**404**) cuando el menú no existe o es de otro comercio; `PRODUCT_NOT_FOUND` (**404**) cuando `PUT /menus/:id/items` incluye un producto que no es del tenant; `STORE_HAS_MENU` (**409**) cuando, al reasignar locales, un choque residual de `uq_menu_stores_store` dejaría un local en dos menús. Se reutilizan `STORE_NOT_FOUND`, `CATEGORY_NAME_TAKEN` (ahora por tenant), `CATEGORY_HAS_PRODUCTS`, `SKU_ALREADY_EXISTS` y los de F1–F3. El tope de 200 productos deja de ser por local: más de 200 en `PUT /menus/:id/items` responde 400 sin `code` (el caso de uso suma los `product_ids` de todos los grupos desde F4.1) y `PRODUCT_LIMIT_REACHED` ya no se usa.

Códigos de error de orden, nombre y composición de categorías por menú del catálogo avanzado F4.1 (sin RF): `MENU_CATEGORY_NAME_TAKEN` (**409**) cuando el nombre efectivo de dos categorías del mismo menú coincide sin distinguir mayúsculas (se compara `lower(trim(COALESCE(display_name, categories.name)))`). Se reutiliza `CATEGORY_NOT_FOUND` (**404**) para una categoría que no es del tenant y `PRODUCT_NOT_FOUND` (**404**) para un producto que no es del tenant. Los errores de **forma** de `PUT /menus/:id/items` —categoría repetida, producto repetido dentro o entre grupos, grupo sin `product_ids`, producto cuya categoría no coincide con el `category_id` del grupo, más de 200 productos en total y errores del DTO (uuid inválido, `display_name` de más de 80)— responden **400 sin `code`**, igual que el resto de las validaciones de forma del proyecto. Se usan en `PUT /menus/:id/items` (sección 6.2).

Códigos de error de variantes y modificadores del catálogo avanzado F5 (sin RF): `OPTION_GROUP_NOT_FOUND` (**404**) cuando el grupo no existe o es de otro comercio; `OPTION_GROUP_IN_USE` (**409**) cuando se borra un grupo asignado a algún producto; `INVALID_OPTION_GROUP` (**422**, `details: { "rule" }` con `min_select_gt_max_select`, `single_max_select`, `variant_rules` o `multiple_defaults`) cuando la forma es válida pero una regla semántica del grupo no se cumple; `VARIANT_GROUP_ALREADY_ASSIGNED` (**422**) cuando un producto recibiría un segundo grupo `variant` (al asignarlo o al pasar otro grupo asignado a `variant`). Los errores de **forma** del grupo y de su asignación —nombre vacío o de más de 80, `kind`/`selection_type` fuera de la lista, `min_select`/`max_select` fuera de 0..20 y 1..20, más de 20 opciones, `price_delta` que no cumple la regex de dinero, `max_quantity` fuera de 1..10, `option_id` no UUID o repetido, un `option_id` que no pertenece al grupo en el `PATCH`, `option_groups` con más de 10 ids o repetido— responden **400 sin `code`**. En los pedidos, `INVALID_OPTIONS` (**400**, con `details` por línea) y `PRODUCTS_UNAVAILABLE` con `reason: "option_unavailable"` se detallan en la sección 11.

Códigos de error de combos y sus hijos del catálogo avanzado F6 (sin RF): `INVALID_COMBO` (**422**, `details[]` con `reason` = `child_is_combo`, `self_reference`, `combo_without_slots`, `fixed_slot_items`, `fixed_slot_rules`, `min_greater_than_max` o `multiple_defaults`, más `slot_index`/`item_index`/`product_id` cuando aplica) cuando la estructura es válida en forma pero viola una regla semántica; `PRODUCT_IN_COMBO_USE` (**409**, `details: { "combo_count": n }`) al borrar un producto hijo en uso o al cambiarlo a `combo`; `PRODUCT_NOT_FOUND` (**404**) cuando un hijo del combo no existe o es de otro comercio. Los errores de **forma** del combo —`kind` fuera de la lista, más de 8 slots o 20 items por slot, nombre de slot inválido, `min_select`/`max_select` fuera de 0..20 y 1..20, `quantity` fuera de 1..10, `price_delta` que no cumple la regex de dinero, `slot_id`/`slot_item_id` repetido o ajeno, `combo: null` en el `PATCH`, `simple` con una estructura con al menos un slot— responden **400 sin `code`**. En los pedidos, `INVALID_OPTIONS` suma las razones `slot_item_not_found`, `slot_item_not_assigned`, `slot_missing`, `slot_selection_min`, `slot_selection_max`, `slot_item_duplicated`, `slot_not_found` y `slot_duplicated` (con `child_index`/`slot_id`) y `PRODUCTS_UNAVAILABLE` suma `reason: "child_unavailable"`; se detallan en la sección 11.

Códigos de error de la conexión con Mercado Pago (entrega 2, HU-33): `MERCADOPAGO_NOT_CONFIGURED` (503), `MP_INVALID_CREDENTIALS` (400), `MP_ACCOUNT_ALREADY_LINKED` (409), `MERCADOPAGO_UNAVAILABLE` (502) y `MERCADOPAGO_REQUIRES_CREDENTIALS` (400). El consumo interno del token usa además `MERCADOPAGO_NOT_CONNECTED` y `MP_DISCONNECTED` (409) cuando la cuenta no está conectada o perdió la autorización.

Códigos de error de modalidades de entrega, envío y horarios del local (entrega 2, HU-45): `INVALID_DELIVERY` (400, `details` con un objeto `{ "field", "reason" }` por campo; `reason` es `required`, `not_allowed`, `too_long` o `invalid`; nunca repite el valor enviado), `DELIVERY_MODE_NOT_OFFERED` (409, `details: { "delivery_mode" }`), `STORE_CLOSED` (409, `details: { "opens_at" }` con instante ISO 8601 o `null` si no hay próxima apertura) y `AT_LEAST_ONE_DELIVERY_MODE` (409, en `PATCH /stores/:storeId`). `PATCH /stores/:storeId` reutiliza `INVALID_SLOT` y `SLOT_OVERLAP` (422) para `opening_hours`; los errores de forma de `opening_hours` y de `shipping_amount` responden 400 de validación sin `code`.

### 1.5 Paginación, fechas y dinero

- Solo `GET /orders` pagina: `?page=1&limit=20` (`page` ≥ 1; `limit` de 1 a 100, por defecto 20). Respuesta `{ "data": [...], "meta": { "page", "limit", "total" } }`. Las demás listas devuelven un arreglo JSON simple (catálogo hasta 200 productos por menú, playlist y pantallas son pocas filas).
- Fechas y horas: ISO 8601 en UTC con milisegundos y `Z` (`2026-11-02T15:30:00.000Z`), igual que `toISOString()` del código actual. Los filtros `from` y `to` de `GET /orders` son instantes ISO 8601; `from` es inclusive y `to` exclusivo. `GET /metrics/orders` exige un instante completo con offset explícito, que puede ser `Z` o `±hh:mm` (sección 9.5).
- Dinero: **cadena decimal con exactamente dos decimales y punto**, tanto en pedidos como en respuestas (`"1500.00"`). En requests se acepta `^[0-9]{1,7}(\.[0-9]{1,2})?$`. No hay campo de moneda (pesos). Nunca `number` en JSON, para no perder precisión.
- Booleanos y nulos: un campo opcional sin valor se devuelve como `null`, no se omite.

### 1.6 Variables de entorno nuevas

`WEB_ORIGIN_TEMPLATE` (por ejemplo `https://mostrador.io/{slug}`; en desarrollo `http://localhost:8081/{slug}`), `UPLOADS_DIR`, `WHATSAPP_MAX_PART_CHARS` (1500), `PLAYER_POLL_SECONDS` (30). Ya existen `JWT_SECRET`, `JWT_EXPIRE_SECONDS` y `DB_*`. La conexión con Mercado Pago usa solo `MP_TOKENS_KEY` (32 bytes en base64, clave AES-256-GCM); sin ella el backend arranca y solo responde 503 en los endpoints de credenciales (ver `docs/deploy.md`).

`PUBLIC_API_URL` es el origen público del API (`https://api.mostrador.io` en producción; sin ella se usa `http://localhost:<PORT>`). De ahí se deriva la URL del webhook de Mercado Pago que el comercio pega en el panel de su app (`PUBLIC_API_URL` + `/webhooks/mercadopago`), que se muestra en `GET /payment-methods` como `mercadopago.webhook_url`.

### 1.7 Franjas de disponibilidad (`slots`)

Un producto y una categoría pueden tener cero o más franjas semanales; el campo se llama `slots` y cada franja tiene la forma:

```json
{ "days": 96, "start": "20:00", "end": "24:00" }
```

| Campo | Regla |
| --- | --- |
| `days` | máscara de bits de los días: lunes=1, martes=2, miércoles=4, jueves=8, viernes=16, sábado=32, domingo=64 (entero 1 a 127; de lunes a viernes = 31, fin de semana = 96) |
| `start` | `HH:MM` de 24 h, de `00:00` a `23:59` |
| `end` | `HH:MM` de 24 h, de `00:00` a `23:59`, o `"24:00"` como último minuto del día. Debe ser posterior a `start` |

- El intervalo es `[start, end)` con fin exclusivo: a las `08:00` exactas con franja 08:00–12:00 se está dentro; a las `12:00` exactas, fuera.
- Una franja **no cruza la medianoche**. `20:00`–`02:00` se guarda como dos franjas: `{ "days": 96, "start": "20:00", "end": "24:00" }` y `{ "days": 65, "start": "00:00", "end": "02:00" }` (la madrugada cae en el día siguiente: sábado+domingo pasan a domingo+lunes). El atajo "Termina al día siguiente" del editor genera el par y rota la máscara.
- `"24:00"` se admite **solo como `end`** y solo en franjas de disponibilidad. La agenda de pantallas conserva su validación (máximo `23:59`, sin `24:00`) y su evaluación con el reloj del dispositivo, sin zona horaria del local.
- `slots: []` significa "sin restricción horaria" (siempre disponible si el producto está en el menú del local y no está agotado; sección 1.9). En `POST /products`, `null` equivale a ausente; en `PATCH`, `slots` ausente significa "sin cambios", `slots: []` quita todas y `slots: null` responde 400. Los errores de forma (campo faltante, `days` fuera de 1 a 127, hora con formato inválido —el fin admite además `24:00`—, más de 50 franjas) responden 400 de validación; con forma válida, `end` igual o anterior a `start` (incluida una nocturna en un solo tramo) responde 422 `INVALID_SLOT` y el solape 422 `SLOT_OVERLAP`.
- Máximo 50 franjas por producto o categoría; la franja 51 responde 400 de validación (no hay `code` propio).
- La disponibilidad efectiva es (el producto está en el menú del local y no agotado) AND (la categoría no tiene franjas o ahora cae en una) AND (el producto no tiene franjas o ahora cae en una), evaluada en la zona horaria del local. Se guarda aunque la ventana del producto no intersecte la de su categoría: el producto simplemente no se puede pedir en ningún tramo.
- Las franjas se devuelven ordenadas por `days`, `start` y `end`.

### 1.8 Precios condicionados (`prices`)

Un producto tiene un precio base obligatorio en `price` (sección 1.5) y cero o más precios condicionados en `prices`; cada condicionado tiene la forma:

```json
{ "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31",
  "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ] }
```

| Campo | Regla |
| --- | --- |
| `amount` | dinero (ver 1.5), mayor que 0; viaja como string de 2 decimales |
| `from` | fecha calendario `YYYY-MM-DD` o `null`; primer día incluido. `null` = abierto desde siempre |
| `to` | fecha calendario `YYYY-MM-DD` o `null`; último día incluido. `null` = abierto hasta siempre |
| `slots` | arreglo de franjas (misma forma y semántica que 1.7) o `[]`; `[]` = todo el día en las fechas del precio |

- Las fechas son inclusivas `[from, to]` y se evalúan en la zona horaria del local (`store.timezone`), nunca en la del servidor ni en la del dispositivo. Un precio **vencido** (`to` anterior a la fecha local) se conserva y nunca aplica.
- **Regla del conjunto**: cada condicionado necesita fechas o franjas; dos condicionados no pueden solaparse. Dos precios se solapan si sus fechas se intersecan y sus ventanas horarias se cruzan; `slots: []` se cruza con cualquier franja de un precio cuyas fechas se intersequen. Como consecuencia, en cada momento aplica **a lo sumo un** condicionado y, si ninguno aplica, se cobra el base `price`.
- **Reemplazo de conjunto**: en `POST /products`, `prices` ausente o `null` equivale a `[]`; en `PATCH`, ausente = sin cambios, `[]` = quitar todos y `null` = 400. Dentro de un precio, `from`/`to` ausentes o `null` = abierto y `slots` ausente o `null` = `[]`.
- **Topes**: máximo 20 precios por producto y 10 franjas por precio; el valor que excede responde 400 de validación.
- La respuesta normaliza cada precio con las cuatro claves siempre presentes (`from`/`to` a `null` y `slots` a `[]`) y los devuelve en orden canónico: `from` ascendente con `null` primero, `to` ascendente con `null` último, `amount` ascendente y, por último, las franjas. El orden es determinista para que el `ETag` del catálogo público sea estable.
- El precio base **no** se mueve a una tabla aparte: no se duplica en `prices`, que solo guarda los condicionados (tablas `product_prices` y `product_price_slots`, `docs/modelo-datos.md` 6.16 y 6.17).

### 1.9 Menús y agotado por local

Un **menú** es del tenant y elige qué productos se ofrecen; se asigna a uno o más locales. Un local tiene **a lo sumo un menú** y un menú puede servir a varios locales. El catálogo (categorías y productos) es del tenant y no cuelga de un local. Lo único que se conserva por local es el estado **agotado**, modelado con la presencia de una fila (producto, local): ausencia de fila = disponible.

- Para que un producto se venda en un local tiene que estar en el menú asignado a ese local y no estar agotado en él. "Publicado" = pertenecer al menú; no hay un interruptor de publicación independiente (se eliminó `is_available`).
- Un local sin menú tiene **catálogo vacío** (`"categories": []` en el catálogo público); no es un error.
- Las categorías del catálogo público se derivan de los productos incluidos en el menú que no están agotados en el local. Una categoría sin productos ofrecidos no aparece.
- `sold_out` es un estado por local, no una propiedad del producto: viaja en `Product` **solo** en los listados consultados con `store_id` (`GET /products?store_id`) y no en `GET /products/:productId`, en el alta ni en la edición. `GET /categories?store_id` sí incluye las categorías que tienen todos sus productos agotados, para poder desmarcarlos.
- El orden de los productos en un local es `menu_items.sort_order`, con empates por `name` y `product_id`. El orden de las categorías en un local es `menu_categories.sort_order` (orden propio del menú), con empates por el nombre del tenant (`categories.name`) y `category_id`; si el menú no personalizó una categoría, usa `categories.sort_order` (orden del tenant). `categories.sort_order` sigue siendo el orden del tenant para los listados sin `store_id`, los candidatos del editor y el selector de categoría del producto.
- El nombre de una categoría en un local es `COALESCE(menu_categories.display_name, categories.name)`: `display_name` es un nombre propio por menú (`null` = usar el del tenant). Una categoría nueva en el menú entra al final del orden del menú. Si un producto cambia de categoría por `PATCH /products` fuera del editor, la personalización de categorías del menú se reconcilia en el próximo guardado de ese menú; mientras tanto, la categoría nueva usa el nombre y el orden del tenant y la fila vieja no se muestra porque las lecturas derivan de los productos presentes.
- El tope de 200 productos es **por menú** (sección 6.2) y el reemplazo completo de items y categorías se hace bajo `FOR UPDATE` de la fila del menú.
- En el alta de pedido, un producto fuera del menú del local responde `not_found` y uno agotado responde `unavailable` (sección 11). El horario (1.7) y el precio vigente (1.8) se evalúan después y solo para los productos que pasaron esas validaciones.

### 1.10 Modalidades de entrega, envío y horarios del local

- Cada local ofrece uno o más modos: `en_el_local` (en el local, con `table_number` opcional), `retiro` (retiro) o `envio` (envío). Los locales existentes y los nuevos arrancan solo con `en_el_local`. Un `PATCH /stores/:storeId` no puede dejar el local sin ningún modo (`AT_LEAST_ONE_DELIVERY_MODE`).
- El costo de envío es un único monto fijo por local en `shipping_amount` (dinero con dos decimales, `>= 0`, o `null`): mayor a `0` se suma al `total` del pedido; `0` es "Envío gratis" y no suma; `null` significa "se coordina con el local" y no suma. El servidor lo lee del local al crear el pedido y guarda el snapshot en `orders.shipping_amount`; el cliente nunca lo envía (si lo manda, se descarta).
- El envío se coordina fuera del sistema: no hay zonas, distancias ni repartidores. En un pedido `envio` el cliente manda `delivery_address` (obligatoria, hasta 255), `delivery_floor` (opcional, hasta 100; piso, departamento o referencia) y `delivery_phone` (obligatorio, hasta 30). El teléfono acepta formatos locales usuales como `11 2345-6789` o `+54 9 11 2345-6789`: solo dígitos, espacios, paréntesis, puntos, guiones y `+` inicial, con 6 a 15 dígitos; no exige E.164. Los textos se recortan y un texto vacío equivale a `null`.
- Los datos de envío (`delivery_address`, `delivery_floor`, `delivery_phone`) solo se admiten con `envio`; `table_number` solo con `en_el_local`; cualquier dato en un modo que no lo admite responde 400 `INVALID_DELIVERY`. El alta acepta los mismos campos en el autopedido y en `POST /orders` (backoffice).
- `shipping_amount` de un pedido es `null` salvo en `envio`. El subtotal de productos es `total - COALESCE(shipping_amount, 0)`: no se guarda una columna de subtotal. Los datos personales de entrega (`delivery_address`, `delivery_floor`, `delivery_phone`) no se exponen en endpoints públicos ni en el listado del backoffice, no se registran en logs y no viajan en la auditoría; el detalle de la orden para el personal sí los muestra en `delivery`.
- `opening_hours` usa la misma forma de franjas de 1.7 (`days`, `start`, `end`, fin exclusivo y `24:00` admitido como fin; una franja no cruza la medianoche y se guarda en dos filas, por ejemplo `20:00-24:00` y `00:00-02:00`). Sin filas (`[]`) el local está siempre abierto. Fuera de horario el catálogo público sigue visible, pero el alta pública responde 409 `STORE_CLOSED` con `details.opens_at` (próxima apertura en ISO 8601 o `null`). El personal puede crear órdenes desde el backoffice fuera de horario.

## 2. Autenticación existente (no se renombra)

Implementada en `backend/src/auth/api/auth.controller.ts`. Rutas `@Public()`. No necesitan tenant.

### `POST /auth/register`

- Auth: ninguna. Permiso: ninguno. Relacionado: RF-005, HU-04.
- Request (en un tenant o sin tenant resuelto crea un usuario común; en el contexto admin ver abajo):

```json
{ "email": "juan@correo.com", "password": "Password123!", "first_name": "Juan", "last_name": "Perez" }
```

| Campo | Regla (`register-user.dto`) |
| --- | --- |
| `email` | email válido |
| `password` | texto, mínimo 8 caracteres, al menos una minúscula, una mayúscula, un número y un carácter especial |
| `first_name`, `last_name` | texto, mínimo 3 caracteres |

- Respuesta **201**:

```json
{ "user_id": "5b0f0c6e-…", "email": "juan@correo.com", "first_name": "Juan", "last_name": "Perez", "created_at": "2026-11-02T15:30:00.000Z" }
```

- Errores: 400 validación; 409 `El email {email} ya se encuentra registrado`; 403 `ADMIN_ALREADY_EXISTS` solo en el contexto admin.
- Fuera del contexto admin el registro crea solo el usuario; no lo vincula a un tenant ni le da rol. El dueño de un tenant nuevo puede registrarse así y luego el `root` lo vincula al crear el tenant, o el `root` puede crearlo en el mismo alta con el campo `owner` (`POST /tenants`, sección 3.1).
- **Primer administrador:** en el contexto admin (`X-Tenant-Slug: admin`) el primer registro, mientras ningún usuario tenga el rol `root`, crea el usuario y le asigna `root` en una transacción protegida con un candado de base de datos (`pg_advisory_xact_lock`), por lo que dos primeros registros simultáneos no pueden crear dos `root`. Si ya existe un `root`, el registro en el contexto admin se rechaza con **403** `ADMIN_ALREADY_EXISTS` y no se crea el usuario. No hace falta la semilla de desarrollo.

### `POST /auth/login`

- Auth: ninguna. Permiso: ninguno. Relacionado: RF-005, RF-009, HU-04.
- Request:

```json
{ "email": "juan@correo.com", "password": "Password123!" }
```

| Campo | Regla (`login-user.dto`) |
| --- | --- |
| `email` | email válido |
| `password` | texto, mínimo 8 caracteres |

- Respuesta **200**:

```json
{ "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…" }
```

- Payload del JWT (`JwtTokenService`): `{ "sub": "<user_id>", "email": "<email>", "iat": …, "exp": … }`. **No contiene tenant ni permisos**: el tenant sale del encabezado `X-Tenant-Slug` (en el backoffice, el comercio activo elegido en la sesión) y los permisos se leen de la base en cada solicitud (`PermissionsGuard`). Expiración: `JWT_EXPIRE_SECONDS`.
- Errores: 400 validación; 401 `Las credenciales no son correctas` para usuario inexistente, inactivo o contraseña incorrecta (RF-005).
- El cliente envía luego `Authorization: Bearer <access_token>` en todo el backoffice.

## 3. Backoffice: sesión

### `GET /me`

- Auth: JWT. Permiso: ninguno (solo miembro del tenant, o `root`). RF-007, RF-009.
- Uso: con un comercio activo, el backoffice conoce su tenant, sus locales y qué botones mostrar. Después del login y antes de elegir comercio se usa `GET /me/tenants` (abajo).
- Respuesta **200**:

```json
{
  "user": { "user_id": "5b0f0c6e-…", "email": "juan@correo.com", "first_name": "Juan", "last_name": "Perez" },
  "tenant": { "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1" },
  "stores": [ { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo" } ],
  "permissions": ["categories:read", "orders:read", "orders:update"],
  "is_root": false
}
```

- `permissions` son los permisos efectivos **en el tenant de la solicitud**: los del rol que la persona tiene en ese comercio (`users_tenants`) más sus permisos directos en él (sección 12).
- `is_root` es `true` para el administrador de la plataforma. En el contexto admin la respuesta es `"tenant": null`, `"stores": []`, `permissions` con todos los códigos (los recibe `root`) e `is_root: true`. Un `root` que llama a `/me` con el `X-Tenant-Slug` de un tenant recibe ese tenant y sus locales.
- Errores: solo los comunes (en el contexto admin, 403 `NOT_A_MEMBER` si el usuario no es `root`).

### `GET /me/tenants`

- Auth: JWT. Permiso: ninguno. RF-002, RF-009.
- Uso: es la primera llamada después del login. Devuelve los comercios a los que pertenece la persona para que el cliente elija el comercio activo (o confirme el guardado). Se llama **sin** `X-Tenant-Slug`; el middleware la deja pasar con `SELF_ROUTES` y el guard de pertenencia se omite con `@SkipMembership` (sección 1.2).
- Respuesta **200**:

```json
{
  "is_root": false,
  "tenants": [
    { "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1", "role": "owner",
      "is_active": true, "tenant_active": true },
    { "tenant_id": "b7c4…", "name": "Local Dos", "slug": "local2", "role": "employee",
      "is_active": false, "tenant_active": true }
  ]
}
```

- `is_root` es global (rol en `users_roles`), igual que en `GET /me`. Un `root` sin membresías recibe `tenants: []` y el cliente lo manda al panel de plataforma (contexto `admin`), salvo que tenga guardado un comercio de una sesión de soporte previa: en ese caso retoma el soporte en ese comercio.
- Una fila por comercio, incluidas las membresías inactivas y los comercios suspendidos; el cliente decide qué mostrar habilitado. Ordenado por nombre del comercio.
- `role` es el rol de esa persona **en ese comercio** (`users_tenants.role_id`). Si tiene más de un rol en el mismo comercio, gana `owner`; si no, el nombre de rol alfabéticamente menor.
- `is_active` es el vínculo (`users_tenants.is_active`) y `tenant_active` es el estado del comercio (`tenants.is_active`).
- Lista vacía: **200** con `tenants: []`. Sin token: 401.
- El cliente no envía `X-Tenant-Slug` en esta llamada. Si lo enviara con el slug de un comercio suspendido, el middleware respondería 503 `TENANT_SUSPENDED` antes de llegar al controlador.

### 3.1 Administrador de la plataforma: tenants (`/tenants`)

Solo en el contexto admin (`X-Tenant-Slug: admin`, sección 1.2) y solo para `root`. Cualquier otro usuario recibe 403.

#### `GET /tenants`

- Auth: JWT. Permiso: `tenants:read`.
- Respuesta **200**:

```json
[ { "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1", "is_active": true, "license_type": "demo", "license_expires_at": "2027-01-24T12:00:00.000Z", "created_at": "2026-11-02T15:30:00.000Z" } ]
```

- `license_type` y `license_expires_at` son la licencia manual que administra `root` (sección 3.1); los comercios sin licencia los devuelven en `null`. Solo viajan en los endpoints de `root` de este apartado y del detalle (sección 3.2), nunca en `/me`, `/me/tenants` ni en respuestas públicas, y la licencia no bloquea el acceso del comercio.

#### `POST /tenants`

- Auth: JWT. Permiso: `tenants:create`. Crea, en una sola transacción, el tenant, su primer local y los vínculos del dueño (`users_tenants` con rol `owner`, `users_stores` y `users_roles` `owner`). Si viene `owner`, en esa misma transacción crea también el usuario dueño.
- Request (dueño ya registrado):

```json
{ "name": "Local Tres", "slug": "local3", "store": { "name": "Centro", "slug": "centro", "address": "Av. Siempre Viva 742" }, "owner_email": "dueno@local3.com" }
```

- Request (dueño nuevo, lo crea el `root`):

```json
{
  "name": "Local Tres", "slug": "local3", "store": { "name": "Centro", "slug": "centro" },
  "owner_email": "dueno@local3.com",
  "owner": { "first_name": "Dueno", "last_name": "Local3", "password": "Dueno-dev-2026!" }
}
```

| Campo | Regla |
| --- | --- |
| `name` | texto 1 a 150 caracteres, obligatorio |
| `slug` | 3 a 30 caracteres en minúscula, dígitos o guion, sin guion al inicio ni al final; no puede ser `www`, `api`, `app`, `admin`, `screen`, `assets`, `inspector`, `manifest`, `public` ni `expo-dev-plugins` |
| `store.name` | texto 1 a 150, obligatorio |
| `store.slug` | mismo formato que el slug del tenant; no puede ser `screen`, `media`, `api` ni `admin` |
| `store.address` | texto hasta 255, opcional |
| `owner_email` | email válido, obligatorio. Sin `owner`: debe ser de un usuario **ya registrado** (`POST /auth/register`). Con `owner`: **no** debe estar registrado |
| `owner` | objeto opcional. Si viene, se crea el usuario dueño con `owner_email` |
| `owner.first_name`, `owner.last_name` | texto, de 3 a 100 caracteres (mínimo igual que `POST /auth/register`; el máximo es el largo de la columna) |
| `owner.password` | mínimo 8 caracteres, al menos una minúscula, una mayúscula, un número y un carácter especial (misma regla que el registro) |

- Respuesta **201**:

```json
{
  "tenant_id": "c1a2…", "name": "Local Tres", "slug": "local3", "is_active": true, "license_type": null, "license_expires_at": null, "created_at": "2026-11-02T15:30:00.000Z",
  "web_origin": "http://localhost:8081/local3",
  "store": { "store_id": "9d3e…", "name": "Centro", "slug": "centro", "address": "Av. Siempre Viva 742", "phone": null, "whatsapp_number": null, "is_active": true, "created_at": "…", "self_order_url": "http://localhost:8081/local3/centro" }
}
```

- La respuesta es la misma con o sin `owner`: no incluye el usuario creado.
- Errores: 400 validación o `INVALID_SLUG` (formato o slug reservado); 404 `USER_NOT_FOUND` (sin `owner` y el dueño no está registrado); 409 `EMAIL_TAKEN` (con `owner` y el email ya está registrado, también si otra alta lo toma al mismo tiempo); 409 `SLUG_TAKEN`. Si algo falla no se crea ninguna fila, tampoco el usuario.
- Se audita como `tenant.create` con `metadata` `{ "name", "slug", "owner_created" }`; `owner_created` es `true` si el alta creó el usuario dueño (sección 3.5).

#### `PATCH /tenants/:tenantId`

- Auth: JWT. Permiso: `tenants:update`.
- Request: al menos uno de `name` (texto 1 a 150) o `is_active` (booleano). El `slug` no se edita (los QR impresos apuntan a él). `is_active: false` suspende el tenant: sus rutas dan 503 `TENANT_SUSPENDED` hasta reactivarlo (equivale a `POST /tenants/:tenantId/suspend`). Los campos de licencia no se pueden editar por esta ruta: se usa `POST /tenants/:tenantId/license`.
- Respuesta **200**: el tenant `{ tenant_id, name, slug, is_active, license_type, license_expires_at, created_at }`.
- Errores: 400 validación o `EMPTY_UPDATE`; 404 `TENANT_NOT_FOUND`.

#### `POST /tenants/:tenantId/suspend` y `POST /tenants/:tenantId/reactivate`

- Auth: JWT. Permiso: `tenants:update` (solo `root`; el dueño recibe 403).
- Sin body. Respuesta **200**: el tenant `{ tenant_id, name, slug, is_active, license_type, license_expires_at, created_at }` con `is_active` en `false` (suspend) o `true` (reactivate). Son idempotentes y no modifican la licencia.
- Errores: 400 `tenantId` no es uuid; 403; 404 `TENANT_NOT_FOUND`.
- Mientras está suspendido, las rutas del tenant (incluido el login) responden 503 `TENANT_SUSPENDED`; el autopedido muestra la pantalla de mantenimiento y no permite confirmar pedidos.

#### `POST /tenants/:tenantId/license`

- Auth: JWT. Permiso: `tenants:update` (solo `root`; el dueño recibe 403).
- Administra la licencia manual del comercio. Es informativa: el vencimiento se muestra en el panel pero no bloquea el acceso del comercio, y las acciones de licencia tampoco cambian `is_active` (renovar no reactiva un comercio suspendido).
- Request: `action` obligatoria (`demo`, `extend`, `month` o `set_date`) y el dato que corresponda:

```json
{ "action": "demo", "days": 14 }
```

```json
{ "action": "extend", "days": 30 }
```

```json
{ "action": "month" }
```

```json
{ "action": "set_date", "expires_at": "2027-01-31T02:59:59.999Z" }
```

| Campo | Regla |
| --- | --- |
| `action: "demo"` | Solo cuando el comercio **no** tiene licencia; vence a los `days` desde ahora. Con licencia existente responde 409 `LICENSE_ALREADY_ASSIGNED`. |
| `action: "extend"` | Requiere licencia (si no, 409 `LICENSE_NOT_ASSIGNED`); conserva `license_type` y suma `days` a `max(ahora, vencimiento actual)`. |
| `action: "month"` | Siempre permitido; pasa a `license_type: "monthly"` y suma un mes calendario en hora argentina (UTC-3) a `max(ahora, vencimiento actual)` si existe, recortando al último día del mes (31/01 → 28/02 o 29/02 en bisiesto). |
| `action: "set_date"` | Requiere licencia (si no, 409 `LICENSE_NOT_ASSIGNED`); conserva el tipo y fija `license_expires_at` al valor enviado. Una fecha pasada se acepta porque es una corrección. |
| `days` | Entero de 1 a 365; obligatorio para `demo` y `extend`. |
| `expires_at` | Fecha-hora ISO 8601 con offset explícito (`Z` o `±hh:mm`); obligatoria para `set_date`. |

- Respuesta **200**: el tenant actualizado `{ tenant_id, name, slug, is_active, license_type, license_expires_at, created_at }`.
- Errores: 400 validación o `tenantId` no uuid; 403; 404 `TENANT_NOT_FOUND`; 409 `LICENSE_ALREADY_ASSIGNED`; 409 `LICENSE_NOT_ASSIGNED`.
- La lectura del comercio bloquea la fila (`SELECT ... FOR UPDATE`) y la actualización y la auditoría se hacen en la misma transacción, así que dos renovaciones simultáneas no pierden días. Se audita como `tenant.license` con `target: tenant:<slug>` y `metadata` `{ "action", "days"?, "previous": { "license_type", "license_expires_at" }, "next": { "license_type", "license_expires_at" } }` (`days` solo cuando aplica).

### 3.2 Panel root: detalle y modo soporte de un comercio

#### `GET /tenants/:tenantId/summary`

- Auth: JWT. Permiso: `tenants:read` (solo `root`).
- Uso: la pantalla de detalle del comercio en el panel. Junta en una respuesta los datos del comercio, sus locales con la cantidad de pantallas, sus miembros y la fecha del último pedido.
- Respuesta **200**:

```json
{
  "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1", "is_active": true, "license_type": "demo", "license_expires_at": "2027-01-24T12:00:00.000Z", "created_at": "2026-11-02T15:30:00.000Z",
  "stores": [
    { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo", "address": "Av. Siempre Viva 742",
      "phone": "+541112345678", "whatsapp_number": "+549112345678", "is_active": true, "screens_count": 2 }
  ],
  "members": [
    { "user_id": "5b0f…", "email": "juan@correo.com", "first_name": "Juan", "last_name": "Perez", "role": "owner", "is_active": true }
  ],
  "last_order_at": "2026-11-28T20:11:00.000Z"
}
```

- `stores[].screens_count` cuenta las pantallas **activas** del local. Los locales inactivos se devuelven igual, para poder ver el comercio completo.
- `members[].role` sale de `users_tenants.role_id` (el rol de esa persona **en ese comercio**), no de `users_roles`. `members[].is_active` es la pertenencia al comercio, no el estado global del usuario.
- `last_order_at` es el último pedido histórico del comercio, de cualquier estado; `null` si nunca recibió pedidos.
- `license_type` y `license_expires_at` describen la licencia manual (`null` en ambas = sin licencia); el detalle del panel la usa para mostrar tipo, vencimiento y estado y refrescarlos tras cada acción.
- Errores: 400 `tenantId` no es uuid; 403; 404 `TENANT_NOT_FOUND`.

#### `POST /tenants/:tenantId/support`

- Auth: JWT. Permiso: `tenants:update` (solo `root`).
- Sin body. Respuesta **204** sin contenido.
- Es el paso previo a "Entrar como soporte": no emite ningún token nuevo. El backoffice guarda el slug del comercio destino como **comercio activo** de la misma sesión y vuelve a pedir `GET /me` con ese `X-Tenant-Slug`, sin recargar la página (también en la app nativa); el `root` opera el panel de ese comercio con su propia sesión. Deja la acción `support_session_started` en la auditoría (sección 3.5) antes de cambiar el comercio. "Volver al panel" deja el comercio activo en `admin` y recarga `/me`.
- Un comercio suspendido no admite modo soporte: responde 503 `TENANT_SUSPENDED` (el middleware bloquea al comercio y acá se repite el control porque el contexto admin no resuelve tenant). Hay que reactivarlo primero.
- Errores: 400 `tenantId` no es uuid; 403; 404 `TENANT_NOT_FOUND`; 503 `TENANT_SUSPENDED`.

### 3.3 Panel root: usuarios de la plataforma

#### `GET /users`

- Auth: JWT. Permiso: `users:read` (solo `root`).
- Uso: listado global de personas con los comercios a los que pertenecen, para entrar al detalle desde ahí.
- Respuesta **200**: arreglo, sin paginación (fuera de alcance para R2):

```json
[
  { "user_id": "5b0f…", "email": "root@mostrador.io", "first_name": "Root", "last_name": "Admin",
    "is_active": true, "is_root": true, "tenants": [] },
  { "user_id": "7c2a…", "email": "juan@correo.com", "first_name": "Juan", "last_name": "Perez",
    "is_active": true, "is_root": false,
    "tenants": [ { "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1", "role": "owner", "is_active": true } ] }
]
```

- `is_root` es global (rol en `users_roles`); `tenants[].role` es el rol de esa persona en ese comercio (`users_tenants` + `roles`) e `is_active` indica si la pertenencia está activa. Un usuario sin comercios devuelve `tenants: []`.
- Errores: solo los comunes.

#### `POST /users/:userId/reset-password`

- Auth: JWT. Permiso: `users:update` (solo `root`).
- Request:

```json
{ "password": "Temporal!1" }
```

| Campo | Regla |
| --- | --- |
| `password` | mismas reglas que `POST /auth/register`: 8 caracteres o más, con mayúscula, minúscula, número y carácter especial |

- Respuesta **200**: `{ "user_id": "7c2a…", "email": "juan@correo.com" }`. Ni la contraseña ni su hash se devuelven ni se guardan en la auditoría.
- El `root` fija una contraseña temporal; el sistema **no** obliga a cambiarla al ingresar ni la envía por correo. Los tokens ya emitidos siguen siendo válidos hasta vencer (no hay revocación de sesiones).
- Rechaza resetear la contraseña de otro `root` (403 `USER_IS_ROOT`): evita que un `root` quede sin acceso por error o que se tomen cuentas entre administradores.
- Errores: 400 de validación o `userId` no uuid; 403 `USER_IS_ROOT`; 404 `USER_NOT_FOUND`.

### 3.4 Panel root: métricas de plataforma

#### `GET /metrics/platform?from=<iso>&to=<iso>`

- Auth: JWT. Permiso: `platform:read` (solo `root`).
- Es analítico: no pagina ni devuelve pedidos. Agrega **todos** los comercios de la plataforma en un período y sirve de tablero de salud del panel (HU-30 en `docs/funcional.md`).
- Query: `from` y `to` son instantes ISO 8601 completos con offset explícito (`Z` o `±hh:mm`), `from` inclusive y `to` exclusivo. Se aplican las mismas validaciones que `GET /metrics/orders` (sección 9.5) **salvo** `tz`, que acá no aplica: el panel no agrupa por zona horaria. Rango máximo 366 días y `from` anterior a `to`.
- Respuesta **200**:

```json
{
  "period": { "from": "2026-11-01T03:00:00.000Z", "to": "2026-11-30T03:00:00.000Z" },
  "summary": { "active_tenants": 8, "suspended_tenants": 1, "total_stores": 17,
               "orders": 640, "revenue": "4580900.00", "avg_ticket": "7157.66" },
  "tenants": [
    { "tenant_id": "c1a2…", "name": "Local Uno", "slug": "local1", "is_active": true, "stores": 3,
      "orders": 210, "revenue": "1520000.00", "last_order_at": "2026-11-29T20:11:00.000Z",
      "days_since_last_order": 0 }
  ]
}
```

- `summary.active_tenants` y `summary.suspended_tenants` cuentan comercios por `is_active` (no dependen del período); `summary.total_stores` cuenta **todos** los locales de la plataforma, activos e inactivos.
- `summary.orders` y `summary.revenue` cuentan solo ventas del período (`status <> 'cancelada'`, igual que 9.5); `summary.avg_ticket` es `revenue / orders` con dos decimales y `null` sin ventas. `revenue` siempre viaja como cadena con dos decimales (`"0.00"` si no hubo ventas). Desde la entrega 2, `revenue` y `avg_ticket` usan el monto de productos `total - COALESCE(shipping_amount, 0)` (el envío no es venta), igual que `GET /metrics/orders`.
- Por comercio: `stores` es el total de locales, `orders` y `revenue` son del período (solo ventas, también sin envío) y `last_order_at` es el último pedido **histórico**, no del período.
- `days_since_last_order` son días completos entre `last_order_at` y el momento de la consulta; `null` si el comercio nunca recibió pedidos y `0` si el último pedido es de hoy (o del futuro, por relojes desfasados).
- Errores: 400 de validación (`from`/`to` sin instante completo con offset); 400 `INVALID_RANGE` (`from` igual o posterior a `to`, o más de 366 días); 403.

### 3.5 Panel root: auditoría de acciones

#### `GET /audit?page=<n>&limit=<n>&tenant_id=<uuid>`

- Auth: JWT. Permiso: `platform:read` (solo `root`).
- Query: `page` ≥ 1 (por defecto 1), `limit` de 1 a 100 (por defecto 20) y `tenant_id` opcional para ver solo lo ocurrido sobre un comercio. Orden: más reciente primero.
- Respuesta **200**, con la misma forma paginada que `GET /orders` (sección 1.5):

```json
{
  "data": [
    { "audit_id": "e9f1…", "actor": { "user_id": "5b0f…", "email": "root@mostrador.io" },
      "tenant": { "tenant_id": "c1a2…", "slug": "local1" },
      "action": "tenant.suspend", "target": "tenant:local1", "metadata": {},
      "created_at": "2026-11-29T18:04:00.000Z" }
  ],
  "meta": { "page": 1, "limit": 20, "total": 37 }
}
```

- `tenant` es `null` en las acciones de plataforma que no afectan a un comercio concreto (por ejemplo el reset de contraseña de un usuario); `metadata` es siempre un objeto JSON.
- Qué se audita y con qué `action`:

| `action` | Cuándo | `tenant_id` | `target` |
| --- | --- | --- | --- |
| `tenant.create` | `POST /tenants` | el comercio creado | `tenant:<slug>` (`metadata` `{ "name", "slug", "owner_created" }`) |
| `tenant.update` | `PATCH /tenants/:id` | el comercio | `tenant:<slug>` (`metadata.changes` trae los campos) |
| `tenant.suspend` / `tenant.reactivate` | `POST /tenants/:id/suspend` y `/reactivate` | el comercio | `tenant:<slug>` |
| `tenant.license` | `POST /tenants/:id/license` | el comercio | `tenant:<slug>` (`metadata` `{ "action", "days"?, "previous", "next" }`) |
| `support_session_started` | `POST /tenants/:id/support` | el comercio | `tenant:<slug>` |
| `user.reset_password` | `POST /users/:id/reset-password` | `null` | `user:<email>` (`metadata.user_id`) |
| `member.role_change` | `PUT /employees/:id/role` que cambia el rol (dueño del comercio o `root` en modo soporte) | el comercio | `user:<user_id>` (`metadata` `{ "from", "to" }`) |
| `<MÉTODO> <ruta>` | cualquier escritura (`POST`, `PUT`, `PATCH`, `DELETE`) del `root` **dentro** de un comercio, por ejemplo `PATCH /products/9d3e…` | el comercio | la ruta, sin query string |

- La auditoría ya no es solo de acciones de `root`: también registra acciones de los dueños de un comercio, hoy `member.role_change` (sección 4.1). Se ve en la pantalla de Auditoría del panel root como cualquier otra fila, con el dueño como `actor`. Cuando `root` cambia un rol en modo soporte quedan **dos** filas: la genérica del interceptor (`PUT /employees/:id/role`) y `member.role_change`. Si el rol pedido es el que ya tiene, queda solo la fila del interceptor, porque no hay cambio que auditar. Los comentarios de `root_audit_log` en `database/scripts/008_root_audit.sql` todavía la describen como exclusiva de `root`, y el de `users_permissions.tenant_id` en `database/scripts/007_metrics_permissions.sql` todavía describe la lectura global de permisos: ambos están desactualizados (no se cambian los scripts; sección 15, fila 4).
- Las acciones de la primera a la séptima (incluida `tenant.license`) las registra su caso de uso en la **misma transacción** que la mutación: si la auditoría falla, el cambio no se aplica. Las escrituras dentro de un comercio las registra un interceptor global después de que el controlador responde bien; ahí la mutación ya ocurrió, así que un fallo de la auditoría corta la respuesta con 500 aunque el cambio haya quedado aplicado (sección 15, fila 12). Las lecturas no se auditan.
- `metadata` nunca guarda contraseñas ni hashes.
- Errores: 400 de validación (`page`, `limit` o `tenant_id` inválidos); 403.

## 4. Backoffice: locales (`/stores`)

Esquema `Store`:

```json
{ "store_id": "9d3e…", "name": "Palermo", "slug": "palermo", "address": "Av. Santa Fe 1234",
  "phone": "+541145550000", "whatsapp_number": "+5491112345678", "timezone": "America/Argentina/Buenos_Aires",
  "dine_in_enabled": true, "pickup_enabled": false, "delivery_enabled": false, "shipping_amount": null,
  "opening_hours": [],
  "is_active": true, "created_at": "2026-11-02T12:00:00.000Z", "self_order_url": "http://localhost:8081/local1/palermo" }
```

`self_order_url` es de solo lectura: URL del autopedido del local (origen del tenant + `/` + `slug` del local), la misma que va en los QR.

`timezone` es la zona horaria IANA del local, la misma que se usa para evaluar la disponibilidad del catálogo y del pedido. Se guarda el string tal cual (sin normalizar alias) y la valida el servidor con `Intl` al escribirla; por defecto es `America/Argentina/Buenos_Aires` (también para las filas existentes antes del script `015`).

`dine_in_enabled`, `pickup_enabled` y `delivery_enabled` habilitan los modos de entrega (sección 1.10); por defecto solo `dine_in_enabled` es `true`. `shipping_amount` es el costo fijo de envío en dinero con dos decimales (`>= 0`) o `null` para "a coordinar con el local"; solo se usa en pedidos con modo `envio`. `opening_hours` son las franjas de horario de atención (forma y semántica de la sección 1.7, ordenadas por `days`, `start` y `end`); `[]` significa siempre abierto y fuera de ellas se rechaza el alta pública con `STORE_CLOSED`. El script `023` agrega estas columnas y la tabla `store_hours` (`docs/modelo-datos.md`).

### `GET /stores`
- Permiso: `stores:read`. RF-003. Respuesta 200: arreglo de `Store` del tenant (en R1, uno).

### `GET /stores/:storeId`
- Permiso: `stores:read`. RF-003. Respuesta 200: `Store`. Errores: 404 `STORE_NOT_FOUND`.

### `PATCH /stores/:storeId`
- Permiso: `stores:update`. RF-003, RF-033, HU-22.
- Request (todos los campos opcionales, al menos uno):

```json
{ "name": "Palermo Centro", "address": "Av. Santa Fe 1234", "phone": "+541145550000", "whatsapp_number": "+5491112345678",
  "timezone": "America/Argentina/Buenos_Aires",
  "dine_in_enabled": true, "pickup_enabled": true, "delivery_enabled": true, "shipping_amount": "500.00",
  "opening_hours": [ { "days": 31, "start": "08:00", "end": "20:00" }, { "days": 96, "start": "20:00", "end": "24:00" }, { "days": 65, "start": "00:00", "end": "02:00" } ] }
```

| Campo | Regla |
| --- | --- |
| `name` | texto 1 a 150 caracteres |
| `address` | texto hasta 255 o `null` |
| `phone` | texto hasta 50 o `null` |
| `whatsapp_number` | E.164 `^\+[1-9][0-9]{7,14}$` o `null` para borrarlo. `null` deja al local sin WhatsApp: los pedidos se siguen registrando y solo se omite `wa.me` |
| `timezone` | zona IANA válida (p. ej. `America/Argentina/Buenos_Aires`), hasta 64 caracteres; se recorta. La validez la decide el servidor con `Intl` |
| `dine_in_enabled`, `pickup_enabled`, `delivery_enabled` | booleanos; ausente = sin cambios. El local debe quedar con al menos un modo habilitado (409 `AT_LEAST_ONE_DELIVERY_MODE`) |
| `shipping_amount` | dinero con el formato de precios (`^[0-9]{1,7}(\.[0-9]{1,2})?$`), `"0"`/`"0.00"` es gratis, o `null` para "a coordinar con el local"; ausente = sin cambios, `null` lo borra |
| `opening_hours` | arreglo de hasta 50 franjas (forma de 1.7; el fin admite `24:00`); ausente = sin cambios, `[]` = siempre abierto, `null` = 400. Forma inválida = 400 de validación; `end <= start` = 422 `INVALID_SLOT`; solape = 422 `SLOT_OVERLAP` con `details.slots` |

- `slug` e `is_active` no se modifican en R1 (el slug forma parte de los QR ya impresos; la baja de locales es R2).
- Los campos omitidos conservan su valor; los cambios del local y de `opening_hours` se guardan en **una sola transacción** (reemplazo atómico del conjunto de franjas).
- Respuesta 200: `Store` actualizado. Errores: 400 número inválido (`message` indica el formato internacional), 400 de validación de booleanos, `shipping_amount` u `opening_hours`, 400 `INVALID_TIME_ZONE` (zona IANA desconocida; no se toca la base), 422 `INVALID_SLOT`/`SLOT_OVERLAP`, 409 `AT_LEAST_ONE_DELIVERY_MODE`, 404 `STORE_NOT_FOUND`.

## 4.1 Backoffice: empleados (`/employees`)

RF-008, HU-05. Solo el dueño (y `root`, incluso en modo soporte) gestiona el equipo; el rol `employee` no tiene `employees:*` y recibe 403 en todas las rutas. El dueño también puede dar de alta a otro dueño y promover o quitar el rol de dueño a miembros **del mismo comercio** (`PUT /employees/:id/role`). Esquema `Employee`:

```json
{ "user_id": "5b1c…", "email": "ana@local1.test", "first_name": "Ana", "last_name": "Perez",
  "role": "employee", "is_active": true, "store_ids": ["9d3e…"], "permissions": [] }
```

`is_active` es la membresía del usuario en este tenant (`users_tenants.is_active`): al desactivarlo, `MembershipGuard` bloquea sus solicitudes; reactivarlo restaura el acceso. `store_ids` lista solo locales activos del tenant. El listado incluye también al dueño (`role: "owner"`), que no se puede editar.

`permissions` son los permisos **directos** que esta persona tiene en este tenant (`users_permissions`, sección 12), sin incluir los que ya le da su rol; hoy solo puede contener `metrics:read`. Es la fuente que usa el backoffice para mostrar el interruptor "Ver métricas" y es independiente de los permisos efectivos que devuelve `GET /me`.

### `GET /employees`
- Permiso: `employees:read`. Respuesta 200: arreglo de `Employee` del tenant, ordenado por nombre.

### `POST /employees`
- Permiso: `employees:create`. El dueño define la contraseña inicial (mismas reglas que `POST /auth/register`) y el rol (`employee` por defecto).

```json
{ "email": "ana@local1.test", "first_name": "Ana", "last_name": "Perez", "password": "Ana-dev-2026!", "role": "employee", "store_ids": ["9d3e…"] }
```

- `role` (opcional): `employee` (por defecto) u `owner`. Con `owner` el usuario queda vinculado como dueño del comercio (`users_tenants` con rol `owner` y `users_roles` `owner` por compatibilidad) y ve todos los locales.
- `store_ids`: con `employee`, uuids de locales activos del tenant, al menos uno. Con `owner` no se exige y se ignora.
- Respuesta 201: `Employee`. Errores: 400 validación; 400 `INVALID_STORES` (vacío, de otro tenant o inactivo); 409 `EMAIL_TAKEN` (el email ya existe: un usuario pertenece a un solo tenant).

### `PATCH /employees/:id`
- Permiso: `employees:update`. Campos opcionales: `first_name`, `last_name` (texto de al menos 3 caracteres, se recortan) e `is_active` (booleano, no `null`).
- Respuesta 200: `Employee` actualizado. Errores: 400 uuid o cuerpo inválido; 403 `EMPLOYEE_NOT_EDITABLE` (el usuario no es `employee`); 404 `EMPLOYEE_NOT_FOUND` (no es del tenant); 409 `CANNOT_DEACTIVATE_SELF`.

### `PUT /employees/:id/stores`
- Permiso: `employees:update`. Reemplaza los locales del empleado.

```json
{ "store_ids": ["9d3e…"] }
```

- Respuesta 200: `Employee` con los nuevos `store_ids`. Errores: 400 `INVALID_STORES`; 403 `EMPLOYEE_NOT_EDITABLE`; 404 `EMPLOYEE_NOT_FOUND`.
- El empleado solo ve y opera los locales asignados en `users_stores` (filas y locales activos): `GET /me`, `GET /stores`, `GET /stores/:storeId`, listados de categorías, productos y órdenes (`store_id`), `GET /orders/:orderId`, `PATCH /orders/:orderId/status` y `POST /orders` (el `store_id` del cuerpo). Un local no asignado responde 404 `STORE_NOT_FOUND` (una orden de un local no asignado, 404 `ORDER_NOT_FOUND`), igual que uno inexistente. Dueño y root no tienen restricción. Las rutas por id de edición o borrado quedan fuera: el empleado no tiene esos permisos.

### `PUT /employees/:id/role`

- Permiso: `employees:update`. Cambia el rol de un miembro del comercio entre `employee` y `owner`.

```json
{ "role": "employee", "store_ids": ["9d3e…"] }
```

- `role`: `employee` u `owner`. `store_ids` (opcional): obligatorio al pasar a `employee` (locales activos del tenant, al menos uno); reemplaza los locales de esa persona en el comercio igual que `PUT /employees/:id/stores`. Al pasar a `owner` se ignora y los locales asignados quedan como estaban (el dueño ve todos).
- Reemplaza la fila de `users_tenants` de ese comercio con el nuevo rol y conserva `is_active`. Solo afecta a ese comercio: los permisos se leen por tenant (sección 12).
- Pedir el rol que ya tiene devuelve 200 con el miembro sin cambios ni auditoría.
- En la misma transacción registra en la auditoría la acción `member.role_change`, con `target` `user:<user_id>` y `metadata` `{ "from": "<rol anterior>", "to": "<rol nuevo>" }`.
- El último dueño activo no se puede quitar: la validación corre dentro de la transacción con un lock por comercio (`pg_advisory_xact_lock`), así que dos bajas concurrentes no pueden dejar el comercio sin dueños activos. Bajar a un dueño con la membresía inactiva no cambia la cantidad de dueños activos y no da `LAST_OWNER`.
- Respuesta 200: `Employee` actualizado.
- Errores: 400 uuid o cuerpo inválido; 400 `INVALID_STORES` (al pasar a `employee` sin locales, o con locales de otro tenant o inactivos); 404 `EMPLOYEE_NOT_FOUND` (no es miembro del tenant); 409 `CANNOT_CHANGE_OWN_ROLE` (el actor intenta cambiar su propio rol); 409 `LAST_OWNER` (quitaría al último dueño activo).

### `PUT /employees/:id/metrics`

- Permiso: `employees:update`. Habilita o revoca el acceso individual a las métricas de ventas (sección 9.5) sin cambiar el rol de la persona.

```json
{ "enabled": true }
```

- `enabled: true` inserta el permiso `metrics:read` en `users_permissions` para esa persona en el tenant; `enabled: false` lo borra. Es idempotente: repetir el mismo valor devuelve 200 sin cambios. Un empleado desactivado conserva la fila (queda inerte hasta reactivarlo).
- Respuesta 200: `Employee` actualizado, con `permissions` reflejando el nuevo estado.
- Errores: 400 uuid inválido o cuerpo inválido (`enabled` debe ser booleano); 403 `EMPLOYEE_NOT_EDITABLE` (el objetivo no es `employee`, por ejemplo el dueño); 404 `EMPLOYEE_NOT_FOUND` (no es miembro del tenant).

## 5. Backoffice: categorías (`/categories`)

Esquema `Category`:

```json
{ "category_id": "3f1a…", "name": "Bebidas", "sort_order": 1,
  "slots": [ { "days": 127, "start": "08:00", "end": "12:00" } ],
  "created_at": "…", "updated_at": "…" }
```

`slots` son las franjas de disponibilidad de la categoría (forma y semántica en 1.7); `[]` significa que la categoría no restringe el horario de sus productos. La categoría es del **tenant**: no tiene `store_id` (sección 1.9).

### `GET /categories?store_id=<uuid>`
- Permiso: `categories:read`. RF-010. `store_id` es **opcional**: sin él (dueño o root) devuelve todas las categorías del tenant; con él, las que tienen al menos un producto en el menú de ese local, **incluidas las que tienen todos sus productos agotados** (para poder desmarcarlos). Para el empleado es obligatorio: sin `store_id` responde 404 `STORE_NOT_FOUND`. Con `store_id`, `name` y `sort_order` son los **efectivos del menú** (`COALESCE(display_name, categories.name)` y `COALESCE(menu_categories.sort_order, categories.sort_order)`); sin `store_id`, son los del tenant y no cambian. Respuesta 200: arreglo de `Category` con esa forma, ordenado por `sort_order` y `name`; con `store_id`, empate final por `category_id`; cada categoría con `slots`. Errores: 404 `STORE_NOT_FOUND` (local de otro tenant o no asignado al empleado).

### `POST /categories`
- Permiso: `categories:create`. RF-010, HU-06.
- Request:

```json
{ "name": "Bebidas", "sort_order": 1 }
```

| Campo | Regla |
| --- | --- |
| `name` | texto 1 a 80 caracteres (se recortan espacios), obligatorio; único **por tenant** sin distinguir mayúsculas |
| `sort_order` | entero, opcional, por defecto 0 |

- Respuesta **201**: `Category` con `slots: []`. El alta no acepta `slots`: si se envía, se descarta sin error (whitelist del DTO) y las franjas de la categoría se cargan después con `PATCH /categories/:categoryId`. Errores: 400 de validación; 409 `CATEGORY_NAME_TAKEN` (otra categoría del comercio ya usa ese nombre sin distinguir mayúsculas).

### `PATCH /categories/:categoryId`
- Permiso: `categories:update`. RF-010. Body: `name`, `sort_order` y/o `slots` (mismas reglas; `slots` ausente deja las franjas como están, `[]` las quita). La transacción bloquea la fila de la categoría (`SELECT ... FOR UPDATE`) antes de reemplazar las franjas, así que dos `PATCH` concurrentes no pueden mezclar conjuntos (F4-N2). Respuesta 200: `Category` con sus franjas ordenadas. Errores: 400 validación; 404; 409 `CATEGORY_NAME_TAKEN` (por tenant); 422 `INVALID_SLOT` y 422 `SLOT_OVERLAP` (ver 1.7).

### `DELETE /categories/:categoryId`
- Permiso: `categories:delete`. RF-010, HU-06. Respuesta **204** sin cuerpo. Errores: 404; 409 `CATEGORY_HAS_PRODUCTS` (tiene productos del tenant asociados).

## 6. Backoffice: productos (`/products`)

Esquema `Product`:

```json
{ "product_id": "7c2b…", "category_id": "3f1a…", "name": "Agua 500 ml",
  "description": "Sin gas", "price": "1500.00", "image_url": "/media/c1a2…/products/8e9f….webp",
  "sku": "AGUA-500", "product_type": "simple", "tags": ["sin_tacc", "nuevo"],
  "slots": [ { "days": 31, "start": "12:00", "end": "15:00" }, { "days": 31, "start": "20:00", "end": "23:00" } ],
  "prices": [ { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31", "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ] } ],
  "option_groups": [ { "group_id": "4e9b…", "name": "Tamaño", "kind": "variant", "selection_type": "single",
                       "min_select": 1, "max_select": 1,
                       "options": [ { "option_id": "8f1a…", "name": "Grande", "price_delta": "500.00",
                                      "is_default": true, "max_quantity": 1, "is_active": true, "sort_order": 0 } ] } ],
  "combo": null,
  "sold_out": false,
  "created_at": "…", "updated_at": "…" }
```

`image_url` es `null` si el producto no tiene imagen. `sku` es `null` solo en productos anteriores a esta regla; se exige al editarlos. `tags` es un arreglo de códigos de etiqueta ordenado por `tags.sort_order` (vacío si el producto no tiene etiquetas); la etiqueta, el icono y el color de cada código se resuelven con `GET /tags` (sección 6) o con el mapa `tags` del catálogo público (sección 11). Una etiqueta inactiva ya asignada se sigue devolviendo. `slots` son las franjas de disponibilidad del producto (forma y semántica en 1.7), ordenadas por `days`, `start`, `end`; `[]` significa sin restricción horaria. `price` sigue siendo el precio base; `prices` son los condicionados (forma y semántica en 1.8), ordenados con el criterio canónico y normalizados con las cuatro claves; `[]` significa solo el base.

`option_groups` son los grupos asignados al producto (catálogo avanzado F5, sección 6.3), completos y con sus opciones **incluidas las inactivas** para poder editarlas; `[]` = producto sin grupos. El orden es el del producto (`product_option_groups.sort_order`) y las opciones van por `sort_order` y `option_id`. El campo viaja en el listado y en el detalle (el alta de órdenes del backoffice lee los grupos de `GET /products?store_id`). El único grupo `variant` que admite un producto es una convención de la asignación, no una columna: lo valida el servidor al guardar.

`product_type` es `simple` (producto común, valor por defecto) o `combo` (producto compuesto por hijos, catálogo avanzado F6). El tipo **fijo o configurable** de un combo no se guarda: se deriva de sus slots (con al menos un slot `choice` es configurable; con todos `fixed` es fijo). `combo` es la estructura del combo completa con slots e items y con el nombre de cada hijo ya resuelto; es `null` en los productos simples y en un combo sin slots. La forma, las reglas y los errores están en la sección 6.4. Un combo se administra como un producto: reutiliza `products:*`, no hay módulo ni permisos nuevos.

El producto es del **tenant**: no tiene `store_id`, `is_available` ni `sort_order` (sección 1.9). `sold_out` es un estado por local y **solo** viaja cuando el listado se consulta con `store_id`; `GET /products/:productId`, el alta y la edición no lo incluyen.

### `GET /products?store_id=<uuid>&category_id=<uuid>`
- Permiso: `products:read`. RF-011, RF-013. `store_id` es **opcional**: sin él (dueño o root) devuelve todos los productos del tenant, ordenados por `name` y sin `sold_out`; con él, los productos del menú de ese local en el orden de `menu_items.sort_order`, con empates por `name` y `product_id`, con `sold_out`. Para el empleado es obligatorio: sin `store_id` responde 404 `STORE_NOT_FOUND`. `category_id` es opcional en ambos casos. Errores: 400 `store_id` o `category_id` no UUID; 404 `STORE_NOT_FOUND` (local de otro tenant o no asignado al empleado).

### `GET /products/:productId`
- Permiso: `products:read`. RF-011. Respuesta 200: `Product` **sin** `sold_out` (es la entidad del tenant, no la vista por local). Errores: 404.

### `POST /products`
- Permiso: `products:create`. RF-011, RF-013, HU-07.
- Request:

```json
{ "category_id": "3f1a…", "name": "Agua 500 ml", "description": "Sin gas",
  "price": "1500.00", "sku": "AGUA-500",
  "tags": ["sin_tacc", "nuevo"],
  "slots": [ { "days": 127, "start": "08:00", "end": "22:00" } ],
  "prices": [ { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31", "slots": [] } ] }
```

| Campo | Regla |
| --- | --- |
| `category_id` | categoría del **tenant**, obligatorio |
| `name` | texto 1 a 80, obligatorio |
| `description` | texto hasta 500, opcional |
| `price` | dinero (ver 1.5), mayor que 0, hasta `9999999.99`, obligatorio; es el precio base |
| `sku` | texto 1 a 64, obligatorio; único por comercio sin distinguir mayúsculas |
| `tags` | arreglo de códigos de etiqueta, opcional (ausente = producto sin etiquetas); máximo 5, sin repetidos y solo códigos activos |
| `slots` | arreglo de franjas, opcional (ausente o `null` = producto sin franjas; máximo 50) |
| `prices` | arreglo de precios condicionados, opcional (ausente o `null` = solo el base; máximo 20, con hasta 10 franjas cada uno; ver 1.8) |
| `option_groups` | arreglo de ids de grupo del tenant, opcional (ausente = producto sin grupos); máximo 10, sin repetidos y a lo sumo un grupo `variant`; el orden del arreglo es el `sort_order` del producto |
| `product_type` | `simple` o `combo`, opcional; ausente = `simple` (o `combo` si viaja `combo` con slots) |
| `combo` | estructura del combo, opcional (sección 6.4); ausente o `null` = sin estructura. `product_type: "combo"` sin estructura responde 422 |

- Respuesta **201**: `Product` con `image_url: null`, las franjas, los precios, los grupos y la estructura enviados, y sin `sold_out`. La imagen se sube aparte (`PUT /products/:id/image`). El alta no exige `store_id` ni aplica el tope de 200: el producto nace fuera de todo menú y se publica agregándolo con `PUT /menus/:id/items`.
- Errores: 400 precio o monto condicionado menor o igual a 0, o con más de 2 decimales; 400 de validación de precios (forma, fecha de calendario inexistente, monto malformado, más de 20 precios o 10 franjas); 400 `TAG_NOT_FOUND`, `TAG_INACTIVE`, `TAG_DUPLICATED` o `TOO_MANY_TAGS` (ver 1.4); 400 de validación de franjas (forma o más de 50); 400 por más de 10 grupos o el mismo grupo repetido; 400 de forma del combo (sección 6.4: nombre de slot o `price_delta` inválido, `quantity` fuera de 1..10, más de 8 slots o 20 items por slot, `slot_id`/`slot_item_id` repetido, `simple` con una estructura con al menos un slot); 404 `CATEGORY_NOT_FOUND` (categoría inexistente o de otro comercio), `OPTION_GROUP_NOT_FOUND` (algún grupo no existe o es de otro comercio) o `PRODUCT_NOT_FOUND` (un hijo del combo no existe o es de otro comercio); 409 `SKU_ALREADY_EXISTS` (otro producto del comercio ya usa ese SKU); 422 `INVALID_PRICE`, `PRICE_OVERLAP`, `INVALID_SLOT` o `SLOT_OVERLAP` (ver 1.8), `VARIANT_GROUP_ALREADY_ASSIGNED` (dos grupos `variant`) o `INVALID_COMBO` (sección 6.4).

### `PATCH /products/:productId`
- Permiso: `products:update`. RF-011, RF-013, HU-07, HU-08. Body: cualquiera de `category_id`, `name`, `description`, `price`, `sku`, `tags`, `slots`, `prices`, `option_groups`, `product_type`, `combo` (mismas reglas, al menos uno); no acepta `store_id`, `is_available` ni `sort_order`. La categoría se valida contra el tenant. Cuando viaja, `tags` reemplaza todo el conjunto (un arreglo vacío deja el producto sin etiquetas; una etiqueta inactiva ya asignada se puede conservar, pero no volver a agregar). Cuando viaja, `slots` reemplaza todo el conjunto en la misma transacción del producto: `[]` quita todas; ausente deja las actuales; `null` responde 400. `prices` sigue la misma regla: ausente deja los actuales, `[]` deja solo el base y `null` responde 400; el reemplazo de precios y sus franjas es atómico. `option_groups` también: ausente deja los grupos actuales, `[]` los quita todos, `null` responde 400 y el orden del arreglo pasa a ser el `sort_order` del producto. `combo` (sección 6.4) se reemplaza por conjunto bajo el mismo bloqueo: ausente deja la estructura actual, `null` responde 400, y un `combo` con slots reemplaza la estructura conservando la identidad de los slots e items que traen `slot_id`/`slot_item_id`. Cambiar `product_type` a `simple` borra la estructura en la misma transacción; un `combo` con slots pasa el producto a `combo`; `product_type: "combo"` sin estructura (o con `slots: []`) responde 422 `INVALID_COMBO`. La transacción bloquea la fila del producto (`SELECT ... FOR UPDATE`) antes de reemplazar, así que dos `PATCH` concurrentes no pueden mezclar precios, franjas, etiquetas, grupos ni la estructura del combo. Si el producto guardado no tiene SKU, el body debe incluir `sku`: 400 `SKU_REQUIRED`. La disponibilidad por local **no** se edita acá: se marca con `PUT /products/:productId/stores/:storeId/availability`. Respuesta 200: `Product` sin `sold_out`. Errores: 400 (`SKU_REQUIRED`, los cuatro códigos de etiquetas, la validación de franjas y la de precios incluidos, más de 10 grupos, un grupo repetido, o la forma del combo de la sección 6.4 incluido un `slot_id`/`slot_item_id` que no pertenece al producto); 404 (`PRODUCT_NOT_FOUND`, `CATEGORY_NOT_FOUND`, `OPTION_GROUP_NOT_FOUND` o un hijo del combo inexistente o de otro tenant); 409 `SKU_ALREADY_EXISTS` o `PRODUCT_IN_COMBO_USE` (cambiar a `combo` un producto que es hijo de otros combos); 422 `INVALID_PRICE`, `PRICE_OVERLAP`, `INVALID_SLOT`, `SLOT_OVERLAP`, `VARIANT_GROUP_ALREADY_ASSIGNED` o `INVALID_COMBO`.

### `DELETE /products/:productId`
- Permiso: `products:delete`. RF-011. Respuesta **204**. Borra también la imagen, sus etiquetas, franjas, precios, asignaciones de grupos de opciones (`CASCADE`) y, si es un combo, su estructura de slots e items (`CASCADE`); lo quita de todos los menús y de sus filas de agotado (nuevos `ON DELETE CASCADE`). Los pedidos anteriores conservan nombre y precio (snapshot en `order_items`). Un producto **hijo de un combo** no se borra: 409 `PRODUCT_IN_COMBO_USE` con `details: { "combo_count": 2 }` (FK `ON DELETE RESTRICT` de la estructura); hay que quitarlo de todos los combos primero. Errores: 404 `PRODUCT_NOT_FOUND`; 409 `PRODUCT_IN_COMBO_USE`.

### `PUT /products/:productId/stores/:storeId/availability`
- Permiso: `products:availability` (nuevo; `root`, `owner` y `employee`). Marca o desmarca el producto como **agotado** en un local (sección 1.9). Es la única operación del catálogo que el empleado puede escribir, y solo en sus locales asignados (F4-N1).
- Request: `{ "sold_out": true }` (`sold_out` obligatorio, booleano).
- Idempotente: `true` inserta la fila si falta (`INSERT ... ON CONFLICT DO NOTHING`), `false` la borra si existe. Marcar agotado no saca el producto del menú: el backoffice lo sigue viendo para desmarcarlo, pero el catálogo público y el alta de pedido lo excluyen.
- Respuesta 200: `{ "product_id": "7c2b…", "store_id": "9d3e…", "sold_out": true }`.
- Errores: 400 `sold_out` faltante o no booleano; 404 `STORE_NOT_FOUND` (local de otro tenant o no asignado al empleado) o `PRODUCT_NOT_FOUND`; 403 sin `products:availability`.

### `PUT /products/:productId/image`
- Permiso: `products:update`. RF-012, HU-07.
- Request: `multipart/form-data` con un único campo `file` (el archivo). Formatos JPG, PNG o WebP, **máximo 5 MB** (5 242 880 bytes). El tipo se valida por el contenido real del archivo. El backend redimensiona a un ancho máximo de 1280 px (sin agrandar) y guarda en `UPLOADS_DIR`; reemplaza la imagen anterior.
- Respuesta 200: `Product` con el nuevo `image_url`.
- Los límites de tamaño se validan en R1 como validación simple dentro de RF-012 y de la carga de contenido (RF-018); los casos formales de RNF-005, estrés incluido, son R2.
- Errores: 400 falta el campo `file`; 413 `MEDIA_TOO_LARGE` (más de 5 MB; exactamente 5 MB se acepta); 415 `UNSUPPORTED_MEDIA_TYPE`; 422 `MEDIA_UNREADABLE` (archivo corrupto); 404.

### `DELETE /products/:productId/image`
- Permiso: `products:update`. RF-012. Respuesta 200: `Product` con `image_url: null`. Errores: 404.

### `GET /tags`
- Permiso: `products:read` (reutilizado; el editor ya exige `products:*` y la lista no es sensible). Catálogo avanzado F1, sin RF.
- Respuesta **200**: arreglo de etiquetas de plataforma ordenado por `sort_order`, **incluidas las inactivas** (el editor las necesita para mostrar las que ya tiene asignadas un producto):

```json
[
  { "code": "sin_tacc", "label": "Sin TACC", "icon": null, "color": "accent", "sort_order": 1, "is_active": true },
  { "code": "vegano", "label": "Vegano", "icon": "leaf", "color": "success", "sort_order": 2, "is_active": true }
]
```

- `label` es el texto en español que pinta el cliente; `icon` y `color` son tokens, nunca rutas ni colores hexadecimales (`icon` es `null` en `sin_tacc`, que se pinta con su imagen PNG; `color` es `accent`, `success` o `danger`). La lista es global (no depende del local) y la semilla vive en `database/scripts/014_product_tags.sql`.
- Errores: solo los comunes de la sección 1.4 (401 sin sesión, 403 sin permiso o sin pertenencia al comercio).

## 6.1 Backoffice: apariencia del catálogo público (`/catalog-theme`)

HU-31 (sin RF asignado). El tema es **por comercio** y hay dos versiones: el `draft` que edita el backoffice y el `published` que lee el catálogo público. Sin fila en `catalog_themes`, o con la columna en `NULL`, el tema es el actual por defecto.

Esquema `Theme` (contrato compartido con la app; los valores son un catálogo cerrado):

```json
{
  "palette": "classic | ocean | berry | violet | sand | forest | indigo | slate",
  "font": "classic | sans | serif | rounded",
  "categoryStyle": "chips | tabs",
  "cardVariant": "row | large | compact | grid",
  "backgroundType": "color | image",
  "buttonShape": "rounded | pill | square",
  "cornerStyle": "soft | marked | square",
  "headerAlign": "left | center",
  "logoSize": "small | large",
  "headerStyle": "integrated | separate",
  "showPreviousPrice": false,
  "title": "texto libre, hasta 40 caracteres",
  "images": { "logo": "path|null", "banner": "path|null", "background": "path|null" }
}
```

`DEFAULT_THEME` = `{ "palette": "classic", "font": "classic", "categoryStyle": "chips", "cardVariant": "row", "backgroundType": "color", "buttonShape": "rounded", "cornerStyle": "soft", "headerAlign": "left", "logoSize": "small", "headerStyle": "integrated", "showPreviousPrice": false, "title": "¿Qué vas a pedir?", "images": todas null }`. Con ese tema el catálogo se ve exactamente como antes de existir la personalización.

- `palette`, `font`, `categoryStyle`, `cardVariant`, `backgroundType`, `buttonShape`, `cornerStyle`, `headerAlign`, `logoSize` y `headerStyle` son listas cerradas: un valor fuera de la lista se normaliza al default al leer. `showPreviousPrice` es booleano; cualquier otro tipo cae a `false` al leer.
- `categoryStyle`: `chips` (default) o `tabs` (texto con subrayado), ambas horizontales y fijas debajo de la portada. Un tema viejo guardado con `list` o `grid` se lee como `chips` sin error y sin migración; un `PUT` con esos valores responde 400 como cualquier valor fuera de la lista.
- `headerStyle`: `integrated` (default) superpone logo, título y subtítulo al pie del banner sobre un velo oscuro ponderado hacia abajo (la parte superior de la imagen queda casi intacta y el pie llega a negro 80%) con texto blanco, que cumple WCAG AA sobre cualquier imagen; `separate` mantiene el diseño anterior (banner y luego encabezado). Sin banner, ambos estilos muestran el encabezado simple. `headerAlign` y `logoSize` funcionan en los dos estilos.
- `showPreviousPrice`: si es `true` y el precio vigente es estrictamente menor que el precio base `price`, la tarjeta y la ficha muestran el base tachado junto al vigente, con etiqueta accesible "Antes $X, ahora $Y"; nunca se muestra si el vigente es igual o mayor. Los montos se comparan como decimales, no como texto. En la tarjeta, con variantes, el prefijo "Desde" se conserva en ambos precios; la ficha de detalle muestra el precio exacto de la configuración elegida, sin "Desde".
- `title` es el único texto libre: al leer se recortan los extremos, se quitan los caracteres de control (U+0000–U+001F y U+007F, salvo tab y saltos de línea, que cuentan como espacio) y los invisibles (U+200B–U+200D y U+FEFF), se colapsan espacios, tabs y saltos de línea a un espacio y se corta en 40 caracteres; vacío o solo espacios vuelve al default. El texto se pinta como texto (nunca como HTML).
- Retrocompatibilidad: un tema guardado antes de que existieran estos campos cae al default campo por campo, sin migración (`draft` y `published` son JSONB), y un borrador y un publicado viejos que solo difieren en campos ausentes no aparecen como `dirty`.
- En la base las imágenes se guardan como ruta relativa (`<tenant_id>/themes/<uuid>.webp`); en las respuestas HTTP viajan como URL igual que `image_url` de producto (`/media/<ruta>`, o la URL de Cloudinary a la que redirige `/media` según el storage).
- `backgroundType: "image"` sin `images.background` no es un error: el cliente usa el color de fondo de la paleta.
- `headerAlign` y `logoSize` rigen solo en el encabezado del catálogo; el carrito, la confirmación y el pedido siguen alineados a la izquierda con el logo de 40 dp. El título admite hasta 3 líneas.
- `dirty` indica que el borrador resuelto difiere de lo publicado (o de `DEFAULT_THEME` si nunca se publicó) y compara todos los campos, incluidos `headerStyle` y `showPreviousPrice`; no se guarda como columna.

Respuesta de los endpoints de administración: `{ "draft": Theme, "published": Theme | null, "dirty": boolean }`. `draft` siempre viene resuelto (si no hay borrador guardado, `DEFAULT_THEME`); `published` es `null` cuando el comercio nunca publicó y el catálogo público usa el tema por defecto.

### `GET /catalog-theme`
- Permiso: `catalog_theme:update`. Respuesta 200: `{ draft, published, dirty }`.

### `PUT /catalog-theme/draft`
- Permiso: `catalog_theme:update`.
- Request: los cinco campos de estilo de siempre, todos obligatorios: `palette`, `font`, `categoryStyle`, `cardVariant`, `backgroundType`. Las imágenes no se aceptan por este endpoint y se conservan las del borrador actual.
- Campos opcionales: `buttonShape`, `cornerStyle`, `headerAlign`, `logoSize`, `headerStyle`, `showPreviousPrice` y `title`. Si no viajan, se conserva el valor actual del borrador (o el default si todavía no hay borrador guardado), así un cliente viejo que manda solo los cinco campos obligatorios no pisa esos valores.
- `title` acepta hasta 40 caracteres: un valor más largo, o que no sea texto, responde 400. Al guardar se normaliza igual que al leer (recorte, colapso de espacios, sin caracteres de control); vacío vuelve al default.
- Los campos extra del body (por ejemplo `images`) se descartan con la convención global `whitelist` del `ValidationPipe`: no se rechazan y no modifican el borrador.
- Respuesta 200: `{ draft, published, dirty }`.
- Errores: 400 si falta un campo obligatorio, si un valor no pertenece al catálogo cerrado (incluidos `categoryStyle: "list"` o `"grid"`), si `showPreviousPrice` no es booleano o si `title` supera los 40 caracteres.

### `PUT /catalog-theme/draft/images/:place`
- Permiso: `catalog_theme:update`.
- Request: `multipart/form-data` con un único campo `file`. `:place` es `logo`, `banner` o `background`. Formatos JPG, PNG o WebP, **máximo 5 MB** (5 242 880 bytes), validados por el contenido real del archivo. El servidor recorta en el centro a la proporción del lugar, redimensiona a la medida exacta y guarda WebP.
- Respuesta 200: `{ draft, published, dirty }` con la nueva imagen como URL.
- Errores: 400 `INVALID_THEME_PLACE` (lugar desconocido) o falta el campo `file`; 413 `MEDIA_TOO_LARGE`; 415 `UNSUPPORTED_MEDIA_TYPE`; 422 `MEDIA_UNREADABLE`.

Medidas por lugar:

| `place` | Proporción | Medida exacta | Calidad WebP | Uso en el catálogo |
| --- | --- | --- | --- | --- |
| `logo` | 1:1 | 256 × 256 | 80 | Encabezado del catálogo, 40 dp (64 dp con `logoSize: "large"`; el recorte 1:1 no cambia); también en la portada integrada; carrito, confirmación y pedido siempre 40 dp |
| `banner` | 3:1 | 1500 × 500 | 78 | Banner ancho completo (≤ 160 dp en `headerStyle: "separate"`) o fondo de la portada integrada con el velo oscuro y el encabezado superpuesto |
| `background` | 9:16 | 720 × 1280 | 70 | Fondo, solo detrás de superficies sólidas; el texto nunca va directo sobre él (la portada integrada tiene su propio velo) |

### `DELETE /catalog-theme/draft/images/:place`
- Permiso: `catalog_theme:update`. Quita la imagen del lugar en el borrador. Respuesta 200: `{ draft, published, dirty }`. Errores: 400 `INVALID_THEME_PLACE`.

### `POST /catalog-theme/publish`
- Permiso: `catalog_theme:update`. Copia el borrador al publicado (si no hay borrador guardado, publica el tema por defecto). Respuesta 200: `{ draft, published, dirty }` con `dirty: false`.

### `POST /catalog-theme/discard`
- Permiso: `catalog_theme:update`. Vuelve el borrador al publicado (o al tema por defecto si nunca se publicó). Respuesta 200: `{ draft, published, dirty }` con `dirty: false`.

### `POST /catalog-theme/reset`
- Permiso: `catalog_theme:update`. Deja borrador y publicado en `NULL`: el comercio vuelve al tema por defecto. Respuesta 200.

**Archivos del tema.** Después de cada mutación se borran (best-effort: si falla, queda un aviso en el log y la petición responde bien) los archivos que estaban referenciados por el borrador o el publicado anteriores y ya no lo están por ninguno de los dos nuevos. El conjunto anterior se toma del JSON guardado, así que también incluye lugares que ya no pertenecen al contrato (por ejemplo una `cover` vieja): su archivo se borra en la primera mutación. Un archivo que el publicado sigue usando nunca se borra. Orden: guardar el archivo nuevo, actualizar la fila y recién después borrar los sobrantes; si falla la escritura en la base, se borra el archivo nuevo. Por eso un reemplazo en el borrador no afecta la imagen que ven los clientes hasta publicar.

## 6.2 Backoffice: menús (`/menus`)

Catálogo avanzado F4 y F4.1 (sin RF). Un menú es del tenant y elige qué productos se ofrecen; se asigna a uno o más locales (sección 1.9). Cada menú define además el orden y el nombre propio de sus categorías. Todo se filtra por el `tenant_id` del contexto; un id de otro tenant responde 404 `MENU_NOT_FOUND`.

Esquema `Menu` (listado):

```json
{ "menu_id": "a1b2…", "name": "Menú Palermo", "store_count": 1, "item_count": 27,
  "created_at": "…", "updated_at": "…" }
```

`MenuDetail` es `Menu` más `items`, `stores` y `categories`:

```json
{ "menu_id": "a1b2…", "name": "Menú Palermo", "store_count": 1, "item_count": 27,
  "created_at": "…", "updated_at": "…",
  "items": [ { "product_id": "7c2b…", "name": "Agua 500 ml", "sort_order": 0 } ],
  "stores": [ { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo" } ],
  "categories": [ { "category_id": "3f1a…", "name": "Bebidas", "display_name": null, "sort_order": 0 } ] }
```

`categories` se ordena por `sort_order` (orden propio del menú); `name` es el nombre del tenant y `display_name` el override del menú (`null` = usar el del tenant). `items` sigue plano: primero las categorías en su orden y, dentro de cada una, sus productos; `sort_order` de item es la posición plana 0-based.

### `GET /menus`
- Permiso: `menus:read`. Respuesta 200: arreglo de `Menu` ordenado por nombre sin distinguir mayúsculas, con empate por `menu_id`; `store_count` e `item_count` se calculan sin duplicar filas.

### `POST /menus`
- Permiso: `menus:create`. Request: `{ "name": "Menú Palermo" }`, texto 1 a 80 (se recortan espacios). El nombre **no es único** (como `playlists.name`).
- Respuesta **201**: `Menu` con `store_count: 0` e `item_count: 0`. Errores: 400 de validación (nombre faltante, vacío o de más de 80).

### `GET /menus/:menuId`
- Permiso: `menus:read`. Respuesta 200: `MenuDetail` con `items` ordenados por `sort_order`, `name` y `product_id`, `stores` ordenados por `name` y `store_id`, y `categories` ordenadas por `sort_order`, `name` (del tenant) y `category_id`; las categorías se derivan de los productos presentes del menú. Errores: 400 `menuId` no UUID; 404 `MENU_NOT_FOUND`.

### `PATCH /menus/:menuId`
- Permiso: `menus:update`. Request: `{ "name": "Menú Centro" }` (mismas reglas que el alta). Respuesta 200: `Menu` con `updated_at` renovado. Errores: 400; 404 `MENU_NOT_FOUND`.

### `DELETE /menus/:menuId`
- Permiso: `menus:delete`. Respuesta **204**. Borra sus `menu_stores`, `menu_items` y `menu_categories` por `CASCADE`; los locales asignados quedan sin menú (catálogo vacío, F4-N3). Errores: 400 `menuId` no UUID; 404 `MENU_NOT_FOUND`.

### `PUT /menus/:menuId/items`
- Permiso: `menus:update`. Reemplaza en una transacción los productos y la personalización de categorías del menú, bajo `SELECT ... FOR UPDATE` de la fila del menú. Acepta **solo** la forma nueva; el formato anterior `{ "product_ids": [...] }` ya no es válido y responde 400 de validación.
- Request:

```json
{ "categories": [
    { "category_id": "3f1a…", "display_name": "Bebidas sin alcohol", "product_ids": ["7c2b…", "9a8b…"] },
    { "category_id": "5d4e…", "product_ids": ["2f1c…"] }
] }
```

| Campo | Regla |
| --- | --- |
| `categories` | arreglo obligatorio; el orden del arreglo es el `sort_order` de las categorías en el menú. `[]` vacía el menú (quita productos y personalizaciones). |
| `categories[].category_id` | UUID de una categoría del tenant, obligatorio; no puede repetirse dentro del arreglo |
| `categories[].display_name` | texto opcional; se recorta; vacío o solo espacios = `null` (nombre del tenant); máximo 80 |
| `categories[].product_ids` | arreglo obligatorio con al menos un producto; el orden es el orden interno de la categoría. Un producto no puede repetirse dentro del grupo ni entre grupos |

- Reglas: la suma de `product_ids` de todos los grupos admite **0 a 200** productos (más de 200 → 400); cada producto debe pertenecer a la categoría de su grupo (desajuste → 400); el nombre efectivo `lower(trim(COALESCE(display_name, categories.name)))` no puede repetirse dentro del menú (→ 409 `MENU_CATEGORY_NAME_TAKEN`). Las categorías que no vienen en el arreglo salen del menú y pierden su nombre y orden propios; si el último producto de una categoría sale, la categoría deja de mostrarse.
- Una categoría que entra por primera vez se agrega al final del arreglo (y por lo tanto del orden del menú); el backend no la reordena.
- Respuesta 200: `MenuDetail` actualizado. Errores: 400 de validación (uuid inválido, `display_name` de más de 80, `categories` faltante o `null`, categoría repetida, producto repetido, grupo sin productos, producto que no pertenece a su categoría, **más de 200** productos en total); 404 `MENU_NOT_FOUND`, `CATEGORY_NOT_FOUND` (categoría de otro tenant) o `PRODUCT_NOT_FOUND` (producto de otro tenant); 409 `MENU_CATEGORY_NAME_TAKEN`. No se guarda nada ante error.

### `PUT /menus/:menuId/stores`
- Permiso: `menus:update`. Reemplaza los locales asignados en una transacción que bloquea la fila del menú y, antes de insertar, libera de otros menús los `store_id` recibidos. Request: `{ "store_ids": ["9d3e…"] }`; se colapsan los repetidos y un arreglo vacío desasigna todos los locales.
- Respuesta 200: `MenuDetail` actualizado. Errores: 400 de validación (uuid inválido, `store_ids` faltante); 404 `MENU_NOT_FOUND` o `STORE_NOT_FOUND` (algún local no es del tenant); 409 `STORE_HAS_MENU` (choque residual de `uq_menu_stores_store` entre dos menús que reclaman el mismo local).

## 6.3 Backoffice: grupos de opciones (`/option-groups`)

Catálogo avanzado F5 (sin RF). Un **grupo de opciones** es del tenant y agrupa opciones reutilizables entre productos. Hay dos clases: **variante** (`kind: "variant"`: única por producto, obligatoria y de a una opción) y **modificador** (`kind: "modifier"`). La asignación a productos y su orden se guardan con `option_groups: string[]` en `POST`/`PATCH /products` (sección 6). "Obligatorio" se deriva de `min_select >= 1`: no hay un campo `is_required` que pueda contradecirlo.

Esquema `OptionGroup`:

```json
{ "group_id": "4e9b…", "name": "Tamaño", "kind": "variant", "selection_type": "single",
  "min_select": 1, "max_select": 1,
  "options": [ { "option_id": "8f1a…", "name": "Grande", "price_delta": "500.00",
                 "is_default": true, "max_quantity": 1, "is_active": true, "sort_order": 0 } ],
  "created_at": "…", "updated_at": "…" }
```

| Campo | Regla |
| --- | --- |
| `name` | texto 1 a 80, se recorta; no es único |
| `kind` | `variant` o `modifier` |
| `selection_type` | `single` (a lo sumo una opción por unidad del producto) o `multiple` |
| `min_select` | entero 0 a 20; `>= 1` implica obligatorio; cuenta opciones distintas, no cantidades |
| `max_select` | entero 1 a 20; con `single` debe ser 1 |
| `options[]` | hasta 20, en el orden del arreglo (`sort_order` 0-based); ver la tabla siguiente |

Cada opción:

| Campo | Regla |
| --- | --- |
| `option_id` | UUID; identifica la opción existente en el `PATCH` (en el alta se ignora) |
| `name` | texto 1 a 80, se recorta |
| `price_delta` | dinero (ver 1.5) mayor o igual a 0; ausente = `"0.00"`. `0` = quitar ingrediente u opción incluida |
| `is_default` | booleano; ausente = `false`; a lo sumo una opción por grupo |
| `max_quantity` | entero 1 a 10; ausente = 1. `1` = opción no cuantificable; `> 1` = hasta esa cantidad **por unidad del producto** |
| `is_active` | booleano; ausente = `true`. `false` la oculta del catálogo público y el servidor la rechaza al pedir |
| `sort_order` | lo asigna el servidor con la posición en el arreglo |

Una variante debe ser `selection_type: "single"` con `min_select: 1` y `max_select: 1`, y un producto admite a lo sumo un grupo `variant`. El precio base del producto es el de referencia y el delta de la variante se suma en la línea hija del pedido; el servidor no exige que el base sea el de la opción más chica (convención de carga, F5-D-2).

### `GET /option-groups`
- Permiso: `option_groups:read`. Respuesta 200: arreglo de `OptionGroup` con sus opciones, ordenado por `name` y `group_id`; las opciones por `sort_order` y `option_id`. No incluye la cantidad de productos que usa cada grupo: el backoffice la deriva de `GET /products`. Errores: solo los comunes de la sección 1.4.

### `GET /option-groups/:groupId`
- Permiso: `option_groups:read`. Respuesta 200: `OptionGroup` con sus opciones, ordenadas por `sort_order` y `option_id`. Errores: 400 si `groupId` no es UUID; 404 `OPTION_GROUP_NOT_FOUND` (no existe o es de otro tenant).

### `POST /option-groups`
- Permiso: `option_groups:create`. Request: los cinco campos del grupo son obligatorios y `options` es opcional.

```json
{ "name": "Tamaño", "kind": "variant", "selection_type": "single", "min_select": 1, "max_select": 1,
  "options": [ { "name": "Grande", "price_delta": "500.00", "is_default": true, "max_quantity": 1 } ] }
```

- Respuesta **201**: `OptionGroup`. `options` ausente = `[]` y el orden del arreglo es el `sort_order`. Un `option_id` enviado se ignora: el alta siempre crea opciones nuevas.
- Errores: 400 sin `code` (nombre vacío o de más de 80, `kind` o `selection_type` fuera de la lista, `min_select` o `max_select` fuera de rango, más de 20 opciones, `price_delta` inválido, `max_quantity` fuera de 1..10, `option_id` no UUID o repetido); 422 `INVALID_OPTION_GROUP` con `details.rule` (ver 1.4).

### `PATCH /option-groups/:groupId`
- Permiso: `option_groups:update`. Body completo: reemplaza nombre, `kind`, reglas y opciones en una transacción que bloquea la fila del grupo (`SELECT ... FOR UPDATE`), así que dos ediciones concurrentes no se mezclan y gana la última. Cada opción puede traer `option_id`:

```json
{ "name": "Tamaño", "kind": "variant", "selection_type": "single", "min_select": 1, "max_select": 1,
  "options": [ { "option_id": "8f1a…", "name": "Chica", "price_delta": "0.00", "is_default": true, "max_quantity": 1, "is_active": true },
               { "name": "Enorme", "price_delta": "900.00", "is_default": false, "max_quantity": 1 } ] }
```

- **Identidad de las opciones:** con el `option_id` de una opción **de este grupo** se actualiza (conserva el id, la trazabilidad de los pedidos y los carritos abiertos); sin `option_id` se crea una nueva; la opción del grupo que no viene en el arreglo se borra y su `option_id` en pedidos viejos pasa a `NULL` (el snapshot de nombre y precio no cambia). El orden del arreglo es el `sort_order`.
- `is_active` ausente vuelve la opción a activa: el cliente debe reenviarlo para conservar una opción desactivada.
- Pasar el grupo a `kind: "variant"` cuando algún producto que lo tiene asignado ya tiene otro grupo `variant` responde 422 `VARIANT_GROUP_ALREADY_ASSIGNED`, validado bajo el mismo bloqueo (F5-N7).
- Respuesta 200: `OptionGroup`. Errores: los mismos 400/422 del alta; 400 sin `code` si un `option_id` no pertenece al grupo o es de otro tenant; 404 `OPTION_GROUP_NOT_FOUND`; 422 `VARIANT_GROUP_ALREADY_ASSIGNED`.
- Editar un grupo compartido afecta a todos sus productos; el backoffice advierte cuántos lo usan.

### `DELETE /option-groups/:groupId`
- Permiso: `option_groups:delete`. Respuesta **204**. Un grupo asignado a algún producto no se borra: 409 `OPTION_GROUP_IN_USE` (FK `ON DELETE RESTRICT` en `product_option_groups.group_id`) y las asignaciones quedan intactas; hay que desasignarlo de todos sus productos primero. Un grupo sin asignaciones se borra con sus opciones (`CASCADE`). Errores: 404 `OPTION_GROUP_NOT_FOUND`; 409 `OPTION_GROUP_IN_USE`.

## 6.4 Backoffice: combos y sus hijos (`product_type`, `combo`)

Catálogo avanzado F6 (sin RF). Un **combo** es un producto (`product_type: "combo"`) compuesto por hijos, que son otros productos **simples** del mismo tenant. La estructura vive en dos tablas de tenant (`combo_slots` y `combo_slot_items`, `docs/modelo-datos.md` 6.26 y 6.27) y se lee y se escribe embebida en `Product` como `combo`; no hay módulo ni permisos nuevos (se reutiliza `products:*`).

Hay dos clases de slot:

- **`fixed`**: composición cerrada. Un único hijo con su `quantity` y su `price_delta`; el servidor lo **expande** al registrar el pedido, así que el cliente no elige producto. El nombre del slot se autocompleta con el nombre del hijo.
- **`choice`**: el cliente elige items **distintos** entre `min_select` y `max_select` (cuenta items, no cantidades, igual que F5). Cada item trae su `quantity` (unidades del hijo por unidad del combo) y su `price_delta`.

El **upgrade** ("agrandar") no es un modificador de F5: es un slot `choice` con un item marcado `is_default`, que el cliente ve preseleccionado y puede cambiar por otro con recargo. A lo sumo **un** `is_default` por slot; el servidor no completa selecciones (la pre-selección es del cliente). Los grupos de F5 siguen pudiendo asignarse al combo (modificadores genéricos) y a cada hijo (sus propios modificadores).

El **precio** del combo es su precio vigente F3 más los recargos: el `price_delta` de cada hijo elegido o fijo (por su cantidad) y el delta de las opciones de cada hijo y del combo. El precio base de un hijo (`products.price`) **no se cobra** dentro del combo: cambiar el precio del hijo suelto no cambia el combo.

Esquema (`combo` en `Product`):

```json
"combo": {
  "slots": [
    { "slot_id": "a1b2…", "name": "Hamburguesa", "kind": "fixed", "min_select": 1, "max_select": 1, "sort_order": 0,
      "items": [ { "slot_item_id": "c3d4…", "product_id": "e5f6…", "name": "Hamburguesa", "quantity": 1,
                   "price_delta": "0.00", "is_default": true, "sort_order": 0 } ] },
    { "slot_id": "b2c3…", "name": "Papas", "kind": "choice", "min_select": 1, "max_select": 1, "sort_order": 1,
      "items": [
        { "slot_item_id": "d4e5…", "product_id": "f6a7…", "name": "Papas medianas", "quantity": 1,
          "price_delta": "0.00", "is_default": true, "sort_order": 0 },
        { "slot_item_id": "e5f6…", "product_id": "a7b8…", "name": "Papas grandes", "quantity": 1,
          "price_delta": "300.00", "is_default": false, "sort_order": 1 } ] }
  ]
}
```

| Campo | Regla |
| --- | --- |
| `slots` | hasta 8; el orden del arreglo es el `sort_order` (0-based) |
| `slots[].slot_id` | UUID opcional; identifica un slot existente en el `PATCH` (sin id se crea; el ausente se borra) |
| `slots[].name` | texto 1 a 80, se recorta; obligatorio en `choice`; en `fixed` lo fija el servidor con el nombre del hijo |
| `slots[].kind` | `fixed` o `choice` |
| `slots[].min_select` | entero 0 a 20; ausente = 1 en `fixed` y 0 en `choice`; `fixed` fuerza 1 |
| `slots[].max_select` | entero 1 a 20; ausente = 1; `fixed` fuerza 1; `min_select <= max_select` |
| `slots[].items` | hasta 20 items; en `fixed`, exactamente 1. Un slot `choice` puede guardarse sin items: si es obligatorio (`min_select >= 1`), el combo queda no pedible y se excluye del catálogo; si es opcional, se ofrece con el slot vacío |
| `slots[].items[].slot_item_id` | UUID opcional; identifica un item existente de **ese** slot (sin id se crea; el ausente se borra) |
| `slots[].items[].product_id` | UUID de un producto `simple` del tenant; no puede ser el propio combo (auto-referencia) ni un combo |
| `slots[].items[].quantity` | entero 1 a 10; ausente = 1. Es la cantidad del hijo **por unidad del combo** |
| `slots[].items[].price_delta` | dinero (ver 1.5) mayor o igual a 0; ausente = `"0.00"`; `0` = hijo incluido |
| `slots[].items[].is_default` | booleano; ausente = `false`; a lo sumo uno por slot |

- **Lectura:** `GET /products` (listado) y `GET /products/:productId` devuelven `combo` completo, con el nombre de cada hijo resuelto y los slots e items en orden canónico (`sort_order` y luego `slot_id`/`slot_item_id`). `combo` es `null` en los productos simples.
- **Escritura:** `POST` con `product_type: "combo"` exige `combo` con al menos un slot; `product_type: "simple"` (o ausente) con una estructura con al menos un slot responde 400 (un `combo` con `slots: []` sin `product_type` se acepta como `simple` sin estructura). En el alta los ids no aplican (todo se crea): un `slot_id`/`slot_item_id` enviado responde 400 sin `code`. `PATCH` reemplaza la estructura por conjunto bajo el `FOR UPDATE` del producto: sin `combo` no cambia; un `combo` con `slots: []` solo se acepta cuando el producto queda `simple` (quita la estructura), mientras que en un combo responde 422 `INVALID_COMBO` (`combo_without_slots`). Un `slot_id`/`slot_item_id` que no pertenece a este combo (o a este slot) responde 400 sin `code`.
- **Profundidad máxima 2:** un combo no puede ser hijo de otro combo. Cambiar a `combo` un producto que ya es hijo responde 409 `PRODUCT_IN_COMBO_USE` con `details: { "combo_count": n }`.
- **Errores de forma** (400 sin `code`): `kind` desconocido, más de 8 slots o 20 items por slot, nombre de slot inválido, `min_select`/`max_select` fuera de rango, `quantity` fuera de 1..10, `price_delta` inválido, `slot_id`/`slot_item_id` repetido o ajeno, `simple` con una estructura con al menos un slot.
- **Errores semánticos** (422 `INVALID_COMBO` con un objeto por problema en `details`; `slot_index` e `item_index` son 0-based):

```json
{ "statusCode": 422, "message": "The combo structure is invalid", "error": "Unprocessable Entity",
  "code": "INVALID_COMBO",
  "details": [ { "reason": "child_is_combo", "slot_index": 1, "item_index": 0, "product_id": "a7b8…" } ] }
```

  `reason` es `child_is_combo` (un hijo es combo), `self_reference` (el combo se referencia a sí mismo), `combo_without_slots` (combo sin estructura; sin `slot_index`), `fixed_slot_items` (slot `fixed` con más de un item), `fixed_slot_rules` (slot `fixed` con reglas distintas de 1/1), `min_greater_than_max` o `multiple_defaults` (más de un `is_default` en un slot).
- **404** `PRODUCT_NOT_FOUND`: un hijo no existe o es de otro tenant. **409** `PRODUCT_IN_COMBO_USE`: el producto es hijo de otros combos y se intenta borrar o pasar a `combo`.

## 7. Backoffice: biblioteca de medios y playlists (`/content`, `/playlists`)

La biblioteca y las playlists son **del tenant**, no de un local: un medio se sube una vez y se reutiliza en muchas playlists, y una playlist se asigna a pantallas de cualquier local del tenant (sección 8). Todo se filtra por el `tenant_id` del contexto; un id de otro tenant responde 404.

Esquema `Media`:

```json
{ "media_id": "a1b2…", "type": "image", "url": "/media/c1a2…/content/55aa….jpg",
  "original_name": "promo.jpg", "mime_type": "image/jpeg", "size_bytes": 1048576,
  "duration_seconds": null, "created_at": "…", "updated_at": "…" }
```

`duration_seconds`: en videos, la duración real (1 a 60, la mide el backend); en imágenes es `null` porque su duración se define en cada item de playlist.

### `GET /content`
- Permiso: `content:read`. RF-018. Respuesta 200: arreglo de `Media` del tenant, más recientes primero.

### `POST /content`
- Permiso: `content:create`. RF-018, HU-12.
- Request: `multipart/form-data` con un único campo `file`, obligatorio: imagen JPG, PNG o WebP hasta **5 MB**; video MP4 hasta **50 MB** (52 428 800 bytes) y **60 s** como máximo. El tipo se valida por el contenido real. No se procesa ni se redimensiona. La duración de un video la mide el backend con `ffprobe` y la redondea hacia arriba.
- Respuesta **201**: `Media`.
- Errores: 400 falta `file`; 413 `MEDIA_TOO_LARGE`; 415 `UNSUPPORTED_MEDIA_TYPE` (formato fuera de la lista, por ejemplo `.exe`); 422 `VIDEO_TOO_LONG` (más de 60 s), 422 `MEDIA_UNREADABLE` (no se pudo leer la duración o el archivo está corrupto).

### `DELETE /content/:mediaId`
- Permiso: `content:delete`. RF-018. Respuesta **204**; borra la fila y el archivo. Errores: 404 `MEDIA_NOT_FOUND`; **409 `MEDIA_IN_USE`** si algún item de playlist lo usa (hay que quitarlo de las playlists antes).

Esquemas de playlist:

```json
// Playlist
{ "playlist_id": "f0e1…", "name": "Mañana", "item_count": 3, "created_at": "…", "updated_at": "…" }

// PlaylistDetail = Playlist + items, en orden de reproducción
{ "playlist_id": "f0e1…", "name": "Mañana", "item_count": 2, "created_at": "…", "updated_at": "…",
  "items": [
    { "playlist_item_id": "1a2b…", "media_id": "a1b2…", "type": "image", "url": "/media/…/55aa….jpg",
      "original_name": "promo.jpg", "duration_seconds": 8 },
    { "playlist_item_id": "3c4d…", "media_id": "c3d4…", "type": "video", "url": "/media/…/77bb….mp4",
      "original_name": "spot.mp4", "duration_seconds": 30 }
  ] }
```

`duration_seconds` de un item es la duración **efectiva**: la propia del item en imágenes, la real del medio en videos.

### `GET /playlists`
- Permiso: `content:read`. Respuesta 200: arreglo de `Playlist` del tenant ordenado por nombre.

### `POST /playlists`
- Permiso: `content:create`. Request `{ "name": "Mañana" }` (texto 1 a 80, se recortan los espacios; no es único). Respuesta **201**: `Playlist` con `item_count` 0. Errores: 400 nombre vacío o de más de 80.

### `GET /playlists/:playlistId`
- Permiso: `content:read`. Respuesta 200: `PlaylistDetail`. Errores: 404 `PLAYLIST_NOT_FOUND`.

### `PATCH /playlists/:playlistId`
- Permiso: `content:update`. Request `{ "name": "…" }` (mismas reglas). Respuesta 200: `Playlist`. Errores: 400; 404 `PLAYLIST_NOT_FOUND`.

### `DELETE /playlists/:playlistId`
- Permiso: `content:delete`. Respuesta **204**. Borra sus items y **sus asignaciones a pantallas** (`ON DELETE CASCADE`); los medios quedan en la biblioteca. Errores: 404 `PLAYLIST_NOT_FOUND`.

### `PUT /playlists/:playlistId/items`
- Permiso: `content:update`. Reemplaza la lista completa, en una transacción; el orden del arreglo es el orden de reproducción (posiciones 1, 2, 3…).
- Request:

```json
{ "items": [
  { "media_id": "a1b2…", "duration_seconds": 8 },
  { "media_id": "c3d4…" },
  { "media_id": "a1b2…", "duration_seconds": 20 }
] }
```

| Campo | Regla |
| --- | --- |
| `items` | arreglo de 0 a 100; `[]` vacía la playlist. El mismo medio puede repetirse con duraciones distintas |
| `media_id` | UUID de un medio del tenant |
| `duration_seconds` | entero 3 a 60. **Obligatorio en imágenes; no debe enviarse en videos** (usan su duración real) |

- Respuesta 200: `PlaylistDetail`.
- Errores: 400 duración fuera de 3 a 60, más de 100 items o `media_id` no UUID; 404 `PLAYLIST_NOT_FOUND`; 404 `MEDIA_NOT_FOUND` (algún medio no es del tenant); 422 `DURATION_REQUIRED` (imagen sin duración); 422 `DURATION_NOT_ALLOWED` (video con duración).

### `GET /playlists/:playlistId/screens`
- Permiso: `content:read`. Sección "Pantallas" del editor: dónde se usa la playlist. Respuesta 200, una entrada por asignación y de **cualquier local** del tenant:

```json
[
  { "screen_id": "d4e5…", "screen_name": "Entrada", "store_id": "9d3e…", "store_name": "Palermo",
    "days": null, "start": null, "end": null },
  { "screen_id": "a7b8…", "screen_name": "Barra", "store_id": "5f6a…", "store_name": "Centro",
    "days": 31, "start": "08:00", "end": "12:30" }
]
```

`days`, `start` y `end` en `null` indican que es la playlist **por defecto** de esa pantalla; en una franja, `days` es la máscara de días (lunes=1 … domingo=64) y `start`/`end` van en `HH:MM`. Para asignar o quitar se usa `PUT /screens/:screenId/schedule` (sección 8). Errores: 404 `PLAYLIST_NOT_FOUND`.

## 8. Backoffice: pantallas (`/screens`)

Esquema `Screen`:

```json
{ "screen_id": "d4e5…", "store_id": "9d3e…", "name": "Entrada",
  "token": "q7Vx2n…43caracteres", "player_url": "https://mostrador.io/local1/screen/q7Vx2n…",
  "is_active": true, "created_at": "…", "updated_at": "…" }
```

`player_url` = `WEB_ORIGIN_TEMPLATE` con el slug del tenant + `/screen/` + `token` (con la plantilla de producción, `https://mostrador.io/{slug}`). El QR que muestra el reproductor lo calcula el backend (sección 10).

### `GET /screens?store_id=<uuid>`
- Permiso: `screens:read`. RF-020. `store_id` obligatorio. Respuesta 200: arreglo de `Screen`. Errores: 404 `STORE_NOT_FOUND`.

### `POST /screens`
- Permiso: `screens:create`. RF-020, HU-13.
- Request:

```json
{ "store_id": "9d3e…", "name": "Entrada" }
```

`name`: texto 1 a 80, obligatorio. El token se genera en el servidor (32 bytes aleatorios, base64url).
- Respuesta **201**: `Screen`. Errores: 404 `STORE_NOT_FOUND`.

### `PATCH /screens/:screenId`
- Permiso: `screens:update`. RF-020. Body: `name` y/o `is_active`. `is_active: false` hace que el reproductor reciba 404 (acceso revocado). No hay borrado en R1 para conservar el origen de los pedidos. Respuesta 200: `Screen`. Errores: 404.

### `POST /screens/:screenId/pair`
- Permiso: `screens:update`. Vincula el televisor que muestra un código corto con esta pantalla (sección 10, "Vinculación con código").
- Request: `{ "code": "ABC-D23" }`. Se acepta con o sin guion, en mayúsculas o minúsculas y con espacios en los extremos.
- Efecto: asocia un código **pendiente y vigente del mismo tenant** a la pantalla. El televisor recibe el token de la pantalla en su siguiente consulta.
- Respuesta **204** sin cuerpo. Errores: 404 `SCREEN_NOT_FOUND` (pantalla inexistente o de otro tenant); 404 `PAIRING_CODE_INVALID` (código inexistente, vencido, de otro tenant o ya vinculado; el mismo 404 en todos los casos).

### Agenda de la pantalla: playlist por defecto y franjas

Cada pantalla tiene **como máximo una playlist por defecto** y **cero o más franjas semanales**. La playlist y la pantalla deben ser del mismo tenant, pero pueden ser de **cualquier local** del tenant. Fuera de toda franja se reproduce la playlist por defecto; si no hay por defecto ni franja activa, la pantalla no reproduce nada. No hay prioridades: las franjas de una misma pantalla **no pueden solaparse**.

Una franja es `{ "playlist_id", "days", "start", "end" }`:

| Campo | Regla |
| --- | --- |
| `days` | máscara de bits de los días: lunes=1, martes=2, miércoles=4, jueves=8, viernes=16, sábado=32, domingo=64 (entero 1 a 127; de lunes a viernes = 31, fin de semana = 96) |
| `start`, `end` | `HH:MM` de 24 h, en la **hora local de la pantalla** (el reproductor usa su propio reloj; no hay zona horaria del local). `end` debe ser posterior a `start`: una franja **no cruza la medianoche** y el fin es exclusivo |

Dos franjas se solapan si comparten algún día **y** sus intervalos `[start, end)` se cruzan; dos franjas contiguas (una termina a las 12:00 y la otra empieza a las 12:00) no se solapan.

La disponibilidad del catálogo (sección 1.7) **no cambia** esta agenda: las pantallas siguen evaluando con el reloj del dispositivo, sin zona horaria del local, y su validación sigue sin aceptar `24:00` (máximo `23:59`).

### `GET /screens/:screenId/schedule`
- Permiso: `screens:read`. Respuesta 200:

```json
{
  "default_playlist_id": "f0e1…",
  "slots": [
    { "playlist_id": "a7b8…", "playlist_name": "Desayuno", "days": 31, "start": "08:00", "end": "12:00" },
    { "playlist_id": "c9d0…", "playlist_name": "Fin de semana", "days": 96, "start": "10:00", "end": "14:00" }
  ]
}
```

`default_playlist_id` es `null` si no hay por defecto. Las franjas vienen ordenadas por hora de inicio y días. Errores: 404 `SCREEN_NOT_FOUND`.

### `PUT /screens/:screenId/schedule`
- Permiso: `screens:update`. Reemplaza la agenda completa (por defecto y franjas) en una transacción; `{ "slots": [] }` quita todo.
- Request:

```json
{
  "default_playlist_id": "f0e1…",
  "slots": [
    { "playlist_id": "a7b8…", "days": 31, "start": "08:00", "end": "12:00" },
    { "playlist_id": "c9d0…", "days": 96, "start": "10:00", "end": "14:00" }
  ]
}
```

`default_playlist_id` es opcional o `null` (sin por defecto); `slots` es obligatorio (0 a 50). La misma playlist puede usarse en varias franjas.
- Respuesta 200: la agenda guardada, con la forma del `GET`.
- Errores: 400 `days` fuera de 1 a 127, hora que no sea `HH:MM`, UUID inválido o más de 50 franjas; 404 `SCREEN_NOT_FOUND`; 404 `PLAYLIST_NOT_FOUND` (alguna playlist no es del tenant; no se guarda nada); 422 `INVALID_SLOT` (`end` no posterior a `start`); 422 `SLOT_OVERLAP` con `details: { "slots": [i, j] }`, los índices de las dos franjas del request que se solapan.
- Para asignar una playlist a una pantalla de otro local se usa este mismo endpoint con el `screenId` de esa pantalla; la sección "Pantallas" del editor de playlist lee `GET /playlists/:playlistId/screens` (sección 7) y escribe con este `PUT`.

## 9. Backoffice: órdenes (`/orders`)

Esquema `OrderSummary` (lista):

```json
{ "order_id": "f0a1…", "order_number": 123, "store_id": "9d3e…", "status": "generada",
  "customer_name": "Ana", "note": "Sin hielo", "total": "3000.00", "items_count": 2,
  "source_screen": { "screen_id": "d4e5…", "name": "Entrada" },
  "payment": { "method": "cash", "status": "pendiente", "confirmed_at": null, "confirmed_by": null,
               "refunded_at": null, "refunded_by": null },
  "delivery_mode": "en_el_local", "table_number": "Mesa 5", "shipping_amount": null,
  "created_at": "2026-11-02T15:30:00.000Z", "status_changed_at": "2026-11-02T15:30:00.000Z",
  "status_changed_by": null }
```

`source_screen` es `null` si no hay origen. `payment` es el estado del pago, separado del estado de preparación: `method` es `cash`, `mercadopago` o `null` (orden del backoffice todavía sin cobrar); `status` es `pendiente`, `confirmado`, `a_reembolsar`, `reembolsado` o `null` (orden anterior a la funcionalidad, sin acciones de pago). `delivery_mode` es `en_el_local`, `retiro`, `envio` o `null` en las órdenes anteriores a la entrega 2; `table_number` solo existe con `en_el_local` y `shipping_amount` es el snapshot del envío (`"0.00"` gratis, mayor a `0` sumado al `total`, `null` a coordinar o sin envío). El listado (`GET /orders`) **no** incluye `delivery_address`, `delivery_floor` ni `delivery_phone`. Esquema `Order` (detalle) = `OrderSummary` + `delivery` + `items`:

```json
"items": [ { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
             "option_id": null, "product_id": "7c2b…", "product_name": "Agua 500 ml",
             "unit_price": "1500.00", "quantity": 2, "line_total": "3000.00" },
           { "line_number": 2, "line_type": "option", "parent_line_number": 1, "group_name": "Tamaño",
             "option_id": "8f1a…", "product_id": null, "product_name": "Grande",
             "unit_price": "500.00", "quantity": 2, "line_total": "1000.00" } ]
```

`status_changed_by` es el `user_id` de quien hizo el último cambio, `null` si aún no hubo cambios. `product_id` puede ser `null` si el producto se borró o si la línea es una opción (`line_type: "option"`).

En el detalle, `delivery` es `{ "address": "Av. Santa Fe 1234", "floor": "Piso 3", "phone": "11 2345-6789" }` en pedidos con `delivery_mode: "envio"` (`floor` puede ser `null`) y `null` en los demás modos y en las órdenes anteriores. Los datos de entrega solo viajan en `GET /orders/:orderId` para el personal autenticado; nunca en el listado, en respuestas públicas, en logs ni en la auditoría.

Las líneas llegan en orden `line_number`, que es **depth-first**: cada producto, a continuación sus hijos de combo y las opciones de cada hijo, y después las opciones propias del producto; el cliente indenta cada línea bajo su `parent_line_number` y antepone `group_name` cuando existe (por ejemplo "Tamaño: Grande"). `line_type` es `product` (padre), `combo_child` (hijo de un combo) u `option` (opción elegida del producto o de un hijo). `group_name` es el snapshot del nombre del grupo, `option_id` la opción de origen —pasa a `null` si se borra la opción— y el nombre y el precio de la opción viajan en `product_name` y `unit_price`. Un pedido anterior a F5 se lee como hoy: líneas `product` con `parent_line_number`, `group_name` y `option_id` en `null`. `items_count` del listado y del detalle cuenta solo líneas `product` (las opciones y los hijos de combo no son ítems del pedido).

Un pedido con combos tiene tres niveles: la línea `product` del combo, una línea `combo_child` por hijo (con `product_id` del hijo, nombre snapshot, `unit_price` = recargo y `quantity` = cantidad del hijo × cantidad del combo) y, bajo cada hijo, sus `option`. Las líneas `combo_child` no guardan `slot_id`/`slot_item_id`: la trazabilidad fina al item de la estructura se pierde si el combo se edita, pero el snapshot del pedido queda completo.

### 9.1 `GET /orders`
- Permiso: `orders:read`. RF-031, HU-21.
- Query:

| Parámetro | Regla |
| --- | --- |
| `store_id` | UUID, obligatorio |
| `view` | opcional; único valor admitido `board` (cualquier otro da 400). Ver tablero abajo |
| `status` | opcional: `generada`, `en_preparacion`, `lista`, `entregada` o `cancelada` |
| `payment_status` | opcional: `pendiente`, `confirmado`, `a_reembolsar` o `reembolsado` |
| `from`, `to` | opcionales, ISO 8601 (`from` inclusive, `to` exclusivo) |
| `page`, `limit` | ver 1.5 |

- Orden fijo: `created_at` descendente (más recientes primero).
- Respuesta 200:

```json
{ "data": [ { "order_id": "f0a1…", "order_number": 123, "status": "generada", "…": "…" } ],
  "meta": { "page": 1, "limit": 20, "total": 1 } }
```

Lista vacía: `{ "data": [], "meta": { "page": 1, "limit": 20, "total": 0 } }` (el cliente muestra "aún no hay órdenes").
- Errores: 400 `status` o `payment_status` desconocido, fecha inválida o `limit` fuera de rango; 404 `STORE_NOT_FOUND`.

#### Tablero operativo (`view=board`)

Con `view=board` el endpoint devuelve el tablero del local y **ignora** el resto de los filtros y la paginación (`status`, `payment_status`, `from`, `to`, `page`, `limit`); con `view=board` esos parámetros no se validan. Mantiene el permiso `orders:read` y los mismos controles de local (`404 STORE_NOT_FOUND` si no es del tenant o no está asignado al empleado). No pagina.

- Incluye las órdenes del local en estado `generada`, `en_preparacion` o `lista` creadas dentro de las últimas 24 horas (`created_at >= ahora - 24 h`).
- Orden fijo: `created_at` ascendente y, a igual instante, `order_id` ascendente.
- `older_active_count` cuenta las órdenes activas del local (`generada`, `en_preparacion` o `lista`) anteriores a esa ventana (`created_at < ahora - 24 h`); no se incluyen en `data`. `total` es la cantidad de órdenes de `data`.
- Cada orden del tablero **no** expone dirección, piso, teléfono ni precios unitarios:

```json
{
  "data": [
    {
      "order_id": "f0a1…", "order_number": 123, "store_id": "9d3e…", "status": "generada",
      "customer_name": "Ana", "note": "Sin hielo", "total": "3500.00",
      "delivery_mode": "en_el_local", "table_number": "Mesa 5",
      "payment": { "method": "cash", "status": "pendiente" },
      "created_at": "2026-12-29T15:30:00.000Z", "status_changed_at": "2026-12-29T15:30:00.000Z",
      "items": [
        { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
          "product_name": "Agua 500 ml", "quantity": 2 },
        { "line_number": 2, "line_type": "option", "parent_line_number": 1, "group_name": "Tamaño",
          "product_name": "Grande", "quantity": 2 }
      ]
    }
  ],
  "meta": { "total": 1, "older_active_count": 2 }
}
```

`items` va en orden `line_number` (depth-first, igual que el detalle) y conserva la jerarquía con `line_type`, `parent_line_number` y `group_name`; no incluye `unit_price`, `line_total`, `option_id` ni `product_id`. `total` viaja como cadena y `created_at`/`status_changed_at` como instantes ISO 8601. Tablero vacío: `{ "data": [], "meta": { "total": 0, "older_active_count": 0 } }`.

- Errores: 400 `view` distinto de `board` o `store_id` no UUID; 403 sin `orders:read`; 404 `STORE_NOT_FOUND`.

### 9.2 `GET /orders/:orderId`
- Permiso: `orders:read`. RF-031. Respuesta 200: `Order`. Errores: 404.
- El detalle suma `mercadopago_charge`: `null` o el resumen del checkout de Mercado Pago de la orden (E3-9):

```json
"mercadopago_charge": {
  "charge_id": "…", "mp_order_id": "ORD…", "checkout_url": "https://…",
  "status": "pendiente", "expires_at": "2026-12-05T11:00:00.000Z", "created_at": "2026-12-05T10:30:00.000Z"
}
```

`status` es `pendiente`, `pagado`, `cancelado`, `vencido` o `fallido`. El listado (`GET /orders`) no incluye este objeto; el timeline de eventos de Mercado Pago queda fuera de esta entrega.

### 9.3 `PATCH /orders/:orderId/status`
- Permiso: `orders:update`. RF-032, HU-21.
- Request:

```json
{ "status": "en_preparacion" }
```

`status`: uno de los cinco estados.
- Efecto: si la transición es válida (9.4), guarda `status`, `status_changed_at = ahora` y `status_changed_by` = `sub` del JWT. El cambio de estado y el efecto sobre el pago corren en **una sola transacción**: si el pago estaba `confirmado` y la orden pasa a `cancelada`, el pago queda `a_reembolsar` (HU-33). Si el pago estaba `pendiente`, queda `pendiente` (no hay nada que devolver); si era `null` (orden anterior a la funcionalidad), no se toca.
- Después del commit, si la orden tenía un cobro de Mercado Pago `pendiente`, se llama a `POST /v1/orders/{mp_order_id}/cancel` (best-effort): si Mercado Pago falla, la cancelación local **no se revierte** (D6). Un pago que Mercado Pago aprueba después deja la orden `cancelada` con el pago `a_reembolsar` (webhook o estado público, 9.10/11.3).
- Respuesta 200: `Order` actualizado. Cuando la orden quedó `a_reembolsar`, suma `"refund_amount": "<total>"` con el monto a devolver; en los demás casos `refund_amount` es `null`.
- Errores: 400 estado desconocido; 404; 409 `INVALID_STATUS_TRANSITION` con `details: { "from": "entregada", "to": "generada", "allowed": [] }` (también cuando `to` es igual al estado actual). Si el cambio de pago no se puede aplicar, 409 `INVALID_PAYMENT_TRANSITION` y no se guarda el cambio de estado.

### 9.4 Transiciones de estado

| Desde | Hacia permitido |
| --- | --- |
| `generada` | `en_preparacion`, `cancelada` |
| `en_preparacion` | `lista`, `cancelada` |
| `lista` | `entregada`, `cancelada` |
| `entregada` | (ninguno, estado final) |
| `cancelada` | (ninguno, estado final) |

Etiquetas para mostrar: generada, en preparación, lista, entregada, cancelada. No se permite saltar estados (de `generada` a `lista`) ni volver atrás.

### 9.5 Métricas de ventas (`GET /metrics/orders`)

- Permiso: `metrics:read`. Agrega los pedidos de **un local** en un período, agrupados por la zona horaria indicada. Es analítico: no pagina y no devuelve pedidos individuales.
- Sin RF asignado todavía: se agregó por solicitud de cambio (ver `docs/funcional.md`, HU-26).

Query:

| Parámetro | Regla |
| --- | --- |
| `store_id` | UUID, obligatorio |
| `from` | instante ISO 8601 **completo y con offset explícito** (`Z` o `±hh:mm`), inclusive. Una fecha sin hora o sin offset (`2026-11-29`) da 400 |
| `to` | igual que `from`, exclusivo |
| `tz` | zona IANA, obligatoria (por ejemplo `America/Argentina/Buenos_Aires`). Se valida con `Intl`; los alias IANA válidos se aceptan |

- En la query string, un offset con signo `+` debe ir codificado como `%2B` (`from=2026-11-29T00:00:00%2B01:00`); sin codificar, el `+` se interpreta como espacio y el parámetro llega inválido. Los clientes que usan `URLSearchParams` o `encodeURIComponent` lo codifican solos.
- Rango máximo: **366 días** entre `from` y `to`. `from` debe ser anterior a `to`.
- Los días y las horas se calculan con `AT TIME ZONE tz`; `period` devuelve los mismos instantes normalizados a UTC con `Z` y la `tz` recibida.
- Respuesta 200:

```json
{
  "period": { "from": "2026-11-29T03:00:00.000Z", "to": "2026-11-30T03:00:00.000Z", "tz": "America/Argentina/Buenos_Aires" },
  "summary": { "orders": 42, "revenue": "123450.00", "avg_ticket": "2939.29", "cancelled": 3,
               "total_orders": 45, "cancellation_rate": "0.0667", "delivery_seconds_avg": 1240 },
  "previous": { "orders": 38, "revenue": "118000.00", "avg_ticket": "3105.26", "cancelled": 1,
                "total_orders": 39, "cancellation_rate": "0.0256", "delivery_seconds_avg": 1380 },
  "by_day": [ { "day": "2026-11-29", "orders": 42, "revenue": "123450.00" } ],
  "by_hour": [ { "hour": 12, "orders": 20, "revenue": "60000.00" },
               { "hour": 13, "orders": 22, "revenue": "63450.00" } ],
  "by_origin": [ { "origin": "backoffice", "orders": 5, "revenue": "15000.00" },
                 { "origin": "no_qr", "orders": 30, "revenue": "90000.00" },
                 { "origin": "qr", "orders": 12, "revenue": "33450.00" } ],
  "top_products": [ { "product_name": "Agua 500 ml", "quantity": 120, "revenue": "180000.00" } ]
}
```

- `by_payment_method` desglosa las ventas del período por medio de pago: `cash`, `mercadopago` o `sin_definir` (orden del backoffice cobrada con `payment_method` `null`). Solo entran órdenes con `payment_status` no `null`, así que las anteriores a la funcionalidad quedan afuera; usa la misma semántica de venta que `summary` (excluye canceladas).
- `refunded_total` es la suma de `total` de las órdenes reembolsadas, contadas por `refunded_at` dentro del período consultado; `"0.00"` si no hubo reembolsos.
- `pending_refunds` es la cantidad de órdenes del local con pago `a_reembolsar`; a diferencia del resto, no aplica el filtro de período (son las que el empleado todavía debe devolver).
- Estas tres métricas se agregan solo a la respuesta del período consultado: `previous` conserva la forma de `summary` y no las incluye.

- `period`: rango consultado (normalizado a UTC) y zona usada para agrupar. `by_day` usa días de calendario de esa zona (`YYYY-MM-DD`) y `by_hour` horas locales de 0 a 23.
- **Venta** es todo pedido cuyo `status` no es `cancelada`. `summary.orders`, `revenue`, `avg_ticket`, `by_day`, `by_hour`, `by_origin` y `top_products` cuentan solo ventas; `cancelled` y `total_orders` cuentan **todos** los pedidos del período, y `cancellation_rate = cancelled / total_orders`.
- **El envío no es venta (entrega 2).** Todos los importes de venta —`summary.revenue`, `summary.avg_ticket`, `previous`, `by_day`, `by_hour`, `by_origin` y `by_payment_method`— usan `total - COALESCE(shipping_amount, 0)`, es decir, solo los productos. `top_products` no cambia (sigue usando `order_items.line_total`). `refunded_total` sí usa el `total` completo, porque el reembolso devuelve también el envío cobrado. No hay un neto que reste reembolsos de los ingresos: se informan por separado.
- `delivery_seconds_avg` es el promedio de `status_changed_at - created_at` de los pedidos **entregados** (segundos, redondeado); los demás estados no entran en el promedio.
- `previous` tiene la misma forma que `summary` y mide la **misma porción transcurrida** del período anterior: `len = to - from`, extremo superior `min(to, ahora)` y nunca anterior a `from`, ventana `[from - len, extremo - len)`. Así "hoy hasta las 11:00" se compara con "ayer hasta las 11:00" y no con el día completo; un rango enteramente futuro deja `previous` vacío en vez de invertido.
- Dinero y proporciones viajan como **cadena** (`"123450.00"`, `"0.0667"` con 4 decimales); conteos y segundos son números. `avg_ticket` es `null` sin ventas; `cancellation_rate` es `null` si no hay pedidos; `delivery_seconds_avg` es `null` si no hay pedidos entregados. `revenue` siempre lleva dos decimales (`"0.00"` en un período sin ventas).
- Los arreglos de detalle son **dispersos**: solo traen los días, horas, orígenes y productos con datos (no rellenan ceros). `origin` es `backoffice` si la orden tiene `created_by` (la cargó un usuario desde `POST /orders`, sección 9.6), si no `qr` si el pedido se originó en una pantalla y `no_qr` si `source_screen_id` es `null`. `created_by` tiene prioridad sobre `source_screen_id`.
- `top_products` devuelve hasta **10** productos, ordenados por cantidad descendente; a igual cantidad por ingresos descendentes y, si persiste el empate, por nombre. El nombre es el snapshot de `order_items.product_name`. Desde F5 solo cuenta líneas `line_type = 'product'`: las opciones no aparecen como productos ni inflan cantidades, y el revenue por producto es el de las líneas padre (los recargos de opciones no se atribuyen al producto). Desde F6 un combo aparece como el producto vendido, con su precio vigente × cantidad; sus líneas `combo_child` y las opciones de los hijos tampoco se atribuyen (misma limitación documentada de F5).
- Período sin ventas:

```json
{ "period": { "from": "2026-11-29T03:00:00.000Z", "to": "2026-11-30T03:00:00.000Z", "tz": "America/Argentina/Buenos_Aires" },
  "summary": { "orders": 0, "revenue": "0.00", "avg_ticket": null, "cancelled": 0, "total_orders": 0,
               "cancellation_rate": null, "delivery_seconds_avg": null },
  "previous": { "orders": 0, "revenue": "0.00", "avg_ticket": null, "cancelled": 0, "total_orders": 0,
                "cancellation_rate": null, "delivery_seconds_avg": null },
  "by_day": [], "by_hour": [], "by_origin": [], "top_products": [],
  "by_payment_method": [], "refunded_total": "0.00", "pending_refunds": 0 }
```

- Errores: 400 de validación (`store_id` no UUID, `from`/`to` sin instante completo con offset, `tz` vacío); 400 `INVALID_RANGE` (`from` igual o posterior a `to`, o rango de más de 366 días); 400 `INVALID_TIME_ZONE` (`tz` desconocida); 403 sin `metrics:read`; 404 `STORE_NOT_FOUND` (local de otro tenant o no asignado al empleado, igual que en `GET /orders`). La zona horaria se valida antes que el rango.

### 9.6 `POST /orders`
- Permiso: `orders:create`. HU-32 (sin RF asignado; solicitud de cambio, ver `docs/funcional.md` y `docs/pendientes/ordenes-desde-backoffice.md`). Crea una orden desde el backoffice para un cliente sin dispositivo digital.
- Request:

```json
{
  "store_id": "9d3e…",
  "items": [ { "product_id": "7c2b…", "quantity": 2,
               "options": [ { "option_id": "8f1a…", "quantity": 1 } ] },
             { "product_id": "7c2b…", "quantity": 1,
               "options": [ { "option_id": "8f1a…", "quantity": 1 }, { "option_id": "1b2c…", "quantity": 2 } ] } ],
  "customer_name": "Ana",
  "note": "Sin hielo",
  "delivery_mode": "envio",
  "delivery_address": "Av. Santa Fe 1234",
  "delivery_floor": "Piso 3",
  "delivery_phone": "11 2345-6789"
}
```

| Campo | Regla |
| --- | --- |
| `store_id` | UUID de un local activo del tenant, obligatorio. El empleado solo puede usar sus locales asignados |
| `items`, `options`, `customer_name`, `note` | mismas reglas que `POST /public/stores/:storeSlug/orders`: 1 a 50 líneas de producto —el mismo `product_id` puede repetirse con una configuración distinta—, cantidad de 1 a 50, nombre hasta 50 y nota hasta 200 caracteres |
| `items[].children` | hijos de un combo (sección 11): `{ slot_item_id, options? }` para elegir un item de un slot `choice` o `{ slot_id, options? }` para configurar los modificadores de un hijo `fixed`; ausente = `[]` |
| `delivery_mode`, `table_number`, `delivery_address`, `delivery_floor`, `delivery_phone` | mismas reglas de entrega y envío que el autopedido (sección 1.10 y 11): modo ofrecido, inferencia si falta, datos normalizados y error `INVALID_DELIVERY` o `DELIVERY_MODE_NOT_OFFERED` |

- Se descarta cualquier otro campo, incluidos `price`, `unit_price`, `total`, `shipping_amount` y `source_screen_id`: no hay pantalla de origen (`source_screen_id` queda `null`).
- Mismas reglas de alta que el autopedido: en una sola transacción valida que cada producto esté en el menú del local y no agotado, expande los slots fijos del combo, valida los slots de elección, las opciones elegidas (del combo y de cada hijo) y la disponibilidad de los hijos, calcula `line_total`, el subtotal de productos y `total` (productos más el envío si el modo es `envio` y `shipping_amount > 0`) con los precios **vigentes** (el condicionado que aplica o el base al momento del alta, RNF-001) más los recargos de las opciones y de los hijos, toma el siguiente `order_number` del comercio y guarda `orders` y `order_items` con estado `generada`. Además guarda `orders.created_by` con el `sub` del JWT.
- La orden se crea con `payment_method` `null` y `payment_status` `pendiente` (HU-33): se cobra después desde el listado. La respuesta incluye `"payment": { "method": null, "status": "pendiente" }`.
- No aplica la verificación de ubicación (RF-037, descartado por el usuario): no existe el campo `location`. Tampoco se revisan los horarios de atención: el personal puede crear órdenes fuera de horario. No se genera enlace de WhatsApp.
- Respuesta **201**: la misma que `POST /public/stores/:storeSlug/orders` **sin** `whatsapp_parts`; incluye `delivery_mode`, `table_number`, `shipping_amount` y `total`, pero **no** `delivery_address`, `delivery_floor` ni `delivery_phone` (se consultan en `GET /orders/:orderId`). `created_by` no se expone en la respuesta ni en `GET /orders`.
- Errores: 400 de validación; 400 `INVALID_OPTIONS` (selección de opciones o de hijos de combo inválida, con `details` por línea; sección 11); 400 `INVALID_DELIVERY` (datos de entrega inválidos, con `details` por campo); 403 sin `orders:create`; 404 `STORE_NOT_FOUND` (local inexistente, inactivo, de otro tenant o no asignado al empleado); 409 `DELIVERY_MODE_NOT_OFFERED`; 409 `PRODUCTS_UNAVAILABLE` con `details` (producto fuera del menú del local → `reason: "not_found"`, agotado en el local → `"unavailable"`, fuera de horario → `"out_of_schedule"`, opción desactivada → `"option_unavailable"` con `option_id`, hijo de combo no disponible → `"child_unavailable"` con `child_product_id` y `child_name`; misma regla que el autopedido).

### 9.7 Medios de pago (`GET /payment-methods`, `PATCH /payment-methods`, credenciales de Mercado Pago)

- `GET /payment-methods`: permiso `orders:read`. Devuelve los medios configurados del comercio y el estado de la conexión con Mercado Pago:

```json
{
  "cash": { "active": true },
  "mercadopago": {
    "active": true,
    "connection": "connected",
    "account": { "nickname": "MP-TIENDA", "site_id": "MLA" },
    "webhook_secret_loaded": true,
    "webhook_url": "https://api.mostrador.io/webhooks/mercadopago"
  }
}
```

`connection` es `none` (no hay credenciales cargadas), `connected` (la cuenta está validada y se ofrece al cliente) o `disconnected` (sigue activo en la configuración pero Mercado Pago rechazó el token: no se ofrece y hay que recargar credenciales). `account` es `null` cuando `connection` es `none`; en los demás casos trae `nickname` y `site_id` conocidos (pueden ser `null`). Nunca se devuelven `access_token` ni `webhook_secret`. `webhook_secret_loaded` solo indica si hay secreto guardado (no su valor) y `webhook_url` es la URL derivada de `PUBLIC_API_URL` que el comercio configura en el panel de su app de Mercado Pago. `active` es la configuración del comercio; el cliente público solo ve los medios ofrecidos (sección 11).

**Cambio de comportamiento (E3-1):** Mercado Pago se ofrece al cliente solo si `active`, `connection: "connected"` **y** `webhook_secret_loaded: true`. Un comercio conectado sin secreto deja de ofrecerlo hasta cargarlo (el admin ve el aviso en Medios de pago); los pedidos siguen registrándose con efectivo o, si no hay otro medio, con pago pendiente y cobro en el local.
- `PATCH /payment-methods`: permiso `payments:manage`. Request `{ "cash": true|false, "mercadopago"?: true|false }`; `cash` es obligatorio.
  - `mercadopago: true` → 400 `MERCADOPAGO_REQUIRES_CREDENTIALS`: el medio solo se activa cargando las credenciales de la cuenta.
  - `mercadopago: false` → borra la conexión y las credenciales del comercio y apaga el medio (D11). Si `cash` también queda en `false`, 409 `AT_LEAST_ONE_PAYMENT_METHOD` y no se toca nada.
  - `mercadopago` ausente → se comporta como la entrega 1: solo cambia efectivo.
  - Respuesta 200: el mismo cuerpo que `GET`.
- Errores: 400 de validación; 403 sin el permiso; 409 `AT_LEAST_ONE_PAYMENT_METHOD` si la operación dejaría al comercio sin ningún medio activo.

#### `PUT /payment-methods/mercadopago/credentials`

- Permiso: `payments:manage`. Guarda o reemplaza las credenciales propias del comercio y activa Mercado Pago. Es idempotente: recargar credenciales reemplaza las anteriores y mantiene `connection: "connected"` (PP5).
- Request: `{ "access_token": "APP_USR-...", "webhook_secret"?: "..." }`. `access_token` es obligatorio, se recorta y mide entre 20 y 500 caracteres; no se valida el prefijo (el prefijo `APP_USR` no distingue entorno, PP2). `webhook_secret` es opcional en el contrato y hasta 255 caracteres (PP1, enmendado por E3-1: sin secreto el comercio no ofrece Mercado Pago). No se pide `public_key` (PP3).
- Efectos: valida el token contra `GET https://api.mercadopago.com/users/me` (Bearer) y obtiene `user_id`, `nickname` y `site_id`; verifica que el `user_id` no esté vinculado a otro comercio; guarda el token y el secreto cifrados con AES-256-GCM (`MP_TOKENS_KEY`) y activa `mercadopago_enabled`. Un re-`PUT` sin `webhook_secret` conserva el secreto ya guardado; con `webhook_secret` lo reemplaza (PP9). Nunca devuelve ni registra en logs los secretos.
- Respuesta **200**: `PaymentMethodsResponse` con `mercadopago.connection: "connected"` y `account` (sección 9.7).
- Errores: 400 `MP_INVALID_CREDENTIALS` (Mercado Pago responde un 4xx distinto de 429 en `users/me`, por ejemplo 401 o 403: token inválido, revocado o sin acceso; no se persiste nada); 409 `MP_ACCOUNT_ALREADY_LINKED` (la cuenta ya pertenece a otro comercio, por pre-chequeo o unique); 502 `MERCADOPAGO_UNAVAILABLE` (429, 5xx o error de red; no se persiste nada); 503 `MERCADOPAGO_NOT_CONFIGURED` (falta `MP_TOKENS_KEY` válida); 403 sin el permiso.
- Sin refresh ni vencimiento por tiempo: el Access Token propio se invalida al regenerarlo o revocarlo (al regenerar, el token viejo sigue activo 12 h). El estado solo pasa a `disconnected` cuando una llamada a Mercado Pago responde 401 al usarlo (P8, entrega 3). El host `api.mercadopago.com` y los códigos de error de `users/me` son supuestos a validar en sandbox.

### 9.8 `POST /orders/:orderId/payment/cash`

- Permiso: `orders:update`. HU-33. Marca el cobro en efectivo de una orden: `pendiente` -> `confirmado`, con `payment_method = 'cash'`, `payment_confirmed_at = ahora` y `payment_confirmed_by = sub` del JWT.
- Efecto: `UPDATE ... WHERE payment_status = 'pendiente' AND status <> 'cancelada'`; una notificación o un cobro repetido no confirma dos veces. Una orden cancelada no se puede cobrar aunque el pago siga pendiente: el mismo `WHERE` atómico lo impide y responde 409.
- El empleado solo puede cobrar en sus locales asignados; una orden de otro local responde 404 `ORDER_NOT_FOUND`, igual que en `GET /orders/:id`.
- Respuesta 200: `Order` completo (mismo formato que 9.2), con el `payment` actualizado.
- Errores: 404; 409 `INVALID_PAYMENT_TRANSITION` con `details: { "from": "<estado actual>", "to": "confirmado" }`. Una orden con pago `null` (anterior a la funcionalidad) no tiene acciones de pago: 409 con `from: null`.

### 9.9 `POST /orders/:orderId/payment/refund`

- Permiso: `orders:update`. HU-33. Marca el reembolso manual de una orden cancelada cuyo pago quedó `a_reembolsar`: pasa a `reembolsado`, con `refunded_at = ahora` y `refunded_by = sub` del JWT. El empleado devuelve el dinero por fuera del sistema (efectivo en mano o desde su cuenta de Mercado Pago); el endpoint solo registra quién y cuándo.
- Misma regla de locales asignados y mismo 404 uniforme que 9.8.
- Respuesta 200: `Order` completo.
- Errores: 404; 409 `INVALID_PAYMENT_TRANSITION` con `details: { "from": "<estado actual>", "to": "reembolsado" }`.

## 10. Pantalla: reproductor (`/player/:token/playlist`)

Audiencia: televisor. Sin login. El reproductor web vive en la ruta `/{tenant}/screen/:token` de la web; esta es la API que consume.

### `GET /player/:token/playlist`
- Auth: `@Public()`; el token en la ruta es la credencial. Tenant por `X-Tenant-Slug` (el reproductor toma el primer segmento de la ruta `/{tenant}/screen/:token`). RF-021, RF-022, RF-023, RF-024, HU-14, HU-15.
- Encabezados de request: `If-None-Match: "<version>"` (opcional, el `ETag` recibido la vez anterior).
- Respuesta **200** (con `ETag: "<version>"` y `Cache-Control: no-cache`):

```json
{
  "version": "a3f9c2d41b7e08f5",
  "poll_interval_seconds": 30,
  "store": { "name": "Palermo", "slug": "palermo" },
  "qr_url": "https://mostrador.io/local1/palermo?src=d4e5…",
  "default": {
    "items": [
      { "media_id": "a1b2…", "type": "image", "url": "/media/c1a2…/content/55aa….jpg", "duration_seconds": 10 },
      { "media_id": "c3d4…", "type": "video", "url": "/media/c1a2…/content/66bb….mp4", "duration_seconds": 42 }
    ]
  },
  "slots": [
    { "days": 31, "start": "08:00", "end": "12:00",
      "items": [ { "media_id": "a1b2…", "type": "image", "url": "/media/c1a2…/content/55aa….jpg", "duration_seconds": 5 } ] }
  ]
}
```

- Respuesta **304** sin cuerpo si `If-None-Match` coincide con la versión actual.
- `default` es la playlist por defecto de la pantalla (`null` si no tiene) y `slots` son **todas** sus franjas, cada una con los `items` de su playlist (puede ser `[]`). El backend **no elige** la franja activa: el reproductor lo hace con su propio reloj local (día de la semana y hora, `days` como máscara de bits y `[start, end)`), para que siga funcionando sin red con la última respuesta guardada. Fuera de toda franja usa `default`; sin `default` ni franja activa no reproduce nada y muestra la imagen por defecto con el nombre del local (el reproductor no dibuja un QR).
- Cada item es `{ media_id, type, url, duration_seconds }`; `duration_seconds` es la del item de playlist en imágenes y la real del medio en videos. Los items vienen en el orden de la playlist; las franjas, por hora de inicio y días.
- `qr_url` = origen web del tenant + `/` + slug del local + `?src=` + `screen_id`. Es el origen que queda guardado en el pedido (RF-022, RF-025). El API entrega `qr_url`, pero el reproductor de pantalla (`player-stage.web.tsx`) no lo usa ni dibuja un QR propio: solo reproduce el contenido cargado (un QR puede formar parte de una imagen o video). El QR descargable del menú se genera en Ajustes; si el contenido incluye un QR, su legibilidad a distancia (RNF-009: lectura a 1,5 m en al menos 95% de 20 intentos y lado de al menos 8% del alto de la pantalla) depende de ese contenido.
- **Detección de cambios (RF-023):** `version` es los primeros 16 caracteres hexadecimales del SHA-256 del JSON de la respuesta sin el campo `version`, con las claves en el orden mostrado. Cambia al cambiar la playlist por defecto, una franja (playlist, días u horas) o los items de cualquiera de ellas (agregar, quitar, reordenar o cambiar una duración), o al cambiar el nombre o slug del local. `ETag` es esa misma versión entre comillas.
- **Contrato de polling del reproductor:**
  1. Al abrir pide la playlist y descarga todos los `url` de `default` y de todas las franjas.
  2. Cada `poll_interval_seconds` (30 s) vuelve a pedirla con `If-None-Match: "<version>"`.
  3. Con 304 no hace nada. Con 200 descarga solo los archivos que no tiene en caché y aplica la nueva respuesta al terminar el elemento en curso, sin recargar la página.
  4. Si la solicitud falla (sin red, 5xx) sigue reproduciendo la última respuesta y reintenta en el siguiente ciclo; al volver la red sincroniza sin reiniciar la reproducción (RF-024, RNF-010). El cambio de franja ocurre por el reloj local, no necesita red.
  5. Sin red y sin caché desde el inicio: muestra un mensaje de espera y reintenta cada ciclo.
  6. Con 404 muestra "pantalla no válida" (token inexistente, pantalla desactivada).
- Los archivos de `/media/...` tienen `Cache-Control: public, max-age=31536000, immutable` (el nombre es un UUID que nunca cambia), por lo que el navegador y el Service Worker pueden cachearlos.
- Errores: 404 `SCREEN_NOT_FOUND` (token inexistente, pantalla con `is_active = false`, token de otro tenant o local desactivado; en todos los casos el mismo 404 para no revelar cuál).

### Vinculación con código (`/player/pairings`)

El televisor abre `/{tenant}/screen` sin token, pide un código corto, lo muestra como `XXX-XXX` y espera. El dueño lo tipea en el backoffice (`POST /screens/:screenId/pair`) y el televisor recibe el token de su pantalla.

### `POST /player/pairings`
- Auth: `@Public()`; tenant por `X-Tenant-Slug`. Sin body.
- Respuesta **201**: `{ "code": "ABCD23", "claim_secret": "q7Vx2n…43caracteres", "expires_at": "2026-11-15T12:10:00.000Z" }`.
- `code`: 6 caracteres de `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sin 0, O, 1, I), único en la plataforma. `claim_secret`: 32 bytes aleatorios en base64url; solo lo conoce el televisor. Vence a los **10 minutos**. Al crear uno se borran los vencidos del tenant.

### `GET /player/pairings/:claimSecret`
- Auth: `@Public()`; el `claim_secret` es la credencial (el código solo no alcanza para obtener el token). El televisor lo consulta periódicamente.
- Respuesta **200**: `{ "status": "pending" }` mientras nadie vincule el código, o `{ "status": "paired", "token": "…" }` con el token de la pantalla; al entregarlo la fila se borra, así que un segundo pedido da 404.
- Si la pantalla vinculada está desactivada (`is_active = false`) no se entrega el token y la respuesta sigue siendo `pending`.
- Errores: 404 `PAIRING_NOT_FOUND` (inexistente, vencido, ya entregado o de otro tenant; el mismo 404 en todos los casos).

## 11. Cliente público (`/public`, `/media`)

Audiencia: persona que escaneó el QR. Anónimo. Tenant por `X-Tenant-Slug` (el sitio web lo envía con el primer segmento de la ruta), local por el segmento de ruta.

### `GET /public/stores/:storeSlug/catalog`
- Auth: `@Public()`. RF-014, RF-025, RF-026, HU-09, HU-16, HU-17.
- Respuesta 200: solo los productos del **menú** del local y tenant resueltos que no están **agotados** en ese local (y los combos no bloqueados por un hijo no disponible o un slot sin mínimo), agrupados por categoría derivada de esos productos, con el **nombre y el orden efectivos del menú** (`COALESCE(menu_categories.display_name, categories.name)` y `COALESCE(menu_categories.sort_order, categories.sort_order)`); las categorías sin productos ofrecidos no aparecen; hasta 200 productos por menú. Un local sin menú devuelve catálogo vacío.

```json
{
  "tenant": { "name": "UNPILAR", "slug": "unpilar" },
  "store": { "store_id": "9d3e…", "name": "Palermo", "slug": "palermo",
             "timezone": "America/Argentina/Buenos_Aires",
             "delivery_modes": ["en_el_local", "retiro", "envio"], "shipping_amount": "500.00",
             "opening_hours": [ { "days": 31, "start": "08:00", "end": "20:00" } ] },
  "categories": [
    { "category_id": "3f1a…", "name": "Bebidas",
      "slots": [ { "days": 127, "start": "08:00", "end": "24:00" } ],
      "products": [
        { "product_id": "7c2b…", "name": "Agua 500 ml", "description": "Sin gas",
          "price": "1500.00", "image_url": "/media/c1a2…/products/8e9f….webp",
          "tags": ["sin_tacc", "vegano"],
          "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ],
          "prices": [ { "amount": "1200.00", "from": "2026-12-01", "to": "2026-12-31",
                        "slots": [ { "days": 31, "start": "12:00", "end": "15:00" } ] } ],
          "option_groups": [
            { "group_id": "4e9b…", "name": "Tamaño", "kind": "variant", "selection_type": "single",
              "min_select": 1, "max_select": 1,
              "options": [ { "option_id": "8f1a…", "name": "Grande", "price_delta": "500.00",
                             "is_default": true, "max_quantity": 1, "sort_order": 0 },
                           { "option_id": "7c3d…", "name": "Mediana", "price_delta": "0.00",
                             "is_default": false, "max_quantity": 1, "sort_order": 1 } ] },
            { "group_id": "5a0c…", "name": "Quitar ingredientes", "kind": "modifier", "selection_type": "multiple",
              "min_select": 0, "max_select": 3,
              "options": [ { "option_id": "1b2c…", "name": "Sin cebolla", "price_delta": "0.00",
                             "is_default": false, "max_quantity": 1, "sort_order": 0 } ] } ],
          "combo": null }
      ] }
  ],
  "tags": {
    "sin_tacc": { "label": "Sin TACC", "icon": null, "color": "accent" },
    "vegano": { "label": "Vegano", "icon": "leaf", "color": "success" }
  },
  "theme": {
    "palette": "ocean", "font": "sans", "categoryStyle": "tabs", "cardVariant": "compact",
    "backgroundType": "image", "buttonShape": "rounded", "cornerStyle": "soft",
    "headerAlign": "left", "logoSize": "small", "headerStyle": "integrated",
    "showPreviousPrice": false, "title": "¿Qué vas a pedir?",
    "images": { "logo": "/media/c1a2…/themes/1a2b….webp", "banner": null, "background": "/media/c1a2…/themes/3c4d….webp" }
  }
}
```

`tenant` es el comercio resuelto; la web muestra "comercio · local" en el encabezado del menú. `store.timezone` es la zona IANA del local (sección 1.7); el cliente evalúa con ella y su reloj. `store` conserva `store_id`, `name`, `slug` y `timezone`, y suma `delivery_modes` (arreglo de los modos habilitados, en orden `en_el_local`, `retiro`, `envio`, como mínimo uno), `shipping_amount` (costo fijo de envío en dinero o `null` para "a coordinar con el local") y `opening_hours` (franjas de atención en forma 1.7, ordenadas; `[]` = siempre abierto). El catálogo público **no filtra** por horario: fuera de `opening_hours` el menú sigue visible y el alta pública se rechaza con `STORE_CLOSED`. `image_url` es `null` si no hay imagen (la web usa su imagen por defecto). `tags` por producto es el arreglo de códigos ordenado por `sort_order` (`[]` si el producto no tiene etiquetas); `tags` en la raíz es el mapa de metadatos **solo de los códigos usados** en el catálogo (objeto vacío si no hay etiquetas) con `label`, `icon` y `color` como tokens (la resolución token → glifo y token → par de colores es del cliente). El SKU no se expone públicamente. Catálogo vacío: `"categories": []`, `"tags": {}`; también es el resultado de un local sin menú asignado (sección 1.9).

`categories[].slots` y `products[].slots` son las franjas de disponibilidad (forma y semántica en 1.7), ordenadas; `[]` significa siempre disponible. El nombre y el orden de cada categoría son los efectivos del menú (sección 1.9). El servidor **no filtra ni evalúa el horario** en el catálogo: sigue enviando solo los productos del menú no agotados y el payload **no depende del tiempo**. La categoría con productos ofrecidos pero fuera de horario **sí aparece** (con sus `slots` y los de sus productos) para que el cliente la muestre atenuada pero navegable; sus productos se muestran deshabilitados con la ventana efectiva. La ventana que se muestra al cliente es la intersección producto ∩ categoría; si la intersección es vacía, el texto es "No disponible por ahora".

`products[].prices` son los precios condicionados (forma y semántica en 1.8), normalizados y en orden canónico; `[]` significa solo el base `price`. El servidor **tampoco filtra** precios vencidos ni futuros: el cliente evalúa el vigente con la zona del local y su reloj, y un vencido nunca aplica. El payload no incluye campos de tiempo del servidor.

`products[].option_groups` son los grupos de opciones asignados al producto (catálogo avanzado F5, sección 6.3), con la forma `ProductOptionGroup` (sin `created_at`/`updated_at` y sin `is_active` en cada opción): `[]` = producto sin grupos. Se envía **solo lo asignado al producto** y **solo las opciones activas**; un grupo cuyas opciones están todas inactivas viaja con `"options": []` y el cliente avisa que el producto no se puede pedir si el grupo es obligatorio. El orden es determinista: grupos por `product_option_groups.sort_order` y `group_id`, opciones por `sort_order` y `option_id`. El cliente deriva "desde" cuando algún grupo tiene `kind: "variant"`; el precio base sigue siendo el de referencia y el delta se suma al elegir la opción.

`products[].combo` es la estructura del combo (catálogo avanzado F6, sección 6.4); es `null` en los productos simples:

```json
"combo": {
  "slots": [
    { "slot_id": "a1b2…", "name": "Hamburguesa", "kind": "fixed", "min_select": 1, "max_select": 1, "sort_order": 0,
      "items": [ { "slot_item_id": "c3d4…", "product_id": "e5f6…", "name": "Hamburguesa", "image_url": null, "quantity": 1,
                   "price_delta": "0.00", "is_default": true, "sort_order": 0,
                   "slots": [], "category_slots": [], "option_groups": [] } ] },
    { "slot_id": "b2c3…", "name": "Papas", "kind": "choice", "min_select": 1, "max_select": 1, "sort_order": 1,
      "items": [
        { "slot_item_id": "d4e5…", "product_id": "f6a7…", "name": "Papas medianas", "image_url": "/media/…", "quantity": 1,
          "price_delta": "0.00", "is_default": true, "sort_order": 0,
          "slots": [], "category_slots": [ { "days": 127, "start": "09:00", "end": "23:00" } ],
          "option_groups": [ { "group_id": "5a0c…", "name": "Aderezos", "kind": "modifier", "selection_type": "single",
                               "min_select": 1, "max_select": 1,
                               "options": [ { "option_id": "9e0f…", "name": "Cheddar", "price_delta": "100.00",
                                              "is_default": true, "max_quantity": 1, "sort_order": 0 } ] } ] },
        { "slot_item_id": "e5f6…", "product_id": "a7b8…", "name": "Papas grandes", "image_url": null, "quantity": 1,
          "price_delta": "300.00", "is_default": false, "sort_order": 1,
          "slots": [], "category_slots": [], "option_groups": [] } ] }
  ]
}
```

- Se envía **solo lo asignado al combo** y **solo los items cuyo producto no está agotado en ese local**; un combo bloqueado por agotado (un hijo `fixed` agotado o con un grupo F5 obligatorio sin opciones activas, o un slot `choice` cuyos items disponibles no alcanzan `min_select`) **se excluye del catálogo**, igual que un producto agotado, y una categoría que queda sin productos visibles no se expone. El nombre y la imagen del hijo salen del producto; el precio base del hijo **no** viaja ni se cobra (el combo cobra su precio más los `price_delta`).
- `slots` y `category_slots` de cada item son las franjas F2 del hijo y de su categoría para que el cliente evalúe el horario con su reloj; el payload no lleva campos de tiempo. `option_groups` de cada item son los grupos F5 asignados al hijo, con el mismo filtrado que `option_groups` del producto: solo las opciones activas y sin `is_active` en el payload; un grupo con todas sus opciones inactivas viaja con `"options": []` (F6-N8). Permite ofrecer los modificadores de un hijo que no se vende suelto.
- Orden canónico determinista: slots por `sort_order` y `slot_id`, items por `sort_order` y `slot_item_id`.
- El cliente deriva "Desde" cuando algún item de elección tiene `price_delta` mayor que 0 o el combo tiene un grupo `variant` (misma convención que F5).

`theme` es el **tema publicado** del comercio (sección 6.1) con las imágenes como URL; es `null` si el comercio nunca publicó y el cliente usa el tema actual. El tema aplica a todos los locales del comercio; el reproductor de pantalla no lo usa.
- Caché (RNF-002): la respuesta 200 lleva `ETag` (hash del cuerpo) y `Cache-Control: public, max-age=5`; con `If-None-Match` igual responde 304 sin cuerpo. Como el cuerpo no incluye campos de tiempo, el `ETag` es estable en el tiempo y cambia cuando cambia cualquier dato del cuerpo: el menú del local, el orden o el nombre propio de sus categorías, el agotado por local, el catálogo, las franjas, los precios condicionados, los grupos de opciones (nombre, reglas, opciones o asignación), la estructura de un combo o los datos de sus hijos (nombre, imagen, franjas, opciones o agotado), las etiquetas, el tema publicado, los datos del local y del comercio (incluidos `delivery_modes`, `shipping_amount` y `opening_hours`); avanzar el reloj no lo cambia. Para que el `ETag` sea determinista, las categorías viajan por `COALESCE(menu_categories.sort_order, categories.sort_order)`, `categories.name`, `category_id`; los productos por `menu_items.sort_order`, `name`, `product_id`; los grupos por `sort_order` de la asignación y `group_id`, sus opciones por `sort_order` y `option_id`; los slots de un combo por `sort_order` y `slot_id`, sus items por `sort_order` y `slot_item_id`; y los precios en el mismo orden canónico. Un cambio tarda segundos en verse. Las respuestas de error (404, 503 de comercio suspendido) no llevan estos encabezados.
- Errores: 404 `TENANT_NOT_FOUND`; 404 `STORE_NOT_FOUND` (el local no existe, está desactivado o es de otro tenant; la web muestra la página de error).

### `GET /public/payment-methods`
- Auth: `@Public()`. Mismo `X-Tenant-Slug` que el resto de `/public`. HU-33.
- Respuesta 200: `{ "offered": ["cash"] }`, con los medios que el cliente puede elegir en el autopedido. Se ofrecen los medios activos del comercio; Mercado Pago se ofrece solo si además está conectado (`mp_connection = connected`) **y** tiene el secreto del webhook cargado (E3-1). La configuración del comercio exige al menos un medio activo (`AT_LEAST_ONE_PAYMENT_METHOD`), pero un comercio con Mercado Pago activo y desconectado (o sin secreto) puede no ofrecer ninguno.
- Errores: 404 `TENANT_NOT_FOUND`; 503 `TENANT_SUSPENDED` (comercio suspendido, igual que el catálogo público).

### `POST /public/stores/:storeSlug/orders`
- Auth: `@Public()`. RF-027, RF-028, RF-029, RF-030, RF-033, RF-034, HU-18, HU-19, HU-20, HU-23, HU-45. RF-037 y HU-25 quedaron descartados por el usuario (incompatibles con el envío).
- Request:

```json
{
  "items": [ { "product_id": "7c2b…", "quantity": 2,
               "options": [ { "option_id": "8f1a…", "quantity": 1 } ] },
             { "product_id": "7c2b…", "quantity": 1,
               "options": [ { "option_id": "7c3d…", "quantity": 1 }, { "option_id": "1b2c…", "quantity": 2 } ] },
             { "product_id": "3f2a…", "quantity": 2,
               "options": [ { "option_id": "e0a1…", "quantity": 1 } ],
               "children": [ { "slot_id": "a1b2…", "options": [ { "option_id": "b3c4…", "quantity": 1 } ] },
                             { "slot_item_id": "e5f6…", "options": [ { "option_id": "9e0f…", "quantity": 1 } ] } ] } ],
  "customer_name": "Ana",
  "note": "Sin hielo",
  "source_screen_id": "d4e5…",
  "payment_method": "cash",
  "delivery_mode": "envio",
  "delivery_address": "Av. Santa Fe 1234",
  "delivery_floor": "Piso 3",
  "delivery_phone": "11 2345-6789"
}
```

| Campo | Regla |
| --- | --- |
| `items` | arreglo de 1 a 50 líneas de producto, obligatorio (carrito vacío: 400). El mismo `product_id` puede repetirse si la configuración (opciones e hijos) difiere (catálogo avanzado F5/F6) |
| `items[].product_id` | UUID de un producto del local |
| `items[].quantity` | entero de **1 a 50** (RF-027) |
| `items[].options` | arreglo opcional de opciones elegidas del producto (ausente = `[]`); el grupo se infiere de la opción y no se envían precios |
| `items[].options[].option_id` | UUID de una opción del tenant que pertenezca a un grupo asignado a ese producto |
| `items[].options[].quantity` | entero de 1 a 10 (ausente = 1); el tope real lo impone `max_quantity` de la opción, validado por el servidor |
| `items[].children` | arreglo opcional de hijos de un combo (ausente = `[]`): los `fixed` se expanden solos y solo se envían para configurar sus modificadores; de los slots `choice` se elige un item |
| `items[].children[].slot_item_id` | UUID de un item de un slot `choice` **de ese combo**; exclusivo con `slot_id` |
| `items[].children[].slot_id` | UUID de un slot `fixed` de ese combo; la entrada solo aporta `options` (el servidor expande el hijo igual); exclusivo con `slot_item_id` |
| `items[].children[].options` | modificadores F5 del hijo (mismas reglas que `items[].options`); no son las opciones del combo, que van en `items[].options` |
| `customer_name` | texto hasta **50** caracteres, opcional |
| `note` | texto hasta **200** caracteres, opcional |
| `source_screen_id` | UUID, opcional; el valor de `?src=` de la URL del QR. Si no existe, es de otro local/tenant o está desactivada, el pedido se guarda igual con origen `null` (no se bloquea al cliente) |
| `payment_method` | opcional: `cash` o `mercadopago` (HU-33). Si falta y el comercio ofrece un solo medio, se usa ese; si ofrece varios, 400 `PAYMENT_METHOD_REQUIRED`; si el medio no se ofrece, 400 `PAYMENT_METHOD_NOT_OFFERED`. Si no hay ningún medio ofrecido, se ignora y la orden queda con `payment_method` nulo y pago `pendiente` (P1) |
| `delivery_mode` | opcional: `en_el_local`, `retiro` o `envio` (entrega 2, HU-45). Debe estar habilitado en `store.delivery_modes` o 409 `DELIVERY_MODE_NOT_OFFERED`. Si falta: si el local ofrece un único modo que no necesita datos (`en_el_local` o `retiro`) se usa ese; si ofrece `en_el_local` entre varios se usa `en_el_local`; si no se puede inferir (por ejemplo solo `envio` o `retiro`+`envio`) responde 400 `INVALID_DELIVERY` con `{ "field": "delivery_mode", "reason": "required" }` |
| `table_number` | opcional, texto hasta 20 caracteres (se recorta; vacío = `null`), solo con `en_el_local`; en otro modo 400 `INVALID_DELIVERY` (`not_allowed`) |
| `delivery_address` | obligatoria con `envio`, texto hasta 255 (se recorta y nunca vacía); en otro modo 400 `INVALID_DELIVERY` (`not_allowed`) |
| `delivery_floor` | opcional con `envio`, texto hasta 100 (piso, departamento o referencia; se recorta, vacío = `null`); en otro modo 400 `INVALID_DELIVERY` (`not_allowed`) |
| `delivery_phone` | obligatoria con `envio`, texto hasta 30; formatos locales usuales como `11 2345-6789` (6 a 15 dígitos; ver 1.10); inválido o en otro modo 400 `INVALID_DELIVERY` (`invalid`/`not_allowed`) |
| `shipping_amount` | **no se envía**: se descarta si llega en el body. El servidor copia el `shipping_amount` del local como snapshot cuando el modo es `envio` |

- **Los precios no se envían ni se confían (integridad del pedido, RNF-001).** Cualquier `price`, `unit_price` o `total` que llegue en el body se descarta. El servidor, en una sola transacción: verifica que cada producto exista en el local y esté disponible; lee el precio **vigente** de cada producto (el condicionado que aplica en la fecha y hora local del local o, si ninguno, el base) y lo guarda como `unit_price`; calcula `line_total` y `total`; incrementa `tenants.last_order_number` para obtener `order_number`; guarda `orders` y `order_items` con estado `generada`; y arma el mensaje de WhatsApp. Un cambio de precio entre la confirmación del cliente y el alta no bloquea el pedido: se cobra el vigente al registrarlo.
- **Opciones (catálogo avanzado F5).** Antes de calcular el precio, el servidor valida por línea que cada `option_id` exista, sea del tenant y pertenezca a un grupo asignado a ese producto; las reglas de cada grupo asignado (obligatorio cuando `min_select >= 1`, mínimo y máximo de opciones distintas); la cantidad por opción (1 a `max_quantity`, que también se lee de la base); que no haya una opción repetida en la línea; y que no haya dos líneas con la **misma configuración** (mismo `product_id`, mismas opciones y mismos hijos, sin mirar el orden; la cantidad del padre no forma parte de la configuración). Los deltas que envíe el cliente se descartan: cada opción elegida se cobra como una línea hija de cantidad `cantidad_opción × cantidad_padre`, con el delta vigente. Las violaciones estructurales responden 400 `INVALID_OPTIONS` y no guardan nada (detalle abajo); una opción desactivada entre abrir el catálogo y confirmar responde 409 `PRODUCTS_UNAVAILABLE` con `reason: "option_unavailable"`.
- **Combos (catálogo avanzado F6).** El combo debe estar en el menú del local y no agotado; sus hijos **no** se validan contra el menú (un hijo puede no venderse suelto). El servidor expande los slots `fixed` de la estructura vigente (no se elige producto ni se envía precio ni cantidad) y, si la línea trae `{ slot_id, options }`, usa esa entrada solo para los modificadores del hijo. De los slots `choice`, cada `slot_item_id` debe existir, ser del tenant y pertenecer a un slot de elección **de ese combo**, sin repetidos, y la cantidad de items distintos debe quedar entre `min_select` y `max_select`. Las opciones de un hijo se validan contra los grupos F5 del hijo; un hijo `fixed` con un grupo obligatorio y sin entrada (o sin la opción obligatoria) es 400. Los precios, deltas y cantidades de hijos del body se descartan: la línea del combo cobra su precio vigente y cada hijo se cobra por su `price_delta` × `quantity` del item × cantidad del combo, con el delta de cada opción multiplicado por la cantidad de su línea padre. Un campo extra en `children` (por ejemplo `product_id`, `price_delta` o `quantity`) se descarta por la lista blanca del `ValidationPipe`, igual que los montos del cliente (F6-N9): la entrada se acepta y el hijo sale siempre de la estructura, pero no reemplaza al hijo fijo. Solo se rechaza con 400 cuando la entrada no trae `slot_item_id` ni `slot_id`, o trae ambos.
- **Topes de líneas.** El body admite hasta 50 líneas de producto y el pedido hasta 500 líneas totales, contando la expansión real: por línea, la del producto más sus opciones, y por cada hijo (fijo expandido o elegido) su línea más las opciones del hijo; más de 500 responde 400 `INVALID_OPTIONS` con `reason: "lines_limit"`. El servidor no limita la cantidad de líneas por producto: el tope de 50 lo aplica el cliente por configuración y el de 500 acota el total (deuda conocida de F5).
- Se registra el pedido **aunque el local no tenga `whatsapp_number`** (RF-029, RF-030).
- **Horario del local (entrega 2, HU-45).** Solo el alta pública verifica `store.opening_hours` con el mismo reloj local ya resuelto para la disponibilidad de productos y en la zona horaria del local. Sin horario (`[]`) está siempre abierto; fuera de las franjas responde 409 `STORE_CLOSED` con `details.opens_at` (próximo inicio de franja en ISO 8601 o `null` cuando no hay próxima apertura) y no guarda nada. La verificación de ubicación por GPS (RF-037) fue **descartada por el usuario** porque es incompatible con el envío: `location` no existe en el contrato y se ignora si llega en el body.
- Respuesta **201**:

```json
{
  "order_id": "f0a1…",
  "order_number": 123,
  "status": "generada",
  "store": { "name": "Palermo", "slug": "palermo" },
  "customer_name": "Ana",
  "note": "Sin hielo",
  "delivery_mode": "envio",
  "table_number": null,
  "shipping_amount": "500.00",
  "total": "6000.00",
  "payment": { "method": "cash", "status": "pendiente" },
  "tracking_url": "https://mostrador.io/local1/palermo/pedido/f0a1…",
  "checkout_url": null,
  "created_at": "2026-11-02T15:30:00.000Z",
  "items": [ { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
               "group_id": null, "option_id": null, "product_id": "7c2b…", "product_name": "Agua 500 ml",
               "unit_price": "1500.00", "quantity": 2, "line_total": "3000.00" },
             { "line_number": 2, "line_type": "option", "parent_line_number": 1, "group_name": "Tamaño",
               "group_id": "4e9b…", "option_id": "8f1a…", "product_id": null, "product_name": "Grande",
               "unit_price": "500.00", "quantity": 2, "line_total": "1000.00" },
             { "line_number": 3, "line_type": "product", "parent_line_number": null, "group_name": null,
               "group_id": null, "option_id": null, "product_id": "7c2b…", "product_name": "Agua 500 ml",
               "unit_price": "1500.00", "quantity": 1, "line_total": "1500.00" },
             { "line_number": 4, "line_type": "option", "parent_line_number": 3, "group_name": "Tamaño",
               "group_id": "4e9b…", "option_id": "7c3d…", "product_id": null, "product_name": "Mediana",
               "unit_price": "0.00", "quantity": 1, "line_total": "0.00" },
             { "line_number": 5, "line_type": "option", "parent_line_number": 3, "group_name": "Quitar ingredientes",
               "group_id": "5a0c…", "option_id": "1b2c…", "product_id": null, "product_name": "Sin cebolla",
               "unit_price": "0.00", "quantity": 2, "line_total": "0.00" } ],
  "whatsapp_parts": [
    { "part": 1, "total": 1,
      "text": "Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nPago: Efectivo\nModalidad: Envío\nDirección: Av. Santa Fe 1234\nPiso/Referencia: Piso 3\nTeléfono: 11 2345-6789\n\n2 x Agua 500 ml — $3.000,00\n  + Grande ×2 — $1.000,00\n1 x Agua 500 ml — $1.500,00\n  · Mediana — $0,00\n  · Sin cebolla — $0,00\n\nProductos: $5.500,00\nEnvío: $500,00\nTotal: $6.000,00",
      "url": "https://wa.me/5491112345678?text=Pedido%20%23123%0ALocal%3A%20Palermo…" }
  ]
}
```

`items` trae las líneas jerárquicas en orden depth-first: cada línea `product` con su precio vigente y, a continuación, una línea `option` por opción elegida, con `parent_line_number`, `group_id`, `group_name`, `option_id`, `product_id: null`, el nombre de la opción en `product_name` y el delta en `unit_price`; la `quantity` de la hija es la cantidad por unidad del padre multiplicada por la del padre. El subtotal de productos es la suma de `line_total` de todas las líneas (padre más hijas) calculada en centavos enteros, así que el delta de la variante se cobra una sola vez y en la hija. `total` es ese subtotal más `shipping_amount` cuando el modo es `envio` y el monto es mayor a `0` (`0` no suma y `null` tampoco); el subtotal de productos es `total - COALESCE(shipping_amount, 0)`. La respuesta del alta es la única que incluye `group_id`; el detalle del backoffice (9.2) solo trae `group_name` y `option_id`.

La respuesta pública incluye `delivery_mode`, `table_number`, `shipping_amount` y `total`, pero **no** expone `delivery_address`, `delivery_floor` ni `delivery_phone` como campos estructurados (solo viajan dentro del texto de `whatsapp_parts`, que es el mensaje que el cliente envía al local). Las órdenes anteriores a la entrega 2 no tienen modo ni datos de entrega.

Un pedido con un combo de cantidad 2 (hamburguesa fija, papas grandes con cheddar y un modificador del propio combo) devuelve tres niveles de líneas:

```json
"items": [
  { "line_number": 1, "line_type": "product", "parent_line_number": null, "group_name": null,
    "group_id": null, "option_id": null, "product_id": "3f2a…", "product_name": "Combo Mediodía",
    "unit_price": "4500.00", "quantity": 2, "line_total": "9000.00" },
  { "line_number": 2, "line_type": "combo_child", "parent_line_number": 1, "group_name": null,
    "group_id": null, "option_id": null, "product_id": "e5f6…", "product_name": "Hamburguesa",
    "unit_price": "0.00", "quantity": 2, "line_total": "0.00" },
  { "line_number": 3, "line_type": "combo_child", "parent_line_number": 1, "group_name": null,
    "group_id": null, "option_id": null, "product_id": "a7b8…", "product_name": "Papas grandes",
    "unit_price": "300.00", "quantity": 2, "line_total": "600.00" },
  { "line_number": 4, "line_type": "option", "parent_line_number": 3, "group_name": "Aderezos",
    "group_id": "5a0c…", "option_id": "9e0f…", "product_id": null, "product_name": "Cheddar",
    "unit_price": "100.00", "quantity": 2, "line_total": "200.00" },
  { "line_number": 5, "line_type": "option", "parent_line_number": 1, "group_name": "Extras",
    "group_id": "7a1b…", "option_id": "e0a1…", "product_id": null, "product_name": "Bacon",
    "unit_price": "50.00", "quantity": 2, "line_total": "100.00" }
]
```

La línea `combo_child` lleva el `product_id` del hijo, el nombre snapshot, el `price_delta` del item en `unit_price` y `quantity` = cantidad del item × cantidad del combo; sus opciones cuelgan de la línea del hijo con `quantity` = cantidad de la opción × cantidad de la línea hija (opción × item × combo). Las opciones propias del combo cuelgan de la línea `product`. Las líneas `combo_child` no llevan `slot_id` ni `slot_item_id`: la estructura no se guarda en `order_items`.

`payment` refleja lo guardado: `method` es el medio elegido (o `null` si el comercio no ofrece ninguno) y `status` arranca en `pendiente`. Cuando hay un medio, el WhatsApp muestra la línea `Pago: Efectivo` o `Pago: Mercado Pago`; sin medio, la línea se omite y el pedido se cobra en el local.

`delivery_mode` es el modo resuelto para la orden (el enviado o el inferido según las reglas de la sección 1.10). `table_number` solo viaja con `en_el_local`; `shipping_amount` es el snapshot del local (`"0.00"`, un monto mayor a `0` o `null` para coordinar) o `null` en los demás modos. La respuesta pública no devuelve los campos de envío como datos estructurados: el cliente ya los conoce y solo se usan para armar el mensaje de WhatsApp. `location` está descartado y no se guarda.

`tracking_url` (entrega 3) es el enlace público de seguimiento del pedido: origen web del tenant (según `WEB_ORIGIN_TEMPLATE`) + `/` + slug del local + `/pedido/` + `order_id`, por ejemplo `https://mostrador.io/local1/palermo/pedido/f0a1…`. Está siempre presente, aunque el local no tenga WhatsApp; el alta desde el backoffice (`POST /orders`) no lo incluye.

`checkout_url` (HU-33, entrega 3) es la URL del checkout de Mercado Pago cuando el medio es `mercadopago` y Mercado Pago creó la orden; en cualquier otro caso es `null` (efectivo, sin medio, Mercado Pago no conectado/sin secreto o Mercado Pago caído al crear). La orden queda **siempre** en `generada` con el pago `pendiente`; el pago se confirma recién con el webhook o el estado público (11.2/11.3). Si `checkout_url` es `null`, el cliente paga en el local.

En cada elemento de `whatsapp_parts`, `part` es el número de parte (desde 1) y `total` es la **cantidad de partes**; no es el total en dinero. Si el local no tiene número, `"whatsapp_parts": []` y la web muestra "Tu pedido fue registrado, el comercio lo verá en su panel" sin abrir WhatsApp.
- Errores:
  - 400 validación: carrito vacío, más de 50 líneas de producto, cantidad del producto fuera de 1 a 50, `note` de más de 200 o `customer_name` de más de 50 caracteres, `product_id` no UUID, `options[].option_id` no UUID o `options[].quantity` fuera de 1 a 10 (tope del DTO; el real lo valida el servidor), `delivery_mode` fuera de la lista o campos de entrega que no son texto.
  - 400 `INVALID_DELIVERY`: datos de entrega inválidos. `details` es un arreglo con `{ "field", "reason" }` (sin el valor enviado); `field` es `delivery_mode`, `table_number`, `delivery_address`, `delivery_floor` o `delivery_phone`, y `reason` es `required` (modo que no se pudo inferir, o dirección/teléfono faltantes en `envio`), `not_allowed` (un dato en un modo que no lo admite), `too_long` (supera el largo máximo) o `invalid` (teléfono o modo con formato inválido). Ejemplo:

```json
{ "statusCode": 400, "message": "Los datos de entrega no son válidos", "error": "Bad Request",
  "code": "INVALID_DELIVERY",
  "details": [ { "field": "delivery_address", "reason": "required" }, { "field": "delivery_phone", "reason": "invalid" } ] }
```
  - 409 `DELIVERY_MODE_NOT_OFFERED`: el modo pedido no está habilitado en el local; `details: { "delivery_mode": "envio" }`. No se guarda nada.
  - 409 `STORE_CLOSED`: el local está fuera de `opening_hours` en el momento del alta pública; `details: { "opens_at": "2026-12-08T11:00:00.000Z" }` o `null`. No se guarda nada ni se consume número de orden; el carrito queda intacto. El personal puede crear la misma orden desde `POST /orders` sin este control.
  - 400 `INVALID_OPTIONS` (catálogo avanzado F5): la selección de opciones es inválida o el pedido supera las 500 líneas totales. No se guarda nada, no se consume número de orden y el carrito queda intacto. `details` trae un objeto por problema:

```json
{ "statusCode": 400, "message": "Hay opciones invalidas en el pedido", "error": "Bad Request",
  "code": "INVALID_OPTIONS",
  "details": [ { "line_index": 1, "option_id": "8f1a…", "reason": "option_not_assigned" },
               { "line_index": 1, "group_id": "4e9b…", "reason": "group_missing" } ] }
```

  `line_index` es el índice de la línea del body (**0-based**) y falta en los errores de todo el pedido. `reason` es `option_not_found` (la opción no existe o es de otro tenant), `option_not_assigned` (existe, pero su grupo no está asignado a ese producto; si el grupo no está asignado a ningún producto del pedido, la opción tampoco se carga y se informa `option_not_found`), `group_missing` (un grupo obligatorio no tiene ninguna opción elegida, incluida la variante), `selection_min` o `selection_max` (se eligieron menos o más opciones distintas que `min_select` o `max_select`), `quantity_range` (la cantidad de la opción no es un entero entre 1 y `max_quantity`), `option_duplicated` (la misma opción dos veces en la línea), `line_duplicated` (dos líneas con el mismo producto y la misma configuración exacta) o `lines_limit` (más de 500 líneas totales, sin `line_index`). Los detalles de opción traen `option_id` y los de grupo, `group_id`.

  Con combos (F6), `details` suma `child_index` (índice 0-based de la entrada en `children[]`, ausente en los errores del combo o de la línea) y `slot_id`. Las razones propias de los hijos son `slot_item_not_found` (el `slot_item_id` no existe o es de otro tenant), `slot_item_not_assigned` (pertenece a otro slot o combo; también cuando el hijo de la estructura no existe o no es simple), `slot_missing` (slot `choice` obligatorio sin selección), `slot_selection_min` o `slot_selection_max` (cantidad de items distintos fuera de rango), `slot_item_duplicated` (item repetido) y, para entradas de hijo `fixed`, `slot_not_found` (no es un slot `fixed` de ese combo) y `slot_duplicated` (entrada repetida). Las opciones de un hijo reutilizan las razones de F5 con `child_index`/`slot_id`; un hijo `fixed` con un grupo obligatorio sin entrada o sin la opción obligatoria informa `group_missing`/`selection_min`. Una entrada de `children` con `slot_item_id` y `slot_id` a la vez, o con ninguno, responde 400 sin `code`. Un producto simple que recibe `children` (con entradas bien formadas) responde 400 `INVALID_OPTIONS` (`slot_item_not_assigned` o `slot_not_found`). `line_duplicated` usa la clave canónica con las opciones **y** los hijos (items y entradas de hijo fijo, ordenados), así que dos líneas con la misma configuración exacta y otra cantidad del padre son duplicado, y cambiar cualquier hijo u opción las distingue.

```json
{ "statusCode": 400, "message": "Hay opciones invalidas en el pedido", "error": "Bad Request",
  "code": "INVALID_OPTIONS",
  "details": [ { "line_index": 0, "child_index": 0, "slot_item_id": "e5f6…", "reason": "slot_item_not_assigned" } ] }
```
  - 404 `TENANT_NOT_FOUND` / `STORE_NOT_FOUND`.
  - 400 `PAYMENT_METHOD_REQUIRED` (HU-33): el comercio ofrece varios medios y el body no trae `payment_method`. No se guarda nada.
  - 400 `PAYMENT_METHOD_NOT_OFFERED` (HU-33): `payment_method` no es un medio ofrecido por el comercio; `details: { "payment_method": "mercadopago" }`. No se guarda nada.
  - Sin medios ofrecidos (`offered: []`): el pedido se registra igual con `payment_method: null` y pago `pendiente` (P1); cualquier `payment_method` enviado se ignora. Se cobra en el local, igual que una orden del backoffice con "Cobrar después".
  - 409 `PRODUCTS_UNAVAILABLE`: algún producto no está en el menú del local o está agotado en él; si todos pasaron esas validaciones, algún producto está fuera de su horario. Las fases son excluyentes: primero se valida pertenencia al menú y agotado y, solo si ningún ítem falla ahí, se evalúa el horario, así que un mismo `details` no mezcla `unavailable`/`not_found` con `out_of_schedule`. No se guarda nada, no se consume número de orden y el carrito queda intacto. El `details` lista cada ítem para que la web pida revisar el carrito:

```json
{ "statusCode": 409, "message": "Hay productos que ya no están disponibles", "error": "Conflict",
  "code": "PRODUCTS_UNAVAILABLE",
  "details": [ { "product_id": "3f2a…", "name": "Combo Mediodía", "reason": "child_unavailable",
                 "child_product_id": "a7b8…", "child_name": "Papas grandes" } ] }
```

  `reason` es `unavailable` (está en el menú del local pero agotado en él), `not_found` (no está en el menú del local; en ese caso no hay `name`), `out_of_schedule` (está en el menú y no agotado, pero ahora cae fuera de la intersección de sus franjas con las de su categoría), `option_unavailable` (una opción elegida —del producto o de un hijo de combo— se desactivó entre abrir el catálogo y confirmar; trae además `option_id`) o `child_unavailable` (un hijo de combo está agotado en el local o fuera de sus franjas F2, o un slot `choice` no alcanza `min_select` con los items disponibles). `child_unavailable` trae `child_product_id` y `child_name` del hijo bloqueante, incluido el caso en que el slot queda bajo el mínimo por un item no disponible; solo identifica el combo sin hijo cuando no hay un hijo individual bloqueante, es decir, cuando `min_select` supera la cantidad de items de la estructura (por ejemplo, un slot sin items). Un mismo `details` solo trae razones de la fase que falló: primero menú y agotado del producto, después la estructura de las opciones y los hijos (400) y al final la opción inactiva, el horario y los hijos no disponibles (409). `out_of_schedule` se evalúa en la zona horaria del local, con borde `[start, end)` por minuto: a las `08:00` exactas con franja 08:00–12:00 está dentro; a las `12:00` exactas, fuera. Los pedidos del backoffice (`POST /orders`) devuelven el mismo código y los mismos `reason`.
- Limitación conocida: no hay clave de idempotencia; un doble envío crea dos pedidos. La web deshabilita el botón mientras espera. El control de abuso (límite de solicitudes por IP) es R2.

#### 11.1 Armado del mensaje de WhatsApp (RF-034)

`text` de cada parte se arma así (todo el texto en español; el importe usa formato `es-AR`: `$1.500,00`):

```
Pedido #123                      <- encabezado; con varias partes es "Pedido #123 — parte i/M"
Local: Palermo                   <- solo en la parte 1
Cliente: Ana                     <- solo en la parte 1 y solo si hay nombre
Nota: Sin hielo                  <- solo en la parte 1 y solo si hay nota
Pago: Efectivo                   <- solo en la parte 1; "Pago: Mercado Pago" según el medio guardado
Modalidad: Envío                 <- solo en la parte 1; En el local, Retiro o Envío (HU-45)
Mesa: Mesa 5                     <- solo en la parte 1 y solo si hay table_number
Dirección: Av. Santa Fe 1234     <- solo en la parte 1, con modalidad Envío
Piso/Referencia: Piso 3          <- solo en la parte 1, con Envío y solo si hay piso/referencia
Teléfono: 11 2345-6789           <- solo en la parte 1, con modalidad Envío
Seguimiento: https://mostrador.io/local1/palermo/pedido/f0a1…  <- solo en la parte 1; tracking_url del pedido
                                 <- línea en blanco
2 x Agua 500 ml — $3.000,00      <- una línea por ítem: "{cantidad} x {nombre} — {line_total}"
  + Grande ×2 — $1.000,00        <- hija con recargo: "  + {nombre} ×{cantidad} — {line_total}" (F5-N2)
1 x Combo Mediodía — $4.500,00
  1 x Hamburguesa — $0,00        <- hijo de combo: "  {cantidad} x {nombre} — {line_total}" (F6-N2)
  1 x Papas grandes — $300,00
    · Cheddar — $0,00            <- opción de un hijo: un nivel más adentro (cuatro espacios)
  + Bacon ×1 — $50,00            <- opción del combo: mismo nivel que F5 (dos espacios)
                                 <- línea en blanco
Productos: $8.850,00             <- solo con modalidad Envío: total - COALESCE(shipping_amount, 0)
Envío: $500,00                   <- "$500,00", "Envío gratis" (0) o "Envío: a coordinar con el local" (null)
Total: $9.350,00                 <- solo en la última parte
```

Las órdenes sin `delivery_mode` (anteriores a la entrega 2) conservan exactamente el texto anterior, con la línea `Total` como único cierre. Las órdenes con modalidad agregan la línea `Modalidad`, la `Mesa` si existe y, en `envio`, `Dirección`, `Piso/Referencia` (si hay) y `Teléfono`; además, solo en `envio`, el cierre desglosa `Productos`, `Envío` y `Total`. El alta pública agrega siempre `Seguimiento: <tracking_url>` como última línea de la introducción (solo en la parte 1); el texto no se modifica si el pedido no tiene `tracking_url`.

Reglas de división:

1. Límite: `WHATSAPP_MAX_PART_CHARS` (1500), medido en caracteres del texto sin codificar, **incluido** el encabezado y los saltos de línea.
2. Si el texto completo cabe en 1500 caracteres sale una sola parte con encabezado `Pedido #123`.
3. Si no cabe, se prueba con M = 2, 3, ... partes y se toma el primer M para el que el reparto resulta en M partes como máximo. Cada parte lleva el encabezado `Pedido #123 — parte i/M`, que cuenta dentro de su límite.
4. El reparto es voraz y ordenado: se llena la parte 1 con el encabezado, la introducción (local, cliente, nota, pago, modalidad, datos de entrega y seguimiento) y los ítems que entren; la línea de un ítem que no entra pasa **completa** a la parte siguiente. **Nunca se corta una línea de ítem ni la línea `Seguimiento`.** Con la introducción más larga, ninguna parte supera los 1500 caracteres y no se pierde ningún dato: la introducción y los datos de entrega van solo en la parte 1 y el cierre (la línea `Total` o el desglose `Productos`/`Envío`/`Total`) va solo al final de la última parte; si no entra, abre una parte nueva. La URL de seguimiento tampoco se parte con los campos en su largo máximo.
5. Las líneas de opción van indentadas con dos espacios bajo su producto (`+` y la cantidad si el recargo es mayor que 0, `·` si es 0) y son líneas propias: si no entran, pasan completas a la parte siguiente como cualquier ítem. Las líneas `combo_child` van indentadas dos espacios bajo su combo con `{cantidad} x {nombre} — {line_total}` (el total de cada hijo es su recargo × cantidad, `$0,00` si está incluido) y las opciones de un hijo suman dos espacios más. Un pedido con combos genera más partes.
6. `url` = `https://wa.me/<numero sin "+">?text=<encodeURIComponent(text)>`, por ejemplo número `+5491112345678` da `https://wa.me/5491112345678?text=...`. Tildes, `&` y saltos de línea quedan codificados.
7. El sistema no puede confirmar que el cliente envió las partes; el pedido queda `generada` hasta que el local lo cambie.

### 11.2 `GET /public/orders/:orderId/payment`

- Auth: `@Public()`; mismo `X-Tenant-Slug` que el resto de `/public`. HU-33, D7, E3-3. Lo consulta `done.tsx` al volver del checkout.
- Respuesta 200, **sin PII**:

```json
{ "method": "mercadopago", "status": "pendiente", "charge_status": "pendiente" }
```

`method` es `cash`, `mercadopago` o `null`; `status` es `pendiente`, `confirmado`, `a_reembolsar`, `reembolsado` o `null`; `charge_status` es `pendiente`, `pagado`, `cancelado`, `vencido`, `fallido` o `null` (null si la orden no tiene checkout de Mercado Pago).
- Si el medio es `mercadopago`, hay un cobro `pendiente` y pasaron al menos **5 s** desde la última re-consulta (`last_checked_at`), el servidor consulta `GET /v1/orders/{mp_order_id}` y aplica el resultado (confirmado o `a_reembolsar`; cobro `pagado`/`cancelado`/`vencido`/`fallido`) con un `UPDATE` condicional idempotente. Un error de Mercado Pago no rompe el GET: se devuelve el estado local y se registra el intento; un 401 deja la conexión `disconnected`.
- Errores: 400 si `orderId` no es UUID; 404 `ORDER_NOT_FOUND` (no existe o es de otro comercio); 404 `TENANT_NOT_FOUND`; 503 `TENANT_SUSPENDED`.

### 11.3 `POST /webhooks/mercadopago`

- Auth: `@Public()` y ruta exenta de `X-Tenant-Slug` en el middleware. La llama Mercado Pago server-to-server; el tenant se resuelve por `data.id` (query) contra `mercadopago_charges.mp_order_id` (D3/E3-2).
- Query: `?data.id=<ORD…>&type=order`. Headers: `x-signature: ts=<ms>,v1=<hmac hex>` y `x-request-id`.
- **No se confía en el cuerpo**: se re-consulta `GET https://api.mercadopago.com/v1/orders/{data.id}` con el token del comercio y se valida `external_reference == order_id` y `user_id == mp_user_id`. La firma se valida antes: manifest `id:{data.id en minúsculas};request-id:{x-request-id};ts:{ts};` (pares ausentes omitidos), HMAC-SHA256 hex con el `webhook_secret` descifrado del comercio y comparación en tiempo constante. **Sin tolerancia de `ts`** (C2): los reintentos llegan horas después y la repetición es inofensiva.
- Respuestas: **200** (vacío) si se procesó, si la notificación no es `type=order` o si la orden no es nuestra; **401** `INVALID_WEBHOOK_SIGNATURE` si la firma no valida; **500** `MERCADOPAGO_WEBHOOK_FAILED` si falta el secreto, la conexión está caída o falla la re-consulta (Mercado Pago reintenta 0/15/30 min/6 h/48 h/96 h…). Siempre responde en menos de 22 s.
- Idempotencia: `UPDATE orders ... WHERE payment_status = 'pendiente'` + estado del cobro; un reintento afecta 0 filas y solo agrega un evento `webhook` a la auditoría (`mercadopago_charge_events`). El JSON guardado es una **lista blanca** (sin `payer`, email, tarjeta ni identificación).

### 11.4 `GET /public/orders/:orderId/tracking`

- Auth: `@Public()`; tenant por `X-Tenant-Slug` (como el resto de `/public`). Lectura sin sesión para la pantalla pública de seguimiento del pedido.
- Respuesta 200, **sin datos personales** (`Cache-Control: no-store`):

```json
{
  "order_number": 123,
  "status": "en_preparacion",
  "delivery_mode": "en_el_local",
  "table_number": "Mesa 5",
  "store": { "name": "Palermo", "slug": "palermo" },
  "tenant": { "name": "UNPILAR" }
}
```

`status` es `generada`, `en_preparacion`, `lista`, `entregada` o `cancelada`; `delivery_mode` es `en_el_local`, `retiro`, `envio` o `null` en órdenes anteriores a la entrega 2; `table_number` solo existe con `en_el_local` (`null` en los demás casos). No expone cliente, nota, total, items, pago ni fechas.
- Vigencia: solo responde mientras `created_at` esté dentro de los últimos 7 días (`created_at >= ahora - 7 días`). Un pedido vencido, inexistente o de otro comercio responde el mismo 404 `ORDER_NOT_FOUND`.
- Funciona aunque el local esté inactivo (`stores.is_active = false`).
- Errores: 400 si `orderId` no es UUID; 404 `ORDER_NOT_FOUND`; 404 `TENANT_NOT_FOUND`; 503 `TENANT_SUSPENDED` (comercio suspendido, como en el resto de `/public`).

### `GET /media/*`
- Auth: `@Public()`. Archivos estáticos servidos desde `UPLOADS_DIR`. RF-012, RF-018, RF-024. Las URL `image_url`, `url` y las imágenes del tema son rutas de este tipo (`/media/<tenant_id>/products/<uuid>.<ext>`, `/media/<tenant_id>/content/<uuid>.<ext>`, `/media/<tenant_id>/themes/<uuid>.webp`). Encabezados: `Cache-Control: public, max-age=31536000, immutable`. No lista directorios. 404 si no existe. Los nombres son UUID no adivinables; el contenido de un tenant es público para quien conozca la URL.

## 12. Permisos

Estilo de código existente: `recurso:acción` (por ejemplo `products:create`, citado en `database/scripts/001_schema.sql`). Se usan con `@RequirePermissions('<codigo>')`; `PermissionsGuard` los lee de `roles_permissions` según el rol del usuario **en el tenant de la solicitud** (`users_tenants`) **más** sus permisos directos de `users_permissions` en ese tenant; `root` pasa siempre (sección 15, fila 4). Los códigos base se siembran en `database/scripts/001_schema.sql` (RF-007), `metrics:read` en `database/scripts/007_metrics_permissions.sql`, `users:read`, `users:update` y `platform:read` en `database/scripts/008_root_audit.sql` (R2), `catalog_theme:update` en `database/scripts/009_catalog_theme.sql` (R2, HU-31 sin RF), `orders:create` en `database/scripts/010_orders_created_by.sql` (R2, HU-32 sin RF; se otorga a `root`, `owner` y `employee`) y `payments:manage` en `database/scripts/011_payments_base.sql` (HU-33 sin RF; se otorga a `root` y `owner`). El catálogo avanzado F4 (sin RF) siembra `menus:read`, `menus:create`, `menus:update` y `menus:delete` (solo `root` y `owner`) y `products:availability` (`root`, `owner` y `employee`) en `database/scripts/017_menus.sql`. El catálogo avanzado F5 (sin RF) siembra `option_groups:read`, `option_groups:create`, `option_groups:update` y `option_groups:delete` (solo `root` y `owner`) en `database/scripts/019_option_groups.sql`. El catálogo avanzado F6 (sin RF) no siembra permisos: el combo se administra con `products:*` y el empleado lee su estructura (la necesita para cargar órdenes) con `products:read`.

| Código | Endpoints | `owner` | `employee` |
| --- | --- | --- | --- |
| `stores:read` | `GET /stores`, `GET /stores/:id` | sí | sí |
| `stores:update` | `PATCH /stores/:id` | sí | no |
| `categories:read` | `GET /categories` | sí | sí |
| `categories:create` | `POST /categories` | sí | no |
| `categories:update` | `PATCH /categories/:id` | sí | no |
| `categories:delete` | `DELETE /categories/:id` | sí | no |
| `products:read` | `GET /products`, `GET /products/:id`, `GET /tags` | sí | sí |
| `products:create` | `POST /products` | sí | no |
| `products:update` | `PATCH /products/:id`, `PUT` y `DELETE /products/:id/image` | sí | no |
| `products:delete` | `DELETE /products/:id` | sí | no |
| `products:availability` | `PUT /products/:id/stores/:storeId/availability` | sí | sí (solo en sus locales asignados) |
| `menus:read` | `GET /menus`, `GET /menus/:id` | sí | no |
| `menus:create` | `POST /menus` | sí | no |
| `menus:update` | `PATCH /menus/:id`, `PUT /menus/:id/items`, `PUT /menus/:id/stores` | sí | no |
| `menus:delete` | `DELETE /menus/:id` | sí | no |
| `option_groups:read` | `GET /option-groups`, `GET /option-groups/:groupId` | sí | no |
| `option_groups:create` | `POST /option-groups` | sí | no |
| `option_groups:update` | `PATCH /option-groups/:groupId` | sí | no |
| `option_groups:delete` | `DELETE /option-groups/:groupId` | sí | no |
| `catalog_theme:update` | `GET /catalog-theme`, `PUT /catalog-theme/draft`, `PUT` y `DELETE /catalog-theme/draft/images/:place`, `POST /catalog-theme/publish`, `POST /catalog-theme/discard`, `POST /catalog-theme/reset` | sí | no |
| `content:read` | `GET /content`, `GET /playlists`, `GET /playlists/:id`, `GET /playlists/:id/screens` | sí | no |
| `content:create` | `POST /content`, `POST /playlists` | sí | no |
| `content:update` | `PATCH /playlists/:id`, `PUT /playlists/:id/items` | sí | no |
| `content:delete` | `DELETE /content/:id`, `DELETE /playlists/:id` | sí | no |
| `screens:read` | `GET /screens`, `GET /screens/:id/schedule` | sí | no |
| `screens:create` | `POST /screens` | sí | no |
| `screens:update` | `PATCH /screens/:id`, `PUT /screens/:id/schedule` (asignar playlists a la pantalla), `POST /screens/:id/pair` | sí | no |
| `orders:read` | `GET /orders`, `GET /orders/:id`, `GET /payment-methods` | sí | sí |
| `orders:create` | `POST /orders` | sí | sí (solo en sus locales asignados) |
| `orders:update` | `PATCH /orders/:id/status`, `POST /orders/:id/payment/cash`, `POST /orders/:id/payment/refund` | sí | sí (solo en sus locales asignados para los cobros y reembolsos) |
| `payments:manage` | `PATCH /payment-methods`, `PUT /payment-methods/mercadopago/credentials` | sí | no |
| `employees:read` | `GET /employees` | sí | no |
| `employees:create` | `POST /employees` | sí | no |
| `employees:update` | `PATCH /employees/:id`, `PUT /employees/:id/stores`, `PUT /employees/:id/metrics`, `PUT /employees/:id/role` | sí | no |
| `metrics:read` | `GET /metrics/orders` | sí (por rol) | no (solo con habilitación individual) |
| `tenants:read` | `GET /tenants` | no | no |
| `tenants:create` | `POST /tenants` | no | no |
| `tenants:update` | `PATCH /tenants/:id`, `POST /tenants/:id/suspend`, `POST /tenants/:id/reactivate`, `POST /tenants/:id/license`, `POST /tenants/:id/support` | no | no |
| `users:read` | `GET /users` | no | no |
| `users:update` | `POST /users/:id/reset-password` | no | no |
| `platform:read` | `GET /metrics/platform`, `GET /audit` | no | no |

- Roles sembrados (`roles.name`): `root`, `owner`, `employee` (en el xlsx: Root, Dueño, Empleado). `root` recibe todos los permisos (`001_schema.sql`, para que `/me` lo refleje) y además `PermissionsGuard` le permite **cualquier** permiso en cualquier tenant (administra todo). Un permiso nuevo debe otorgarse también a `root`.
- `metrics:read` es el primer permiso que puede ser de rol **y** individual: `root` y `owner` lo reciben por `roles_permissions` (script 007) y `employee` no lo tiene por rol; el dueño lo habilita persona por persona con `PUT /employees/:id/metrics`, que inserta o borra la fila en `users_permissions`. Al desactivar al empleado la fila se conserva y no tiene efecto hasta reactivarlo.
- `catalog_theme:update` es solo de rol: `root` y `owner` lo reciben por `roles_permissions` (script 009) y `employee` no lo tiene (la apariencia cambia la imagen de la marca). No está en los permisos directos que admite hoy `PUT /employees/:id/metrics`, que sigue limitado a `metrics:read`.
- `payments:manage` es solo de rol: `root` y `owner` lo reciben por `roles_permissions` (script 011) y `employee` no lo tiene. Cobrar en efectivo y marcar un reembolso no usan este permiso: usan `orders:update`, porque son parte de la operación del local. También protege la carga de credenciales de Mercado Pago.
- `menus:*` es solo de rol: `root` y `owner` lo reciben por `roles_permissions` (script 017) y `employee` no lo tiene; editar menús cambia qué se vende en cada local.
- `option_groups:*` es solo de rol: `root` y `owner` lo reciben por `roles_permissions` (script 019) y `employee` no lo tiene. El empleado no necesita un permiso de lectura propio: los grupos asignados a un producto viajan en `Product.option_groups` y se leen con `products:read`; editar un grupo compartido cambia las opciones de todos sus productos.
- `products:availability` es el primer permiso de escritura de producto del empleado: `root`, `owner` y `employee` lo reciben por `roles_permissions` (script 017). No reemplaza a `products:update` (el empleado sigue sin poder editar el catálogo) y en el endpoint se combina con `canAccessStore`: el empleado solo marca agotado en sus locales asignados; uno no asignado responde 404 `STORE_NOT_FOUND`.
- `users:read`, `users:update` y `platform:read` son exclusivos de `root`: el script 008 se los otorga solo a ese rol y ningún otro los recibe. El panel también usa `tenants:read` y `tenants:update`, que ya eran de `root` (sección 3.1).
- `GET /me` y `/auth/*` no requieren permiso; tampoco `GET /me/tenants`, que se llama sin tenant.
- Un empleado que intenta editar el catálogo o el contenido recibe 403 (RF-008, HU-05).
- El empleado solo ve los locales asignados en `users_stores` (sección 4.1); dueño y root ven todos los del tenant.
- **Permisos por comercio:** para quien no es `root`, los permisos efectivos son los del rol que tiene en `users_tenants` para el tenant de la solicitud (fila con `is_active = true`) **más** sus filas de `users_permissions` con ese `tenant_id`. Alguien que es `owner` en un comercio y `employee` en otro recibe solo los permisos de `employee` en el segundo. Sin tenant (contexto admin) un usuario que no es `root` no tiene permisos. `users_roles` solo se usa para detectar a `root`; las altas siguen escribiendo `owner` o `employee` ahí por compatibilidad, pero esas filas ya no otorgan permisos. Aplica a `PermissionsGuard` y a `permissions` de `GET /me` (sección 15, fila 4).

## 13. Resumen

| Audiencia | Endpoints | Rutas |
| --- | --- | --- |
| Autenticación existente | 2 | `POST /auth/register`, `POST /auth/login` |
| Backoffice (JWT) | 69 | `/me` 2; `/stores` 3; `/categories` 4; `/products` 8, `/tags` 1; `/menus` 7; `/option-groups` 5; `/catalog-theme` 7; `/content` 3; `/playlists` 7; `/screens` 6; `/orders` 6; `/payment-methods` 3; `/employees` 6; `/metrics` 1 |
| Administrador de la plataforma (JWT `root`) | 12 | `/tenants` 8 (secciones 3.1 y 3.2); `/users` 2 (3.3); `/metrics/platform` 1 (3.4); `/audit` 1 (3.5) |
| Pantalla (token o código) | 3 | `GET /player/:token/playlist`, `POST /player/pairings`, `GET /player/pairings/:claimSecret` |
| Cliente público (anónimo) | 7 | `GET /public/stores/:storeSlug/catalog`, `GET /public/payment-methods`, `POST /public/stores/:storeSlug/orders`, `GET /public/orders/:orderId/payment` (11.2), `POST /webhooks/mercadopago` (11.3), `GET /public/orders/:orderId/tracking` (11.4), `GET /media/*` |
| **Total** | **92** | |

Criterio de conteo: se cuenta cada operación documentada con método y ruta. La fila de cliente público incluye los seis endpoints de la sección 11; cinco corresponden a controladores (`PublicCatalogController`, `PublicPaymentMethodsController`, `PublicOrdersController`, `PublicOrderPaymentController` y `WebhooksController`) y `GET /media/*` es una ruta estática servida por el backend, sin controlador.

El total incluye los 2 endpoints de `/auth` y los endpoints de R2 ya implementados (empleados, tenants suspendidos, métricas de ventas y panel root); el resto de R2 está en la sección 14.

Trazabilidad RF a endpoint o tabla (los RF de R2 están en la sección 14):

| RF | Dónde se cubre |
| --- | --- |
| RF-001, RF-002 | `tenants.slug`; resolución en 1.2 |
| RF-003, RF-004 | `/stores`; `stores.slug`; ruta pública `:storeSlug` |
| RF-005, RF-006, RF-009 | sección 2 y `GET /me`; `@Public()` en `/player`, `/public`, `/media` |
| RF-007 | sección 12 (permisos y roles sembrados) |
| RF-010 | `/categories` |
| RF-011, RF-012, RF-013 | `/products`, imagen del producto |
| RF-014 | `GET /public/stores/:storeSlug/catalog` |
| RF-018, RF-019 | `/content` (biblioteca) y `/playlists` (orden y duraciones) |
| RF-020 | `/screens` (incluye la agenda `/screens/:id/schedule`) |
| RF-021, RF-022, RF-023, RF-024 | `GET /player/:token/playlist` y `/media/*` |
| RF-025, RF-026 | catálogo público y `qr_url` |
| RF-027, RF-028, RF-029 | `POST /public/stores/:storeSlug/orders` (el carrito vive en el cliente; los límites se validan al crear el pedido) |
| RF-030 | alta de pedido; tabla `orders` |
| RF-031, RF-032 | `GET /orders`, `PATCH /orders/:id/status` |
| RF-033 | `PATCH /stores/:id` |
| RF-034 | 11.1 |

HU-31 (personalización del catálogo público) no tiene RF asignado: se documenta en la sección 6.1 y su tema publicado viaja en el catálogo (sección 11). HU-33 (medios de pago y estado del pago) tampoco tiene RF: se documenta en las secciones 9 y 11 y en `docs/pendientes/metodos-de-pago.md`. El catálogo avanzado F4 (menús por tenant asociados a locales y agotado por local) tampoco tiene RF: se documenta en 1.9, 6.2 y 11. El catálogo avanzado F5 (variantes y modificadores con grupos de opciones) tampoco tiene RF: se documenta en 6.3, en `Product.option_groups` y en el catálogo y el alta de pedido de la sección 11.

## 14. Fuera de R1

Solo nombres; se definirán en R2:

- Catálogo desde foto con IA (RF-015 a RF-017): `POST /catalog/photo-imports`, `GET /catalog/photo-imports/:id`, `POST /catalog/photo-imports/:id/confirm`.
- Varios locales (RF-003 ampliado): `POST /stores`, `PATCH /stores/:id` (alta y baja).
- ~~Empleados (RF-008)~~: **hecho en R2** (sección 4.1: `/employees`).
- Regeneración de token: `POST /screens/:id/regenerate-token`.
- ~~Tenant suspendido (RF-035)~~: **hecho en R2** (sección 3.1: `POST /tenants/:id/suspend`, `POST /tenants/:id/reactivate`, 503 `TENANT_SUSPENDED`, panel del root en la app).
- ~~Métricas de ventas~~: **hecho en R2** (sección 9.5: `GET /metrics/orders`, `PUT /employees/:id/metrics`, permiso `metrics:read`).
- Métricas de pantallas: `GET /metrics/screens`.
- ~~Panel root: detalle del comercio, modo soporte, usuarios y auditoría~~: **hecho en R2** (secciones 3.2 a 3.5: `GET /tenants/:id/summary`, `POST /tenants/:id/support`, `GET /users`, `POST /users/:id/reset-password`, `GET /metrics/platform`, `GET /audit` y la tabla `root_audit_log`).
- ~~Personalización del catálogo público (HU-31, sin RF)~~: **hecho** en backend, base de datos y app (sección 6.1). En el backoffice: pestaña "Apariencia" con permiso `catalog_theme:update`, editor de variantes, recortador de proporción fija con `expo-image-manipulator` y vista previa con los productos reales. En el autopedido: catálogo temático, carrito, confirmación y pedido leen el tema; el fondo con imagen se muestra solo en la pantalla del catálogo (las demás usan el color de fondo de la paleta).
- Control de abuso (límite de solicitudes) e idempotencia del alta de pedido.
- Despliegue de producción (proxy, un solo dominio con fallback SPA, copias de seguridad).

## 15. Diferencias entre este contrato y el código actual

Para que las tres pistas las resuelvan de forma explícita:

| # | Hallazgo | Acción |
| --- | --- | --- |
| 1 | `LoginUseCase` distingue "El email … no se encuentra registrado" de "Las credenciales no son correctas"; RF-005 pide una respuesta uniforme. | Backend unifica ambos casos en 401 `Las credenciales no son correctas`. **Hecho (#21).** |
| 2 | No existe contexto de tenant: ni middleware, ni columna `slug`, ni el JWT lleva tenant. | Backend agrega `TenantMiddleware` (`X-Tenant-Slug`, sección 1.2), un guard de pertenencia a `users_tenants` y exige `tenant_id` en los repositorios. **Avance (#69):** `TenantMiddleware` hecho. **Avance (#21):** guard de pertenencia hecho (`NOT_A_MEMBER`). **Hecho (#73):** todos los repositorios con alcance de tenant (locales, categorías, productos, contenido, pantallas y órdenes) filtran por `tenant_id` en cada consulta, incluidos los `JOIN`. |
| 3 | ~~`TenantOrmEntity` mapea `name` como `varchar(320) unique`, mientras `database/scripts/001_schema.sql` define `VARCHAR(150)` sin UNIQUE.~~ | **Resuelto (#69):** `name` es `varchar(150)` sin UNIQUE y el ORM entity agrega `slug` y `last_order_number`. |
| 4 | ~~`PermissionsGuard` obtiene los permisos desde `users_roles` (global), mientras `users_tenants` también guarda `role_id` por tenant.~~ | **Resuelto (permisos por comercio):** `PermissionsGuard` y `GET /me` leen el rol de `users_tenants` (fila activa) del tenant de la solicitud y los `users_permissions` con ese `tenant_id`; `users_roles` solo sirve para detectar a `root`, que conserva todos los permisos. Sin tenant, quien no es `root` no tiene permisos (sección 12). El comentario de la columna `users_permissions.tenant_id` en el script 007 todavía describe la lectura global anterior, y el comentario de `root_audit_log` en el script 008 todavía dice que solo audita acciones de `root` (hoy también registra `member.role_change` de los dueños, sección 3.5); ambos están desactualizados y no se modifican los scripts. |
| 5 | `main.ts` habilita CORS solo para `http://localhost:8081` (llegó desde `main`, PR #68) y no sirve archivos estáticos. | Backend habilita CORS para `http://localhost:8081`, `https://mostrador.io` y `CORS_ORIGINS` con los encabezados `Authorization`, `Content-Type`, `X-Tenant-Slug`, `If-None-Match` y expone `ETag`; sirve `/media` desde `UPLOADS_DIR`. **Hecho (#69, #73):** CORS y encabezados; `/media` se sirve desde `UPLOADS_DIR` con `Cache-Control: public, max-age=31536000, immutable` (sección 11). **Ruteo por ruta:** se quitaron los orígenes comodín `*.localhost` y `*.mostrador.io`. |
| 6 | `TenantsModule` no tenía controlador. | **Hecho (#76):** ahora tiene `TenantsController` (`GET/POST /tenants`, `PATCH /tenants/:id`, solo `root`, sección 3.1). |
| 7 | `POST /auth/register` es público y no vincula al usuario a ningún tenant. | Sin cambio fuera del contexto admin; se documenta para que nadie asuma que un usuario registrado ya puede usar el backoffice. **Hecho (#76):** en el contexto admin el primer registro es `root`. |
| 8 | ~~El versionado SQL (`db:apply`, `database/scripts/001_schema.sql`) estaba solo en `feature/BU-018-db-versioning`.~~ | **Resuelto:** BU-018 integrada en `develop` (squash). El esquema vive en `001_schema.sql`. |
| 9 | `backend/src/products` (PR #68, EduKit) expone `GET /products` y `GET /products/:id` públicos con datos en memoria (`products.data.ts`), sin tenant ni base. | **Se reemplaza en R1** por los endpoints de productos de este contrato (§9 y §11): con tenant, persistidos y con permisos. El módulo en memoria ya está eliminado (**Hecho (#73)**: `products.data.ts` no existe y `ProductsModule` usa la base). Actualizado en BU-053: la app m?vil incorpora el carrito y env?a pedidos a `POST /public/stores/:storeSlug/orders`, con `X-Tenant-Slug`, productos y cantidades, y nombre y nota opcionales. La validaci?n definitiva de disponibilidad y el c?lculo del total corresponden al backend.|
| 10 | `database/modelo_relacional.sql` (PR #67, EduKit) define `librerias`, `bibliotecas`, `productos`, `ordenes`, `subpedidos`, `pagos`, `donaciones` y otras tablas del producto anterior. Está fuera de `database/scripts/`, así que el versionado no lo aplica. | **Queda reemplazado** por `001_schema.sql` (ver `docs/modelo-datos.md`, sección 11). No se aplica ni se migra: **Hecho (#73):** el archivo ya no está en el repositorio. |
| 11 | El backoffice decide qué pestañas y botones mostrar con los permisos que recibió de `GET /me`, que se leen al iniciar la sesión. | **Limitación conocida:** tras habilitar o revocar `metrics:read` en Equipo, el cambio se refleja en el cliente de esa persona recién cuando vuelve a iniciar sesión (o recarga `/me`); el backend lo aplica **de inmediato**, así que hasta entonces una pestaña visible puede responder 403 y una habilitación nueva no muestra la pestaña. El dueño que hace el cambio no necesita re-login. Recargar los permisos en segundo plano queda para R2. |
| 12 | La auditoría de las acciones `root` tiene dos mecanismos con garantías distintas. Los casos de uso de plataforma (alta, edición, suspensión, reactivación, reset de contraseña y modo soporte) escriben `root_audit_log` en la **misma transacción** que la mutación: si la auditoría falla no se aplica nada. Las escrituras del `root` **dentro** de un comercio las registra `AuditInterceptor` después de que el controlador respondió bien; si el insert falla, la respuesta es 500 y el cambio queda aplicado (con el error en el log). | **Limitación conocida**, documentada en la sección 3.5. Cerrar la ventana exigiría envolver cada mutación de tenant en la transacción de la auditoría. |
| 13 | `GET /users` expone el email de todas las personas de la plataforma y `POST /users/:id/reset-password` permite fijarles una contraseña temporal. | **Decisión de producto:** solo `root` (permisos `users:read` y `users:update`, script 008) y el panel los usa para soporte. No hay listado de usuarios por comercio, reset por email ni cambio forzado de contraseña (fuera de alcance). |
| 14 | La base de desarrollo no se migra con `db:apply`: los scripts se aplican a mano y la semilla `database/seeds/dev_local1.sql` inserta `categories.store_id`, `products.store_id` y `products.sort_order`, columnas que `017_menus.sql` elimina. `001_schema.sql` y `schema_versions` siguen describiendo el catálogo por local y no siembran `menus:*` ni `products:availability` hasta que se aplique `017`. | **Decisión de F4:** `017` se aplica a mano **antes de desplegar el backend nuevo** (el backend ya no lee `products.store_id` ni `is_available`), con backup previo y `psql -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/017_menus.sql`; después se verifican los conteos de menús, items y agotados y la ausencia de `store_id` en `products`/`categories`. La semilla no se corrige: solo podría correrse antes de aplicar `017`, porque después falla al insertar `categories.store_id`, `products.store_id` y `products.sort_order`; sigue fuera de uso, como F3-N1. |
| 15 | `PUT /menus/:id/items` cambia de forma sin compatibilidad con `{ product_ids }`; un cliente viejo recibe 400. | **Decisión de F4.1:** E1 (script `018` + backend) y E2 (backoffice mobile) se despliegan **juntas** y el `018` se aplica a mano **antes de desplegar el backend nuevo**. No hay período de convivencia entre la forma vieja y la nueva; el editor del backoffice se actualiza en la misma entrega. |
| 16 | `order_items` pasa a tener líneas hijas y el body de pedido admite el mismo producto repetido con opciones distintas. | **Decisión de F5:** el cambio es aditivo (`options` ausente = `[]`; las líneas sin opciones viajan con `line_type: "product"` y `parent_line_number`, `group_name` y `option_id` en `null`), así que un cliente viejo sigue pidiendo productos sin grupos; un producto con un grupo obligatorio exige un cliente que envíe la selección. E1–E3 se despliegan juntas (F5-D-11) y el script `019` se aplica a mano antes del backend nuevo. |
