# Backoffice: sales metrics screen

Status: backlog (not started). Noted 2026-11-29.

## Objective
Give the owner a separate backoffice screen ("Ventas" / "Resumen") with sales metrics per store and period.

## Why
Requested by the user. Kept out of "Órdenes" on purpose: Órdenes is operational (what to attend now, 15 s polling, per-order actions); metrics are analytical (periods, aggregates, no actions) and probably owner-only.

## Candidate metrics
- Number of sales and total revenue per period (today, week, month), compared to the previous period.
- Sales history (per day).
- Best-selling products (by quantity and by revenue).
- Average ticket (revenue / orders).
- Sales by hour of day (peak hours).
- Cancellation rate.
- Sales by origin: each screen's QR vs no QR (measures whether the screens drive sales).
- Delivery time for delivered orders: `status_changed_at - created_at` (valid only for `entregada`, because only the last status change is stored; per-stage times would need `order_status_history`).

## Known constraints
- The API only lists orders paginated (20 per page). Metrics must not be computed in the client: a new backend endpoint must return pre-aggregated values (SQL aggregates; `ix_orders_store_created` covers store + date range).
- New endpoint = API contract change and probably a new permission: needs analysis, design and approval.
- Operational alerts (e.g. "orders in `generada` for more than 15 min", `docs/indicadores.md`) belong in Órdenes, not here.

## Open decisions
- Who can see it (owner only, or employees too).
- Periods and time zone handling (store local day, as `todayRange` does today).
- Whether delivery time is enough without a status history table.
