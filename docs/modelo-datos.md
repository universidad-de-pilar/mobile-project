# Mostrador: modelo de datos (R1)

Contrato de base de datos para el MVP del 02/11/2026 (R1). Complementa a `docs/api.md` (nombres de campos idénticos a las columnas) y a `docs/funcional.md`. Los identificadores RF-xxx son los de `docs/requerimientos.xlsx`.

Convenciones: PostgreSQL; claves primarias `UUID` con `gen_random_uuid()` (igual que las tablas existentes); dinero `NUMERIC(12,2)`; fechas `TIMESTAMPTZ`; nombres en inglés `snake_case`. Los textos visibles al usuario viajan en español.

## 1. Cambios por ámbito de entrega

| Ámbito | Contenido |
| --- | --- |
| Existente (no se renombra nada) | `users`, `roles`, `users_roles`, `tenants`, `stores`, `users_tenants`, `users_stores`, `permissions`, `roles_permissions` |
| Cambia en R1 | `tenants` (columnas `slug`, `last_order_number`), `stores` (columnas `slug`, `whatsapp_number`, `created_at`) |
| Nuevas en R1 | `categories`, `products`, `media_items`, `playlists`, `playlist_items`, `screens`, `screen_playlists`, `orders`, `order_items` |
| Nuevas en R2 | `users_permissions` (sección 6.7), `root_audit_log` (sección 6.8) y `catalog_themes` (sección 6.9) |
| Cambia en la entrega 1 de pagos (HU-33) | `tenants` (`cash_enabled`, `mercadopago_enabled`), `orders` (`payment_method`, `payment_status`, `payment_confirmed_at`, `payment_confirmed_by`, `refunded_at`, `refunded_by`) |
| Nuevas en la entrega 2 de pagos (HU-33) | `mercadopago_connections` (sección 6.10) |
| Nuevas en la entrega 3 de pagos (HU-33) | `mercadopago_charges` y `mercadopago_charge_events` (sección 6.11) |
| Nuevas en el catálogo avanzado F1 (sin RF) | `tags` (sección 6.12) y `product_tags` (sección 6.13) |
| Cambia en el catálogo avanzado F1 (sin RF) | `products` (se elimina `gluten_free`; sus datos pasan a la etiqueta `sin_tacc` en `product_tags`) |
| Cambia en el catálogo avanzado F2 (sin RF) | `stores` (columna `timezone`, sección 5.2) |
| Nuevas en el catálogo avanzado F2 (sin RF) | `product_availability_slots` (sección 6.14) y `category_availability_slots` (sección 6.15) |
| Nuevas en el catálogo avanzado F3 (sin RF) | `product_prices` (sección 6.16) y `product_price_slots` (sección 6.17); el precio base sigue en `products.price` |
| Cambia en el catálogo avanzado F4 (sin RF) | `categories` y `products` dejan de colgar del local: se quitan `categories.store_id`, `products.store_id`, `products.is_available` y `products.sort_order`; el nombre de categoría pasa a ser único por tenant (secciones 6.1 y 6.2) |
| Nuevas en el catálogo avanzado F4 (sin RF) | `menus` (6.18), `menu_stores` (6.19), `menu_items` (6.20) y `product_store_sold_out` (6.21) |
| Nueva en el catálogo avanzado F4.1 (sin RF) | `menu_categories` (6.22): orden y nombre propio de categoría por menú; `018` además comenta `uq_categories_tenant_name` |
| Cambia en el catálogo avanzado F5 (sin RF) | `order_items` pasa a jerárquico: columnas `line_type`, `parent_line_number`, `group_id`, `group_name` y `option_id`, FK self-referencial, `unit_price >= 0` y `quantity >= 1` (sección 6.6) |
| Nuevas en el catálogo avanzado F5 (sin RF) | `option_groups` (6.23), `options` (6.24) y `product_option_groups` (6.25) |
| Cambia en el catálogo avanzado F6 (sin RF) | `products` gana `product_type` (sección 6.2); `order_items` **no cambia**: solo se actualiza el comentario de `line_type`, porque `combo_child` pasa a estar en uso (sección 6.6) |
| Nuevas en el catálogo avanzado F6 (sin RF) | `combo_slots` (6.26) y `combo_slot_items` (6.27) |
| Cambia en licencias manuales (sin RF) | `tenants` (`license_type`, `license_expires_at`, sección 5.1; script 022) |
| Cambia en entrega 2 (E2, HU-45) | `stores` (`dine_in_enabled`, `pickup_enabled`, `delivery_enabled`, `shipping_amount`, sección 5.2) y `orders` (`delivery_mode`, `table_number`, `delivery_address`, `delivery_floor`, `delivery_phone`, `shipping_amount`, sección 6.5); script 023 |
| Nueva en entrega 2 (E2, HU-45) | `store_hours` (sección 6.28; script 023) |
| Fuera de R1 | ver sección 9 |

## 2. Diagrama entidad-relación

Todas las tablas de negocio llevan además `tenant_id` (FK a `tenants`); no se dibuja cada línea para no saturar el diagrama.

```mermaid
erDiagram
    tenants ||--o{ stores : "tiene"
    tenants ||--o{ users_tenants : "miembros"
    users ||--o{ users_tenants : "pertenece"
    roles ||--o{ users_tenants : "rol"
    users ||--o{ users_roles : "tiene"
    roles ||--o{ users_roles : "asignado"
    roles ||--o{ roles_permissions : "concede"
    permissions ||--o{ roles_permissions : "incluido"
    users ||--o{ users_stores : "asignado"
    stores ||--o{ users_stores : "empleados"
    tenants ||--o{ categories : "catalogo"
    tenants ||--o{ products : "catalogo"
    tenants ||--o{ menus : "menus"
    menus ||--o{ menu_stores : "asignado a"
    stores ||--o{ menu_stores : "recibe"
    menus ||--o{ menu_items : "contiene"
    products ||--o{ menu_items : "incluido en"
    products ||--o{ product_store_sold_out : "agotado en"
    stores ||--o{ product_store_sold_out : "agotado aqui"
    stores ||--o{ store_hours : "horarios de atencion"
    menus ||--o{ menu_categories : "ordena y renombra"
    categories ||--o{ menu_categories : "personalizada"
    tenants ||--o{ menu_categories : "aisla"
    menu_categories }o--o{ menu_items : "misma categoria (invariante, sin FK)"
    tenants ||--o{ option_groups : "grupos"
    option_groups ||--o{ options : "contiene"
    products ||--o{ product_option_groups : "asignado a"
    option_groups ||--o{ product_option_groups : "reutilizado en"
    tenants ||--o{ product_option_groups : "aisla"
    products ||--o{ combo_slots : "combo (CASCADE)"
    tenants ||--o{ combo_slots : "aisla"
    combo_slots ||--o{ combo_slot_items : "contiene"
    products ||--o{ combo_slot_items : "hijo (RESTRICT)"
    tenants ||--o{ combo_slot_items : "aisla"
    order_items ||--o{ order_items : "hija de (parent_line_number)"
    option_groups ||--o{ order_items : "trazable (SET NULL)"
    options ||--o{ order_items : "trazable (SET NULL)"
    tenants ||--o{ media_items : "biblioteca"
    tenants ||--o{ playlists : "playlists"
    playlists ||--o{ playlist_items : "items"
    media_items ||--o{ playlist_items : "usado en"
    stores ||--o{ screens : "pantallas"
    stores ||--o{ orders : "recibe"
    categories ||--o{ products : "agrupa"
    screens ||--o{ orders : "origen"
    screens ||--o{ screen_playlists : "agenda"
    playlists ||--o{ screen_playlists : "asignada"
    users ||--o{ orders : "cambio de estado"
    users ||--o{ orders : "creada desde el backoffice"
    orders ||--|{ order_items : "lineas"
    products ||--o{ order_items : "referencia"
    users ||--o{ root_audit_log : "acciones root"
    tenants ||--o{ root_audit_log : "afectado"
    tenants ||--o| catalog_themes : "apariencia del catalogo"
    tenants ||--o| mercadopago_connections : "cuenta de Mercado Pago"
    users ||--o{ mercadopago_connections : "conecto"
    orders ||--o{ mercadopago_charges : "intentos de cobro"
    tenants ||--o{ mercadopago_charges : "cobros"
    stores ||--o{ mercadopago_charges : "cobros"
    mercadopago_charges ||--o{ mercadopago_charge_events : "eventos"
    products ||--o{ product_tags : "etiquetado"
    tags ||--o{ product_tags : "aplicada"
    tenants ||--o{ product_tags : "aisla"
    products ||--o{ product_availability_slots : "franjas"
    tenants ||--o{ product_availability_slots : "aisla"
    categories ||--o{ category_availability_slots : "franjas"
    tenants ||--o{ category_availability_slots : "aisla"
    products ||--o{ product_prices : "precios condicionados"
    tenants ||--o{ product_prices : "aisla"
    product_prices ||--o{ product_price_slots : "franjas"
    tenants ||--o{ product_price_slots : "aisla"

    tenants {
        uuid tenant_id PK
        varchar name
        boolean is_active
        varchar slug "NUEVO unico"
        int last_order_number "NUEVO"
        varchar license_type "NUEVO NULL: demo o monthly"
        timestamptz license_expires_at "NUEVO NULL"
    }
    stores {
        uuid store_id PK
        uuid tenant_id FK
        varchar name
        varchar address
        varchar phone
        boolean is_active
        varchar slug "NUEVO"
        varchar whatsapp_number "NUEVO opcional"
        varchar timezone "NUEVO, IANA, default Buenos Aires"
        timestamptz created_at "NUEVO"
    }
    categories {
        uuid category_id PK
        uuid tenant_id FK
        varchar name
        int sort_order
    }
    products {
        uuid product_id PK
        uuid tenant_id FK
        uuid category_id FK
        varchar name
        varchar description
        numeric price
        varchar image_path
        varchar sku
        varchar product_type "simple o combo (F6)"
    }
    tags {
        varchar code PK
        varchar label_es
        varchar icon "NULL solo en sin_tacc"
        varchar color "accent, success o danger"
        int sort_order
        boolean is_active
    }
    product_tags {
        uuid product_id PK
        varchar tag_code PK
        uuid tenant_id FK
        timestamptz created_at
    }
    product_availability_slots {
        uuid slot_id PK
        uuid product_id FK
        uuid tenant_id FK
        smallint days "bitmask lunes=1 ... domingo=64"
        time start_time "hora local del local"
        time end_time "fin exclusivo, admite 24:00"
    }
    category_availability_slots {
        uuid slot_id PK
        uuid category_id FK
        uuid tenant_id FK
        smallint days "bitmask lunes=1 ... domingo=64"
        time start_time "hora local del local"
        time end_time "fin exclusivo, admite 24:00"
    }
    product_prices {
        uuid price_id PK
        uuid product_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        numeric amount "> 0"
        date valid_from "NULL = abierto"
        date valid_to "NULL = abierto"
    }
    product_price_slots {
        uuid price_slot_id PK
        uuid price_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        smallint days "bitmask lunes=1 ... domingo=64"
        time start_time "hora local del local"
        time end_time "fin exclusivo, admite 24:00"
    }
    menus {
        uuid menu_id PK
        uuid tenant_id FK
        varchar name "no unico"
    }
    menu_stores {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid store_id PK "UNIQUE: un local, un menu"
        uuid tenant_id FK
    }
    menu_items {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid product_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
        int sort_order
    }
    product_store_sold_out {
        uuid product_id PK "ON DELETE CASCADE"
        uuid store_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
    }
    menu_categories {
        uuid menu_id PK "ON DELETE CASCADE"
        uuid category_id PK "ON DELETE CASCADE"
        uuid tenant_id FK
        int sort_order "orden por menu"
        varchar display_name "NULL = nombre del tenant"
    }
    option_groups {
        uuid group_id PK
        uuid tenant_id FK
        varchar name
        varchar kind "variant o modifier"
        varchar selection_type "single o multiple"
        smallint min_select "obligatorio si es mayor que 0"
        smallint max_select
    }
    options {
        uuid option_id PK
        uuid group_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        varchar name
        numeric price_delta "mayor o igual a 0"
        boolean is_default
        smallint max_quantity "1..10"
        boolean is_active
        int sort_order
    }
    product_option_groups {
        uuid product_id PK "ON DELETE CASCADE"
        uuid group_id PK "ON DELETE RESTRICT"
        uuid tenant_id FK
        int sort_order
    }
    combo_slots {
        uuid slot_id PK
        uuid combo_id FK "ON DELETE CASCADE"
        uuid tenant_id FK
        varchar name "no unico"
        varchar kind "fixed o choice"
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
        numeric price_delta "mayor o igual a 0"
        boolean is_default "opcion preseleccionada"
        int sort_order
    }
    media_items {
        uuid media_id PK
        uuid tenant_id FK
        varchar type "image o video"
        varchar file_path
        smallint duration_seconds "solo video"
    }
    playlists {
        uuid playlist_id PK
        uuid tenant_id FK
        varchar name
    }
    playlist_items {
        uuid playlist_item_id PK
        uuid playlist_id FK
        uuid media_id FK
        int position
        smallint duration_seconds "solo imagen"
    }
    screen_playlists {
        uuid screen_playlist_id PK
        uuid screen_id FK
        uuid playlist_id FK
        smallint days "bitmask, NULL=por defecto"
        time start_time
        time end_time
    }
    screens {
        uuid screen_id PK
        uuid tenant_id FK
        uuid store_id FK
        varchar name
        varchar token "unico"
        boolean is_active
    }
    orders {
        uuid order_id PK
        uuid tenant_id FK
        uuid store_id FK
        int order_number "unico por tenant"
        varchar status
        uuid source_screen_id FK
        varchar customer_name
        varchar note
        numeric total
        uuid status_changed_by FK
        uuid created_by FK "nula: autopedido"
    }
    order_items {
        uuid order_id PK
        smallint line_number PK
        uuid tenant_id FK
        varchar line_type "product, option o combo_child"
        smallint parent_line_number "FK self, menor que line_number"
        uuid group_id "SET NULL"
        varchar group_name "snapshot del grupo"
        uuid option_id "SET NULL"
        uuid product_id FK "SET NULL"
        varchar product_name "snapshot"
        numeric unit_price "snapshot"
        smallint quantity
        numeric line_total
    }
    root_audit_log {
        uuid audit_id PK
        uuid actor_user_id FK "quien ejecuto la accion"
        uuid tenant_id FK "NULL en acciones de plataforma"
        varchar action "estable: tenant.update, user.reset_password..."
        varchar target "legible: tenant:slug, user:email, ruta"
        jsonb metadata "sin contrasenas ni hashes"
        timestamptz created_at
    }
    mercadopago_connections {
        uuid tenant_id PK
        varchar mp_user_id "unico en la plataforma"
        text access_token_enc "AES-256-GCM"
        text webhook_secret_enc "AES-256-GCM, opcional"
        varchar mp_nickname "cuenta conectada"
        varchar mp_site_id "MLA, MLB..."
        varchar status "connected o disconnected"
        uuid connected_by FK
        timestamptz connected_at
        timestamptz updated_at
    }
    catalog_themes {
        uuid tenant_id PK "un tema por comercio"
        jsonb draft "NULL = tema por defecto"
        jsonb published "NULL = tema por defecto"
        timestamptz updated_at
    }
    mercadopago_charges {
        uuid charge_id PK "X-Idempotency-Key"
        uuid tenant_id FK
        uuid order_id FK
        uuid store_id FK
        varchar type "online o qr (entrega 4)"
        varchar mp_order_id "ORD..., NULL mientras se crea"
        text checkout_url "NULL mientras se crea"
        varchar status "pendiente, pagado, cancelado, vencido o fallido"
        timestamptz expires_at "PT30M local"
        timestamptz last_checked_at "cooldown de re-consulta"
        timestamptz created_at
        timestamptz updated_at
    }
    mercadopago_charge_events {
        uuid event_id PK
        uuid charge_id FK
        varchar event_type "create, webhook, status_poll o cancel"
        varchar mp_status
        varchar mp_status_detail
        varchar mp_payment_id
        jsonb mp_response_json "lista blanca, sin PII"
        timestamptz created_at
    }
```

## 3. Decisiones de diseño no obvias

