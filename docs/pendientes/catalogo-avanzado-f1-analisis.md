# Catálogo avanzado, F1: análisis de etiquetas y alérgenos

Estado: análisis completo y decisiones aprobadas. Sin diseño ni aprobación de desarrollo. Plan general en `docs/pendientes/catalogo-avanzado.md`.

## Situación actual (verificada)

- `gluten_free` lo agrega `database/scripts/003_products_gluten_free_sku.sql:3`, ya aplicado en la base desplegada (`odd/tasks/productos-sin-tacc-sku.md:41`, 15 productos con el campo). Los scripts aplicados no se editan (el runner compara checksum: `backend/scripts/db/plan-scripts.ts:16-25`); el próximo script libre es `014`.
- Backend: entidad, repositorio, ORM, DTO de alta y edición, y catálogo público (`backend/src/products/**`).
- Catálogo público: `ETag` = SHA-1 del JSON completo y `Cache-Control: public, max-age=5` (`backend/src/products/api/public-catalog.controller.ts:10,26-35`). Cualquier campo nuevo cambia el `ETag` sin trabajo extra.
- Mobile: una sola insignia, imagen PNG fija `mobile/assets/images/frontend/sin-tacc.png` con `accessibilityLabel="Sin TACC"`, en la tarjeta (`product-card.tsx:40-48`, superpuesta en `grid` y junto al precio en el resto) y en la hoja de detalle (`product-detail-sheet.tsx:87-95`). El editor tiene un único interruptor "Sin TACC" (`product-editor.tsx:237-245`).
- Permisos de producto: `products:read|create|update|delete`; el test `backend/test/roles/route-permissions.spec.ts` exige permiso en toda ruta privada.
- El API no tiene consumidores fuera del repositorio: el proyecto está en desarrollo (confirmado por el usuario). El único consumidor es la app Expo del repositorio, que se actualiza en la misma entrega.
- Tope de 200 productos por local (`create-product.use-case.ts:7`); el impacto de un join extra en el catálogo público no está medido.

Deuda de documentación encontrada:

- `docs/api.md:541-542` lista `sku` y `gluten_free` dentro de `POST /categories` (copiados por error).
- La tabla 6.2 de `docs/modelo-datos.md` no lista `sku` ni `gluten_free`.

## D5: lista cerrada o definida por cada tenant

| Alternativa | Esfuerzo | Resumen |
| --- | --- | --- |
| A. Lista cerrada en código | S | Mínimo, pero agregar una etiqueta obliga a cambiar backend y app, y el contrato cambia si luego se abre a tenants. |
| B. Definidas por cada tenant | M-L | CRUD, permiso, pantalla, texto libre en el catálogo público, riesgo de afirmaciones de alérgenos hechas por el comercio y de contraste. |
| C. Híbrida (recomendada) | S+ | Lista cerrada de plataforma guardada en una tabla `tags`, con códigos estables (`sin_tacc`, `vegano`, `vegetariano`, `picante`, `nuevo`, `mas_vendido`). El catálogo público envía los códigos por producto y los metadatos (nombre, icono, color) de las etiquetas usadas. Sin CRUD ni permisos nuevos; puede abrirse a tenants después sin cambiar el contrato. |

Estado: APROBADA la opción C.

## Otras decisiones que surgen del análisis (APROBADAS con D5)

| Decisión | Recomendación |
| --- | --- |
| Tabla `tags` global (como `permissions`) o sembrada por tenant | Global, documentada como excepción a "toda tabla de negocio lleva `tenant_id`"; `product_tags` sí lleva `tenant_id`. |
| Compatibilidad de `gluten_free` | Sin ventana de compatibilidad: no hay consumidores externos. Se quita del contrato en F1 y la columna se elimina en el script `014` después de pasar sus datos a `sin_tacc`. |
| Etiquetas en la tarjeta | Tope en la tarjeta y todas en la hoja de detalle; definir la cantidad en el diseño. |
| Tope de etiquetas por producto | 5. |
| Iconos y colores | Iconos de una lista permitida y colores de tokens del tema, nunca valores libres. `sin_tacc` conserva su imagen actual. |
| "Nuevo" y "más vendido" | Manuales en F1; calcularlos requiere datos de ventas. |
| Etiquetas en categorías | Fuera de F1. |
| Desactivar una etiqueta | Deja de ofrecerse en el editor; los productos que la tienen la siguen mostrando; no se borra si está en uso. |

## Contratos afectados

- Base de datos: tablas `tags` y `product_tags` (de `product_id` y `tenant_id`, nunca de `store_id`, por D2) en el script `014`, con paso de `gluten_free = true` a `sin_tacc` y eliminación de la columna `gluten_free`.
- API de backoffice: `tags` en la respuesta del producto y en `POST` y `PATCH /products`; sale `gluten_free`.
- API pública: `tags` por producto y metadatos de etiquetas; sale `gluten_free`.
- Mobile: tipos de `api.ts` y `admin-api.ts`, `catalog-view.tsx`, `product-card.tsx`, `product-detail-sheet.tsx`, `product-editor.tsx`; la vista previa del tema hereda el cambio.

## Criterios de aceptación preliminares

1. Script `014` idempotente: crea las tablas, siembra la lista, pasa `gluten_free = true` a `sin_tacc` y elimina la columna `gluten_free`; correrlo dos veces no cambia nada y no se toca ningún script anterior.
2. Toda lectura y escritura de etiquetas filtra por `tenant_id`; un producto de otro tenant responde 404.
3. `POST` y `PATCH /products` aceptan y devuelven `tags`; código desconocido, repetido o por encima del tope responde 400.
4. El catálogo público incluye las etiquetas; el `ETag` cambia cuando cambian; el 304 y el `Cache-Control` se mantienen.
5. Tarjeta y hoja de detalle muestran las etiquetas con etiqueta accesible, sin romper el diseño a 360 px en las cuatro variantes de tarjeta.
6. El editor de producto guarda las etiquetas en el mismo envío.
7. Tests de backend y mobile actualizados y en verde; `docs/api.md`, `docs/modelo-datos.md` (con la corrección de la tabla 6.2) y `docs/testing.md` actualizados.
