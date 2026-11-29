import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Repository } from "typeorm";
import { IRoleRepository } from "../domain/role.repository";
import { Role } from "../domain/role.entity";
import { Permission } from "../domain/permission.entity";
import { mergePermissionCodes } from "../domain/merge-permission-codes";
import { RoleOrmEntity } from "./role.orm-entity";
import { PermissionOrmEntity } from "./permission.orm-entity";

// Sin tenant ($2 null) las comparaciones por tenant no matchean: solo quedan los permisos de root.
const ROLE_CODES_SQL = `
    SELECT DISTINCT p.code
    FROM permissions p
    JOIN roles_permissions rp ON rp.permission_id = p.permission_id
    WHERE rp.role_id IN (
        SELECT ur.role_id FROM users_roles ur
        JOIN roles r ON r.role_id = ur.role_id
        WHERE ur.user_id = $1 AND r.name = 'root'
        UNION
        SELECT ut.role_id FROM users_tenants ut
        WHERE ut.user_id = $1 AND ut.tenant_id = $2::uuid AND ut.is_active = true
    )`;

const DIRECT_CODES_SQL = `
    SELECT p.code FROM users_permissions up
    JOIN permissions p ON p.permission_id = up.permission_id
    WHERE up.user_id = $1 AND up.tenant_id = $2::uuid`;

@Injectable()
export class PostgreRoleRepository implements IRoleRepository{

    constructor(
        @InjectRepository(RoleOrmEntity)
        private readonly roleDb: Repository<RoleOrmEntity>,
        @InjectRepository(PermissionOrmEntity)
        private readonly permissionDb: Repository<PermissionOrmEntity>
    ){}

    async getAll(): Promise<Role[]> {
        return this.roleDb.find();
    }

    async getById(id: string): Promise<Role | null> {
        return this.roleDb.findOne({
            where: {
                role_id: id
            }
        });
    }

    async getPermissionsByRoleId(roleId: string): Promise<Permission[]> {
        return this.permissionDb
            .createQueryBuilder('p')
            .innerJoin('roles_permissions', 'rp', 'rp.permission_id = p.permission_id')
            .where('rp.role_id = :roleId', { roleId })
            .getMany();
    }

    // Root conserva sus permisos globales; owner/employee solo valen por su membresia activa en el tenant.
    async getPermissionCodesByUserId(userId: string, tenantId: string | null): Promise<string[]> {
        const [rows, direct]: { code: string }[][] = await Promise.all([
            this.permissionDb.manager.query(ROLE_CODES_SQL, [userId, tenantId]),
            this.permissionDb.manager.query(DIRECT_CODES_SQL, [userId, tenantId]),
        ]);

        return mergePermissionCodes(rows.map((r) => r.code), direct.map((r) => r.code));
    }

    async isRoot(userId: string): Promise<boolean> {
        const rows = await this.roleDb.manager.query(
            "SELECT 1 FROM users_roles ur JOIN roles r ON r.role_id = ur.role_id WHERE ur.user_id = $1 AND r.name = 'root' LIMIT 1",
            [userId],
        );
        return rows.length > 0;
    }
}