| Decisión | Motivo | Cómo evoluciona en R2 |
| --- | --- | --- |
| El catálogo (categorías y productos) cuelga del **tenant**; el **menú** del tenant elige qué productos se ofrecen en cada local y se asigna a uno o más locales (F4-D-1, F4-D-3) | D2 mueve el catálogo al tenant para compartir productos entre locales; lo único por local es "agotado" (`product_store_sold_out`). El nombre de categoría es único por tenant. **Enmendada por F4.1:** el orden de categorías del catálogo público es por menú (`menu_categories.sort_order`); `categories.sort_order` queda como orden del tenant. | Sin cambios: los locales de un tenant comparten catálogo y cada local tiene a lo sumo un menú. |
| El orden y el nombre de categoría por menú viven en `menu_categories`, no en `categories` (F4.1-D-1, F4.1-D-2) | El mismo catálogo se presenta distinto en cada menú sin duplicar categorías. La fila existe solo mientras la categoría tenga productos en el menú; `display_name` NULL usa el nombre del tenant. La unicidad del nombre efectivo se valida en la aplicación, no con un índice, porque depende de `categories.name`. | Sin cambios previstos; si se agregan más atributos por menú (por ejemplo visibilidad), se amplía `menu_categories`. |
| La biblioteca de medios y las playlists cuelgan del **tenant**, igual que el catálogo desde F4; la pantalla sigue siendo de un local | Un medio, una playlist y un producto se reutilizan entre locales y pantallas. | Sin cambios. |
| La duración de una **imagen** es del item de playlist (`playlist_items.duration_seconds`), no del medio; la del **video** es la real (`media_items.duration_seconds`) | El mismo medio puede aparecer varias veces con tiempos distintos. El player usa la duración efectiva (`COALESCE(item, medio)`). | Sin cambios. |
| No hay columna `version` de la playlist: se calcula en cada consulta (hash del contenido) | Una columna almacenada se desincroniza al borrar o cambiar filas; la playlist tiene pocas filas. | Si hubiera cientos de ítems, se cachea el hash. |
| Número público del pedido por tenant con `tenants.last_order_number` incrementado dentro de la transacción de alta | El `UPDATE ... RETURNING` toma un bloqueo de fila: dos pedidos simultáneos del mismo tenant nunca obtienen el mismo número, sin secuencias por tenant. | Sin cambios. |
| `order_items` guarda `product_name` y `unit_price` (snapshot) y `product_id` con `ON DELETE SET NULL` | El pedido debe seguir siendo correcto aunque el producto se edite o se borre después. | Sin cambios. |
| Quién y cuándo cambió el estado se guarda como última modificación en `orders` (`status_changed_by`, `status_changed_at`) | RF-032 exige quién y cuándo; no exige historial completo. | Si se pide auditoría completa, tabla `order_status_history`. |
| Las pantallas no se borran, solo se desactivan (`is_active`) | `orders.source_screen_id` debe seguir apuntando al origen del pedido. | La regeneración del token (R2) cambia `token` sin tocar `screen_id`. |
| Los estados se guardan como códigos `snake_case` sin acento (`en_preparacion`) | Evita acentos en claves y en CHECK; la etiqueta en español la pone el cliente. | Sin cambios. |
| `tags` es una referencia global sin `tenant_id` (como `permissions`) y su clave es el `code` | La lista es cerrada y la siembra la plataforma; el código es el contrato público del catálogo y evita un join para resolver etiqueta, icono y color. | Si se abre el CRUD por tenant, `tags` gana `tenant_id` y `product_tags` mantiene su forma. |
| Las franjas de disponibilidad cuelgan de `product_id`/`category_id` + `tenant_id`, nunca de `store_id` | D2: el catálogo pasa al tenant en F4; las tablas nuevas de F2 no debían migrarse después. `tenant_id` se repite en la franja para aislar sin join al dueño (RNF-012), igual que en `product_tags`. | Sin cambios: F4 ya movió `products`/`categories` al tenant; estas tablas no se migraron. |
| Los precios condicionados cuelgan de `product_id` + `tenant_id`, nunca de `store_id`, y el base sigue en `products.price` | F3-D-1: el base es único y obligatorio por estructura; la tabla nueva guarda solo los condicionados, sin backfill. D2: no se tocó cuando el catálogo pasó al tenant en F4. El `tenant_id` se repite para aislar sin join al dueño (RNF-012). | Sin cambios: F4 ya movió `products`/`categories` al tenant; `product_prices` no se migró. |
| Los menús y sus items cuelgan del `tenant_id`; `menu_stores` enlaza un menú con locales y `product_store_sold_out` guarda el único estado por local | F4-D-3: un local tiene a lo sumo un menú, un menú puede servir a varios locales y las categorías del catálogo público se derivan de los productos incluidos. F4-D-1: ausencia de fila en `product_store_sold_out` = disponible. `tenant_id` se repite en cada tabla para aislar sin joins (RNF-012). | Sin cambios previstos; si aparecen más estados por local, se amplía `product_store_sold_out`. |
| Los grupos de opciones y sus opciones cuelgan del **tenant**; la asignación por producto vive en `product_option_groups`, con orden por producto y sin overrides de reglas (F5-D-1) | Un grupo (por ejemplo, "Extras") se reutiliza en varios productos; las reglas mín/máx y la obligatoriedad (`min_select >= 1`) viven en el grupo y no se duplican por producto. Una variante es un grupo `kind = 'variant'`, no una entidad propia (F5-D-2). | Sin cambios previstos; F6 agregó tablas propias de combo (6.26 y 6.27), no tocó estas. |
| Un combo es un producto (`product_type`) y su composición vive en `combo_slots`/`combo_slot_items` (F6-D-1, F6-D-2) | El combo conserva precio, categoría, SKU, etiquetas, franjas, precios condicionados y menús, así que no duplica el catálogo. Los hijos son productos existentes con `ON DELETE RESTRICT`; su precio base no se cobra dentro del combo. `is_default` en el item reemplaza a un mecanismo aparte de upgrade (F6-D-3). | Sin cambios previstos; venta parcial, reemplazo de hijos y anidamiento mayor a 2 quedaron fuera de F6. |
| `order_items` guarda líneas padre (`product`) e hijas (`option` y `combo_child`) con snapshot de grupo y opción (F5-D-5, D8) | El total sigue siendo la suma de una sola tabla y F6 no necesitó otra migración de `order_items`. `parent_line_number` con FK compuesta y `CHECK parent < line` garantiza que el padre se numera antes que sus hijas e impide ciclos. `group_id`/`option_id` son solo trazabilidad (`ON DELETE SET NULL`): el pedido histórico se lee por los snapshots de nombre y precio. | Sin cambios previstos: combos e hijos usan las mismas columnas. |

## 4. Regla de aislamiento multi-tenant (RNF-012)

1. Toda tabla de negocio nueva lleva `tenant_id UUID NOT NULL REFERENCES tenants(tenant_id)`, también `order_items` (aunque se deduzca de `orders`), para poder filtrar sin joins.
2. El `tenant_id` de cada consulta sale **únicamente** del tenant resuelto por el backend desde el encabezado `X-Tenant-Slug` (en las rutas públicas lo arma el sitio web con el primer segmento de la ruta; en el backoffice es el comercio activo elegido en la sesión; ver `docs/api.md`, sección 1). Nunca del body, de la query ni del JWT (el JWT solo trae `sub` y `email`).
3. Toda lectura, actualización o borrado por identificador se escribe con ambos predicados: `WHERE <pk> = :id AND tenant_id = :tenantId`. Un identificador de otro tenant se comporta como inexistente (404).
4. Toda lista filtra por `tenant_id` y, cuando corresponde, por `store_id`. El `store_id` recibido del cliente se valida antes: `SELECT 1 FROM stores WHERE store_id = :id AND tenant_id = :tenantId`.
5. Toda inserción toma `tenant_id` del contexto y verifica que las referencias (`store_id`, `category_id`, `product_id`, `source_screen_id`) pertenezcan al mismo tenant.
6. Los repositorios reciben `tenantId` como primer parámetro obligatorio: no existe método que consulte tablas de negocio sin él.
7. Las rutas públicas (catálogo, alta de pedido, reproductor) aplican la misma regla con el tenant resuelto por `X-Tenant-Slug`.
8. La batería de pruebas de RNF-012 recorre cada endpoint con un identificador de otro tenant y espera 404 (o 403 si el usuario no es miembro del tenant resuelto).

**Excepción explícita:** `tags` (sección 6.12) es una tabla de referencia global de la plataforma, sin `tenant_id`, igual que `permissions`: todos los comercios leen la misma lista cerrada. El vínculo `product_tags` (sección 6.13) sí lleva `tenant_id` y toda lectura o escritura de etiquetas por producto filtra por él.

## 5. Tablas existentes que cambian

### 5.1 `tenants` (cambia)

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | UUID | no | `gen_random_uuid()` | PK | |
| `name` | VARCHAR(150) | no | | | Ya existe. |
| `is_active` | BOOLEAN | no | `TRUE` | | Ya existe. `FALSE` = tenant suspendido (RF-035): sus rutas, incluido el login, responden 503 `TENANT_SUSPENDED` hasta reactivarlo. |
| `slug` | VARCHAR(30) | no | | UNIQUE `uq_tenants_slug`; CHECK `ck_tenants_slug_format`: `slug ~ '^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$'`; CHECK `ck_tenants_slug_reserved` (ver script 006): `slug NOT IN ('www','api','app','admin','screen','assets','inspector','manifest','public','expo-dev-plugins')` | Es el **primer segmento de las rutas públicas** del tenant (`mostrador.io/local1`, en local `localhost:8081/local1`); el cliente lo envía en `X-Tenant-Slug` (en el backoffice, que vive en `/admin` sin slug, se envía el comercio activo de la sesión). El patrón exige 3 a 30 caracteres en minúscula, solo letras, números y guion (RF-001) y además no empieza ni termina en guion. Además de las rutas propias de la web (`screen`, `assets`, `inspector`, `manifest`, `public`) se reservan `expo-dev-plugins` y los nombres de la plataforma (`www`, `api`, `app`, `admin`). |
| `last_order_number` | INTEGER | no | `0` | CHECK `>= 0` | Contador del número público de pedido por tenant; se incrementa con `UPDATE ... RETURNING` dentro de la transacción del pedido. |
| `cash_enabled` | BOOLEAN | no | `TRUE` | CHECK `ck_tenants_payment_method` (junto con `mercadopago_enabled`): al menos uno activo | Indica si el efectivo se ofrece en el autopedido (HU-33). El default cubre a los comercios existentes y nuevos. Se agrega con `database/scripts/011_payments_base.sql`. |
| `mercadopago_enabled` | BOOLEAN | no | `FALSE` | mismo CHECK | Indica si Mercado Pago se ofrece. Se activa al cargar las credenciales de la cuenta (entrega 2); sin conexión el default sigue siendo `FALSE`. |
| `license_type` | VARCHAR(10) | sí | `NULL` | CHECK `ck_tenants_license_type`: `license_type IN ('demo', 'monthly')`; CHECK `ck_tenants_license_pair` (junto con `license_expires_at`): ambas nulas o ambas no nulas | Tipo de licencia manual asignada por `root` desde el panel (`demo` o `monthly`); `NULL` en ambas columnas significa "sin licencia". Los comercios existentes quedan sin licencia (sin backfill) y la licencia no bloquea el acceso. Se agrega con `database/scripts/022_tenant_licenses.sql`. |
| `license_expires_at` | TIMESTAMPTZ | sí | `NULL` | mismo CHECK `ck_tenants_license_pair` | Vencimiento de la licencia en UTC; se muestra en el panel pero no se evalúa en SQL ni bloquea el acceso. Se agrega con `database/scripts/022_tenant_licenses.sql`. |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_tenants_slug` | UNIQUE (`slug`) | Resuelve el tenant desde el primer segmento de las rutas públicas (`X-Tenant-Slug`) en cada solicitud y garantiza slug único (RF-001, RF-002). |

La licencia no lleva índice: la tabla de tenants es chica y el vencimiento se calcula en la aplicación para mostrar el estado, no se filtra en SQL.

### 5.2 `stores` (cambia)

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `store_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id`, `name`, `address`, `phone`, `is_active` | | | | | Ya existen sin cambios. `phone` es el teléfono de contacto del local y **no** es el número de WhatsApp. `is_active = FALSE` impide recibir pedidos (RF-003). |
| `slug` | VARCHAR(30) | no | | CHECK `ck_stores_slug_format` (mismo patrón que el del tenant); CHECK `ck_stores_slug_reserved` (ver script 006): `slug NOT IN ('screen','media','api','admin')`; UNIQUE (`tenant_id`, `slug`) | Es el segundo segmento de la URL del autopedido (`mostrador.io/local1/palermo`, RF-004). Se reservan los segmentos que usa la propia web dentro de la ruta del tenant. |
| `whatsapp_number` | VARCHAR(16) | sí | `NULL` | CHECK `ck_stores_whatsapp_e164`: `whatsapp_number IS NULL OR whatsapp_number ~ '^\+[1-9][0-9]{7,14}$'` | Número que recibe los pedidos por `wa.me`, formato E.164 (RF-033). `NULL` significa "sin WhatsApp": el pedido se registra igual y solo se omite el paso de `wa.me`. |
| `timezone` | VARCHAR(64) | no | `'America/Argentina/Buenos_Aires'` | Validación IANA en la aplicación (`Intl`) | Zona horaria IANA del local (script `015`), con la que se evalúa la disponibilidad del catálogo y del pedido (y en F3 el precio por horario). Se guarda el string tal cual y la valida la aplicación; `NOT NULL` con default completa las filas existentes sin migración de datos. |
| `dine_in_enabled` | BOOLEAN | no | `TRUE` | CHECK `ck_stores_delivery_mode` (junto con `pickup_enabled` y `delivery_enabled`): al menos uno activo | El local ofrece pedidos en el local (HU-45). El default `TRUE` cubre los locales existentes y nuevos, que arrancan solo con este modo. Se agrega con `database/scripts/023_order_fulfillment.sql`. |
| `pickup_enabled` | BOOLEAN | no | `FALSE` | mismo CHECK | El local ofrece retiro. Default `FALSE` para existentes y nuevos. |
| `delivery_enabled` | BOOLEAN | no | `FALSE` | mismo CHECK | El local ofrece envío; el envío se coordina fuera del sistema (sin zonas, distancias ni repartidores). Default `FALSE`. |
| `shipping_amount` | NUMERIC(12,2) | sí | `NULL` | CHECK `ck_stores_shipping_amount`: `shipping_amount IS NULL OR shipping_amount >= 0` | Costo fijo de envío del local: mayor a 0 se suma al `total`, 0 es gratis y `NULL` significa "se coordina con el local" y no suma. Solo aplica a pedidos con modo `envio`; el pedido guarda un snapshot. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Orden estable de la lista de locales. |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_stores_tenant_slug` | UNIQUE (`tenant_id`, `slug`) | Resuelve el local por su slug dentro del tenant (`/palermo`), garantiza slug único por tenant y sirve el listado de locales de un tenant (RF-003, RF-004). |

## 6. Tablas nuevas

Todas las columnas `created_at` y `updated_at` son `TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP`; `updated_at` lo actualiza la aplicación en cada modificación.

### 6.1 `categories`

La categoría es del **tenant** desde F4: no cuelga de un local. El script `017` quita `store_id` y reemplaza el índice de nombre por tenant.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `category_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento. |
| `name` | VARCHAR(80) | no | | CHECK `length(btrim(name)) >= 1` | Nombre visible del tenant; único por tenant sin distinguir mayúsculas (ver índice). En un menú puede reemplazarse por `menu_categories.display_name` (6.22). |
| `sort_order` | INTEGER | no | `0` | | Orden de la categoría en los listados **del tenant** (sin `store_id`, candidatos del editor de menús y selector de categoría del producto); empate por `name`. El catálogo por local usa `menu_categories.sort_order` (6.22). |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_categories_tenant_name` | UNIQUE (`tenant_id`, `lower(name)`) | Impone "nombre único por tenant" (F4-D-2) y sirve el listado de categorías del comercio. Reemplaza a `uq_categories_store_name`, que el script `017` elimina. |

### 6.2 `products`

