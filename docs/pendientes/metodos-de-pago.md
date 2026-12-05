# Pendiente: métodos de pago (efectivo y Mercado Pago)

Estado: en curso: entregas 1 (2026-11-30), 2 v2 (2026-12-05) y 3 (2026-12-05) implementadas. Entrega 4 (QR) pendiente. Decisiones aprobadas; sin RF, estimación ni release asignado.

## Objetivo

Que cada orden registre cómo paga el cliente (efectivo o Mercado Pago) y si el pago está confirmado.

## Situación actual

- "Pagos en línea" está **fuera del alcance** del MVP (`docs/funcional.md`, sección 3; `docs/planificacion.md`, "Alcance y exclusiones"). Esta tarea reemplaza esa exclusión cuando se planifique.
- La orden (`orders`, `docs/modelo-datos.md` 6.5) suma en la entrega 1 el medio y el estado del pago, separados de `status` (`generada`, `en_preparacion`, `lista`, `entregada`, `cancelada`). Antes de esa entrega solo tenía estado, total y datos del cliente.
- El cobro ocurre en el local, fuera del sistema; la entrega 1 registra el cobro en efectivo, quién lo confirmó y el reembolso manual.

## Alcance propuesto

- El cliente elige el método de pago al confirmar el pedido en el autopedido.
- La orden guarda el método y el estado del pago, separado del estado de preparación (`status`).
- Dos formas de cobrar con Mercado Pago:
  - **Checkout online**, para pedidos del catálogo público: el cliente paga desde su celular antes de volver al sitio.
  - **QR del local (cobro presencial)**, para pedidos cargados desde el backoffice (`docs/pendientes/ordenes-desde-backoffice.md`): el empleado genera el pedido de cobro y el cliente escanea el QR fijo de Mercado Pago del local; la app de Mercado Pago ya muestra el monto, el cliente no lo ingresa.

## Verificado en la documentación de Mercado Pago

- QR presencial: Mercado Pago modela sucursales (`stores`) y cajas (`pos`); cada caja tiene un QR. Con la API de órdenes (`POST /v1/orders`, `type: qr`, modo `static`) la orden de cobro se asigna al QR fijo de la caja y el cliente ve el monto al escanear. La orden de cobro vence (15 minutos por defecto, configurable) y se puede cancelar antes del pago. También existe un modo `dynamic` (un QR por cobro) y uno `hybrid` (ambos).
- Credenciales propias: el *Access Token* de la aplicación del comercio autentica las APIs de Mercado Pago (Orders, QR, `stores`/`pos`). Se valida con `GET https://api.mercadopago.com/users/me`, que devuelve `id` numérico, `nickname` y `site_id`. El prefijo `APP_USR` no distingue entorno de prueba de producción (las integraciones Checkout API/Pro con Orders usan el mismo prefijo) y las cuentas de prueba también tienen un User ID numérico, sin un patrón público que las detecte. Al regenerar las credenciales en el panel, las viejas siguen activas 12 horas.
- Reembolsos: la API (`POST /v1/orders/{id}/refund`) resuelve el reembolso en el momento (la orden pasa a `refunded`) o responde error; lo que demora es la acreditación al cliente (resumen de tarjeta según el banco emisor, o su cuenta de Mercado Pago). Puede fallar si el comercio no tiene saldo disponible o si venció el plazo (180 días en general; la referencia del QR presencial indica 90).
- Fuentes: `mercadopago.com.ar/developers/es/docs/your-integrations/credentials`, `.../your-integrations/notifications/webhooks`, `.../qr-code/payment-processing`, `.../qr-code/create-store-and-pos`, `.../checkout-pro-orders/refunds-cancellations`, `.../reference/in-person-payments/point/orders/refund-order/post`.

## Decisiones

