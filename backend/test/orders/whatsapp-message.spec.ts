import { buildWhatsappParts, formatMoney, WHATSAPP_MAX_PART_CHARS } from 'src/orders/domain/whatsapp-message';

const store = { name: 'Palermo', whatsapp_number: '+5491112345678' };
const order = (extra: object = {}) => ({ order_number: 123, customer_name: 'Ana', note: 'Sin hielo', total: '3000.00', ...extra });
const line = (name: string, quantity = 2, unit = '1500.00', total = '3000.00') =>
  ({ product_name: name, quantity, unit_price: unit, line_total: total });

describe('formatMoney', () => {
  it('debe formatear en es-AR con separador de miles y dos decimales', () => {
    expect(formatMoney('1500.00')).toBe('$1.500,00');
    expect(formatMoney('1234567.50')).toBe('$1.234.567,50');
    expect(formatMoney('99.00')).toBe('$99,00');
  });
});

describe('buildWhatsappParts', () => {
  it('debe devolver [] si el local no tiene numero', () => {
    expect(buildWhatsappParts({ name: 'Palermo', whatsapp_number: null }, order(), [line('Agua 500 ml')])).toEqual([]);
  });

  it('debe armar una sola parte con el formato del contrato', () => {
    const parts = buildWhatsappParts(store, order(), [line('Agua 500 ml')]);

    expect(parts).toHaveLength(1);
    expect(parts[0].part).toBe(1);
    expect(parts[0].total).toBe(1);
    expect(parts[0].text).toBe(
      'Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\n\n2 x Agua 500 ml — $3.000,00\n\nTotal: $3.000,00',
    );
    expect(parts[0].url).toBe(`https://wa.me/5491112345678?text=${encodeURIComponent(parts[0].text)}`);
  });

  it('debe agregar Seguimiento al final de la introduccion de la parte 1', () => {
    const url = 'https://mostrador.io/local1/palermo/pedido/00000000-0000-4000-8000-000000000001';
    const parts = buildWhatsappParts(store, order({ tracking_url: url }), [line('Agua 500 ml')]);

    expect(parts).toHaveLength(1);
    expect(parts[0].text).toBe(
      `Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nSeguimiento: ${url}\n\n`
      + '2 x Agua 500 ml — $3.000,00\n\nTotal: $3.000,00',
    );
  });

  it('debe omitir cliente y nota si no existen', () => {
    const [part] = buildWhatsappParts(store, order({ customer_name: null, note: null }), [line('Agua')]);

    expect(part.text).toBe('Pedido #123\nLocal: Palermo\n\n2 x Agua — $3.000,00\n\nTotal: $3.000,00');
  });

  it('debe agregar la linea Pago con el medio guardado, despues de Cliente y Nota', () => {
    const parts = buildWhatsappParts(store, order({ payment_method: 'cash' }), [line('Agua 500 ml')]);

    expect(parts[0].text).toBe(
      'Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nPago: Efectivo\n\n2 x Agua 500 ml — $3.000,00\n\nTotal: $3.000,00',
    );
  });

  it('debe mostrar Mercado Pago cuando ese es el medio de la orden', () => {
    const [part] = buildWhatsappParts(store, order({ payment_method: 'mercadopago' }), [line('Agua')]);

    expect(part.text).toContain('\nPago: Mercado Pago\n');
  });

  it('debe omitir la linea Pago en las ordenes sin medio (anteriores a la funcionalidad)', () => {
    const [part] = buildWhatsappParts(store, order(), [line('Agua')]);

    expect(part.text).not.toContain('Pago:');
  });

  it('debe dividir en partes de a lo sumo 1500 caracteres sin cortar lineas de item', () => {
    const lines = Array.from({ length: 40 }, (_, i) =>
      line(`Producto numero ${i + 1} ${'x'.repeat(50)}`, 1, '100.00', '100.00'),
    );

    const parts = buildWhatsappParts(store, order({ total: '4000.00' }), lines);

    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((p, i) => {
      expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS);
      expect(p.part).toBe(i + 1);
      expect(p.total).toBe(parts.length);
      expect(p.text.startsWith(`Pedido #123 — parte ${i + 1}/${parts.length}`)).toBe(true);
    });
    const itemLines = parts.flatMap((p) => p.text.split('\n').filter((l) => /^\d+ x /.test(l)));
    expect(itemLines).toEqual(lines.map((l) => `${l.quantity} x ${l.product_name} — $100,00`));
    expect(parts[0].text).toContain('Local: Palermo');
    expect(parts[1].text).not.toContain('Local:');
    parts.slice(0, -1).forEach((p) => expect(p.text).not.toContain('Total:'));
    expect(parts[parts.length - 1].text.endsWith('Total: $4.000,00')).toBe(true);
  });

  it('debe abrir una parte nueva si la linea Total no entra en la ultima', () => {
    // Without the Total line the text is 1486 chars: fits once the "parte 1/2" header is added (+13), but not with Total (+16).
    const filler = (n: number) => line('y'.repeat(n), 1, '100.00', '100.00');
    const base = buildWhatsappParts(store, order({ total: '100.00' }), [filler(10)])[0].text.length;

    const parts = buildWhatsappParts(store, order({ total: '100.00' }), [filler(1512 - base)]);

    expect(parts).toHaveLength(2);
    expect(parts[0].text).not.toContain('Total:');
    expect(parts[parts.length - 1].text).toContain('Total: $100,00');
    parts.forEach((p) => expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS));
  });

  it('debe indentar las hijas: "+" con cantidad si tiene recargo y "·" si es de recargo 0 (F5-N2)', () => {
    const lines = [
      { ...line('Pizza', 2, '1500.00', '3000.00'), line_type: 'product' as const, parent_line_number: null },
      { ...line('Grande', 2, '500.00', '1000.00'), line_type: 'option' as const, parent_line_number: 1 },
      { ...line('Sin cebolla', 2, '0.00', '0.00'), line_type: 'option' as const, parent_line_number: 1 },
    ];

    const [part] = buildWhatsappParts(store, order({ total: '4000.00' }), lines);

    expect(part.text).toContain('2 x Pizza — $3.000,00\n  + Grande ×2 — $1.000,00\n  · Sin cebolla — $0,00');
  });

  it('debe dividir en partes conservando la indentacion de las hijas', () => {
    const pizza = { ...line('Pizza', 1, '100.00', '100.00'), line_type: 'product' as const, parent_line_number: null };
    const extras = Array.from({ length: 60 }, () => ({
      ...line(`Extra ${'x'.repeat(60)}`, 1, '100.00', '100.00'), line_type: 'option' as const, parent_line_number: 1,
    }));

    const parts = buildWhatsappParts(store, order({ total: '6100.00' }), [pizza, ...extras]);

    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((p) => expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS));
    const childLines = parts.flatMap((p) => p.text.split('\n').filter((l) => l.startsWith('  + ')));
    expect(childLines).toHaveLength(60);
    expect(childLines[0]).toMatch(/^ {2}\+ Extra x+ ×1 — \$100,00$/);
  });

  it('debe indentar el hijo del combo y sus opciones un nivel mas adentro (F6-N2)', () => {
    const lines = [
      { ...line('Combo Mediodía', 1, '4900.00', '4900.00'), line_type: 'product' as const, parent_line_number: null, line_number: 1 },
      { ...line('Hamburguesa', 1, '0.00', '0.00'), line_type: 'combo_child' as const, parent_line_number: 1, line_number: 2 },
      { ...line('Papas grandes', 1, '300.00', '300.00'), line_type: 'combo_child' as const, parent_line_number: 1, line_number: 3 },
      { ...line('Cheddar', 1, '0.00', '0.00'), line_type: 'option' as const, parent_line_number: 3, line_number: 4 },
      { ...line('Gaseosa', 1, '100.00', '100.00'), line_type: 'combo_child' as const, parent_line_number: 1, line_number: 5 },
      { ...line('Bacon', 1, '50.00', '50.00'), line_type: 'option' as const, parent_line_number: 1, line_number: 6 },
    ];

    const [part] = buildWhatsappParts(store, order({ total: '5350.00' }), lines);

    expect(part.text).toContain(
      '1 x Combo Mediodía — $4.900,00\n'
      + '  1 x Hamburguesa — $0,00\n'
      + '  1 x Papas grandes — $300,00\n'
      + '    · Cheddar — $0,00\n'
      + '  1 x Gaseosa — $100,00\n'
      + '  + Bacon ×1 — $50,00',
    );
  });

  describe('modalidades de entrega', () => {
    it('debe agregar la modalidad y la mesa en En el local', () => {
      const [part] = buildWhatsappParts(store, order({ delivery_mode: 'en_el_local', table_number: 'Mesa 5' }), [line('Agua')]);

      expect(part.text).toBe(
        'Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nModalidad: En el local\nMesa: Mesa 5\n\n'
        + '2 x Agua — $3.000,00\n\nTotal: $3.000,00',
      );
    });

    it('debe agregar la modalidad Retiro sin datos de envio', () => {
      const [part] = buildWhatsappParts(store, order({ delivery_mode: 'retiro' }), [line('Agua')]);

      expect(part.text).toContain('\nModalidad: Retiro\n\n');
      expect(part.text).not.toContain('Dirección:');
      expect(part.text).not.toContain('Productos:');
    });

    it('debe incluir direccion, piso, telefono y el desglose cuando el envio tiene costo', () => {
      const [part] = buildWhatsappParts(store, order({
        total: '3500.00', delivery_mode: 'envio', shipping_amount: '500.00',
        delivery: { address: 'Av. Santa Fe 1234', floor: 'Piso 3', phone: '11 2345-6789' },
      }), [line('Agua 500 ml')]);

      expect(part.text).toBe(
        'Pedido #123\nLocal: Palermo\nCliente: Ana\nNota: Sin hielo\nModalidad: Envío\nDirección: Av. Santa Fe 1234\n'
        + 'Piso/Referencia: Piso 3\nTeléfono: 11 2345-6789\n\n2 x Agua 500 ml — $3.000,00\n\n'
        + 'Productos: $3.000,00\nEnvío: $500,00\nTotal: $3.500,00',
      );
    });

    it('debe omitir el piso si no existe y mostrar Envío gratis o a coordinar', () => {
      const free = buildWhatsappParts(store, order({
        total: '3000.00', delivery_mode: 'envio', shipping_amount: '0.00',
        delivery: { address: 'Av. 1', floor: null, phone: '11 2345-6789' },
      }), [line('Agua')])[0].text;
      const toAgree = buildWhatsappParts(store, order({
        total: '3000.00', delivery_mode: 'envio', shipping_amount: null,
        delivery: { address: 'Av. 1', floor: null, phone: '11 2345-6789' },
      }), [line('Agua')])[0].text;

      expect(free).toContain('\nDirección: Av. 1\nTeléfono: 11 2345-6789\n');
      expect(free).not.toContain('Piso/Referencia:');
      expect(free).toContain('\n\nProductos: $3.000,00\nEnvío gratis\nTotal: $3.000,00');
      expect(toAgree).toContain('\n\nProductos: $3.000,00\nEnvío: a coordinar con el local\nTotal: $3.000,00');
    });

    it('debe dividir un envio largo sin superar 1500 caracteres ni perder datos', () => {
      const lines = Array.from({ length: 40 }, (_, i) =>
        line(`Producto numero ${i + 1} ${'x'.repeat(50)}`, 1, '100.00', '100.00'),
      );
      const longOrder = order({
        order_number: 999, customer_name: 'C'.repeat(50), note: 'N'.repeat(200), total: '4000.00',
        payment_method: 'cash', delivery_mode: 'envio', shipping_amount: '500.00',
        delivery: { address: 'A'.repeat(255), floor: 'F'.repeat(100), phone: '11 2345-6789' },
      });

      const parts = buildWhatsappParts({ name: 'L'.repeat(150), whatsapp_number: '+5491112345678' }, longOrder, lines);

      expect(parts.length).toBeGreaterThan(1);
      parts.forEach((p, i) => {
        expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS);
        expect(p.part).toBe(i + 1);
        expect(p.total).toBe(parts.length);
        expect(p.text.startsWith(`Pedido #999 — parte ${i + 1}/${parts.length}`)).toBe(true);
      });
      expect(parts[0].text).toContain(`Local: ${'L'.repeat(150)}`);
      expect(parts[0].text).toContain(`Dirección: ${'A'.repeat(255)}`);
      expect(parts[0].text).toContain(`Piso/Referencia: ${'F'.repeat(100)}`);
      expect(parts[0].text).toContain('Teléfono: 11 2345-6789');
      expect(parts[0].text).toContain(`Nota: ${'N'.repeat(200)}`);
      const itemLines = parts.flatMap((p) => p.text.split('\n').filter((l) => /^\d+ x /.test(l)));
      expect(itemLines).toEqual(lines.map((l) => `${l.quantity} x ${l.product_name} — $100,00`));
      parts.slice(0, -1).forEach((p) => expect(p.text).not.toContain('Productos:'));
      expect(parts[parts.length - 1].text.endsWith('Productos: $3.500,00\nEnvío: $500,00\nTotal: $4.000,00')).toBe(true);
    });
  });

  it('debe dividir con campos maximos y tracking sin superar 1500 ni partir la URL', () => {
    const url = `https://mostrador.io/${'t'.repeat(30)}/${'l'.repeat(30)}/pedido/00000000-0000-4000-8000-000000000001`;
    const lines = Array.from({ length: 40 }, (_, i) =>
      line(`Producto numero ${i + 1} ${'x'.repeat(50)}`, 1, '100.00', '100.00'),
    );
    const longOrder = order({
      order_number: 999, customer_name: 'C'.repeat(50), note: 'N'.repeat(200), total: '4000.00',
      payment_method: 'mercadopago', delivery_mode: 'envio', table_number: 'M'.repeat(20), shipping_amount: '500.00',
      delivery: { address: 'A'.repeat(255), floor: 'F'.repeat(100), phone: '1'.repeat(30) },
      tracking_url: url,
    });

    const parts = buildWhatsappParts({ name: 'L'.repeat(150), whatsapp_number: '+5491112345678' }, longOrder, lines);

    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((p, i) => {
      expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS);
      expect(p.part).toBe(i + 1);
      expect(p.total).toBe(parts.length);
    });
    expect(parts[0].text).toContain(`Seguimiento: ${url}\n`);
    const occurrences = parts.flatMap((p) => p.text.split('\n').filter((l) => l.startsWith('Seguimiento:')));
    expect(occurrences).toEqual([`Seguimiento: ${url}`]);
  });

  it('debe dividir en partes conservando la indentacion del hijo y de su opcion', () => {
    const combo = { ...line('Combo', 1, '100.00', '100.00'), line_type: 'product' as const, parent_line_number: null, line_number: 1 };
    const children = Array.from({ length: 60 }, (_, i) => ({
      ...line(`Hijo ${'x'.repeat(60)}`, 1, '0.00', '0.00'), line_type: 'combo_child' as const, parent_line_number: 1, line_number: i + 2,
    }));

    const parts = buildWhatsappParts(store, order({ total: '100.00' }), [combo, ...children]);

    expect(parts.length).toBeGreaterThan(1);
    parts.forEach((p) => expect(p.text.length).toBeLessThanOrEqual(WHATSAPP_MAX_PART_CHARS));
    const childLines = parts.flatMap((p) => p.text.split('\n').filter((l) => l.startsWith('  1 x ')));
    expect(childLines).toHaveLength(60);
  });
});