El producto es del **tenant** desde F4: no cuelga de un local ni tiene `is_available` ni `sort_order`. El script `017` quita esas columnas y migra los productos a un menú por local (sección 6.18 a 6.21).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `product_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento. |
| `category_id` | UUID | no | | FK `categories` `ON DELETE RESTRICT` | `RESTRICT` implementa "no se elimina una categoría con productos" (RF-010); la API lo traduce a 409. La categoría debe ser del mismo tenant (lo valida la aplicación). |
| `name` | VARCHAR(80) | no | | CHECK `length(btrim(name)) >= 1` | Máximo 80 caracteres (RF-011). |
| `description` | VARCHAR(500) | sí | `NULL` | | Texto opcional del catálogo. |
| `price` | NUMERIC(12,2) | no | | CHECK `price > 0` | Precio **base** del producto: es la referencia al crear un pedido cuando ningún precio condicionado aplica (RF-011, RF-030). Los condicionados viven en `product_prices` (sección 6.16); esta columna no se migra ni se duplica. |
| `image_path` | VARCHAR(255) | sí | `NULL` | | Ruta relativa dentro de `UPLOADS_DIR` (`<tenant_id>/products/<uuid>.<ext>`); `NULL` usa la imagen por defecto (RF-012, RF-026). Se guarda ruta y no URL para poder cambiar el origen de archivos sin migrar datos. |
| `sku` | VARCHAR(64) | no | | UNIQUE `ux_products_tenant_sku` (`tenant_id`, `lower(sku)`) WHERE `sku IS NOT NULL` (script `003`); `NOT NULL` desde el script `004` | Código interno del producto, único por comercio (no por local) sin distinguir mayúsculas. Obligatorio en la base desde el script `004`; la API lo exige al crear y al editar. |
| `product_type` | VARCHAR(10) | no | `'simple'` | CHECK `ck_products_product_type`: `IN ('simple','combo')` | Discrimina el producto común del combo (catálogo avanzado F6, sección 6.26). El tipo **fijo o configurable** de un combo no se guarda: se deriva de sus slots (con al menos un `choice` es configurable). El default deja `simple` todas las filas existentes, sin backfill. Se agrega con el script `020`. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_products_category` | (`category_id`) | Hace barata la comprobación `RESTRICT` al borrar una categoría y el filtro por categoría. |
| `ux_products_tenant_sku` | UNIQUE (`tenant_id`, `lower(sku)`) WHERE `sku IS NOT NULL` (script `003`) | Garantiza un SKU único por comercio sin distinguir mayúsculas aun ante altas concurrentes; ignora los productos sin SKU. |

La relación con las etiquetas va por `product_tags` (sección 6.13): `products` no guarda códigos de etiqueta, de modo que una etiqueta se comparte y se consulta sin duplicar datos. La columna `gluten_free` que agregó el script `003` ya no existe: el script `014` la migró a la etiqueta `sin_tacc` y la eliminó.

`products.price` sigue siendo el **precio base** (F3-D-1). Los precios condicionados por fechas y horario no se guardan acá ni se migran: viven en `product_prices` (sección 6.16) con sus franjas en `product_price_slots` (6.17). "Sin condicionados = solo el base" se modela con ausencia de filas.

**F4:** "publicado en un local" = el producto está en el menú asignado a ese local (`menu_items`, sección 6.20) y no tiene fila de agotado en él (`product_store_sold_out`, 6.21). El orden por local vive en `menu_items.sort_order`; el índice caliente `ix_products_store_available` ya no existe (lo elimina `017`).

**F6:** un combo es un producto con `product_type = 'combo'` y su composición en `combo_slots`/`combo_slot_items` (secciones 6.26 y 6.27). Cambiar `product_type` a `simple` borra la estructura en la misma transacción; borrar el combo también la borra por `ON DELETE CASCADE`. Cambiar a `combo` un producto que es hijo de otros combos responde 409 `PRODUCT_IN_COMBO_USE`. El precio base del producto sigue siendo el precio del combo; el de un hijo no se cobra dentro del combo.

### 6.3 `media_items`, `playlists` y `playlist_items`

La biblioteca de medios y las playlists son **del tenant** (no cuelgan de un local): un medio se sube una vez y se reutiliza en muchas playlists; una playlist se asigna a pantallas de cualquier local del tenant (6.4).

**`media_items`**: imagen o video de la biblioteca.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `media_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento; la biblioteca es del tenant. |
| `type` | VARCHAR(10) | no | | CHECK `type IN ('image','video')` | Decide cómo lo reproduce el player. |
| `file_path` | VARCHAR(255) | no | | | Ruta relativa dentro de `UPLOADS_DIR` (`<tenant_id>/content/<uuid>.<ext>`). El nombre es un UUID: la URL no se adivina y nunca cambia, por lo que el player puede cachearla (RF-024). |
| `original_name` | VARCHAR(255) | no | | | Nombre que subió el usuario; solo se muestra en el backoffice. |
| `mime_type` | VARCHAR(50) | no | | CHECK `mime_type IN ('image/jpeg','image/png','image/webp','video/mp4')` | Tipo validado por contenido real del archivo (no por el encabezado del cliente). |
| `size_bytes` | BIGINT | no | | CHECK `size_bytes > 0` AND ((`type`='image' AND `size_bytes` <= 5242880) OR (`type`='video' AND `size_bytes` <= 52428800)) | Respaldo en base de los límites de 5 MB y 50 MB (RF-018, RNF-005). |
| `duration_seconds` | SMALLINT | sí | | CHECK (`type`='image' AND `duration_seconds` IS NULL) OR (`type`='video' AND `duration_seconds` BETWEEN 1 AND 60) | Video: duración real medida al subir, redondeada hacia arriba, máximo 60 s (RF-018). Imagen: `NULL`; su duración se define en cada item de playlist. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_media_items_tenant_created` | (`tenant_id`, `created_at` DESC) | Listado de la biblioteca del tenant, más recientes primero. |

**`playlists`**: lista ordenada y reutilizable de medios.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `playlist_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento. |
| `name` | VARCHAR(80) | no | | CHECK `length(btrim(name)) >= 1` | Nombre visible en el backoffice; no es único. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_playlists_tenant_name` | (`tenant_id`, `lower(name)`) | Listado de playlists del tenant ordenado por nombre sin distinguir mayúsculas. |

**`playlist_items`**: medios de una playlist, en orden.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `playlist_item_id` | UUID | no | `gen_random_uuid()` | PK | |
| `playlist_id` | UUID | no | | FK `playlists` `ON DELETE CASCADE` | Al borrar la playlist se borran sus items. |
| `media_id` | UUID | no | | FK `media_items` `ON DELETE RESTRICT` | Implementa que no se borra un medio que está en uso (409 `MEDIA_IN_USE`). El mismo medio puede aparecer varias veces. |
| `position` | INTEGER | no | | CHECK `position >= 1` | Posición en la playlist (1, 2, 3...); la API reemplaza la lista completa y la deja consecutiva. |
| `duration_seconds` | SMALLINT | sí | | CHECK `duration_seconds BETWEEN 3 AND 60` | Imagen: segundos en pantalla (RF-019), distinto en cada item. Video: `NULL`, se usa la duración real del medio. Que sea obligatoria en imágenes y nula en videos lo valida la aplicación (depende de otra tabla). |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_playlist_items_position` | UNIQUE (`playlist_id`, `position`) | Impide posiciones repetidas y sirve la lectura de los items en orden, camino caliente del player (RF-023). |
| `ix_playlist_items_media` | (`media_id`) | Hace barata la comprobación `RESTRICT` al borrar un medio y la búsqueda de playlists que lo usan. |

### 6.4 `screens` y `screen_playlists`

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `screen_id` | UUID | no | `gen_random_uuid()` | PK | Identifica el origen del pedido; viaja en el QR (`?src=`). No es secreto. |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento. |
| `store_id` | UUID | no | | FK `stores` | Una pantalla pertenece a un local (RF-020). |
| `name` | VARCHAR(80) | no | | | Nombre para distinguirla en el backoffice ("Entrada"). |
| `token` | VARCHAR(64) | no | | UNIQUE `uq_screens_token` | Credencial de la pantalla: 32 bytes aleatorios en base64url (43 caracteres), generados con `crypto.randomBytes`. Va en la URL `/{tenant}/screen/:token`. Se guarda en claro porque el backoffice debe poder mostrar de nuevo la URL. |
| `is_active` | BOOLEAN | no | `TRUE` | | Desactivar revoca el acceso sin borrar la pantalla (se conserva el origen de los pedidos). |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_screens_token` | UNIQUE (`token`) | Garantiza tokens únicos y sirve la búsqueda por token que hace cada consulta del player (camino caliente, RF-021, RF-023). |


**`screen_pairings`**: vinculación de un televisor con una pantalla mediante un código corto. Es temporal: la fila se borra cuando el televisor recibe el token, y se limpian las vencidas al generar un código nuevo.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `code` | VARCHAR(6) | no | | PK | Código que el televisor muestra y el dueño tipea (sin 0/O/1/I). Al ser la clave primaria es único en toda la plataforma, no solo por tenant. |
| `claim_secret` | VARCHAR(64) | no | | UNIQUE `uq_screen_pairings_claim_secret` | Secreto aleatorio (base64url) que solo conoce el televisor. El código es visible en pantalla, así que solo este secreto permite recibir el token. |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento: el código solo se vincula y consulta dentro del tenant que lo generó. |
| `screen_id` | UUID | sí | | FK `screens` `ON DELETE CASCADE` | `NULL` mientras está pendiente; al vincularse apunta a la pantalla cuyo token recibirá el televisor. |
| `expires_at` | TIMESTAMPTZ | no | | | Vence a los 10 minutos: limita el tiempo en que un código visible puede ser adivinado o reutilizado. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_screen_pairings_claim_secret` | UNIQUE (`claim_secret`) | Garantiza secretos únicos y sirve la consulta del televisor por `claim_secret` cada pocos segundos. |
| `ix_screen_pairings_tenant_expires` | (`tenant_id`, `expires_at`) | Hace barata la limpieza de códigos vencidos de un tenant al generar uno nuevo. |

Se crea con `database/scripts/005_screen_pairings.sql`.

**`screen_playlists`**: asignación de una playlist a una pantalla, por defecto o en una franja semanal. Una pantalla tiene como máximo una por defecto y cualquier cantidad de franjas.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `screen_playlist_id` | UUID | no | `gen_random_uuid()` | PK | |
| `screen_id` | UUID | no | | FK `screens` `ON DELETE CASCADE` | Pantalla a la que se asigna. |
| `playlist_id` | UUID | no | | FK `playlists` `ON DELETE CASCADE` | Al borrar la playlist se quitan sus asignaciones. Que sea del mismo tenant que la pantalla lo valida la aplicación. |
| `days` | SMALLINT | sí | | CHECK `ck_screen_playlists_schedule` | Días de la franja como máscara de bits (lunes=1, martes=2, ... domingo=64); `NULL` significa playlist por defecto. |
| `start_time` | TIME | sí | | CHECK `ck_screen_playlists_schedule` | Inicio de la franja en hora local de la pantalla (el player usa su propio reloj); `NULL` en la por defecto. |
| `end_time` | TIME | sí | | CHECK `ck_screen_playlists_schedule` | Fin exclusivo de la franja; siempre mayor que `start_time`, así que no cruza la medianoche. `NULL` en la por defecto. |

`ck_screen_playlists_schedule`: o los tres campos de agenda son `NULL` (por defecto), o `days BETWEEN 1 AND 127` y `end_time > start_time` con ambas horas presentes. Que las franjas de una pantalla **no se solapen** lo valida la aplicación (una restricción de exclusión sobre máscara de días e intervalo de tiempo exigiría `btree_gist`; el contrato rechaza el solape con 422 `SLOT_OVERLAP`).

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_screen_playlists_default` | UNIQUE (`screen_id`) WHERE `days IS NULL` | Garantiza como máximo una playlist por defecto por pantalla (índice parcial). |
| `ix_screen_playlists_screen` | (`screen_id`) | Camino caliente: cada pantalla lee su por defecto y sus franjas cada 30 s (RF-023), y el backoffice las edita. |
| `ix_screen_playlists_playlist` | (`playlist_id`) | Sección "Pantallas" del editor de playlist y comprobación barata de la FK al borrar una playlist. |

### 6.5 `orders`

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `order_id` | UUID | no | `gen_random_uuid()` | PK | |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento. |
| `store_id` | UUID | no | | FK `stores` | Local que recibe el pedido. |
| `order_number` | INTEGER | no | | UNIQUE (`tenant_id`, `order_number`) | Número corto y legible que el cliente y el local usan en WhatsApp ("Pedido #123"). Consecutivo por tenant, asignado desde `tenants.last_order_number`. |
| `status` | VARCHAR(20) | no | `'generada'` | CHECK `status IN ('generada','en_preparacion','lista','entregada','cancelada')` | Estado del pedido (RF-030). Las transiciones válidas las controla la aplicación (ver `docs/api.md`, sección 9.4). |
| `source_screen_id` | UUID | sí | `NULL` | FK `screens` | Pantalla desde cuyo QR se originó el pedido (RF-025, RF-030). `NULL` si se entró sin QR o con un origen inválido. |
| `customer_name` | VARCHAR(50) | sí | `NULL` | | Nombre opcional del cliente (RF-028). |
| `note` | VARCHAR(200) | sí | `NULL` | | Nota opcional (RF-028). |
| `total` | NUMERIC(12,2) | no | | CHECK `total > 0` | Suma de `order_items.line_total` calculada **en el servidor** con los precios vigentes (RF-030, RNF-001). |
| `status_changed_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Cuándo cambió el estado por última vez (RF-032). Al crear, igual a `created_at`. |
| `status_changed_by` | UUID | sí | `NULL` | FK `users` | Quién cambió el estado por última vez (RF-032). `NULL` mientras el pedido siga en el estado inicial (lo crea un cliente anónimo). |
| `created_by` | UUID | sí | `NULL` | FK `users` (sin `ON DELETE`, igual que `status_changed_by`: los usuarios no se borran físicamente) | Usuario que cargó la orden desde el backoffice (HU-32, sin RF). `NULL` cuando la creó un cliente anónimo desde el catálogo público. Con valor, el origen en las métricas es `backoffice` y tiene prioridad sobre `source_screen_id`; se descartó una columna `origin` explícita porque duplicaría el dato y podría contradecirse. Se agrega con `database/scripts/010_orders_created_by.sql`. |
| `payment_method` | VARCHAR(20) | sí | `NULL` | CHECK `ck_orders_payment_method`: `IN ('cash','mercadopago')` | Medio elegido para la orden (HU-33). `NULL` en el alta del backoffice con cobro posterior y en las órdenes anteriores a la funcionalidad. Se agrega con `database/scripts/011_payments_base.sql`. |
| `payment_status` | VARCHAR(20) | sí | `NULL` | CHECK `ck_orders_payment_status`: `IN ('pendiente','confirmado','a_reembolsar','reembolsado')` | Estado del pago, separado de `status` (preparación). `NULL` identifica una orden anterior a la funcionalidad: no tiene acciones de pago y queda fuera de las métricas de pago. Toda orden nueva arranca en `pendiente`. |
| `payment_confirmed_at` | TIMESTAMPTZ | sí | `NULL` | | Cuándo se confirmó el pago. En efectivo lo setea el empleado; en Mercado Pago lo seteará la notificación (entrega 3). |
| `payment_confirmed_by` | UUID | sí | `NULL` | FK `users` | Quién confirmó el cobro en efectivo. `NULL` para Mercado Pago y para las órdenes anteriores. |
| `refunded_at` | TIMESTAMPTZ | sí | `NULL` | | Cuándo el empleado marcó el reembolso. Las métricas de reembolsos se cuentan por esta fecha. |
| `refunded_by` | UUID | sí | `NULL` | FK `users` | Quién marcó el reembolso. |
| `delivery_mode` | VARCHAR(20) | sí | `NULL` | CHECK `ck_orders_delivery_mode`: `delivery_mode IS NULL OR delivery_mode IN ('en_el_local','retiro','envio')` | Modo de entrega resuelto al crear la orden (HU-45); `NULL` en las órdenes anteriores a la entrega 2. El servidor lo valida contra los modos habilitados del local y, si el cliente lo omite, lo infiere (sección 1.10 de `docs/api.md`). Se agrega con `database/scripts/023_order_fulfillment.sql`. |
| `table_number` | VARCHAR(20) | sí | `NULL` | CHECK `ck_orders_delivery_table`: `table_number IS NULL OR delivery_mode IS NOT DISTINCT FROM 'en_el_local'` | Mesa opcional del pedido en el local. `IS NOT DISTINCT FROM` rechaza una mesa con `delivery_mode` `NULL` (el `CHECK` con `=` daría `UNKNOWN` y lo dejaría pasar por la semántica de `NULL`). |
| `delivery_address` | VARCHAR(255) | sí | `NULL` | CHECK `ck_orders_delivery_envio_required`: `delivery_mode IS DISTINCT FROM 'envio' OR (delivery_address IS NOT NULL AND delivery_phone IS NOT NULL)`; CHECK `ck_orders_delivery_data`: solo con `delivery_mode = 'envio'` | Dirección de envío, obligatoria con modo `envio`. Dato personal: solo se lee en el detalle del backoffice y en el mensaje de WhatsApp; no se expone en endpoints públicos ni en logs/auditoría. |
| `delivery_floor` | VARCHAR(100) | sí | `NULL` | CHECK `ck_orders_delivery_data`: solo con `delivery_mode = 'envio'` | Piso, departamento o referencia de envío; opcional con `envio`. |
| `delivery_phone` | VARCHAR(30) | sí | `NULL` | mismo CHECK `ck_orders_delivery_envio_required` que exige dirección y teléfono; CHECK `ck_orders_delivery_data`: solo con `delivery_mode = 'envio'` | Teléfono de contacto del cliente para el envío; obligatorio con `envio`; formato local usual (no exige E.164). Dato personal con las mismas restricciones de exposición que la dirección. |
| `shipping_amount` | NUMERIC(12,2) | sí | `NULL` | CHECK `ck_orders_shipping_amount`: `shipping_amount IS NULL OR (shipping_amount >= 0 AND shipping_amount <= total)`; CHECK `ck_orders_delivery_data`: solo con `delivery_mode = 'envio'` | Snapshot del costo de envío del local al momento del pedido: `0` gratis, mayor a 0 sumado al `total`, `NULL` a coordinar con el local. El subtotal de productos se deriva como `total - COALESCE(shipping_amount, 0)`; no hay columna de subtotal. Las métricas de venta usan ese neto; los reembolsos devuelven el `total` completo. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_orders_tenant_number` | UNIQUE (`tenant_id`, `order_number`) | Impide números repetidos dentro del tenant y permite buscar un pedido por su número. |
| `ix_orders_store_created` | (`tenant_id`, `store_id`, `created_at` DESC) | Listado del backoffice, más recientes primero, por local y rango de fechas (RF-031). |
| `ix_orders_store_status_created` | (`tenant_id`, `store_id`, `status`, `created_at` DESC) | Mismo listado filtrado por estado, que es el filtro más usado por el local (RF-031). |
| `ix_orders_store_payment_status` | (`tenant_id`, `store_id`, `payment_status`, `created_at` DESC) | Cobrar desde el listado y contar las órdenes pendientes de reembolso de un local, sin filtro de fecha (HU-33). Se agrega con el script 011. |

