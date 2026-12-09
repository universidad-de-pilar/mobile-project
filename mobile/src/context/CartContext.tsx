import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import {
  addLine,
  changeQuantity,
  comboChildGroups,
  configuredComboUnitCents,
  parseCart,
  reevaluatePrices,
  removeLine,
  totalCents,
  type CartLine,
} from '@/lib/cart-rules';
import type { PublicCatalog, PublicProduct } from '@/lib/api';
import type { ComboChildSelection } from '@/lib/combo-rules';
import type { OptionSelection } from '@/lib/option-rules';
import { resolveTenantSlug } from '@/lib/tenant';

type CartContextValue = {
  lines: CartLine[];
  totalCents: number;
  itemCount: number;
  /** Real store name once the layout loaded it; null until then. */
  storeName: string | null;
  setStoreName: (name: string | null) => void;
  /** Business name; null until the layout loaded it. */
  tenantName: string | null;
  setTenantName: (name: string | null) => void;
  /** Scopes the cart to a store and restores its saved lines. Call from the store route. */
  bindStore: (storeSlug: string) => void;
  /** Devuelve false cuando el carrito rechazó el producto por el tope de 50 líneas. */
  addProduct: (
    product: PublicProduct,
    quantity?: number,
    options?: OptionSelection[],
    children?: ComboChildSelection[],
  ) => boolean;
  /** Reescribe `priceCents` con el vigente del catálogo; misma referencia si no cambia. */
  syncPrices: (catalog: PublicCatalog | null, now: Date) => void;
  /** Clave de la línea (producto + configuración). */
  setQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
};

const CartContext = createContext<CartContextValue | undefined>(undefined);

const storageKey = (storeSlug: string) => `cart:${resolveTenantSlug() ?? '-'}:${storeSlug}`;

// ponytail: native carts live in memory and are lost on app restart; use AsyncStorage if native persistence is needed
const storage = {
  load(storeSlug: string): CartLine[] {
    if (Platform.OS !== 'web') return [];
    try {
      return parseCart(window.localStorage.getItem(storageKey(storeSlug)));
    } catch {
      return [];
    }
  },
  save(storeSlug: string, lines: CartLine[]) {
    if (Platform.OS !== 'web') return;
    try {
      window.localStorage.setItem(storageKey(storeSlug), JSON.stringify(lines));
    } catch {}
  },
};

export function CartProvider({ children }: { children: ReactNode }) {
  const [storeSlug, setStoreSlug] = useState<string | null>(null);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [storeName, setStoreName] = useState<string | null>(null);
  const [tenantName, setTenantName] = useState<string | null>(null);
  const boundSlug = useRef<string | null>(null);

  useEffect(() => {
    if (storeSlug) storage.save(storeSlug, lines);
  }, [storeSlug, lines]);

  const bindStore = useCallback((slug: string) => {
    if (slug === boundSlug.current) return;
    boundSlug.current = slug;
    setStoreSlug(slug);
    setStoreName(null);
    setTenantName(null);
    setLines(storage.load(slug));
  }, []);

  const addProduct = useCallback(
    (product: PublicProduct, quantity = 1, options: OptionSelection[] = [], children: ComboChildSelection[] = []) => {
      // El monto que congela la línea es la base viva + los recargos elegidos (RNF-001: el servidor recalcula).
      // Los grupos de los hijos viajan inline en la estructura del combo (F6-N8).
      const unitCents = configuredComboUnitCents(
        product.price,
        product.option_groups,
        options,
        product.combo,
        children,
        comboChildGroups(product.combo),
      );
      const priced = {
        product_id: product.product_id,
        name: product.name,
        price: (unitCents / 100).toFixed(2),
        image_url: product.image_url,
      };
      const result = addLine(lines, priced, quantity, options, children);
      setLines(result.lines);
      return !result.rejected;
    },
    [lines],
  );

  // El updater funcional ve las líneas más recientes; si el precio no cambió,
  // `reevaluatePrices` devuelve la misma referencia y React no re-renderiza.
  const syncPrices = useCallback((catalog: PublicCatalog | null, now: Date) => {
    if (!catalog) return;
    setLines((current) => reevaluatePrices(current, catalog, now));
  }, []);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      totalCents: totalCents(lines),
      itemCount: lines.reduce((sum, l) => sum + l.quantity, 0),
      storeName,
      setStoreName,
      tenantName,
      setTenantName,
      bindStore,
      addProduct,
      syncPrices,
      setQuantity: (key, q) => setLines((cur) => changeQuantity(cur, key, q)),
      removeItem: (key) => setLines((cur) => removeLine(cur, key)),
      clearCart: () => setLines([]),
    }),
    [lines, storeName, tenantName, bindStore, addProduct, syncPrices],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart debe utilizarse dentro de CartProvider');
  return context;
}
