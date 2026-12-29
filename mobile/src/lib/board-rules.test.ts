import { ApiError } from './api-error';
import {
  ageText,
  boardActionError,
  boardColumns,
  boardItemRows,
  boardPrimaryAction,
  boardSummary,
  elapsedText,
  kitchenElapsedText,
  newOrdersToSound,
  offlineText,
  olderActiveText,
  shortAgeText,
  type BoardItem,
  type BoardOrder,
} from './board-rules';

const order = (id: string, status: BoardOrder['status'], over: Partial<BoardOrder> = {}): BoardOrder => ({
  order_id: id,
  order_number: 1,
  store_id: 's1',
  status,
  customer_name: null,
  note: null,
  total: '1500.00',
  delivery_mode: null,
  table_number: null,
  payment: { method: 'cash', status: 'pendiente' },
  created_at: '2026-12-29T12:00:00.000Z',
  status_changed_at: '2026-12-29T12:00:00.000Z',
  items: [],
  ...over,
});

describe('boardColumns', () => {
  it('splits active orders into Nuevos, En preparación and Listos keeping API order', () => {
    const columns = boardColumns([
      order('a', 'generada'),
      order('b', 'lista'),
      order('c', 'en_preparacion'),
      order('d', 'generada'),
    ]);
    expect(columns.map((c) => c.title)).toEqual(['Nuevos', 'En preparación', 'Listos']);
    expect(columns.map((c) => c.orders.map((o) => o.order_id))).toEqual([['a', 'd'], ['c'], ['b']]);
  });

  it('keeps empty columns and ignores non-active statuses', () => {
    const columns = boardColumns([
      order('x', 'entregada' as BoardOrder['status']),
      order('y', 'cancelada' as BoardOrder['status']),
    ]);
    expect(columns.map((c) => c.orders)).toEqual([[], [], []]);
  });
});

describe('elapsed / offline time', () => {
  const now = new Date('2026-12-29T12:30:00.000Z');
  it('shows "Recién" below one minute and then minutes and hours', () => {
    expect(ageText(0)).toBe('Recién');
    expect(ageText(59_999)).toBe('Recién');
    expect(ageText(-5_000)).toBe('Recién');
    expect(ageText(60_000)).toBe('hace 1 min');
    expect(ageText(59 * 60_000 + 59_000)).toBe('hace 59 min');
    expect(ageText(60 * 60_000)).toBe('hace 1 h');
    expect(ageText(80 * 60_000)).toBe('hace 1 h 20 min');
  });

  it('short form for kitchen omits "hace"', () => {
    expect(shortAgeText(0)).toBe('Recién');
    expect(shortAgeText(45_000)).toBe('Recién');
    expect(shortAgeText(32 * 60_000)).toBe('32 min');
    expect(shortAgeText(60 * 60_000)).toBe('1 h');
    expect(shortAgeText(70 * 60_000)).toBe('1 h 10 min');
  });

  it('reads elapsed time since created_at and tolerates invalid dates', () => {
    expect(elapsedText('2026-12-29T12:05:00.000Z', now)).toBe('hace 25 min');
    expect(elapsedText('2026-12-29T12:29:20.000Z', now)).toBe('Recién');
    expect(elapsedText('no-es-fecha', now)).toBe('');
    expect(kitchenElapsedText('2026-12-29T11:58:00.000Z', now)).toBe('32 min');
    expect(kitchenElapsedText('2026-12-29T11:20:00.000Z', now)).toBe('1 h 10 min');
    expect(kitchenElapsedText('2026-12-29T12:29:20.000Z', now)).toBe('Recién');
    expect(kitchenElapsedText('no-es-fecha', now)).toBe('');
  });

  it('builds the offline notice with the age of the last good data', () => {
    expect(offlineText(now.getTime() - 125_000, now)).toBe('Sin conexión · datos de hace 2 min');
    expect(offlineText(now.getTime() - 20_000, now)).toBe('Sin conexión · datos de hace instantes');
    expect(offlineText(now.getTime(), now)).toBe('Sin conexión · datos de hace instantes');
  });
});

describe('boardPrimaryAction', () => {
  it('returns the next state action without cancel', () => {
    expect(boardPrimaryAction('generada')).toEqual({ label: 'Empezar preparación', to: 'en_preparacion' });
    expect(boardPrimaryAction('en_preparacion')).toEqual({ label: 'Marcar lista', to: 'lista' });
    expect(boardPrimaryAction('lista')).toEqual({ label: 'Marcar entregada', to: 'entregada' });
    expect(boardPrimaryAction('entregada')).toBeNull();
  });
});