### 6.6 `order_items`

Clave primaria compuesta (`order_id`, `line_number`).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `order_id` | UUID | no | | PK (parte 1), FK `orders` `ON DELETE CASCADE` | Pedido al que pertenece la línea. |
| `line_number` | SMALLINT | no | | PK (parte 2), CHECK `line_number >= 1` | Posición de la línea (1, 2, 3...). Junto con `order_id` identifica la fila y fija el orden en que se muestra y se arma el mensaje. Evita una clave sustituta que nadie consulta. Es la referencia de `parent_line_number`. |
| `tenant_id` | UUID | no | | FK `tenants` | Aislamiento sin join a `orders`. |
| `line_type` | VARCHAR(15) | no | `'product'` | CHECK `ck_order_items_line_type`: `IN ('product','option','combo_child')` | Discrimina la línea (catálogo avanzado F5): `product` es el padre, `option` una opción elegida y `combo_child` el hijo de un combo (F6). El default deja como `product` todas las filas anteriores, sin backfill. Se agrega con el script `019`; `020` solo actualiza su `COMMENT ON` (el valor `combo_child` pasa a estar en uso). |
| `parent_line_number` | SMALLINT | sí | `NULL` | FK compuesta `(order_id, parent_line_number)` → `order_items(order_id, line_number)` `ON DELETE CASCADE`; CHECK `ck_order_items_parent`: `parent_line_number IS NULL OR parent_line_number < line_number` | Línea padre de una hija; `NULL` en las líneas de producto. El CHECK impide ciclos y garantiza que el padre se numera antes (numeración depth-first). |
| `group_id` | UUID | sí | `NULL` | FK `option_groups(group_id)` `ON DELETE SET NULL` | Grupo de opciones de origen, solo trazabilidad: pasa a `NULL` si se borra el grupo. El nombre que ve el local viaja en `group_name`. |
| `group_name` | VARCHAR(80) | sí | `NULL` | CHECK `ck_order_items_group_name`: `line_type <> 'option' OR group_name IS NOT NULL` | Snapshot del nombre del grupo al momento del pedido; obligatorio en las líneas `option`. |
| `option_id` | UUID | sí | `NULL` | FK `options(option_id)` `ON DELETE SET NULL` | Opción de origen, solo trazabilidad: pasa a `NULL` si se borra la opción (también al quitarla de un grupo desde el `PATCH`). El nombre se snapshotiza en `product_name`. |
| `product_id` | UUID | sí | | FK `products` `ON DELETE SET NULL` | Referencia al producto de origen en las líneas `product` y `combo_child`; pasa a `NULL` si se borra el producto. En las líneas `option` es siempre `NULL`. |
| `product_name` | VARCHAR(80) | no | | | Snapshot genérico del nombre: del producto en `product`/`combo_child` y de la opción en `option`. Conserva el nombre de columna por compatibilidad con los consumidores (F5-D-5). |
| `unit_price` | NUMERIC(12,2) | no | | CHECK `ck_order_items_unit_price` (reemplaza a `order_items_unit_price_check`): `unit_price >= 0` | Snapshot del precio que usó el servidor: el vigente F3 en el padre y en la línea `combo_child` el `price_delta` del item de la estructura (recargo del hijo), y el delta de la opción en la hija `option`; el precio enviado por el cliente se ignora (RF-030). Admite 0 para "quitar ingrediente", opción incluida o hijo incluido en el combo. |
| `quantity` | SMALLINT | no | | CHECK `ck_order_items_quantity` (reemplaza a `order_items_quantity_check`): `quantity >= 1` | Cantidad: de 1 a 50 en la línea padre (tope del DTO), en la línea `combo_child` es `quantity` del item × cantidad del combo y en la hija `option` es `cantidad_opción × cantidad de su padre inmediato` (hasta 50 × 10 = 500 y 10 × 500 = 5000, acotado por la aplicación). El tope de 50 por producto ya no vive en la base. |
| `line_total` | NUMERIC(12,2) | no | | `GENERATED ALWAYS AS (unit_price * quantity) STORED` | Subtotal que nunca puede desfasarse de precio y cantidad; sirve para los tres tipos de línea. El total del pedido es la suma de todas las líneas. |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `order_items_pkey` | PK (`order_id`, `line_number`) | Garantiza líneas únicas por pedido y sirve la lectura de las líneas de un pedido en orden (también es el índice de la FK a `orders` y de la FK self-referencial del lado referenciado). |

**Semántica de la jerarquía (F5-D-5):** el padre se numera `n`, sus hijas `n+1..n+k` y el padre siguiente `n+k+1`, así que `ORDER BY line_number` agrupa cada producto con sus opciones sin joins recursivos. `insertItems` inserta todas las líneas en un solo `INSERT ... SELECT unnest(...)` ordenado por `line_number`, de modo que el padre existe cuando se valida la FK self. `items_count` (listado y detalle) cuenta solo `line_type = 'product'`. Mercado Pago sigue enviando un único item con el total (C4) y las métricas de top productos filtran `line_type = 'product'`, así que un recargo no aparece como producto vendido ni infla el revenue del producto. Los pedidos anteriores a `019` se leen como hoy: líneas `product`, `parent_line_number`, `group_id`, `group_name` y `option_id` en `NULL`. Borrar una opción o un grupo no altera el historial: `option_id`/`group_id` pasan a `NULL` y los snapshots quedan.

**Combos (F6):** un pedido con un combo usa tres niveles: la línea `product` del combo, una línea `combo_child` por hijo (con `product_id` del hijo, `product_name` snapshot, `unit_price` = `price_delta` del item y `quantity` = cantidad del item × cantidad del combo) y, bajo cada hijo, sus líneas `option`. La numeración depth-first numera el combo, después sus hijos con las opciones de cada hijo y al final las opciones propias del combo; el CHECK `parent_line_number < line_number` se cumple en los tres niveles. La base no limita la profundidad (la valida la aplicación en 2) ni guarda `slot_id`/`slot_item_id`: la trazabilidad fina al item de la estructura se pierde si el combo se edita, pero el snapshot de nombre y precio queda completo. **No se agregó ninguna columna ni constraint**: `combo_child`, `product_id`, `unit_price >= 0`, `quantity >= 1` y la FK self-referencial ya alcanzaban (verificación en el análisis de F6, sección 2).

**Deuda conocida:** tres claves foráneas de F5 no tienen índice del lado que referencia. La FK self-referencial `fk_order_items_parent` usa `(order_id, parent_line_number)`, pero el único índice implícito es la PK `(order_id, line_number)` del lado referenciado: borrar un pedido recorre `order_items` por el `CASCADE` de `orders` y no necesita el índice, aunque un borrado puntual de una línea padre lo agravaría con muchas líneas por pedido. Peor caso: `order_items.group_id` y `order_items.option_id` tienen FK `ON DELETE SET NULL` sin índice; borrar un grupo o una opción obliga a recorrer toda la tabla para anular las referencias, y la operación es cada vez más lenta con la historia de pedidos. `019` no agrega índices sobre `(group_id)` ni `(option_id)` en `order_items`. Se anota para una migración futura; F5 no los agrega.

### 6.7 `users_permissions`

Permisos que el dueño del tenant habilita a una persona puntual, además de los de su rol. Hoy solo se usa para `metrics:read` (métricas de ventas), que es lo que separa al empleado de la pantalla Ventas. Se crea con `database/scripts/007_metrics_permissions.sql` (R2).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `user_id` | UUID | no | | PK (parte 1), FK `users` `ON DELETE CASCADE` | Persona que recibe el permiso; si se borra el usuario se borra el permiso. |
| `permission_id` | UUID | no | | PK (parte 2), FK `permissions` `ON DELETE CASCADE` | Permiso otorgado. El código se resuelve por la tabla `permissions`, nunca por un id fijo. |
| `tenant_id` | UUID | no | | PK (parte 3), FK `tenants` `ON DELETE CASCADE` | Aísla el otorgamiento por comercio. Se guarda por tenant, pero su lectura sigue siendo global como la de `users_roles` (ver `docs/api.md`, sección 15, fila 4); el aislamiento de los datos lo da `tenant_id` en cada consulta. |
| `granted_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Momento del otorgamiento, para auditoría básica. |

La clave primaria compuesta (`user_id`, `permission_id`, `tenant_id`) impide otorgar dos veces el mismo permiso a la misma persona en el mismo comercio, lo que hace idempotente a `PUT /employees/:id/metrics`.

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_users_permissions_user_tenant` | (`user_id`, `tenant_id`) | Sirve listar los permisos directos de una persona en un tenant (`GET /employees`) y revocarlos. |

### 6.8 `root_audit_log`

Auditoría de las acciones del rol `root`: una fila por escritura, nunca por lectura. La auditoría de plataforma se escribe en la misma transacción que la mutación (alta, edición, suspensión, reactivación, reset de contraseña y modo soporte) y la de un `root` operando dentro de un comercio la registra `AuditInterceptor`. Se crea con `database/scripts/008_root_audit.sql` (R2), junto con los permisos `users:read`, `users:update` y `platform:read` (solo para `root`).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `audit_id` | UUID | no | `gen_random_uuid()` | PK | Identifica la fila y sirve el desempate del orden de la pantalla de auditoría. |
| `actor_user_id` | UUID | no | | FK `users` | Quién ejecutó la acción. La fila se conserva aunque el usuario se desactive: es historial, no un permiso. |
| `tenant_id` | UUID | sí | | FK `tenants` | Comercio afectado cuando la acción ocurre dentro de su backoffice; en el alta guarda el del comercio recién creado y en el modo soporte, el comercio destino. Es `null` en las acciones de plataforma que no tocan un comercio concreto (reset de contraseña). |
| `action` | VARCHAR(100) | no | | | Código estable para la UI de auditoría, no texto libre: `tenant.create`, `tenant.update`, `tenant.suspend`, `tenant.reactivate`, `user.reset_password`, `support_session_started` o `"<MÉTODO> <ruta>"` para las escrituras dentro de un comercio. |
| `target` | VARCHAR(255) | sí | | | Objeto afectado legible (`tenant:<slug>`, `user:<email>` o la ruta). El id estructurado va en su columna (`tenant_id`) o en `metadata`. |
| `metadata` | JSONB | no | `'{}'::jsonb` | | Detalle de la acción (por ejemplo `{"changes": {"name": "Globex"}}` o `{"user_id": "..."}`). Nunca guarda contraseñas ni hashes. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Momento de la acción; ordena la consulta paginada. |

La tabla es solo de escritura y lectura: no hay `UPDATE` ni `DELETE`, así que la auditoría no se puede reescribir desde la aplicación.

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_root_audit_created` | (`created_at` DESC) | Sirve listar las acciones más recientes primero, que es el orden de `GET /audit`. |
| `ix_root_audit_tenant` | (`tenant_id`) | Sirve filtrar la auditoría por comercio (`GET /audit?tenant_id=...`). |

### 6.9 `catalog_themes`

Tema visual del catálogo público por comercio (HU-31, sin RF). Guarda dos versiones del mismo tema: el `draft` que edita el backoffice y el `published` que lee el catálogo público. Se crea con `database/scripts/009_catalog_theme.sql` (R2), que además siembra el permiso `catalog_theme:update` para `root` y `owner`. Una fila por comercio; **sin fila, o con las columnas en `NULL`, el tema es el actual por defecto**.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | UUID | no | | PK, FK `tenants` `ON DELETE CASCADE` | Un único tema por comercio; si se borra el comercio se borra su tema. |
| `draft` | JSONB | sí | `NULL` | | Borrador editable. `NULL` = el tema por defecto (el admin nunca guardó cambios). |
| `published` | JSONB | sí | `NULL` | | Versión que ve el cliente. `NULL` = el tema por defecto (nunca se publicó). |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Último cambio del borrador o de la publicación. |

El JSON de cada versión tiene forma cerrada (ver `docs/api.md`, sección 6.1): `palette`, `font`, `categoryStyle`, `cardVariant`, `backgroundType`, `buttonShape`, `cornerStyle`, `headerAlign`, `logoSize`, `title` (texto libre de hasta 40 caracteres) e `images` con las rutas `logo`, `banner` y `background`. Los cinco campos nuevos (`buttonShape`, `cornerStyle`, `headerAlign`, `logoSize`, `title`) no requieren migración: al ser JSONB, un tema guardado sin ellos cae al default campo por campo al leerlo (`rounded`, `soft`, `left`, `small`, `¿Qué vas a pedir?`). Las rutas siguen el patrón `<tenant_id>/themes/<uuid>.webp`, igual que `products.image_path`, para poder cambiar el origen de archivos (disco o Cloudinary) sin migrar datos. Los valores fuera del catálogo se normalizan al default al leerlos.

No agrega índices: la PK por `tenant_id` es la única consulta (buscar el tema del comercio) y el borrador se resuelve al publicar.

### 6.10 `mercadopago_connections`

Credenciales propias de la cuenta de Mercado Pago del comercio (HU-33, entrega 2). Una fila por comercio, con el Access Token y el secreto del webhook cifrados y el estado de la conexión. Se crea con `database/scripts/012_mercadopago_connection.sql`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `tenant_id` | UUID | no | | PK, FK `tenants` | Un solo vínculo por comercio; recargar credenciales actualiza la misma fila. |
| `mp_user_id` | VARCHAR(30) | no | | UNIQUE `uq_mercadopago_mp_user_id` | `user_id` numérico de Mercado Pago. Es único en toda la plataforma para detectar una cuenta ya vinculada a otro comercio (`MP_ACCOUNT_ALREADY_LINKED`) y para resolver el comercio en el webhook (entrega 3). |
| `access_token_enc` | TEXT | no | | | Access Token propio del comercio, cifrado con AES-256-GCM y `MP_TOKENS_KEY`; nunca se guarda ni se devuelve en claro. |
| `webhook_secret_enc` | TEXT | sí | | | Clave secreta del webhook de la aplicación de Mercado Pago, cifrada. `NULL` hasta que se cargue (se usa en la entrega 3). Un re-`PUT` sin secreto conserva el ya guardado (PP9). |
| `mp_nickname` | VARCHAR(255) | sí | | | `nickname` de `users/me`; solo se muestra como "Cuenta conectada: X". |
| `mp_site_id` | VARCHAR(10) | sí | | | `site_id` de `users/me` (`MLA`, `MLB`...); dato informativo no sensible. |
| `status` | VARCHAR(20) | no | | CHECK `status IN ('connected','disconnected')` | `connected`: la cuenta está validada y el medio se ofrece. `disconnected`: Mercado Pago rechazó el token al usarlo; sigue activo en la configuración, no se ofrece y el backoffice pide recargar credenciales. |
| `connected_by` | UUID | no | | FK `users` | Usuario que cargó las credenciales. Queda como rastro de la última conexión. |
| `connected_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Momento de la última conexión. |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Último cambio de credenciales o de estado. |

