// @nestjs/typeorm se distribuye como ESM en este entorno y no lo usa el test.
jest.mock('@nestjs/typeorm', () => ({ InjectRepository: () => () => undefined }));

import { PostgreUserRepository } from 'src/users/infraestructure/postgre-user.repository';

// Sin base real: se verifica el contrato del UPDATE y el manejo de [rows, affectedCount] de pg.
describe('PostgreUserRepository.updatePasswordHash', () => {
  const query = jest.fn();
  const repository = new PostgreUserRepository({ manager: { query } } as any);

  beforeEach(() => jest.resetAllMocks());

  it('devuelve false cuando no se actualizo ninguna fila', async () => {
    // TypeORM devuelve [rows, rowCount] en UPDATE: sin usuario, rowCount 0.
    query.mockResolvedValue([[], 0]);

    await expect(repository.updatePasswordHash('u1', 'hash')).resolves.toBe(false);
  });

  it('devuelve true cuando se actualizo una fila', async () => {
    query.mockResolvedValue([[{ user_id: 'u1' }], 1]);

    await expect(repository.updatePasswordHash('u1', 'hash')).resolves.toBe(true);
  });

  it('actualiza el hash y la fecha, y filtra por user_id', async () => {
    query.mockResolvedValue([[{ user_id: 'u1' }], 1]);

    await repository.updatePasswordHash('u1', 'hash');

    const [sql, params] = query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('UPDATE users SET password_hash = $2, updated_at = CURRENT_TIMESTAMP');
    expect(sql).toContain('WHERE user_id = $1 RETURNING user_id');
    expect(params).toEqual(['u1', 'hash']);
  });

  it('usa el executor de la transaccion cuando se pasa', async () => {
    const tx = { query: jest.fn().mockResolvedValue([[{ user_id: 'u1' }], 1]) };

    await expect(repository.updatePasswordHash('u1', 'hash', tx as any)).resolves.toBe(true);

    expect(query).not.toHaveBeenCalled();
    expect(tx.query).toHaveBeenCalledWith(expect.stringContaining('UPDATE users'), ['u1', 'hash']);
  });

  it('devuelve false sin filas dentro de una transaccion', async () => {
    const tx = { query: jest.fn().mockResolvedValue([[], 0]) };

    await expect(repository.updatePasswordHash('u1', 'hash', tx as any)).resolves.toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('PostgreUserRepository.createIfEmailFree', () => {
  const query = jest.fn();
  const repository = new PostgreUserRepository({ manager: { query } } as any);
  const data = { email: 'dueno@acme.com', password_hash: 'hash', first_name: 'Dueno', last_name: 'Acme' };

  beforeEach(() => jest.resetAllMocks());

  it('inserta con el executor de la transaccion sin fallar por email repetido', async () => {
    const createdAt = new Date('2026-11-29T12:00:00.000Z');
    const tx = { query: jest.fn().mockResolvedValue([{ user_id: 'u1', email: data.email, first_name: 'Dueno', last_name: 'Acme', created_at: createdAt }]) };

    await expect(repository.createIfEmailFree(data, tx)).resolves.toEqual({
      user_id: 'u1', email: data.email, first_name: 'Dueno', last_name: 'Acme', created_at: createdAt.toISOString(),
    });

    const [sql, params] = tx.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('INSERT INTO users (email, password_hash, first_name, last_name)');
    expect(sql).toContain('ON CONFLICT (email) DO NOTHING');
    expect(params).toEqual([data.email, 'hash', 'Dueno', 'Acme']);
    expect(query).not.toHaveBeenCalled();
  });

  it('devuelve null si el email ya existe (sin filas devueltas)', async () => {
    const tx = { query: jest.fn().mockResolvedValue([]) };

    await expect(repository.createIfEmailFree(data, tx)).resolves.toBeNull();
  });
});
