import { keepOrderable, type AvailabilityContext } from '@/lib/admin-order-rules';
import { MAX_LINES, addLine, changeQuantity, removeLine, type CartLine } from '@/lib/cart-rules';
import type { AvailabilitySlot } from '@/lib/availability-rules';

type LineProduct = { product_id: string; name: string; price: string; image_url: string | null };
type OrderableProduct = {
  product_id: string;
  is_available: boolean;
  category_id?: string;
  slots?: AvailabilitySlot[];
};

export type NewOrderState = { lines: CartLine[]; error: string | null };

export type NewOrderAction =
  /** `price`: precio vigente a congelar; si falta, el base del producto. */
  | { type: 'setQuantity'; product: LineProduct; price?: string; quantity: number }
  | { type: 'changeQuantity'; productId: string; quantity: number }
  | { type: 'remove'; productId: string }
  | { type: 'keepOrderable'; products: OrderableProduct[]; availability: AvailabilityContext }
  | { type: 'setError'; error: string | null }
  | { type: 'reset' };

export const initialNewOrder: NewOrderState = { lines: [], error: null };

export const MAX_LINES_MESSAGE = `Podés cargar hasta ${MAX_LINES} productos distintos por orden.`;

/** Carrito del alta de órdenes. Cada cambio de líneas limpia el error; `keepOrderable` lo conserva (mensaje del 409). */
export function newOrderReducer(state: NewOrderState, action: NewOrderAction): NewOrderState {
  switch (action.type) {
    case 'setQuantity': {
      const { product, price, quantity } = action;
      const exists = state.lines.some((l) => l.productId === product.product_id);
      if (exists) return { lines: changeQuantity(state.lines, product.product_id, quantity), error: null };
      if (quantity < 1) return { ...state, error: null };
      // El priceCents se congela con el precio vigente que calcula el alta; el servidor recalcula igual.
      const added = addLine(state.lines, price ? { ...product, price } : product, quantity);
      return added.rejected ? { lines: state.lines, error: MAX_LINES_MESSAGE } : { lines: added.lines, error: null };
    }
    case 'changeQuantity':
      return { lines: changeQuantity(state.lines, action.productId, action.quantity), error: null };
    case 'remove':
      return { lines: removeLine(state.lines, action.productId), error: null };
    case 'keepOrderable':
      return { ...state, lines: keepOrderable(state.lines, action.products, action.availability) };
    case 'setError':
      return { ...state, error: action.error };
    case 'reset':
      return initialNewOrder;
  }
}
