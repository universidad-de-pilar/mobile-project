import { getPublicOrderTracking } from './api';

describe('getPublicOrderTracking', () => {
  it('sends X-Tenant-Slug without auth and normalizes the response', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        order_number: 12,
        status: 'lista',
        delivery_mode: 'envio',
        table_number: null,
        store: { name: 'Palermo', slug: 'palermo' },
        tenant: { name: 'Café Mostrador' },
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const tracking = await getPublicOrderTracking('o-12', 'local1');

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/public\/orders\/o-12\/tracking$/);
    expect(init.headers['X-Tenant-Slug']).toBe('local1');
    expect(init.headers.Authorization).toBeUndefined();
    expect(tracking).toEqual({
      order_number: 12,
      status: 'lista',
      delivery_mode: 'envio',
      table_number: null,
      store: { name: 'Palermo', slug: 'palermo' },
      tenant: { name: 'Café Mostrador' },
    });
  });

  it('turns an unrecognized payload into a retryable error', async () => {
    globalThis.fetch = jest.fn().mockResolvedValue({ ok: true, status: 200, json: async () => ({}) }) as unknown as typeof fetch;
    await expect(getPublicOrderTracking('o-12', 'local1')).rejects.toMatchObject({ status: 500 });
  });
});
