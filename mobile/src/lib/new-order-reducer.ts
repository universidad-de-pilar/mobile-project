import { keepOrderable, type AvailabilityContext } from '@/lib/admin-order-rules';
import { MAX_LINES, addLine, changeQuantity, lineKey, removeLine, type CartLine } from '@/lib/cart-rules';
import type { AvailabilitySlot } from '@/lib/availability-rules';
import type { ComboChildSelection } from '@/lib/combo-rules';
import { keepValidConfigurations, type OptionGroupRef, type OptionSelection } from '@/lib/option-rules';

type LineProduct = { product_id: string; name: string; price: string; image_url: string | null };
type OrderableProduct = {
  product_id: string;
  sold_out?: boolean;
  category_id?: string;
  slots?: AvailabilitySlot[];
};

export type NewOrderState = { lines: CartLine[]; error: string | null };

export type NewOrderAction =
  /** Producto sin grupos: `price` es el vigente a congelar; si falta, el base del producto. */
  | { type: 'setQuantity'; product: LineProduct; price?: string; quantity: number }
  /** Producto con opciones o combo: `price` ya trae los recargos sumados (base + deltas + hijos). */
  | {
      type: 'addConfigured';
      product: LineProduct;
      price: string;
      quantity: number;
      options: OptionSelection[];
      children?: ComboChildSelection[];
    }
  | { type: 'changeQuantity'; key: string; quantity: number }
  | { type: 'remove'; key: string }
  | { type: 'keepOrderable'; products: OrderableProduct[]; availability: AvailabilityContext }
  /** Tras un 409 con una opción desactivada: quita las líneas que ya no se pueden pedir. */
  | { type: 'keepValid'; products: { product_id: string; option_groups?: OptionGroupRef[] }[] }
  | { type: 'setError'; error: string | null }
  | { type: 'reset' };

export const initialNewOrder: NewOrderState = { lines: [], error: null };

export const MAX_LINES_MESSAGE = `Podés cargar hasta ${MAX_LINES} líneas por orden.`;

/** Carrito del alta de órdenes. Cada cambio de líneas limpia el error; `keepOrderable` lo conserva (mensaje del 409). */
export function newOrderReducer(state: NewOrderState, action: NewOrderAction): NewOrderState {
  switch (action.type) {
    case 'setQuantity': {
      const { product, price, quantity } = action;
      const exists = state.lines.some((l) => lineKey(l) === product.product_id);
      if (exists) return { lines: changeQuantity(state.lines, product.product_id, quantity), error: null };
      if (quantity < 1) return { ...state, error: null };
      // El priceCents se congela con el precio vigente que calcula el alta; el servidor recalcula igual.
      const added = addLine(state.lines, price ? { ...product, price } : product, quantity);
      return added.rejected ? { lines: state.lines, error: MAX_LINES_MESSAGE } : { lines: added.lines, error: null };
    }
    case 'addConfigured': {
      const { product, price, quantity, options, children = [] } = action;
      const added = addLine(state.lines, { ...product, price }, quantity, options, children);
      return added.rejected ? { lines: state.lines, error: MAX_LINES_MESSAGE } : { lines: added.lines, error: null };
    }
    case 'changeQuantity':
      return { lines: changeQuantity(state.lines, action.key, action.quantity), error: null };
    case 'remove':
      return { lines: removeLine(state.lines, action.key), error: null };
    case 'keepOrderable':
      return { ...state, lines: keepOrderable(state.lines, action.products, action.availability) };
    case 'keepValid':
      return { ...state, lines: keepValidConfigurations(state.lines, action.products) };
    case 'setError':
      return { ...state, error: action.error };
    case 'reset':
      return initialNewOrder;
  }
}
