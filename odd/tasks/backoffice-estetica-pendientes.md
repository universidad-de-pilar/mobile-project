# Backoffice visual redesign: pending verification

Status: open. Noted 2026-11-29.

## Context
The backoffice visual redesign is committed on `develop` (7898b91 to f16a138): shared admin components, catalog, product editor, orders, team (with its own routes), settings, screens (lists, media, schedule), login and tenants. Typecheck, ESLint and Jest (251 tests) passed on the final state; the views were checked in the browser at 1440 px, and some at 390 px.

## Pending
- [ ] Independent review of the whole change by the testing agent (AGENTS.md §4.6). Suggested model: `opencode-go/deepseek-v4.1-flash`.
- [ ] Employee role in a live session: catalog shows availability as a label (no switch) and rows do not open; team, screens and settings respect permissions.
- [ ] Tenants (`comercios`) with a root user: table, toggle and new tenant form. Not seen in the browser (no root credentials in dev).
- [ ] Mobile width (390 px): new employee and edit employee routes, searchable dropdown, screen detail and list detail.
- [ ] Android native build: none of the redesign was checked on a device or emulator.
- [ ] Each commit compiles on its own (only the final state was checked).

## Known observations (not fixed, pre-existing)
- Schedule dialog: the hour lists do not scroll to the selected hour.
- The `Toggle` switch does not expose its state to screen readers on web (`aria-checked` missing).
- The playlist list API returns every playlist at once; with tens of thousands the dropdown download is heavy (would need search or pagination in the backend).

## Dev data created during the work (local database only)
- Orders #2 to #6 in varied states.
- Employees Ana (active) and Bruno (inactive), password `Empleado-dev-2026!`.
- Screens "Entrada" and "Mostrador"; playlists "Promos del día" and "Desayunos"; a Mon-Fri 8:00-11:00 schedule on Entrada.