Desactivar Mercado Pago con `PATCH /payment-methods` borra la fila y las credenciales (D11). No agrega índices: la PK por `tenant_id` resuelve la lectura y la unique `uq_mercadopago_mp_user_id` ya crea su índice.

### 6.11 `mercadopago_charges` y `mercadopago_charge_events`

Cobro online (checkout) de Mercado Pago vinculado a una orden y auditoría append-only de cada respuesta de Mercado Pago (HU-33, entrega 3). Se crean con `database/scripts/013_mercadopago_charges.sql`.

`mercadopago_charges`:

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `charge_id` | UUID | no | | PK | UUID que genera el backend y viaja como `X-Idempotency-Key` del `POST /v1/orders`. |
| `tenant_id` | UUID | no | | FK `tenants` | Comercio dueño del cobro; de ahí se descifran el token y el secreto del webhook. |
| `order_id` | UUID | no | | FK `orders` | Orden interna; es el `external_reference` del checkout. |
| `store_id` | UUID | no | | FK `stores` | Local de la orden (filtros por local). |
| `type` | VARCHAR(10) | no | | CHECK `ck_mercadopago_charges_type` (`online`,`qr`) | `online` en esta entrega; `qr` llega en la entrega 4. |
| `mp_order_id` | VARCHAR(40) | sí | | UNIQUE `uq_mercadopago_charges_mp_order` | Id de la orden en Mercado Pago (`ORD…`). `NULL` mientras se crea; el webhook resuelve el comercio por este valor (case-insensitive). La unique admite varios `NULL`. |
| `checkout_url` | TEXT | sí | | | URL devuelta por Mercado Pago; el dominio varía según el país de la cuenta. `NULL` mientras se crea. |
| `status` | VARCHAR(20) | no | | CHECK `ck_mercadopago_charges_status` (`pendiente`,`pagado`,`cancelado`,`vencido`,`fallido`) | Estado local del cobro. `fallido` registra un alta que no llegó a Mercado Pago (C1). |
| `expires_at` | TIMESTAMPTZ | sí | | | Vencimiento local (`PT30M`) que devuelve la UI; `NULL` mientras se crea. |
| `last_checked_at` | TIMESTAMPTZ | sí | | | Última re-consulta a Mercado Pago; el GET público no re-consulta dentro de los 5 s siguientes (C3). Se actualiza en cada intento, cambie o no el estado. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Alta del intento. |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Último cambio de estado o de URL; las re-consultas solo actualizan `last_checked_at` (C3). |

`mercadopago_charge_events` (append-only):

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `event_id` | UUID | no | `gen_random_uuid()` | PK | Identificador del evento de auditoría. |
| `charge_id` | UUID | no | | FK `mercadopago_charges` | Cobro al que pertenece el evento. |
| `event_type` | VARCHAR(20) | no | | CHECK `ck_mercadopago_charge_events_type` (`create`,`webhook`,`status_poll`,`cancel`) | Origen de la respuesta: alta, webhook, GET público o cancelación. |
| `mp_status` | VARCHAR(30) | sí | | | `status` de la orden MP al momento del evento; `NULL` si la llamada falló antes de responder. |
| `mp_status_detail` | VARCHAR(50) | sí | | | `status_detail` de Mercado Pago (`accredited`, `canceled_transaction`, `expired`...). |
| `mp_payment_id` | VARCHAR(40) | sí | | | Id del pago (`PAY…`) cuando la orden ya tiene uno; facilita la conciliación manual. |
| `mp_response_json` | JSONB | sí | | | Respuesta de Mercado Pago **filtrada con lista blanca**: nunca incluye `payer`, email, tarjeta ni identificación. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | Momento del evento. |

El alta inserta el cobro **antes** de llamar a Mercado Pago con `mp_order_id`, `checkout_url` y `expires_at` en `NULL`; con 201 se completa y si falla queda `status = 'fallido'`. En ambos casos se escribe un evento `create` (C1). No se fuerza un único cobro por orden en la base: la lógica garantiza uno online y el futuro QR puede necesitar reintentos.

### 6.12 `tags`

Etiquetas de plataforma del producto (catálogo avanzado F1, sin RF) y su metadato de presentación. Se crea con `database/scripts/014_product_tags.sql`. Es una **referencia global sin `tenant_id`**, igual que `permissions`: la lista es cerrada, la siembra la plataforma y todos los comercios la leen (excepción documentada en la sección 4). La clave natural es el `code`, que es el contrato público: el catálogo devuelve códigos y el mapa de metadatos se indexa por código, sin join para resolverlo.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `code` | VARCHAR(32) | no | | PK; CHECK `ck_tags_code_format`: `code ~ '^[a-z0-9_]+$'` | Código estable de plataforma, sin acentos ni mayúsculas; es el valor que viaja en el contrato (`sin_tacc`, `vegano`, `picante`...). |
| `label_es` | VARCHAR(80) | no | | CHECK `ck_tags_label_es`: `length(btrim(label_es)) >= 1` | Etiqueta visible en español que pintan el menú público y el editor. |
| `icon` | VARCHAR(40) | sí | `NULL` | CHECK `ck_tags_icon`: `icon IS NULL OR icon IN ('leaf','nutrition','flame','sparkles','trending_up')` | Token de icono de una lista permitida. `NULL` solo en `sin_tacc`, que se pinta con su imagen PNG oficial. |
| `color` | VARCHAR(20) | no | `'accent'` | CHECK `ck_tags_color`: `color IN ('accent','success','danger')` | Familia de color semántica del tema (nunca un valor libre); el cliente la resuelve a su par `{soft, text}` con contraste AA. En `sin_tacc` no se pinta. |
| `sort_order` | INTEGER | no | `0` | | Orden estable de presentación y de prioridad cuando la tarjeta recorta las etiquetas. |
| `is_active` | BOOLEAN | no | `TRUE` | | `FALSE` deja de ofrecer la etiqueta en el editor; los productos que ya la tienen la siguen mostrando. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices: la PK `tags_pkey` (sobre `code`) es el único índice necesario; no hay listados por otra clave ni búsquedas parciales.

Semilla (`INSERT ... ON CONFLICT (code) DO NOTHING`):

| `code` | `label_es` | `icon` | `color` | `sort_order` | `is_active` |
| --- | --- | --- | --- | --- | --- |
| `sin_tacc` | Sin TACC | `NULL` (PNG) | accent | 1 | true |
| `vegano` | Vegano | leaf | success | 2 | true |
| `vegetariano` | Vegetariano | nutrition | success | 3 | true |
| `picante` | Picante | flame | danger | 4 | true |
| `nuevo` | Nuevo | sparkles | accent | 5 | true |
| `mas_vendido` | Más vendido | trending_up | accent | 6 | true |

### 6.13 `product_tags`

Vínculo producto ↔ etiqueta por comercio (catálogo avanzado F1, sin RF). Cuelga de `product_id` y `tenant_id`, nunca de `store_id`: las tablas nuevas de F1 no se tocan cuando, en una fase posterior, el catálogo pase al tenant.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1), FK `products(product_id)` `ON DELETE CASCADE` | Al borrar el producto se borran sus vínculos; no quedan etiquetas huérfanas. |
| `tag_code` | VARCHAR(32) | no | | PK (parte 2), FK `tags(code)` `ON DELETE RESTRICT` | Implementa "una etiqueta no se borra mientras está en uso"; la PK compuesta además impide etiquetas repetidas por producto. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` | Aislamiento sin join a `products` (RNF-012). Siempre coincide con el tenant del producto (lo valida la aplicación). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `product_tags_pkey` | PK (`product_id`, `tag_code`) | Impide etiquetas repetidas por producto y sirve la lectura de etiquetas por producto (el catálogo público filtra `product_id = ANY(...)`). También es el índice de la FK a `products`. |
| `ix_product_tags_tag` | (`tag_code`) | Hace barata la comprobación `RESTRICT` de la FK a `tags` cuando en el futuro se borre una etiqueta (mismo patrón que `ix_playlist_items_media`). |

La PK compuesta hace redundante un índice `(tenant_id, product_id)`: `product_id` es UUID único por fila y el predicado `tenant_id` solo se agrega para cumplir RNF-012, no para seleccionar filas. El reemplazo del conjunto de etiquetas de un producto se hace en la misma transacción del alta o edición (`DELETE` + `INSERT ... unnest`), por lo que nunca queda a medias. La migración de `gluten_free = true` a `sin_tacc` vive en el script `014`.

### 6.14 `product_availability_slots`

Franjas de disponibilidad de un producto (catálogo avanzado F2, sin RF). Se crea con `database/scripts/015_availability_slots.sql`. Es un espejo físico de `screen_playlists` con dos diferencias: no existe la fila "por defecto" (`days IS NULL`), porque "sin franjas = siempre disponible" se modela con **ausencia de filas**; y la franja cuelga de `product_id` + `tenant_id`, nunca de `store_id` (D2: no se toca cuando el catálogo pase al tenant en F4).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK | Clave sustituta interna; no viaja en la API (el reemplazo es por conjunto completo). |
| `product_id` | UUID | no | | FK `products(product_id)` `ON DELETE CASCADE` | Al borrar el producto se borran sus franjas. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `products` (RNF-012); siempre coincide con el tenant del producto (lo valida la aplicación). |
| `days` | SMALLINT | no | | CHECK `ck_product_availability_slots_schedule` (combinado): `days BETWEEN 1 AND 127 AND end_time > start_time` | Máscara de bits lunes=1 … domingo=64. |
| `start_time` | TIME | no | | | Inicio de la franja en hora local del local; `[start, end)`. |
| `end_time` | TIME | no | | | Fin exclusivo; el CHECK combinado exige `end_time > start_time`. Postgres admite `TIME '24:00:00'` (último minuto del día); se lee como `"24:00"`. La franja no cruza la medianoche: 20:00–02:00 son dos franjas. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_product_availability_slots_product` | (`product_id`) | Sirve la lectura por lote `product_id = ANY(...)` del catálogo público y del pedido, y la comprobación `CASCADE`. |

El solape y el tope de 50 franjas los valida la aplicación (no hay restricción de exclusión en base, igual que en `screen_playlists`: exigiría `btree_gist`). El reemplazo del conjunto se hace con `DELETE` + `INSERT ... unnest` en la misma transacción del alta o edición del producto.

### 6.15 `category_availability_slots`

Franjas de disponibilidad de una categoría (catálogo avanzado F2, sin RF); aplican a todos sus productos y se intersectan con las del producto. Misma forma y script que 6.14, colgando de `category_id`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK | Clave sustituta interna. |
| `category_id` | UUID | no | | FK `categories(category_id)` `ON DELETE CASCADE` | Al borrar la categoría se borran sus franjas. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `categories` (RNF-012). |
| `days` | SMALLINT | no | | CHECK `ck_category_availability_slots_schedule` (combinado): `days BETWEEN 1 AND 127 AND end_time > start_time` | Máscara de bits lunes=1 … domingo=64. |
| `start_time` | TIME | no | | | Inicio en hora local del local; `[start, end)`. |
| `end_time` | TIME | no | | | Fin exclusivo; el CHECK combinado exige `end_time > start_time`; admite `24:00`. No cruza la medianoche. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_category_availability_slots_category` | (`category_id`) | Sirve la lectura por lote `category_id = ANY(...)` del catálogo público y del pedido, y la comprobación `CASCADE`. |

El `tenant_id` se repite en la franja por RNF-012, no para seleccionar filas (`category_id` es UUID único por fila), igual que el razonamiento de `product_tags` en 6.13.

### 6.16 `product_prices`

Precios condicionados de un producto (catálogo avanzado F3, sin RF). Se crea con `database/scripts/016_product_prices.sql`. El precio base **no** se duplica: sigue en `products.price` (F3-D-1, sección 6.2) y esta tabla guarda solo los precios con fechas u horario. "Sin condicionados = solo el base" se modela con ausencia de filas. Cuelga de `product_id` + `tenant_id`, nunca de `store_id` (D2: no se toca cuando el catálogo pase al tenant en F4).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `price_id` | UUID | no | `gen_random_uuid()` | PK | Clave sustituta interna; no viaja en la API (el reemplazo es por conjunto completo). |
| `product_id` | UUID | no | | FK `products(product_id)` `ON DELETE CASCADE` | Al borrar el producto se borran sus precios condicionados. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `products` (RNF-012); siempre coincide con el tenant del producto (lo valida la aplicación). |
| `amount` | NUMERIC(12,2) | no | | CHECK `ck_product_prices_amount`: `amount > 0` | Monto del condicionado; viaja como string de 2 decimales igual que `products.price`. |
| `valid_from` | DATE | sí | `NULL` | | Primer día incluido (`YYYY-MM-DD`) en la zona del local; `NULL` = abierto desde siempre. |
| `valid_to` | DATE | sí | `NULL` | CHECK `ck_product_prices_dates`: `valid_from IS NULL OR valid_to IS NULL OR valid_from <= valid_to` | Último día incluido; `NULL` = abierto hasta siempre. Un precio vencido se conserva y nunca aplica. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_product_prices_product` | (`product_id`) | Sirve la lectura por lote `product_id = ANY(...)` del catálogo, del pedido y del backoffice, y la comprobación `CASCADE`. |

`created_at` y la PK no se exponen en el contrato: el conjunto se reemplaza entero. La semántica de fechas inclusivas `[valid_from, valid_to]` y el solape entre precios los valida la aplicación (no hay restricción de exclusión en base: exigiría `btree_gist` y una regla que combina fechas y franjas). El reemplazo del conjunto se hace con `DELETE` (el `CASCADE` borra sus franjas) + `INSERT` por precio con `RETURNING price_id` y `INSERT ... unnest` de sus franjas, dentro de la misma transacción del alta o edición del producto.

### 6.17 `product_price_slots`

Franjas horarias de un precio condicionado (catálogo avanzado F3, sin RF); sin filas, el precio aplica todo el día en sus fechas. Espejo de `product_availability_slots` (6.14), colgando de `price_id` en lugar de `product_id`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `price_slot_id` | UUID | no | `gen_random_uuid()` | PK | Clave sustituta interna. |
| `price_id` | UUID | no | | FK `product_prices(price_id)` `ON DELETE CASCADE` | Al borrar el precio se borran sus franjas. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `product_prices` (RNF-012). |
| `days` | SMALLINT | no | | CHECK `ck_product_price_slots_schedule` (combinado): `days BETWEEN 1 AND 127 AND end_time > start_time` | Máscara de bits lunes=1 … domingo=64. |
| `start_time` | TIME | no | | | Inicio en hora local del local; `[start, end)`. |
| `end_time` | TIME | no | | | Fin exclusivo; el CHECK combinado exige `end_time > start_time`; admite `24:00`. No cruza la medianoche. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_product_price_slots_price` | (`price_id`) | Sirve la lectura por lote `price_id = ANY(...)` del catálogo, del pedido y del backoffice, y la comprobación `CASCADE`. |

El tope de 10 franjas por precio y el solape dentro de un mismo precio los valida la aplicación (el DTO corta en 10 con 400 y `validateSlots` reutilizado de F2 responde 422). El `tenant_id` se repite por RNF-012, no para seleccionar filas (`price_id` es UUID único por fila), igual que en 6.14 y 6.15.

### 6.18 `menus`

Menú del tenant (catálogo avanzado F4, sin RF). Elige qué productos se ofrecen y se asigna a uno o más locales. Se crea con `database/scripts/017_menus.sql` (`menus`, `menu_stores`, `menu_items` y `product_store_sold_out`).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | `gen_random_uuid()` | PK | Clave interna; viaja en la API como `menu_id`. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `menu_stores` (RNF-012). |
| `name` | VARCHAR(80) | no | | CHECK `length(btrim(name)) >= 1` | Nombre visible en el backoffice; **no es único** (como `playlists.name`). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | La aplicación lo renueva al renombrar o reemplazar items/locales. |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_menus_tenant` | (`tenant_id`) | Sirve el listado de menús del backoffice y el filtro por tenant. |

