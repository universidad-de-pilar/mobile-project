import { toHourMinute } from "src/content/domain/playlist.repository";
import type { ScheduleRow } from "./screen.repository";

// Los helpers puros viven en shared para que productos y categorias los reutilicen; aqui se reexportan.
export { findOverlap, isValidSlot, slotsOverlap } from "src/shared/domain/schedule";

// days is a weekday bitmask (Mon=1 ... Sun=64); start/end are "HH:MM" and never cross midnight.
export interface Slot { playlist_id: string; days: number; start: string; end: string }

// Rows come ordered by start time and days; the default (days NULL) is split from the slots.
export const splitSchedule = (rows: ScheduleRow[]) => ({
    defaultRow: rows.find((row) => row.days === null) ?? null,
    slotRows: rows.filter((row) => row.days !== null).map((row) => ({
        playlist_id: row.playlist_id,
        playlist_name: row.playlist_name,
        days: row.days as number,
        start: toHourMinute(row.start_time) as string,
        end: toHourMinute(row.end_time) as string,
    })),
});