describe('boardItemRows', () => {
  const item = (over: Partial<BoardItem>): BoardItem => ({
    line_number: 1,
    line_type: 'product',
    parent_line_number: null,
    group_name: null,
    product_name: 'Café',
    quantity: 1,
    ...over,
  });

  it('indents options under products and combo children one level deeper for their options', () => {
    const rows = boardItemRows([
      item({ line_number: 1, product_name: 'Combo', quantity: 2 }),
      item({ line_number: 2, line_type: 'combo_child', parent_line_number: 1, group_name: 'Bebida', product_name: 'Agua' }),
      item({ line_number: 3, line_type: 'option', parent_line_number: 2, group_name: 'Tamaño', product_name: 'Grande' }),
      item({ line_number: 4, product_name: 'Café con leche' }),
      item({ line_number: 5, line_type: 'option', parent_line_number: 4, group_name: 'Leche', product_name: 'Deslactosada' }),
    ]);
    expect(rows.map((r) => [r.line_number, r.depth, r.label, r.quantity])).toEqual([
      [1, 0, 'Combo', 2],
      [2, 1, 'Bebida: Agua', 1],
      [3, 2, 'Tamaño: Grande', 1],
      [4, 0, 'Café con leche', 1],
      [5, 1, 'Leche: Deslactosada', 1],
    ]);
  });
});

describe('newOrdersToSound', () => {
  const list = (...items: (string | [string, string])[]) =>
    items.map((item) => (typeof item === 'string' ? { order_id: item, status: 'generada' } : { order_id: item[0], status: item[1] }));
  const own = (...ids: string[]) => new Set(ids);

  it('never sounds on the first load and seeds every order', () => {
    const first = newOrdersToSound({ seen: null, orders: list('a', ['b', 'en_preparacion']), ownIds: own() });
    expect(first.sound).toBe(false);
    expect([...first.seen].sort()).toEqual(['a', 'b']);
  });

  it('sounds once when several new orders arrive in one poll', () => {
    const second = newOrdersToSound({ seen: new Set(['a']), orders: list('a', 'b', 'c'), ownIds: own() });
    expect(second.sound).toBe(true);
    expect([...second.seen].sort()).toEqual(['a', 'b', 'c']);
    const third = newOrdersToSound({ seen: second.seen, orders: list('a', 'b', 'c'), ownIds: own() });
    expect(third.sound).toBe(false);
  });

  it('only newly seen orders in generada sound; others are marked as seen silently', () => {
    // Otra caja ya la pasó a preparación antes de este sondeo: no suena y queda vista.
    const moved = newOrdersToSound({ seen: new Set(['a']), orders: list('a', ['b', 'en_preparacion'], ['c', 'lista']), ownIds: own() });
    expect(moved.sound).toBe(false);
    expect([...moved.seen].sort()).toEqual(['a', 'b', 'c']);
    // Una nueva generada en el mismo sondeo sí suena, una sola vez.
    const mixed = newOrdersToSound({ seen: new Set(['a']), orders: list('a', ['b', 'en_preparacion'], 'd'), ownIds: own() });
    expect(mixed.sound).toBe(true);
    expect([...mixed.seen].sort()).toEqual(['a', 'b', 'd']);
    expect(newOrdersToSound({ seen: mixed.seen, orders: list('a', ['b', 'en_preparacion'], 'd'), ownIds: own() }).sound).toBe(false);
  });

  it('does not sound for orders created on this device', () => {
    const result = newOrdersToSound({ seen: new Set(['a']), orders: list('a', 'own'), ownIds: own('own') });
    expect(result.sound).toBe(false);
    expect(result.seen.has('own')).toBe(true);
  });

  it('sounds once for new orders that show up after a failed poll (seen is kept)', () => {
    const kept = new Set(['a']);
    // Un sondeo fallido no toca `seen`.
    const result = newOrdersToSound({ seen: kept, orders: list('a', 'b'), ownIds: own() });
    expect(result.sound).toBe(true);
    expect(newOrdersToSound({ seen: result.seen, orders: list('a', 'b'), ownIds: own() }).sound).toBe(false);
  });

  it('reseeding (new store) starts from null and never sounds', () => {
    const reseeded = newOrdersToSound({ seen: null, orders: list('z'), ownIds: own() });
    expect(reseeded.sound).toBe(false);
  });
});

describe('boardActionError', () => {
  it('explains a 409 transition and asks to refetch', () => {
    expect(boardActionError(new ApiError(409, 'INVALID_STATUS_TRANSITION', 'x'))).toEqual({
      message: 'La orden ya cambió de estado. Actualizamos el tablero.',
      refetch: true,
    });
    expect(boardActionError(new ApiError(409, 'INVALID_PAYMENT_TRANSITION', 'x'))).toEqual({
      message: 'El pago ya cambió de estado. Actualizamos el tablero.',
      refetch: true,
    });
    expect(boardActionError(new ApiError(409, 'OTRO', 'x')).refetch).toBe(true);
  });

  it('maps 403, network and unknown errors without refetch', () => {
    expect(boardActionError(new ApiError(403, null, 'x'))).toEqual({ message: 'No tenés permiso para esta acción.', refetch: false });
    expect(boardActionError(new ApiError(0, null, 'x'))).toEqual({ message: 'No se pudo conectar con el servidor.', refetch: false });
    expect(boardActionError(new Error('boom'))).toEqual({ message: 'No se pudo actualizar la orden.', refetch: false });
  });
});

describe('boardSummary and olderActiveText', () => {
  it('uses singular and plural', () => {
    expect(boardSummary(1)).toBe('1 pedido activo');
    expect(boardSummary(3)).toBe('3 pedidos activos');
    expect(olderActiveText(1)).toBe('Hay 1 pedido activo de hace más de 24 horas.');
    expect(olderActiveText(2)).toBe('Hay 2 pedidos activos de hace más de 24 horas.');
  });
});
