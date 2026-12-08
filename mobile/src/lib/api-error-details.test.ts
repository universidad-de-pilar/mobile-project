import { ApiError, configureAuth, getMe } from './api';

const respond = (status: number, body: unknown) =>
  jest.fn().mockResolvedValue({ ok: false, status, json: async () => body });

beforeEach(() => {
  configureAuth({ getToken: () => 'tok', onUnauthorized: jest.fn() });
});

describe('ApiError.details', () => {
  it('tipa el detalle del 400 INVALID_OPTIONS y lo deja en el error', async () => {
    globalThis.fetch = respond(400, {
      statusCode: 400,
      message: 'Hay opciones invalidas en el pedido',
      error: 'Bad Request',
      code: 'INVALID_OPTIONS',
      details: [{ line_index: 2, reason: 'quantity_range', option_id: 'o1', group_id: 'g1' }],
    }) as unknown as typeof fetch;

    const error = await getMe().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('INVALID_OPTIONS');
    expect((error as ApiError).details).toEqual([
      { line_index: 2, reason: 'quantity_range', option_id: 'o1', group_id: 'g1' },
    ]);
  });

  it('descarta los campos mal formados y conserva el resto', async () => {
    globalThis.fetch = respond(409, {
      statusCode: 409,
      message: 'x',
      code: 'PRODUCTS_UNAVAILABLE',
      details: [
        { name: 'Pizza', reason: 'option_unavailable', option_id: 'o1', line_index: -1 },
        { reason: 42, name: '' },
        'basura',
      ],
    }) as unknown as typeof fetch;

    const error = (await getMe().catch((e: unknown) => e)) as ApiError;

    expect(error.unavailableNames).toEqual(['Pizza']);
    expect(error.unavailableReasons).toEqual(['option_unavailable']);
    expect(error.details).toEqual([{ option_id: 'o1', reason: 'option_unavailable', name: 'Pizza' }]);
  });

  it('descarta un detalle sin ningún campo reconocido', async () => {
    globalThis.fetch = respond(409, {
      statusCode: 409,
      message: 'x',
      code: 'PRODUCTS_UNAVAILABLE',
      details: [{ product_id: 'p1', code: 'X' }, { reason: 'not_found' }],
    }) as unknown as typeof fetch;

    const error = (await getMe().catch((e: unknown) => e)) as ApiError;

    expect(error.details).toEqual([{ reason: 'not_found' }]);
  });
});