El borrado del menú es `CASCADE` sobre `menu_stores` y `menu_items` (F4-N3): los locales quedan sin menú, es decir, con catálogo vacío. El nombre migrado por `017` es el del local truncado a 80.

### 6.19 `menu_stores`

Asignación de un menú a locales (catálogo avanzado F4, sin RF). Un local tiene **a lo sumo un menú**; un menú puede servir a varios locales.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1); FK `menus(menu_id)` `ON DELETE CASCADE` | Al borrar el menú se quitan sus asignaciones. |
| `store_id` | UUID | no | | PK (parte 2); FK `stores(store_id)` `ON DELETE CASCADE`; UNIQUE `uq_menu_stores_store` (`store_id`) | Local al que aplica el menú; al borrar el local se quitan sus asignaciones. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `menus`/`stores` (RNF-012). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `uq_menu_stores_store` | UNIQUE (`store_id`) | Impone "un local, un menú" y resuelve el menú de un local en el catálogo público y en el alta de pedido; es la garantía final ante dos menús que reclaman el mismo local. |

La PK compuesta `(menu_id, store_id)` impide repetir un local dentro del mismo menú. `PUT /menus/:id/stores` libera antes de insertar las filas de esos `store_id` en otros menús; un choque residual se traduce en 409 `STORE_HAS_MENU`.

### 6.20 `menu_items`

Productos incluidos en un menú, en orden (catálogo avanzado F4, sin RF). Solo productos: las categorías del catálogo público se derivan de ellos (F4-D-3).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1); FK `menus(menu_id)` `ON DELETE CASCADE` | Al borrar el menú se borran sus items. |
| `product_id` | UUID | no | | PK (parte 2); FK `products(product_id)` `ON DELETE CASCADE` | Al borrar el producto se lo quita de todos sus menús. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `menus`/`products` (RNF-012). |
| `sort_order` | INTEGER | no | `0` | | Orden del producto dentro del menú; la API reemplaza la lista y deja la posición 0-based del arreglo. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_menu_items_product` | (`product_id`) | Hace barata la comprobación `CASCADE` al borrar un producto y la búsqueda de menús que lo incluyen. |

La PK compuesta `(menu_id, product_id)` impide repetir un producto en un menú y sirve la lectura de los items en orden. El tope de 200 productos es por menú y lo valida el caso de uso (400); el reemplazo se hace bajo `FOR UPDATE` de la fila del menú, así que el conteo es determinista (F4-N4). El orden y el nombre de las categorías que agrupan estos productos viven en `menu_categories` (6.22).

### 6.21 `product_store_sold_out`

Estado "agotado" por local (catálogo avanzado F4, sin RF). **Ausencia de fila = disponible** (F4-D-1). Es lo único que se conserva por local con el catálogo en el tenant.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1); FK `products(product_id)` `ON DELETE CASCADE` | Producto agotado; al borrarlo se borran sus estados. |
| `store_id` | UUID | no | | PK (parte 2); FK `stores(store_id)` `ON DELETE CASCADE` | Local donde está agotado; al borrarlo se borran sus estados. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `products`/`stores` (RNF-012). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_product_store_sold_out_store` | (`store_id`) | Sirve el filtro "agotado en este local" del catálogo público y del pedido (lectura por lote `store_id` + `product_id = ANY(...)`). |

Marcar agotado = `INSERT ... ON CONFLICT DO NOTHING`, desmarcar = `DELETE`; ambos idempotentes con la PK. El estado no cambia la pertenencia al menú: el backoffice sigue viendo el producto para desmarcarlo, pero el catálogo público y el alta de pedido lo excluyen.

### 6.22 `menu_categories`

Orden y nombre de una categoría dentro de un menú (catálogo avanzado F4.1, sin RF). Se crea con `database/scripts/018_menu_categories.sql`. La fila existe solo mientras la categoría tenga al menos un producto en el menú; ausencia de fila = la categoría se muestra con el nombre y el orden del tenant.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `menu_id` | UUID | no | | PK (parte 1); FK `menus(menu_id)` `ON DELETE CASCADE` | Menú al que aplica la personalización; al borrar el menú se borran sus filas. |
| `category_id` | UUID | no | | PK (parte 2); FK `categories(category_id)` `ON DELETE CASCADE` | Categoría personalizada; al borrar la categoría se borran sus filas. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `menus`/`categories` (RNF-012). |
| `sort_order` | INTEGER | no | `0` | | Orden de la categoría dentro del menú; en el backfill copia `categories.sort_order` y al guardar es la posición del arreglo. |
| `display_name` | VARCHAR(80) | sí | `NULL` | CHECK `ck_menu_categories_display_name`: `display_name IS NULL OR length(btrim(display_name)) >= 1` | Nombre propio de la categoría en este menú; `NULL` = usar el nombre del tenant. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_menu_categories_category` | (`category_id`) | Hace barata la comprobación `CASCADE` al borrar una categoría. |

**Invariante:** las claves `(menu_id, category_id)` de `menu_categories` son exactamente las categorías distintas de los productos presentes en `menu_items` del menú. La fila se crea cuando entra el primer producto de la categoría y se borra cuando sale el último o cuando se quita la categoría desde el editor (se pierden su orden y su nombre propios; el editor confirma). Un producto borrado directo deja la fila huérfana hasta la próxima reconciliación (`018` o el próximo `PUT /menus/:id/items`); no se muestra porque las lecturas derivan de productos presentes.

El nombre efectivo `lower(trim(COALESCE(display_name, categories.name)))` es único dentro del menú, pero **no** tiene índice único: depende de `categories.name`, que puede cambiar por fuera del menú. Lo valida la aplicación antes del reemplazo y el `FOR UPDATE` de la fila del menú serializa para que el último guardado gane (409 `MENU_CATEGORY_NAME_TAKEN`). El `tenant_id` se repite por RNF-012, no para seleccionar filas (`category_id`/`menu_id` ya identifican la fila).

### 6.23 `option_groups`

Grupo de opciones reutilizable entre productos (catálogo avanzado F5, sin RF). Se crea con `database/scripts/019_option_groups.sql`. Una variante no es una entidad propia: es un grupo `kind = 'variant'`, único y obligatorio por producto, cuyo delta se suma al precio vigente (F5-D-2). "Obligatorio" se deriva de `min_select >= 1`; no hay columna `is_required` que pueda contradecirlo (F5-D-1).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `group_id` | UUID | no | `gen_random_uuid()` | PK | Identifica el grupo en la asignación y en el editor. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `product_option_groups` (RNF-012). |
| `name` | VARCHAR(80) | no | | CHECK `ck_option_groups_name`: `length(btrim(name)) >= 1` | Nombre visible; no es único (como `playlists.name`). |
| `kind` | VARCHAR(10) | no | `'modifier'` | CHECK `ck_option_groups_kind`: `IN ('variant','modifier')` | Distingue la variante (grupo de tamaños) de los modificadores. |
| `selection_type` | VARCHAR(10) | no | `'multiple'` | CHECK `ck_option_groups_selection_type`: `IN ('single','multiple')` | `single` = a lo sumo una opción por unidad del producto; `multiple` = hasta `max_select` opciones distintas. |
| `min_select` | SMALLINT | no | `0` | CHECK `ck_option_groups_min_select`: `min_select >= 0`; CHECK `ck_option_groups_min_le_max`: `min_select <= max_select` | Mínimo de opciones **distintas** (no cantidades). `>= 1` implica obligatorio. El tope de 20 lo valida la aplicación. |
| `max_select` | SMALLINT | no | `1` | CHECK `ck_option_groups_max_select`: `max_select >= 1`; CHECK `ck_option_groups_single_max`: `selection_type <> 'single' OR max_select = 1` | Máximo de opciones distintas; con `single` debe ser 1. El tope de 20 lo valida la aplicación. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Además, `ck_option_groups_variant`: `kind <> 'variant' OR (selection_type = 'single' AND min_select = 1 AND max_select = 1)`, que fuerza la variante única y obligatoria. La regla "a lo sumo un grupo `variant` por producto" **no** tiene índice ni trigger: la valida el caso de uso bajo el `FOR UPDATE` de la fila del producto (F5-N4), y el `PATCH` del grupo bajo su propio bloqueo cuando cambia a `variant` (F5-N7, 422 `VARIANT_GROUP_ALREADY_ASSIGNED`).

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_option_groups_tenant` | (`tenant_id`) | Sirve el listado de grupos del backoffice y el filtro por tenant. |

### 6.24 `options`

Opción de un grupo (catálogo avanzado F5, sin RF): texto más recargo, sin `product_id` (F5-D-4); F6 prepara los combos en `order_items`, no acá. Se crea con `019`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `option_id` | UUID | no | `gen_random_uuid()` | PK | Identidad estable: el `PATCH` del grupo la conserva (F5-N6) y los pedidos la referencian como trazabilidad. |
| `group_id` | UUID | no | | FK `option_groups(group_id)` `ON DELETE CASCADE` | Grupo al que pertenece; borrar el grupo borra sus opciones. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `option_groups` (RNF-012); la aplicación garantiza que coincide con el tenant del grupo. |
| `name` | VARCHAR(80) | no | | CHECK `ck_options_name`: `length(btrim(name)) >= 1` | Nombre visible; viaja como `product_name` en la línea hija del pedido (snapshot). |
| `price_delta` | NUMERIC(12,2) | no | `0` | CHECK `ck_options_price_delta`: `>= 0` | Recargo sobre el precio vigente; `0` = quitar ingrediente u opción incluida. Viaja como string de 2 decimales. |
| `is_default` | BOOLEAN | no | `FALSE` | | Pre-selección de la interfaz; el servidor **no** completa selecciones faltantes. A lo sumo una por grupo, validado en la aplicación. |
| `max_quantity` | SMALLINT | no | `1` | CHECK `ck_options_max_quantity`: `BETWEEN 1 AND 10` | Cantidad máxima de la opción **por unidad del producto** (1 = no cuantificable); la cantidad de la línea hija es opción × padre (F5-D-3). |
| `is_active` | BOOLEAN | no | `TRUE` | | `FALSE` la oculta del catálogo público y el servidor la rechaza al pedir (409 `option_unavailable`); se conserva para no romper la edición ni el historial (F5-D-7). |
| `sort_order` | INTEGER | no | `0` | | Orden dentro del grupo; al guardar es la posición del arreglo. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_options_group` | (`group_id`) | Sirve la lectura por lote `group_id = ANY(...)` del catálogo, del pedido y del detalle del grupo, y la comprobación `CASCADE`. |

### 6.25 `product_option_groups`

Asignación de un grupo a un producto, con orden por producto (catálogo avanzado F5, sin RF; F5-D-1). No tiene overrides de reglas: mín/máx y obligatoriedad viven en el grupo. Se crea con `019`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `product_id` | UUID | no | | PK (parte 1); FK `products(product_id)` `ON DELETE CASCADE` | Producto al que se asigna; borrar el producto borra sus asignaciones. |
| `group_id` | UUID | no | | PK (parte 2); FK `option_groups(group_id)` `ON DELETE RESTRICT` | Grupo asignado. La `RESTRICT` implementa que un grupo en uso no se borra: el 409 `OPTION_GROUP_IN_USE` (F5-N1); hay que desasignarlo primero. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `products`/`option_groups` (RNF-012). |
| `sort_order` | INTEGER | no | `0` | | Orden del grupo dentro del producto; el orden del arreglo al guardar es el `sort_order` (patrón `menu_items`). |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_product_option_groups_group` | (`group_id`) | Hace barata la comprobación `RESTRICT` al borrar un grupo (lado `group_id`); la lectura de los grupos de un producto la resuelve la PK `(product_id, group_id)`. |

La PK compuesta `(product_id, group_id)` impide repetir un grupo en un producto y sirve la lectura de los grupos de un producto en orden (también cubre el lado `product_id` de la FK). El reemplazo del conjunto en `POST`/`PATCH /products` es atómico dentro de la transacción del producto.

### 6.26 `combo_slots`