| Decisión | Estado | Detalle |
| --- | --- | --- |
| Momento de registro de la orden con Mercado Pago | APROBADA | La orden se registra antes del pago, en `generada` y con pago pendiente; se confirma cuando Mercado Pago notifica el pago aprobado. Mismo modelo para todos los métodos. Una orden abandonada queda con pago pendiente y el empleado puede cancelarla. Se descartó registrarla solo al aprobarse porque requiere guardar el carrito aparte y dos caminos de alta. |
| Cobro con QR del local para órdenes del backoffice | APROBADA | Pedido por el usuario. Detalle en las decisiones "QR por local", "Modo del QR" y "QR de locales nuevos". |
| Conexión de la cuenta de Mercado Pago | APROBADA (v2) | Credenciales propias del comercio: el dueño crea su app en el panel de Mercado Pago, pega el *Access Token* de producción en el backoffice y el backend lo valida contra `users/me` y lo guarda cifrado. El comercio activa y desactiva el medio sin depender de nadie más. Reemplaza la decisión previa de OAuth (`authorization_code` con PKCE) aprobada el 2026-12-04, que exigía al comerciante usar el panel de desarrolladores y no permitía que el comercio se conectara solo. |
| Activación de medios de pago | APROBADA | El admin del comercio tiene una vista para activar o desactivar cada medio de pago. Debe quedar al menos uno activo. Mercado Pago solo se activa cargando credenciales válidas (`PUT /payment-methods/mercadopago/credentials`); el medio queda activo si la validación contra Mercado Pago termina bien. |
| Alcance de la configuración | APROBADA | Por comercio: un estado por medio de pago y una sola cuenta de Mercado Pago conectada para todos sus locales. Para el QR, cada local se registra como sucursal dentro de esa cuenta. Se descartó la configuración por local porque multiplica la carga de credenciales y la regla de al menos un medio activo. |
| Pérdida de conexión con Mercado Pago | APROBADA | Si Mercado Pago rechaza el token al usarlo (401), o se revoca, Mercado Pago queda "desconectado": sigue activo en la configuración pero no se ofrece al cliente, y el backoffice muestra al admin un aviso para recargar credenciales. Al recargarlas vuelve a ofrecerse sin otro paso. Si era el único medio activo, el pedido se registra igual con pago pendiente y se cobra en el local. Se descartaron bloquear los pedidos (pérdida de ventas) y desactivarlo automáticamente (puede dejar al comercio sin medios activos). |
| QR por local | APROBADA | Una caja de Mercado Pago (un QR) por local. Al activar Mercado Pago se crean automáticamente una sucursal y una caja por cada local activo; el QR se descarga desde el backoffice para imprimirlo. Un solo cobro pendiente por local a la vez: el backoffice no permite generar otro hasta que se pague, venza o se cancele. Se descartó gestionar varias cajas por local por el alcance extra. A verificar en el entorno de pruebas: qué responde Mercado Pago si se asigna una segunda orden a una caja con una pendiente. |
| Modo del QR | APROBADA | Estático (`config.qr.mode = static`): la orden de cobro se asigna al QR impreso de la caja del local. Se descartaron híbrido (QR extra en pantalla como respaldo, no requerido) y dinámico (no usa el QR del local). |
| QR de locales nuevos | APROBADA | Con Mercado Pago conectado, al dar de alta un local se crean su sucursal y su caja automáticamente. Si Mercado Pago falla, el alta del local no falla: el local queda "sin QR" y el admin ve la acción "Generar QR" para reintentar. Se descartó la generación manual en cada local porque es fácil de olvidar. |
| Elección del medio de pago por el cliente | APROBADA | Al pagar, el cliente elige entre los medios activos. Si hay uno solo activo, no se muestra la pantalla de selección y se usa ese. |
| Cancelación de órdenes pagadas y reembolsos | APROBADA | Reembolso manual con registro interno. Una orden pagada siempre se puede cancelar; su pago pasa a "a reembolsar" y el diálogo informa el monto a devolver. El empleado devuelve el dinero (efectivo en mano; Mercado Pago desde su cuenta) y lo marca "Reembolsado" en el backoffice, que registra quién, cuándo y el monto. Métricas: total reembolsado y órdenes pendientes de reembolso. Se descartó el reembolso automático por ahora porque puede fallar por saldo insuficiente o plazo vencido y trabar al empleado; puede agregarse después sobre este mismo modelo. |
| Cobro de órdenes cargadas desde el backoffice | APROBADA | Primero se crea la orden y luego, en la misma pantalla, junto a "Pedido #123", se ofrecen los medios activos: "Cobrado en efectivo" (confirma el pago a nombre del empleado), "Cobrar con QR" (asigna el cobro al QR impreso del local; la pantalla muestra solo un estado de espera con el monto y cambia a "Pagado" cuando Mercado Pago confirma; se puede cancelar y se libera si vence) y "Cobrar después" (pago pendiente, se cobra desde el listado). No se muestra ningún QR en pantalla. Se descartó elegir el método antes de confirmar porque un cobro fallido dejaría la orden con un método no usado. |

