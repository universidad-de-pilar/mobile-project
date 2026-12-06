import type { SelectOption } from '@/lib/select-rules';

/** Zona por defecto si el local no se puede leer; es el mismo default de la base. */
export const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

/**
 * Lista curada de zonas IANA de América para el selector de Ajustes. Es solo UX:
 * el servidor acepta cualquier zona IANA válida (`isValidTimeZone`) y es la validación final.
 */
export type TimeZoneOption = { tz: string; label: string };

export const TIME_ZONES: readonly TimeZoneOption[] = [
  { tz: 'America/Argentina/Buenos_Aires', label: 'Buenos Aires' },
  { tz: 'America/Argentina/Cordoba', label: 'Córdoba (AR)' },
  { tz: 'America/Argentina/Mendoza', label: 'Mendoza' },
  { tz: 'America/Argentina/Salta', label: 'Salta' },
  { tz: 'America/Argentina/Tucuman', label: 'Tucumán' },
  { tz: 'America/Argentina/Catamarca', label: 'Catamarca' },
  { tz: 'America/Argentina/Jujuy', label: 'Jujuy' },
  { tz: 'America/Argentina/La_Rioja', label: 'La Rioja (AR)' },
  { tz: 'America/Argentina/Rio_Gallegos', label: 'Río Gallegos' },
  { tz: 'America/Argentina/Ushuaia', label: 'Ushuaia' },
  { tz: 'America/Montevideo', label: 'Montevideo' },
  { tz: 'America/Santiago', label: 'Santiago de Chile' },
  { tz: 'America/Sao_Paulo', label: 'San Pablo' },
  { tz: 'America/Bahia', label: 'Bahía (BR)' },
  { tz: 'America/Belem', label: 'Belém' },
  { tz: 'America/Fortaleza', label: 'Fortaleza' },
  { tz: 'America/Recife', label: 'Recife' },
  { tz: 'America/Manaus', label: 'Manaos' },
  { tz: 'America/Asuncion', label: 'Asunción' },
  { tz: 'America/La_Paz', label: 'La Paz' },
  { tz: 'America/Lima', label: 'Lima' },
  { tz: 'America/Bogota', label: 'Bogotá' },
  { tz: 'America/Caracas', label: 'Caracas' },
  { tz: 'America/Guayaquil', label: 'Guayaquil' },
  { tz: 'America/Panama', label: 'Panamá' },
  { tz: 'America/Costa_Rica', label: 'San José (CR)' },
  { tz: 'America/Guatemala', label: 'Ciudad de Guatemala' },
  { tz: 'America/El_Salvador', label: 'San Salvador' },
  { tz: 'America/Tegucigalpa', label: 'Tegucigalpa' },
  { tz: 'America/Managua', label: 'Managua' },
  { tz: 'America/Mexico_City', label: 'Ciudad de México' },
  { tz: 'America/Tijuana', label: 'Tijuana' },
  { tz: 'America/Havana', label: 'La Habana' },
  { tz: 'America/Santo_Domingo', label: 'Santo Domingo' },
];

/** Nombre corto de la zona; una zona fuera de la lista se muestra por su identificador. */
export const timeZoneLabel = (tz: string) => TIME_ZONES.find((option) => option.tz === tz)?.label ?? tz;

/**
 * Opciones del selector: la lista curada más la zona actual del local y la del
 * dispositivo si no están (el local puede tener una zona fuera de la lista).
 */
export function timeZoneOptions(deviceTz?: string, currentTz?: string): SelectOption[] {
  const options: SelectOption[] = TIME_ZONES.map(({ tz, label }) => ({ id: tz, label }));
  const ids = new Set(options.map((option) => option.id));
  const add = (tz: string, suffix: string) => {
    if (!tz || ids.has(tz)) return;
    ids.add(tz);
    options.push({ id: tz, label: `${timeZoneLabel(tz)} (${suffix})` });
  };
  add(currentTz ?? '', 'actual');
  add(deviceTz ?? '', 'dispositivo');
  return options;
}