Slot de un combo (catálogo avanzado F6, sin RF). Un slot es `fixed` (composición cerrada: un único hijo que el servidor expande al pedir) o `choice` (el cliente elige items distintos entre `min_select` y `max_select`). El **upgrade** ("agrandar") es un slot `choice` con un item `is_default`, no un modificador de F5 (F6-D-3). Se crea con `database/scripts/020_combos.sql`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK | Identidad estable: el `PATCH` la conserva (F6-N5) para no romper los carritos abiertos. |
| `combo_id` | UUID | no | | FK `products(product_id)` `ON DELETE CASCADE` | Combo al que pertenece; borrar el combo borra su estructura. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `products` (RNF-012); la aplicación garantiza que coincide con el del combo. |
| `name` | VARCHAR(80) | no | | CHECK `ck_combo_slots_name`: `length(btrim(name)) >= 1` | Nombre visible; no es único. En los slots `fixed` se fija con el nombre del hijo. |
| `kind` | VARCHAR(10) | no | `'choice'` | CHECK `ck_combo_slots_kind`: `IN ('fixed','choice')` | Distingue la composición cerrada del slot donde el cliente elige. |
| `min_select` | SMALLINT | no | `0` | CHECK `ck_combo_slots_min_select`: `>= 0`; CHECK `ck_combo_slots_min_le_max`: `min_select <= max_select`; CHECK `ck_combo_slots_fixed_rule`: `kind <> 'fixed' OR (min_select = 1 AND max_select = 1)` | Mínimo de items **distintos** (no cantidades); `>= 1` implica obligatorio. `fixed` lo fuerza a 1. |
| `max_select` | SMALLINT | no | `1` | CHECK `ck_combo_slots_max_select`: `>= 1`; `ck_combo_slots_fixed_rule` | Máximo de items distintos; `fixed` lo fuerza a 1. El tope de 20 lo valida la aplicación. |
| `sort_order` | INTEGER | no | `0` | | Orden del slot dentro del combo; el orden del arreglo al guardar es el `sort_order`. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_combo_slots_combo` | (`combo_id`) | Sirve la lectura por lote `combo_id = ANY(...)` del catálogo, del detalle de producto y del pedido, y la comprobación `CASCADE`. |

La regla "slot `fixed` con exactamente un item", "a lo sumo un `is_default` por slot", "hijos solo `product_type = 'simple'`" y "sin auto-referencia" **no** tienen constraint: las valida la aplicación (422 `INVALID_COMBO`). La profundidad máxima 2 (un combo no es hijo de otro combo) también es de aplicación (F6-D-4).

### 6.27 `combo_slot_items`

Item de un slot: un producto hijo con cantidad y recargo propios (catálogo avanzado F6, sin RF). Se crea con `020`.

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `slot_item_id` | UUID | no | `gen_random_uuid()` | PK | Identidad estable: el `PATCH` la conserva (F6-N5). |
| `slot_id` | UUID | no | | FK `combo_slots(slot_id)` `ON DELETE CASCADE` | Slot al que pertenece; borrar el slot borra sus items. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento; la aplicación garantiza que coincide con el del combo y del producto. |
| `product_id` | UUID | no | | FK `products(product_id)` `ON DELETE RESTRICT` | Producto hijo (debe ser `simple`). La `RESTRICT` protege al hijo en uso: borrarlo responde 409 `PRODUCT_IN_COMBO_USE`. |
| `quantity` | SMALLINT | no | `1` | CHECK `ck_combo_slot_items_quantity`: `BETWEEN 1 AND 10` | Cantidad del hijo **por unidad del combo** (no una cantidad elegida por el cliente); la línea `combo_child` usa `quantity × cantidad del combo`. |
| `price_delta` | NUMERIC(12,2) | no | `0` | CHECK `ck_combo_slot_items_price_delta`: `>= 0` | Recargo del hijo; `0` = incluido en el precio del combo. El precio base del hijo **no** se cobra (sección 6.2). Viaja como string de 2 decimales. |
| `is_default` | BOOLEAN | no | `FALSE` | | Item preseleccionado del slot `choice`; es el mecanismo del upgrade. A lo sumo uno por slot (validado en la aplicación). |
| `sort_order` | INTEGER | no | `0` | | Orden del item dentro del slot; el orden del arreglo al guardar es el `sort_order`. |
| `created_at`, `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_combo_slot_items_slot` | (`slot_id`) | Sirve la lectura por lote `slot_id = ANY(...)` y la comprobación `CASCADE`. |
| `ix_combo_slot_items_product` | (`product_id`) | Hace barata la comprobación `RESTRICT` al borrar un producto o cambiar su tipo (409 `PRODUCT_IN_COMBO_USE`). |

El `PATCH /products/:id` reemplaza el conjunto por identidad bajo el `FOR UPDATE` del producto: con `slot_id`/`slot_item_id` existentes actualiza, sin id crea y el ausente borra; un id ajeno al combo o al slot responde 400, y mover un item entre slots rompe la identidad y también responde 400 (sección 6.4 de `docs/api.md`).

### 6.28 `store_hours`

Horarios de atención de un local (entrega 2, HU-45, sin RF). Se crea con `database/scripts/023_order_fulfillment.sql`. Tiene la misma forma que `product_availability_slots` (6.14): sin filas el local está **siempre abierto**, no hay fila "por defecto" y una franja no cruza la medianoche (se guarda como dos filas, por ejemplo `20:00-24:00` y `00:00-02:00`).

| Columna | Tipo | Nulo | Default | Restricción | Por qué existe |
| --- | --- | --- | --- | --- | --- |
| `slot_id` | UUID | no | `gen_random_uuid()` | PK | Clave sustituta interna; no viaja en la API (el reemplazo es por conjunto completo). |
| `store_id` | UUID | no | | FK `stores(store_id)` `ON DELETE CASCADE` | Local al que pertenecen los horarios; al borrar el local se borran sus franjas. |
| `tenant_id` | UUID | no | | FK `tenants(tenant_id)` sin cascade | Aislamiento sin join a `stores` (RNF-012); siempre coincide con el tenant del local (lo valida la aplicación). |
| `days` | SMALLINT | no | | CHECK `ck_store_hours_schedule` (combinado): `days BETWEEN 1 AND 127 AND end_time > start_time` | Máscara de bits lunes=1 … domingo=64. |
| `start_time` | TIME | no | | | Inicio de la franja en hora local del local; `[start, end)`. |
| `end_time` | TIME | no | | | Fin exclusivo; el CHECK combinado exige `end_time > start_time`. Postgres admite `TIME '24:00:00'` (último minuto del día); se lee como `"24:00"`. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | | |

Índices:

| Índice | Definición | Por qué existe |
| --- | --- | --- |
| `ix_store_hours_store` | (`store_id`) | Sirve la lectura de los horarios de un local y la comprobación `CASCADE` al borrarlo. |

El solape y el tope de 50 franjas los valida la aplicación con los mismos helpers de F2 (`INVALID_SLOT`/`SLOT_OVERLAP`, 422). El `PATCH /stores/:storeId` reemplaza el conjunto con `DELETE` + `INSERT ... unnest` en la misma transacción que actualiza las columnas del local.

## 7. Índices: resumen y comentarios en base

Todo índice nuevo lleva `COMMENT ON INDEX ... IS '<motivo>'` en el script SQL, con el texto de la columna "Por qué existe" de arriba (la base ya sigue esta práctica con `uq_permissions_code`). Lista completa de índices que agrega R1:

`uq_tenants_slug`, `uq_stores_tenant_slug`, `uq_categories_tenant_name`, `ix_products_category`, `ux_products_tenant_sku`, `ix_media_items_tenant_created`, `ix_playlists_tenant_name`, `uq_playlist_items_position`, `ix_playlist_items_media`, `uq_screens_token`, `uq_screen_playlists_default`, `ix_screen_playlists_screen`, `ix_screen_playlists_playlist`, `uq_orders_tenant_number`, `ix_orders_store_created`, `ix_orders_store_status_created`, `ix_orders_store_payment_status`, `order_items_pkey`, `uq_mercadopago_mp_user_id`, `uq_mercadopago_charges_mp_order`, `ix_mercadopago_charges_order`, `ix_mercadopago_charge_events_charge`, `ix_product_tags_tag`, `ix_product_availability_slots_product`, `ix_category_availability_slots_category`, `ix_product_prices_product`, `ix_product_price_slots_price`, `ix_menus_tenant`, `uq_menu_stores_store`, `ix_menu_items_product`, `ix_product_store_sold_out_store`, `ix_menu_categories_category`, `ix_option_groups_tenant`, `ix_options_group`, `ix_product_option_groups_group`, `ix_combo_slots_combo`, `ix_combo_slot_items_slot`, `ix_combo_slot_items_product`, `ix_store_hours_store`.

El motivo de cada uno está en la tabla "Índices" de su entidad (secciones 5.1, 5.2 y 6.1 a 6.27); el script debe copiar ese texto al comentario. El script `018` aplica el comentario pendiente de `uq_categories_tenant_name`: `Impone nombre de categoria unico por tenant sin distinguir mayusculas; reemplaza al indice por local`. `uq_mercadopago_charges_mp_order` resuelve el webhook por `data.id`; `ix_mercadopago_charges_order` lee el cobro de una orden (cancelación, GET público y detalle del backoffice); `ix_mercadopago_charge_events_charge` lista la cronología de eventos de un cobro; `ix_product_tags_tag` hace barata la comprobación `RESTRICT` de una etiqueta en uso; `ix_product_availability_slots_product` e `ix_category_availability_slots_category` sirven la lectura por lote del catálogo y del pedido y la comprobación `CASCADE`; `ix_product_prices_product` e `ix_product_price_slots_price` hacen lo mismo para los precios condicionados y sus franjas; `uq_menu_stores_store` resuelve el menú de un local y garantiza un menú por local; `ix_menu_items_product` e `ix_product_store_sold_out_store` sirven las lecturas por lote del catálogo y del pedido y sus `CASCADE`; `ix_menus_tenant` sirve el listado del backoffice; `ix_menu_categories_category` hace barata la comprobación `CASCADE` al borrar una categoría; `ix_option_groups_tenant` sirve el listado de grupos; `ix_options_group` sirve la lectura por lote de las opciones y su `CASCADE`; `ix_product_option_groups_group` hace barata la `RESTRICT` al borrar un grupo (lado `group_id`); la lectura producto → grupos la cubre la PK `(product_id, group_id)`; `ix_combo_slots_combo` sirve la lectura por lote de la estructura de los combos y su `CASCADE`; `ix_combo_slot_items_slot` sirve la lectura por lote de los items y su `CASCADE`; `ix_combo_slot_items_product` hace barata la `RESTRICT` al borrar un producto hijo; `ix_store_hours_store` sirve la lectura de los horarios de un local y la comprobación `CASCADE` al borrarlo. Las claves primarias de una sola columna y las FK simples no llevan comentario ni índice propio salvo los listados arriba; las tablas existentes conservan sus comentarios.

## 8. Cómo se aplican los cambios (solo scripts SQL idempotentes)

- Los cambios de esquema se aplican **únicamente** con scripts SQL idempotentes en `database/scripts/`, ejecutados en orden por el runner `npm run db:apply` de `backend/scripts/db/`, que registra cada script en la tabla `schema_versions` (`version` = nombre del archivo sin `.sql`, `checksum` sha256, `applied_at`), lo corre dentro de una transacción y falla si cambió el checksum de un script ya aplicado. La base de desarrollo de F4, F4.1, F5 y F6 se migra **a mano** (ver `017`, `018`, `019` y `020`), así que `schema_versions` no es la fuente de verdad de lo que está aplicado.
- **Están prohibidas las migraciones** de TypeORM, EF o cualquier otra herramienta. `synchronize` queda en `false` (como hoy en `app.module.ts`). Los ORM entities solo mapean las tablas.
- **Estado actual del repositorio:** el runner `npm run db:apply` y el esquema completo (identidad, tenants y locales, catálogo, biblioteca y playlists, pantallas, pedidos, roles y permisos) viven en `database/scripts/001_schema.sql`, que se reescribe en estado final mientras el proyecto está en desarrollo (la base se recrea desde cero), más los scripts incrementales `002` a `020`. `006_reserved_slugs_path_routing.sql` reemplaza los CHECK `ck_tenants_slug_reserved` y `ck_stores_slug_reserved` con las listas del ruteo por ruta. `007_metrics_permissions.sql` siembra el permiso `metrics:read` (para `root` y `owner`), crea `users_permissions` con su índice y comentarios, y es idempotente como los anteriores. `008_root_audit.sql` siembra los permisos de plataforma (`users:read`, `users:update`, `platform:read`, solo para `root`) y crea `root_audit_log` con sus índices y comentarios; también es idempotente y no toca los scripts anteriores. `009_catalog_theme.sql` siembra `catalog_theme:update` (para `root` y `owner`) y crea `catalog_themes` con sus comentarios; es idempotente (`ON CONFLICT DO NOTHING`, `CREATE TABLE IF NOT EXISTS`, `COMMENT ON` que se puede repetir) y no toca los scripts anteriores. `010_orders_created_by.sql` siembra `orders:create` (para `root`, `owner` y `employee`) y agrega la columna `orders.created_by` (HU-32); es idempotente (`ON CONFLICT DO NOTHING`, `ADD COLUMN IF NOT EXISTS`, `COMMENT ON` repetible) y no toca los scripts anteriores. `011_payments_base.sql` siembra `payments:manage` (para `root` y `owner`), agrega los medios activos en `tenants` (`cash_enabled`, `mercadopago_enabled` con el CHECK `ck_tenants_payment_method` de al menos uno), agrega los datos de pago en `orders` (`payment_method`, `payment_status`, `payment_confirmed_at`, `payment_confirmed_by`, `refunded_at`, `refunded_by` con sus CHECK), crea `ix_orders_store_payment_status` y comenta cada columna nueva; usa `ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT` (patrón del script 006), `CREATE INDEX IF NOT EXISTS` y `ON CONFLICT DO NOTHING`, y no toca los scripts anteriores. `012_mercadopago_connection.sql` crea `mercadopago_connections` con la unique `uq_mercadopago_mp_user_id` y el CHECK de `status`, y comenta tabla, columnas y constraint; es idempotente (`CREATE TABLE IF NOT EXISTS`, `COMMENT ON` repetible) y no toca los scripts anteriores. `001_schema.sql` debe ser idempotente por sí mismo (`IF NOT EXISTS`, `ON CONFLICT DO NOTHING`, bloques `DO $$` que consultan `pg_constraint` antes de agregar un CHECK) y contiene, en este orden:
  1. Tablas de identidad y acceso (`users`, `roles`, `users_roles`, `permissions`, `roles_permissions`).
  2. `tenants` y `stores` con `slug`, `last_order_number`, `whatsapp_number`, `created_at` y los CHECK de formato, reservadas y E.164 ya dentro del `CREATE TABLE`; `users_tenants` y `users_stores`.
  3. `CREATE TABLE IF NOT EXISTS` de `categories`, `products`, `media_items`, `playlists`, `playlist_items`, `screens`, `screen_playlists`, `orders`, `order_items`, con todas sus restricciones.
  4. `CREATE [UNIQUE] INDEX IF NOT EXISTS` de los índices de la sección 7.
  5. `COMMENT ON TABLE/COLUMN/INDEX` de las tablas, columnas importantes e índices (sin comentar las columnas obvias).
  6. Semillas de permisos y roles (ver `docs/api.md`, sección 12): `INSERT ... ON CONFLICT DO NOTHING` de los códigos de permiso (incluidos `tenants:*`), de los roles `root`, `owner` y `employee`, y de `roles_permissions` (`root` todos; `owner` todos salvo `tenants:*`; `employee` el subconjunto de lectura y órdenes).
- `013_mercadopago_charges.sql` crea `mercadopago_charges` y `mercadopago_charge_events` con sus CHECK nombrados, índices y `COMMENT ON` repetibles; también es idempotente y no toca los scripts anteriores.
- `014_product_tags.sql` crea `tags` (referencia global sin `tenant_id`, con su semilla de seis etiquetas), crea `product_tags` (PK compuesta, FKs e `ix_product_tags_tag`), migra `products.gluten_free = true` a la etiqueta `sin_tacc` y elimina la columna `gluten_free`. Usa `CREATE TABLE IF NOT EXISTS`, `INSERT ... ON CONFLICT DO NOTHING`, `CREATE INDEX IF NOT EXISTS`, `COMMENT ON` repetible, un bloque `DO` condicionado por `information_schema` y `DROP COLUMN IF EXISTS`, así que es idempotente y no toca los scripts anteriores.
- `015_availability_slots.sql` agrega `stores.timezone` (`VARCHAR(64) NOT NULL DEFAULT 'America/Argentina/Buenos_Aires'`) y crea `product_availability_slots` y `category_availability_slots` con sus CHECK nombrados, FK del dueño `ON DELETE CASCADE`, FK de tenant sin cascade, índices por dueño y `COMMENT ON` repetibles. El default completa las filas existentes sin migración de datos y la semilla de desarrollo no se rompe (usa listas de columnas explícitas). Usa `ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` y `COMMENT ON`, así que es idempotente y no toca los scripts anteriores.
- `016_product_prices.sql` crea `product_prices` y `product_price_slots` con sus CHECK nombrados (`ck_product_prices_amount`, `ck_product_prices_dates` y `ck_product_price_slots_schedule`), FK del dueño `ON DELETE CASCADE`, FK de tenant sin cascade, índices por dueño y `COMMENT ON` repetibles. No toca `products` ni migra `products.price` (F3-D-1) y no siembra datos. Usa `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` y `COMMENT ON`, así que es idempotente y no toca los scripts anteriores.
- `017_menus.sql` crea `menus`, `menu_stores`, `menu_items` y `product_store_sold_out` con sus CHECKs, FKs (`ON DELETE CASCADE` a los dueños, FK de tenant sin cascade), índices y `COMMENT ON` repetibles, salvo el de `uq_categories_tenant_name`, que agrega `018` (sección 7); valida colisiones de nombre de categoría por tenant (aborta con `RAISE EXCEPTION` si hay dos `lower(name)` iguales en un tenant); migra un menú por local con sus productos (mismo `product_id`/`sku`, `sort_order` preservado) y una fila de agotado por cada `is_available = false`; reemplaza `uq_categories_store_name` por `uq_categories_tenant_name`; quita `products.store_id`, `products.is_available`, `products.sort_order` y `categories.store_id`; siembra `menus:*` (root y owner) y `products:availability` (root, owner y employee). La migración está guardada por un chequeo de existencia de `products.store_id`, así que la segunda corrida no repite datos. **Se aplica a mano**, no con `db:apply`, porque la base de `backend/.env` es de desarrollo y `schema_versions` no es la fuente de verdad de lo aplicado. Orden: backup (`pg_dump -Fc`), `psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/017_menus.sql`, y **antes de desplegar el backend nuevo** (ya no lee `products.store_id` ni `is_available`); después se verifica un menú por local, `menu_items` igual a la cantidad de productos previos, `product_store_sold_out` igual a los `is_available = false` previos y que `products`/`categories` ya no tengan `store_id`. Correrlo dos veces no cambia nada. La semilla `database/seeds/dev_local1.sql` no se corrige: solo podría correrse antes de aplicar `017`, porque después falla al insertar `categories.store_id`, `products.store_id` y `products.sort_order`; sigue fuera de uso, como F3-N1.
- `018_menu_categories.sql` crea `menu_categories` con su CHECK nombrado (`ck_menu_categories_display_name`), FKs (`ON DELETE CASCADE` a `menus` y `categories`, FK de tenant sin cascade), índice `ix_menu_categories_category` y `COMMENT ON` repetibles; hace el backfill desde `menu_items` (una fila por categoría distinta, `sort_order = categories.sort_order` y `display_name = NULL`) con `ON CONFLICT (menu_id, category_id) DO NOTHING`; poda las filas huérfanas; y agrega el `comment on index uq_categories_tenant_name` pendiente. Tras el backfill, el cuerpo y el `ETag` del catálogo público no cambian (`COALESCE` degenera al nombre y orden del tenant). **Se aplica a mano antes de desplegar el backend nuevo**: backup (`pg_dump -Fc`) y `psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/018_menu_categories.sql`; verificaciones: `menu_categories` igual a la cantidad de pares distintos `(menu_id, category_id)` de `menu_items`, cero huérfanos y el mismo cuerpo/`ETag` del catálogo de cada local antes y después. Correrlo dos veces no cambia nada. E1 (`018` + backend) y E2 (backoffice mobile) se despliegan **juntas**, porque `PUT /menus/:id/items` no conserva la forma vieja.
- `019_option_groups.sql` crea `option_groups`, `options` y `product_option_groups` con sus CHECKs nombrados, FKs (`ON DELETE CASCADE` de `options` a su grupo; `CASCADE` a `products` y `RESTRICT` a `option_groups` en la asignación; FK de tenant sin cascade en las tres), índices y `COMMENT ON` repetibles; agrega a `order_items` las columnas `line_type` (default `'product'`), `parent_line_number`, `group_id`, `group_name` y `option_id` con sus CHECKs (`ck_order_items_line_type`, `ck_order_items_parent`, `ck_order_items_group_name`) y FKs (`fk_order_items_parent` compuesta y self-referencial `ON DELETE CASCADE` sobre `(order_id, parent_line_number)` → `(order_id, line_number)`; `fk_order_items_group` y `fk_order_items_option` con `ON DELETE SET NULL`); reemplaza los CHECKs `order_items_unit_price_check` → `ck_order_items_unit_price (unit_price >= 0)` y `order_items_quantity_check` → `ck_order_items_quantity (quantity >= 1)`; comenta las columnas nuevas (`product_name` pasa a ser el snapshot genérico y `unit_price`/`quantity` cambian de semántica); y siembra `option_groups:read/create/update/delete` para `root` y `owner`. Es aditivo en datos: no borra filas ni columnas, así que un pedido existente queda con `line_type = 'product'` y los campos nuevos en `NULL`.
  - **Prerrequisito:** `017` y `018` aplicados (F4/F4.1). `019` asume `menus`, `menu_categories` y el resto de las tablas.
  - **Nombres de constraint:** antes de correrlo, verificar en la base real que los CHECKs por defecto de `001` se llaman `order_items_unit_price_check` y `order_items_quantity_check` (`select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'order_items'::regclass;`). Si la base difiere, ajustar el `DROP CONSTRAINT IF EXISTS` del script antes de ejecutarlo. El script también elimina por si acaso los nombres nuevos (`ck_order_items_unit_price`, `ck_order_items_quantity`) para que la segunda corrida no falle al agregarlos.
  - **Se aplica a mano**, no con `db:apply`, con backup (`pg_dump -Fc`) y en una sola transacción: `psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/019_option_groups.sql`, **antes de desplegar el backend nuevo** (el backend ya escribe y lee las columnas nuevas).
  - **Verificaciones posteriores:** `select count(*) from option_groups;` da 0 (no siembra datos); `select count(*) from order_items where line_type <> 'product';` da 0 (los pedidos existentes quedan `product`); `pg_constraint` de `order_items` incluye `ck_order_items_unit_price`, `ck_order_items_quantity`, `ck_order_items_parent`, `ck_order_items_line_type`, `ck_order_items_group_name`, `fk_order_items_parent`, `fk_order_items_group` y `fk_order_items_option`, y ya no los dos nombres viejos; `select code from permissions where code like 'option_groups:%';` devuelve cuatro códigos; el cuerpo y el `ETag` del catálogo público de un local sin grupos asignados son idénticos antes y después (los grupos viajan como `[]`); correrlo una segunda vez no cambia nada.
  - **Deuda conocida:** la FK self-referencial `fk_order_items_parent` no tiene índice del lado que referencia (`order_id`, `parent_line_number`), y `order_items.group_id`/`order_items.option_id` tienen FK `ON DELETE SET NULL` sin índice; ver 6.6. El `COMMENT ON INDEX ix_product_option_groups_group` del script atribuye al índice también la lectura producto → grupos, que en realidad cubre la PK `(product_id, group_id)`; el script ya está aplicado y no se edita, así que la precisión queda en este documento.
- `020_combos.sql` agrega `products.product_type` (`VARCHAR(10) NOT NULL DEFAULT 'simple'`) con su CHECK nombrado `ck_products_product_type`; crea `combo_slots` y `combo_slot_items` con sus CHECKs nombrados (`ck_combo_slots_name`, `ck_combo_slots_kind`, `ck_combo_slots_min_select`, `ck_combo_slots_max_select`, `ck_combo_slots_min_le_max`, `ck_combo_slots_fixed_rule`, `ck_combo_slot_items_quantity`, `ck_combo_slot_items_price_delta`), FKs (`fk_combo_slots_combo` `ON DELETE CASCADE`; `fk_combo_slot_items_slot` `ON DELETE CASCADE`; `fk_combo_slot_items_product` `ON DELETE RESTRICT`; FK de tenant sin cascade en las dos), índices y `COMMENT ON` repetibles; y actualiza el comentario de `order_items.line_type` (repetible; **no** cambia la estructura de `order_items`). **No siembra permisos** (reutiliza `products:*`) ni datos: los productos existentes quedan `simple` por el default.
  - **Prerrequisito:** `017`, `018` y `019` aplicados (F4/F4.1/F5). `020` asume `order_items` con las columnas y constraints de `019`.
  - **Se aplica a mano**, no con `db:apply`, con backup (`pg_dump -Fc`) y en una sola transacción: `psql -h localhost -U postgres -d <db> -v ON_ERROR_STOP=1 --single-transaction -f database/scripts/020_combos.sql`, **antes de desplegar el backend nuevo** (el backend ya lee y escribe `product_type` y la estructura).
  - **Verificaciones posteriores:** `select count(*) from products where product_type <> 'simple';` da 0 (los productos existentes quedan `simple`); `select count(*) from combo_slots;` y `select count(*) from combo_slot_items;` dan 0 (no siembra datos); `pg_constraint` de `order_items` es **idéntico** a después de `019` (ninguna constraint nueva ni quitada); `select count(*) from order_items;` no cambia; el cuerpo y el `ETag` del catálogo público de un local sin combos son idénticos antes y después del script solo (los combos viajan como `combo: null` cuando se despliega el backend); correrlo una segunda vez no cambia nada.

- `023_order_fulfillment.sql` agrega a `stores` los modos (`dine_in_enabled` default `true`, `pickup_enabled` y `delivery_enabled` default `false`) y `shipping_amount` con sus CHECK (`ck_stores_shipping_amount` y `ck_stores_delivery_mode`), agrega a `orders` los campos de cumplimiento (`delivery_mode`, `table_number`, `delivery_address`, `delivery_floor`, `delivery_phone`, `shipping_amount`) con sus CHECK seguros frente a `NULL` (`ck_orders_delivery_mode`, `ck_orders_shipping_amount`, `ck_orders_delivery_envio_required`, `ck_orders_delivery_table`, `ck_orders_delivery_data`) y crea `store_hours` (6.28) con su CHECK `ck_store_hours_schedule`, FK `fk_store_hours_store` `ON DELETE CASCADE`, FK de tenant sin cascade e índice `ix_store_hours_store`. Usa `ADD COLUMN IF NOT EXISTS`, `DROP CONSTRAINT IF EXISTS` + `ADD CONSTRAINT`, `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` y `COMMENT ON` repetibles; no migra datos (las filas existentes quedan con los defaults de `stores` y los campos nuevos de `orders` en `NULL`, válidos para todos los CHECK). Se aplica antes de desplegar el backend que lee y escribe estas columnas.
- Cada script nuevo se verifica ejecutándolo dos veces sobre una base limpia y una base con datos: la segunda corrida no cambia nada.

## 9. Fuera de R1

Quedan para R2 y **no** se crean en `001_schema.sql`:

- Catálogo desde foto con IA (RF-015 a RF-017): sin tabla persistente; el borrador se confirma o se descarta.
- Varios locales con empleados (RF-003 ampliado, RF-008): `users_stores` ya existe; faltan endpoints y el filtro por locales asignados.
- Regeneración de token de pantalla: `screens.token` se reemplaza; `screen_id` no cambia.
- ~~Tenant suspendido con mensaje de mantenimiento (RF-035)~~: resuelto en R2 reutilizando `tenants.is_active` (`false` = suspendido); sin columna nueva ni script. El middleware responde 503 `TENANT_SUSPENDED`.
- ~~Panel root~~: **hecho en R2**. `root_audit_log` (sección 6.8, script 008) y los endpoints del panel (ver `docs/api.md`, secciones 3.2 a 3.5). Siguen fuera: métricas de pantallas (`GET /metrics/screens`) y despliegue productivo. Las métricas de ventas ya están implementadas: `users_permissions` (sección 6.7, script 007) y `GET /metrics/orders` (ver `docs/api.md`, sección 9.5); no se movieron a `001_schema.sql` porque la tabla se agregó en R2.
- Historial de estados (`order_status_history`), solo si el requerimiento lo exige.

## 10. Trazabilidad tabla a requerimiento

Requerimientos de R1: RF-001 a RF-007, RF-009 a RF-014, RF-018 a RF-034. En R2: RF-008, RF-015 a RF-017 y RF-035. Los RF que no tienen tabla propia se indican con el documento donde se cubren.

| Tabla / columna | RF que soporta |
| --- | --- |
| `tenants.slug`, `tenants.is_active` | RF-001, RF-002 |
| `tenants.last_order_number` | RF-030, RF-034 (número "Pedido #N") |
| `tenants.cash_enabled`, `tenants.mercadopago_enabled` (script 011) | Sin RF propio: medios de pago activos del comercio (HU-33) |
| `stores`, `stores.slug` | RF-003, RF-004, RF-025 |
| `stores.timezone` (script 015) | Sin RF propio: zona IANA del local para evaluar la disponibilidad del catálogo y del pedido (catálogo avanzado F2) |
| `stores.whatsapp_number` | RF-033, RF-029, RF-034 |
| `users`, `users_tenants`, `users_roles`, `users_stores` (existentes) | RF-005, RF-006, RF-009 (y RF-008 en R2) |
| `roles`, `permissions`, `roles_permissions` (existentes + semillas) | RF-007 |
| `categories` | RF-010, RF-026 |
| `products` | RF-011, RF-012, RF-013, RF-014, RF-026 |
| `media_items`, `playlists`, `playlist_items` | RF-018, RF-019, RF-023 (la versión se calcula desde sus filas), RF-024 |
| `screens` | RF-020, RF-021, RF-022, RF-023, RF-025 |
| `screen_playlists` | RF-019, RF-021, RF-023 (la versión incluye la agenda) |
| `orders` | RF-025, RF-028, RF-029, RF-030, RF-031, RF-032 |
| `orders.payment_*`, `orders.refunded_*` (script 011) | Sin RF propio: medio y estado del pago, quién y cuándo confirmó o reembolsó (HU-33) |
| `order_items` | RF-027, RF-030, RF-034 |
| `users_permissions` (R2, script 007) | Sin RF propio: habilita el permiso individual `metrics:read` de las métricas de ventas |
| `root_audit_log` (R2, script 008) | Sin RF propio: deja rastro de las acciones del `root` (panel y modo soporte) |
| `catalog_themes` (R2, script 009) | Sin RF propio: guarda el borrador y el publicado del tema visual del catálogo (HU-31) |
| `orders.created_by` (R2, script 010) | Sin RF propio: registra quién cargó la orden desde el backoffice (HU-32) |
| `mercadopago_connections` (script 012) | Sin RF propio: credenciales cifradas de Mercado Pago por comercio (HU-33, entrega 2) |
| `mercadopago_charges` (script 013) | Sin RF propio: checkout online de Mercado Pago vinculado a la orden (HU-33, entrega 3) |
| `mercadopago_charge_events` (script 013) | Sin RF propio: auditoría append-only de las respuestas de Mercado Pago, filtradas (HU-33, entrega 3) |
| `tags` (script 014) | Sin RF propio: lista cerrada de etiquetas de plataforma del producto (catálogo avanzado F1) |
| `product_tags` (script 014) | Sin RF propio: etiquetas asignadas a cada producto, aisladas por comercio (catálogo avanzado F1) |
| `product_availability_slots` (script 015) | Sin RF propio: franjas semanales de disponibilidad de un producto (catálogo avanzado F2) |
| `category_availability_slots` (script 015) | Sin RF propio: franjas semanales de una categoría que restringen a todos sus productos (catálogo avanzado F2) |
| `product_prices` (script 016) | Sin RF propio: precios condicionados por fechas y horario de un producto; el base sigue en `products.price` (catálogo avanzado F3) |
| `product_price_slots` (script 016) | Sin RF propio: franjas horarias de un precio condicionado (catálogo avanzado F3) |
| `menus` (script 017) | Sin RF propio: menú del tenant que elige qué productos se ofrecen (catálogo avanzado F4) |
| `menu_stores` (script 017) | Sin RF propio: asignación de menús a locales; un local tiene a lo sumo un menú (catálogo avanzado F4) |
| `menu_items` (script 017) | Sin RF propio: productos incluidos en un menú, con su orden (catálogo avanzado F4) |
| `product_store_sold_out` (script 017) | Sin RF propio: estado agotado por local; ausencia de fila = disponible (catálogo avanzado F4) |
| `menu_categories` (script 018) | Sin RF propio: orden y nombre propio de una categoría dentro de un menú (catálogo avanzado F4.1) |
| `option_groups` (script 019) | Sin RF propio: grupo reutilizable de variantes o modificadores con sus reglas mín/máx (catálogo avanzado F5) |
| `options` (script 019) | Sin RF propio: opción de un grupo, con recargo, predeterminada, cantidad máxima y activa (catálogo avanzado F5) |
| `product_option_groups` (script 019) | Sin RF propio: asignación de un grupo a un producto con su orden (catálogo avanzado F5) |
| `order_items` jerárquico (script 019) | RF-027, RF-030, RF-034: líneas hijas de opción con snapshot, sin cambiar el total como suma de líneas (catálogo avanzado F5) |
| `products.product_type` (script 020) | Sin RF propio: distingue el combo del producto común (catálogo avanzado F6) |
| `combo_slots` (script 020) | Sin RF propio: slots `fixed`/`choice` de un combo, con mín/máx y orden (catálogo avanzado F6) |
| `combo_slot_items` (script 020) | Sin RF propio: producto hijo de un slot con cantidad, recargo y opción preseleccionada (catálogo avanzado F6) |
| `order_items` con `combo_child` en uso (script 020, solo comentario) | RF-030, RF-034: líneas de hijo de combo con snapshot de nombre y recargo; el total sigue siendo la suma de todas las líneas (catálogo avanzado F6) |
| `stores` modos y `shipping_amount` (script 023) | Sin RF propio: modalidades habilitadas, costo fijo de envío o "a coordinar" (HU-45, entrega 2) |
| `store_hours` (script 023) | Sin RF propio: horarios de atención semanales del local; sin filas = siempre abierto (HU-45, entrega 2) |
| `orders.delivery_mode`, `table_number`, `delivery_*`, `shipping_amount` (script 023) | Sin RF propio: modalidad, mesa, datos de envío y snapshot del costo de envío del pedido (HU-45, entrega 2) |
| Sin tabla propia | RF-027 (el carrito vive en el cliente; se valida al crear el pedido, ver `docs/api.md`), RF-034 (el mensaje se arma al crear el pedido y no se guarda) |

## 11. Modelo anterior (EduKit) reemplazado

`database/modelo_relacional.sql` llegó desde `main` (PR #67) y modela el producto anterior: librerías, bibliotecas, productos con stock, órdenes de compra y donación, subpedidos, pagos, donaciones, comprobantes y auditoría.

Decisión: **queda reemplazado por este modelo en R1**.

- No se aplica ni se convierte a script versionado; nunca formó parte de `database/scripts/`, así que ninguna base lo tiene registrado en `schema_versions`.
- Las tablas equivalentes de Mostrador son `products`, `orders` y `order_items`, con `tenant_id` y sin stock, pagos ni donaciones (fuera de alcance).
- Se elimina del repositorio en el mismo cambio que agrega `001_schema.sql`.
- Si alguna base de desarrollo ya lo aplicó a mano, sus tablas (nombres en español) no chocan con las de R1 (nombres en inglés), pero conviene recrear esa base.