## Decisiones de implementación (D1-D15)

Aprobadas el 2026-11-29/30 junto con el contrato de la entrega 1. La entrega 2 v2 implementó D2, D4, D8, D9, D11 y D12 con las precisiones P1-P9 y PP1-PP9 de las secciones siguientes. Rigen la implementación por entregas.

| ID | Decisión | Estado | Detalle |
| --- | --- | --- | --- |
| D1 | Orders API de Mercado Pago para checkout online y QR | APROBADA | Se usa la Orders API (`POST /v1/orders`) para el checkout online y el cobro por QR; no la Preferences API. |
| D2 | Sin SDK de Mercado Pago | APROBADA | Las llamadas se hacen con `fetch` y el cifrado con `node:crypto`; no se agrega la dependencia del SDK. Implementada en la entrega 2. |
| D3 | `POST /webhooks/mercadopago` sin `X-Tenant-Slug` | APROBADA (enmendada) | La ruta queda exenta en el middleware; el tenant se resuelve por `data.id` (query) contra `mercadopago_charges.mp_order_id` (E3-2), con `user_id`/`mp_user_id` como validación cruzada y `external_reference == order_id` en la re-consulta. La firma es obligatoria para las notificaciones online, validada con el secreto del comercio (`webhook_secret_enc`, uno por aplicación). Las notificaciones de QR no se pueden firmar: hay que re-consultar la orden contra Mercado Pago antes de confirmar el pago. |
| D4 | Carga de credenciales en el backoffice | APROBADA (enmendada) | El admin pega el *Access Token* de producción de su app de Mercado Pago en el formulario de Medios de pago (web y nativo); el backend lo valida contra `users/me`. Sin redirección ni página de vuelta. Implementada en la entrega 2 v2. |
| D5 | Mercado Pago caído al confirmar un pedido online | APROBADA | La orden queda con pago pendiente y se cobra en el local; no se pierde la venta. |
| D6 | Vencimiento del checkout y cancelación | APROBADA | El checkout vence a los 30 minutos; cancelar la orden cancela el cobro de Mercado Pago; un pago aprobado sobre una orden cancelada pasa a "a reembolsar". |
| D7 | WhatsApp y estado público del pago | APROBADA | El WhatsApp se ofrece al volver del checkout con el estado del pago; hay un endpoint público de estado de pago por `order_id`. |
| D8 | Vigencia del token y desconexión | APROBADA (enmendada) | El *Access Token* propio no se renueva ni vence por tiempo: se invalida al regenerarlo o revocarlo. Una respuesta 401 de Mercado Pago al usarlo lo marca `disconnected` (sin tareas programadas); 429, 5xx y errores de red no. Implementada en la entrega 2 v2. |
| D9 | Clave de cifrado de tokens | APROBADA | `MP_TOKENS_KEY` en variable de entorno y cifrado AES-256-GCM. Implementada en la entrega 2. |
| D10 | Órdenes anteriores a la funcionalidad | APROBADA | Quedan con `payment_status` `NULL`, fuera de las métricas de pago y sin acciones de pago; se confirmó que son de desarrollo. |
| D11 | Desactivar Mercado Pago | APROBADA | Borra la conexión y las credenciales; reactivar exige volver a cargarlas. Implementada en la entrega 2 v2. |
| D12 | Permisos de pagos | APROBADA | `payments:manage` (root, owner); efectivo, QR y reembolso con `orders:update`. Implementada en la entrega 2 v2 para la carga de credenciales. |
| D13 | Medios activos como columnas del comercio | APROBADA | `tenants.cash_enabled` (default `true`) y `tenants.mercadopago_enabled` (default `false`), con al menos uno activo. |
| D14 | `payment_method` opcional en el alta pública | APROBADA | Si falta y hay un solo medio ofrecido, se usa ese; si hay varios, 400. |
| D15 | "Cobrar después" en el backoffice | APROBADA | Deja `payment_method` en `NULL` hasta que se cobra. |

