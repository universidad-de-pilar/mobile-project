import { User } from "./user.entity";
import type { SqlExecutor } from "src/db/unit-of-work";

export const USER_REPOSITORY = Symbol('USER_REPOSITORY')

export interface CreateUserData {
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
}

export interface ResponseUserData {
    user_id:string;
    email: string;
    first_name: string;
    last_name: string;
    created_at:string;
}

export interface ResponseUserDataWithPass extends ResponseUserData {
    password_hash: string;
    is_active:boolean;
}

export interface IUserRepository{
    create(users:CreateUserData):Promise<ResponseUserData>;
    // Creates the user with the root role, or returns null when a root already exists.
    createRoot(users:CreateUserData):Promise<ResponseUserData | null>;
    update(users:User):Promise<ResponseUserData>;
    delete(id:string):boolean;
    getAll():Promise<User[]>;
    getById(id:string):Promise<ResponseUserData | null>;
    getByEmail(email:string):Promise<ResponseUserData | null>;
    getByEmailWithPassword(email:string):Promise<ResponseUserDataWithPass | null>;
    // Devuelve false si el usuario no existe; `tx` permite compartir transaccion con la auditoria.
    updatePasswordHash(userId:string, passwordHash:string, tx?:SqlExecutor):Promise<boolean>;
    // Alta dentro de una transaccion abierta; devuelve null si el email ya existe (incluida la carrera).
    createIfEmailFree(users:CreateUserData, tx:SqlExecutor):Promise<ResponseUserData | null>;
}
