import { redact } from '../../src/logging/redact';

describe('redact', () => {
  it('masks sensitive keys at any depth, case-insensitively', () => {
    const out = redact({
      email: 'a@b.com',
      Password: 'p1',
      nested: { accessToken: 't', list: [{ Authorization: 'Bearer x' }] },
      cookie: 'c',
      client_secret: 's',
    });
    expect(out).toEqual({
      email: 'a@b.com',
      Password: '[REDACTED]',
      nested: { accessToken: '[REDACTED]', list: [{ Authorization: '[REDACTED]' }] },
      cookie: '[REDACTED]',
      client_secret: '[REDACTED]',
    });
  });

  it('masks delivery address, floor and phone keys at any depth', () => {
    const out = redact({
      delivery_address: 'Av. 1', delivery_floor: 'Piso 2', delivery_phone: '11 2345-6789',
      nested: { delivery_phone: '11 0000-0000' },
    });

    expect(out).toEqual({
      delivery_address: '[REDACTED]', delivery_floor: '[REDACTED]', delivery_phone: '[REDACTED]',
      nested: { delivery_phone: '[REDACTED]' },
    });
  });

  it('masks the whole nested delivery key without hiding other delivery_* log fields', () => {
    const out = redact({
      delivery: { address: 'Av. 1', floor: 'Piso 2', phone: '11 2345-6789' },
      delivery_mode: 'envio',
      events: { delivery_seconds_avg: 120 },
    });

    expect(out).toEqual({
      delivery: '[REDACTED]',
      delivery_mode: 'envio',
      events: { delivery_seconds_avg: 120 },
    });
  });

  it('does not mutate the input and survives cycles', () => {
    const input: any = { password: 'p' };
    input.self = input;
    const out: any = redact(input);
    expect(input.password).toBe('p');
    expect(out.password).toBe('[REDACTED]');
    expect(out.self).toBe('[Circular]');
  });
});