## Decisiones de implementación de la entrega 2 (P1-P9)

Aprobadas el 2026-12-04 junto con el diseño de la conexión de Mercado Pago. Son el contrato de la entrega 2 y la base para la entrega 3.

| ID | Decisión | Estado | Detalle |
| --- | --- | --- | --- |
| P1 | Alta pública sin medios ofrecidos | APROBADA | Si `offered` es vacío, la orden se registra con `payment_method` `NULL` y pago `pendiente`; no es un error. Se cobra en el local. Un `payment_method` enviado se ignora. |
| P2 | Selector mínimo en el autopedido | APROBADA | Con más de un medio se muestra el selector; con uno solo se usa ese. Elegir Mercado Pago deja la orden pendiente, sin checkout ni redirección (entrega 3). |
| P3 | Formulario de credenciales en web y nativo | APROBADA (enmendada, PP4) | Sin redirección, el formulario de Medios de pago funciona en el backoffice web y en la app nativa. Reemplaza la restricción anterior de conectarse solo desde la web. |
| P4 | PATCH de medios de pago | APROBADA | `cash` sigue obligatorio; `mercadopago:true` responde 400 `MERCADOPAGO_REQUIRES_CREDENTIALS`; `mercadopago:false` borra conexión y credenciales y exige al menos un medio activo. |
| P5 | Cuenta ya vinculada | APROBADA | Un `mp_user_id` que pertenece a otro comercio responde 409 `MP_ACCOUNT_ALREADY_LINKED`, detectado por la unique y por un pre-chequeo. |
| P6 | Configuración ausente | APROBADA | Sin `MP_TOKENS_KEY` válida, el backend arranca igual y `PUT credentials` responde 503 `MERCADOPAGO_NOT_CONFIGURED`. La variable se lee de forma perezosa. |
| P7 | Sin renovación del token | APROBADA (enmendada) | El token propio no se renueva: no hay `refresh_token`, ni ventana de vencimiento, ni `SELECT ... FOR UPDATE`. Se descifra al usarlo. |
| P8 | Cuándo se desconecta | APROBADA (enmendada) | Solo un 401 de Mercado Pago al usar el token marca `disconnected`; 429, 5xx y errores de red no. No hay `invalid_grant` porque no hay refresh. |
| P9 | Sin página de vuelta | REEMPLAZADA | Se elimina la página de vuelta y el flujo `code`/`state`; la conexión se resuelve con el formulario de credenciales de Medios de pago. |

## Decisiones de implementación de la entrega 2 v2 (PP1-PP9)

Aprobadas el 2026-12-05 junto con el diseño de credenciales propias. Reemplazan el flujo de autorización anterior y rigen la implementación actual de la entrega 2.

