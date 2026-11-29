# Backoffice: sales metrics screen

Status: **implemented** (2026-11-29, branch `develop`). Pending: apply script 007 to the database and run the manual verification against real data. Original note: backlog, 2026-11-29.

## Objective
Give the owner a dedicated backoffice screen ("Ventas") with sales metrics per store and period.

## Why
Requested by the user. It is kept separate from "Órdenes" on purpose: Órdenes is operational (what to attend now, 15 s polling, per-order actions); metrics are analytical (periods, aggregates, no actions).

## Approved decisions
- Visibility: `root` and `owner` by role; employees only with an individual `metrics:read` grant.
- Per-person permissions: `users_permissions` table (tenant scoped) and a "Ver métricas" toggle per employee in Equipo.
- Time zone: the client sends an IANA `tz` and the backend groups with `AT TIME ZONE`; there is no time zone column.
- "Sale" = `status <> 'cancelada'`. The cancellation rate is computed over all orders in the period and the average delivery time only over `entregada`.
- Comparison: the same elapsed slice of the previous period (`from - len` to `edge - len`, with `edge = min(to, now)`), computed on the server with an injectable `now`.
- UI periods: Today, 7 days and 30 days. API maximum range: 366 days.
- Charts with React Native `View`; no new dependencies.

## Implementation
- Backend `backend/src/metrics` (api/ application/ domain/ infraestructure/ convention): `GET /metrics/orders` with `@RequirePermissions('metrics:read')`, a DTO with UUID, strict ISO 8601 with offset and non-empty `tz`, the errors `INVALID_RANGE`, `INVALID_TIME_ZONE` and `STORE_NOT_FOUND`, and a repository with parameterized SQL that filters `tenant_id` in every query, including the `order_items` `JOIN`.
- Permissions: `database/scripts/007_metrics_permissions.sql` (idempotent) seeds `metrics:read`, grants it to `root` and `owner`, and creates `users_permissions` with its index and comments. `getPermissionCodesByUserId` merges role permissions with direct ones through `mergePermissionCodes`.
- Employees: `PUT /employees/:id/metrics` (`{ enabled }`, `employees:update`, `EMPLOYEE_NOT_FOUND`, `EMPLOYEE_NOT_EDITABLE`, idempotent) and a `permissions` field in the `Employee` returned by the API.
- Mobile: Ventas tab gated by `metrics:read` and its per-tenant mirror; cards with variation, bars by hour and by day, origin and product tables; "Ver métricas" toggle in the employee editor; `getSalesMetrics`/`setEmployeeMetrics` client and pure rules in `mobile/src/lib/metrics-rules.ts` with tests.

## Deviations from the approved design
- The "Ver métricas" toggle ended up in the **employee editor** (`employee-editor.tsx`), not in the list row: the editor is already where stores and status are edited.
- The screen reloads on **focus** (`useFocusEffect`) in addition to the "Actualizar" button; it stays without polling and without `RefreshControl`.
- On wide screens the content uses **two columns** (`useWide`): charts and tables side by side.
- The previous-period slice clamps the upper edge to `max(min(to, now), from)` so that a future range leaves the previous window empty instead of inverted.
- `fillDays` was added in `metrics-rules.ts` (it was not in the design) to fill the local days of the range with zero; `fillHours` does the same for the 24 hours.

## Pending
- Apply script 007 with `npm run db:apply` (from `backend/`, with `.env` pointing to the development database) before using the screen; without the `users_permissions` table, reading employees and the permission fail.
- Verify the aggregates against Neon in **read-only** mode and with user authorization: totals, comparison, details and tenant isolation.
- Open the change request on GitHub (draft ready in `odd/tasks/metricas-ventas-solicitud-cambio.md`, label `cambio`) and assign an RF once approved.
- D6 limitation: the client reflects a permission change only when `/me` is loaded again (new session); the backend applies the 403 immediately (`docs/api.md`, section 15, row 11).
- supertest with a database for the SQL aggregates and TC-251 load test (k6) are still pending.

## Files
- `backend/src/metrics/**`, `backend/src/employees/**`, `backend/src/roles/**`, `backend/src/app.module.ts`.
- `database/scripts/007_metrics_permissions.sql`.
- `mobile/src/app/admin/(tabs)/ventas.tsx`, `mobile/src/app/[tenantSlug]/admin/(tabs)/ventas.tsx`, `mobile/src/components/admin/{metric-card,bar-chart,employee-editor}.tsx`, `mobile/src/lib/{admin-api,metrics-rules}.ts`.
- `backend/test/metrics/**`, `backend/test/employees/set-metrics.use-case.spec.ts`, `backend/test/roles/*.spec.ts`, `mobile/src/lib/metrics-rules.test.ts`.
- `docs/api.md`, `docs/modelo-datos.md`, `docs/funcional.md`, `docs/testing.md`.
