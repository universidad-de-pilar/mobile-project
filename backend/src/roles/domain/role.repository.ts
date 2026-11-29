import { Permission } from "./permission.entity";
import { Role } from "./role.entity";

export const ROLE_REPOSITORY = Symbol('ROLE_REPOSITORY')

export interface IRoleRepository{
    getAll():Promise<Role[]>;
    getById(id:string):Promise<Role | null>;
    getPermissionsByRoleId(roleId:string):Promise<Permission[]>;
    // Permisos efectivos en el tenant indicado; null = contexto sin tenant (solo cuentan los de root).
    getPermissionCodesByUserId(userId:string, tenantId:string | null):Promise<string[]>;
    isRoot(userId:string):Promise<boolean>;
}
