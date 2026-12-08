/**
 * Módulo hoja de montos editables: lo comparten `product-rules` y `option-rules`
 * (F5) sin que ambos se importen entre sí.
 */

const WHOLE = String.raw`(\d{1,3}(?:\.\d{3})+|\d+)`;
const WITH_COMMA = new RegExp(String.raw`^${WHOLE},(\d{1,2})$`);
const INTEGER = new RegExp(`^${WHOLE}$`);
const DOT_DECIMAL = /^(\d+)\.(\d{1,2})$/;
export const MAX_PRICE = 9999999.99;

/** Monto editable (`8.500,50`); 0 también es válido: un recargo de opción puede ser 0. */
export const parseMoney = (input: string): string | null => {
  const text = input.trim();
  let whole: string;
  let cents = '';
  const comma = WITH_COMMA.exec(text);
  const integer = INTEGER.exec(text);
  const dot = DOT_DECIMAL.exec(text);
  if (comma) [, whole, cents] = comma;
  else if (integer) whole = integer[1];
  else if (dot) [, whole, cents] = dot;
  else return null;
  const value = `${whole.replace(/\./g, '')}.${cents.padEnd(2, '0')}`;
  const n = Number(value);
  return n >= 0 && n <= MAX_PRICE ? value : null;
};

/** Monto de un campo de precio: debe ser mayor que 0. */
export function parsePrice(input: string): string | null {
  const value = parseMoney(input);
  return value !== null && Number(value) > 0 ? value : null;
}

export const priceToInput = (price: string) => price.replace('.', ',');
