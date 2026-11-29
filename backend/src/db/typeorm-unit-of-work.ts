import { Injectable } from "@nestjs/common";
import { DataSource } from "typeorm";
import { IUnitOfWork, SqlExecutor } from "./unit-of-work";

@Injectable()
export class TypeormUnitOfWork implements IUnitOfWork {

    constructor(private readonly db: DataSource){}

    // Todo lo que corre en `work` comparte transaccion: si algo falla no queda nada escrito.
    run<T>(work: (tx: SqlExecutor) => Promise<T>): Promise<T> {
        return this.db.transaction((manager) => work(manager));
    }
}
