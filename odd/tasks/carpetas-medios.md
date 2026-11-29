# Backoffice: folders in "Imágenes y videos"

Status: backlog (not started). Noted 2026-11-29.

## Objective
Let the owner group media (images and videos) into logical folders in the backoffice library.

## Why
Requested by the user. With many files the flat grid of "Imágenes y videos" is hard to browse.

## Current state (verified)
- `media_items` has no grouping field (`docs/modelo-datos.md` §6.3); the library is listed per tenant, newest first (`ix_media_items_tenant_created`).
- Playlists reference media by `media_id`; folders would be only an organization aid and must not affect playlists or the player.

## Likely scope (to be confirmed in analysis and design)
- DB: new `media_folders` table (tenant scoped, name) and nullable `folder_id` on `media_items`, via a new idempotent script in `database/scripts/`.
- API: create, rename and delete folders; move media between folders; filter the media list by folder.
- Backoffice: folder navigation in "Imágenes y videos" and a "move to folder" action.

## Open decisions
- Flat folders only, or nested.
- What happens to the files when a folder is deleted (move to root vs block if not empty).
- Permissions (reuse `content:*` or new codes).
- Whether a file can belong to more than one folder (folder vs tag).
- Folder name uniqueness per tenant.

## Constraints
- API contract and schema change: needs analysis, design and explicit user approval before code (AGENTS.md §4.4, §5.1).
