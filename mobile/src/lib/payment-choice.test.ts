import { selectPaymentMethod } from './payment-choice';

describe('selectPaymentMethod', () => {
  it('uses the only offered method and ignores any other choice', () => {
    expect(selectPaymentMethod(['cash'])).toEqual({ method: 'cash', error: null });
    expect(selectPaymentMethod(['mercadopago'], 'cash')).toEqual({ method: 'mercadopago', error: null });
  });

  it('uses the chosen method when several are offered', () => {
    expect(selectPaymentMethod(['cash', 'mercadopago'], 'mercadopago')).toEqual({ method: 'mercadopago', error: null });
  });

  it('asks for a choice when several are offered and none was chosen', () => {
    expect(selectPaymentMethod(['cash', 'mercadopago'])).toEqual({ method: null, error: 'Elegí un medio de pago' });
    expect(selectPaymentMethod(['cash', 'mercadopago'], null)).toEqual({ method: null, error: 'Elegí un medio de pago' });
  });

  it('rejects a method that the commerce does not offer', () => {
    expect(selectPaymentMethod(['cash', 'mercadopago'], 'transferencia' as never)).toEqual({
      method: null,
      error: 'Ese medio de pago no está disponible en este comercio.',
    });
  });

  it('does not choose nor fail when no method is offered: the order stays pending', () => {
    expect(selectPaymentMethod([], 'cash')).toEqual({ method: null, error: null });
  });
});
