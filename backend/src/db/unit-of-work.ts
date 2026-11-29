export const UNIT_OF_WORK = Symbol('UNIT_OF_WORK');

// Lo minimo que necesita una escritura para participar de una transaccion abierta.
export interface SqlExecutor {
    query(sql: string, params?: unknown[]): Promise<any>;
}

export interface IUnitOfWork {
    run<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}
