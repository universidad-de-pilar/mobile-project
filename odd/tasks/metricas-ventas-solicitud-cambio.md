# Change request: sales metrics (issue draft)

Draft ready to paste into GitHub. The issue was **not** created. Label: `cambio` (the control rule is in `docs/planificacion.md`, line 263).

- **Proposed title:** `CAMBIO: métricas de ventas en el backoffice (propuesta RF-038)`
- **Label:** `cambio`
- **Proposed release:** R2

## Contexto y motivación

El dueño necesita entender cómo vende el local sin revisar pedido por pedido: cuánto vendió en un período, a qué horas se vende más, qué productos salen más, cuánto tarda la entrega y cuántos pedidos se cancelan. Hoy `GET /orders` solo lista pedidos paginados y las métricas no se pueden calcular en el cliente sin traer toda la historia.

La funcionalidad ya está implementada en `develop` (backend, script SQL y app) y documentada en `docs/api.md` (sección 9.5), `docs/funcional.md` (HU-26) y `docs/testing.md` (TC-245 a TC-251), pero **no tiene RF**: se construyó por pedido directo del usuario y queda fuera de la tabla de requerimientos hasta que esta solicitud se apruebe.

## Alcance propuesto

- Endpoint `GET /metrics/orders` (permiso `metrics:read`): agregados por local y período con zona horaria IANA, comparación contra la misma porción del período anterior, ventas por día y por hora, origen QR/sin QR, top 10 de productos y resumen (ventas, ingresos, ticket promedio, cancelación, tiempo de entrega).
- Permiso individual `metrics:read` por persona (`users_permissions`) y `PUT /employees/:id/metrics` para habilitarlo o revocarlo; `root` y `owner` lo tienen por rol.
- Pantalla "Ventas" en el backoffice con períodos Hoy, 7 días y 30 días, sin nuevas dependencias.

Fuera de alcance: métricas de pantallas (`GET /metrics/screens`), exportación de reportes, comparación entre locales y métricas por etapa del pedido (requeriría `order_status_history`).

## Requerimiento propuesto

- **ID:** RF-038 (siguiente libre después de RF-037; verificado en `docs/funcional.md` y `docs/requerimientos.xlsx`).
- **Enunciado propuesto:** "El dueño debe poder consultar las métricas de venta de un local por período y zona horaria, y habilitar ese acceso a empleados puntuales."
- **Prioridad propuesta:** media. **Release:** R2.

## Impacto

- **Alcance y planificación:** agrega un requerimiento y una historia (HU-26) fuera de la línea base; no desplaza entregables de R1. Debe reflejarse en `docs/requerimientos.xlsx` (RF-038, HU-26, estimación PERT y columna Release) y en `docs/planificacion.md` (EDT y Gantt de R2) cuando se apruebe.
- **Contrato de API:** dos endpoints nuevos (`GET /metrics/orders`, `PUT /employees/:id/metrics`) y un campo nuevo en `Employee` (`permissions`), ya documentados en `docs/api.md`. No rompe contratos existentes.
- **Base de datos:** tabla `users_permissions` y semilla del permiso `metrics:read` (script idempotente `007_metrics_permissions.sql`). No modifica tablas existentes. Requiere `npm run db:apply`.
- **Seguridad:** nuevo permiso que puede ser de rol o individual; el aislamiento por tenant se mantiene (404 para local de otro tenant o no asignado).
- **Pruebas:** 7 casos nuevos (TC-245 a TC-251). Pendiente supertest con base, verificación de agregados contra Neon y el caso de carga (RNF-003).
- **Documentación:** `docs/funcional.md` (HU-26), `docs/api.md` (9.5, 12, 13, 14 y 15), `docs/modelo-datos.md` (6.7 y script 007) y `docs/testing.md`.

## Criterios de aceptación

1. `root` y `owner` ven la pestaña Ventas; un `employee` sin habilitación individual no la ve y `GET /metrics/orders` le responde 403.
2. El dueño habilita o revoca "Ver métricas" por empleado de forma idempotente; el backend aplica el cambio de inmediato (el cliente lo refleja al recargar la sesión).
3. `GET /metrics/orders` exige `store_id`, `from` y `to` como instantes ISO 8601 con offset, y `tz` IANA; rechaza rangos de más de 366 días, rangos invertidos y zonas desconocidas con 400.
4. Las ventas excluyen las canceladas; la tasa de cancelación usa todos los pedidos del período y el tiempo de entrega solo los entregados.
5. La comparación usa la misma porción transcurrida del período anterior (por ejemplo, hoy hasta las 11:00 contra ayer hasta las 11:00).
6. Un local de otro tenant o no asignado responde 404, igual que uno inexistente.
7. Los importes y proporciones viajan como cadena decimal; los agregados no computables son `null` y los arreglos de detalle son dispersos.
8. Los casos TC-245 a TC-251 quedan registrados y verificados contra una base real, con el script 007 aplicado.

## Referencias

- Diseño aprobado: `odd/tasks/metricas-ventas.md` (decisiones y desvíos).
- Contrato: `docs/api.md`, sección 9.5 (endpoint), 4.1 (`PUT /employees/:id/metrics`) y 12 (`metrics:read`).
- Modelo: `docs/modelo-datos.md`, sección 6.7 (`users_permissions`).
- Historia: `docs/funcional.md`, HU-26.
- Pruebas: `docs/testing.md`, TC-245 a TC-251.
- Regla de control de alcance: `docs/planificacion.md`, línea 263.