| ID | Decisión | Estado | Detalle |
| --- | --- | --- | --- |
| PP1 | `webhook_secret` opcional al cargar credenciales | APROBADA (enmendada por E3-1) | Columna `webhook_secret_enc` nullable y campo opcional en el formulario; desde la entrega 3 el secreto es obligatorio para **ofrecer** Mercado Pago: un comercio conectado sin secreto no lo ofrece hasta cargarlo. Un re-`PUT` sin secreto conserva el guardado (PP9). |
| PP2 | No detectar tokens de prueba | APROBADA | El prefijo `APP_USR` no distingue entorno; la UI avisa "Usá las credenciales de producción de tu app de Mercado Pago." |
| PP3 | Sin `public_key` | APROBADA | No se usa sin SDK frontend (Orders API server-side). |
| PP4 | Formulario en web y nativo | APROBADA | Ya no hay redirección; el formulario funciona en ambos. Enmienda P3. |
| PP5 | `PUT /payment-methods/mercadopago/credentials` idempotente | APROBADA | Recargar reemplaza credenciales y mantiene `connected`. |
| PP6 | Sin botón "Revalidar" | APROBADA | Diferido; la revalidación ocurre al recargar credenciales. |
| PP7 | Guardar y mostrar `nickname`/`site_id` | APROBADA | `users/me` aporta ambos; el backoffice muestra "Cuenta conectada: X". No son sensibles. |
| PP8 | Sin "últimos 4" del token | APROBADA | El `nickname` alcanza para distinguir la cuenta; evita una columna extra. |
| PP9 | Re-`PUT` sin `webhook_secret` conserva el existente | APROBADA | `COALESCE(EXCLUDED.webhook_secret_enc, actual)`; con secreto lo reemplaza. |

## Decisiones de implementación de la entrega 3 (E3-1 a E3-9)

Aprobadas el 2026-12-05 junto con el diseño del checkout online. Rigen la implementación actual de la entrega 3.

| ID | Decisión | Estado | Detalle |
| --- | --- | --- | --- |
| E3-1 | Webhook por panel del comercio; secreto obligatorio para ofrecer | APROBADA | Cada comercio configura el evento "Order (Mercado Pago)" en su app con la URL derivada de `PUBLIC_API_URL` (`.../webhooks/mercadopago`). `offeredPaymentMethods` exige `active && connected && webhook_secret_loaded`; Medios de pago muestra la URL (con copiar) y un aviso si falta el secreto. `GET /payment-methods` suma `webhook_secret_loaded` y `webhook_url` (no sensibles). |
| E3-2 | Tenant del webhook por `data.id` | APROBADA | Se busca el cobro por `lower(mp_order_id) = lower(data.id)`; de ahí sale el tenant. La re-consulta valida `external_reference == order_id` y `user_id == mp_user_id` normalizado con `String()`. Nunca se confirma solo con el payload. |
| E3-3 | Re-consulta pública con cooldown | APROBADA | `GET /public/orders/:orderId/payment` re-consulta Mercado Pago solo si el medio es `mercadopago`, el cobro está `pendiente` y pasaron 5 s desde `last_checked_at`; sin rate limiting nuevo. |
| E3-4 | Solo web | APROBADA | El checkout se abre en la web, misma pestaña. Nativo queda fuera: el autopedido público no propaga tenant en nativo. |
| E3-5 | `auto_return: all` y tres URLs a `done` | APROBADA | `success_url`, `failure_url` y `pending_url` apuntan a `webOrigin(tenant)/{store}/done`; los parámetros de la URL de MP no confirman nada. |
| E3-6 | `pendiente -> a_reembolsar` condicionado a orden cancelada | APROBADA | Función pura `mercadopagoPaymentTransition(orderStatus, approved)` + `UPDATE` condicional (`confirmMercadoPago` / `markLateToRefund`). `TRANSITIONS` no cambia. |
| E3-7 | Webhook sincrónico | APROBADA | Re-consulta + `UPDATE` condicional en < 22 s; 200 si no es nuestra; 401 firma inválida; 500 si falla la re-consulta o falta secreto/conexión para que MP reintente. 401 de MP ⇒ `disconnected`. `PT30M` + `expires_at`; polling 3 s/1 min en `done`; `checkout_url` guardada. |
| E3-8 | Cooldown público de 5 s | APROBADA | Constante `RE_CONSULT_COOLDOWN_MS = 5000`, medida por `last_checked_at` (C3). |
| E3-9 | `GET /orders/:id` expone solo el resumen del cobro | APROBADA | Campo `mercadopago_charge` en el detalle (`charge_id`, `mp_order_id`, `checkout_url`, `status`, `expires_at`, `created_at`); el timeline de `mercadopago_charge_events` queda diferido. |

## Correcciones del orquestador a la entrega 3 (C1 a C4)

Prevalecen sobre el diseño original del 2026-12-05.

| ID | Corrección | Detalle |
| --- | --- | --- |
| C1 | Auditoría completa y sin huérfanos | El cobro se inserta **antes** de llamar a MP con `mp_order_id`, `checkout_url` y `expires_at` en `NULL` y `status = 'pendiente'`; con 201 se completa; si falla queda `status = 'fallido'`. Siempre se escribe un evento `create` (respuesta filtrada o `mp_status` NULL y `{ error: <kind> }` sin secretos). La orden sigue quedando `generada`/`pendiente` y `checkout_url: null` si MP falla (D5). |
| C2 | Sin tolerancia de `ts` en la firma | Los reintentos de Mercado Pago llegan horas después; la repetición es inofensiva (re-consulta + `UPDATE` condicional). Se elimina la tolerancia de 5 minutos. |
| C3 | Cooldown con `last_checked_at` | Columna nueva en `mercadopago_charges`, actualizada en cada intento de re-consulta aunque el estado no cambie; `updated_at` queda para cambios de estado. |
| C4 | Un único ítem en la orden MP | `{ title: "Pedido #<order_number>", unit_price: total, quantity: 1 }` para que `total_amount` coincida siempre con la suma de ítems. |

## Regla de pago confirmado

| Método | Cuándo queda confirmado | Quién lo confirma |
| --- | --- | --- |
| Efectivo | Cuando el empleado cobra en caja | El empleado, marcándolo en el backoffice |
| Mercado Pago | En el momento del cobro | Mercado Pago, al notificar el pago aprobado al backend |

- Un pago confirmado no se vuelve a confirmar (la notificación de Mercado Pago puede llegar repetida: el proceso debe ser idempotente).
- Se registra cuándo se confirmó y, en efectivo, qué usuario lo confirmó.

## Impacto

- Modelo de datos (script SQL nuevo y `docs/modelo-datos.md`): medios de pago activos por comercio; conexión de Mercado Pago por comercio (Access Token y secreto del webhook cifrados, `mp_nickname`/`mp_site_id`, estado conectado/desconectado); sucursal y caja de Mercado Pago por local; datos de pago de la orden (método, estado pendiente/confirmado/a reembolsar/reembolsado, quién y cuándo confirmó o reembolsó, referencias de Mercado Pago).
- Backend: alta de orden con método de pago; carga y validación de credenciales propias de Mercado Pago (`users/me`); `MercadoPagoTokenProvider` que descifra y aplica el estado; alta de sucursales y cajas; checkout online y orden de cobro QR; notificaciones de Mercado Pago con validación de firma e idempotentes; endpoints del backoffice para configurar medios, confirmar cobro en efectivo, cancelar con reembolso pendiente y marcar reembolsado, con sus permisos.
- Autopedido: selección del método (omitida si hay uno solo) y, con Mercado Pago, redirección al checkout y regreso.
- Backoffice: vista de medios de pago con aviso de desconexión; descarga del QR por local y acción "Generar QR"; estado del pago en el listado y detalle de órdenes; acciones "Cobrado", "Cobrar con QR" y "Reembolsado".
- Mensaje de WhatsApp: incluir el método de pago.
- Métricas: desglose por método de pago, total reembolsado y órdenes pendientes de reembolso.
- Configuración: cada comercio carga su propio *Access Token* desde el backoffice (cifrado con `MP_TOKENS_KEY` en el servidor); sin credenciales de plataforma por entorno.
- Sin SDK de Mercado Pago (decisión D2): las llamadas se hacen con `fetch` y el cifrado con `node:crypto`.

## Pendiente de verificar en el entorno de pruebas

- Qué responde Mercado Pago si se asigna una segunda orden de cobro a una caja con una pendiente.

