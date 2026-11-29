import { ForbiddenException } from '@nestjs/common';
import { PermissionsGuard } from 'src/roles/api/permissions.guard';

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;

  const reflector = { getAllAndOverride: jest.fn() };
  const roleRepository = { getPermissionCodesByUserId: jest.fn(), isRoot: jest.fn() };

  const buildContext = (user?: { sub: string }, tenant: { tenant_id: string } | undefined = { tenant_id: 't1' }) => {
    const request: any = { user, tenant };
    return {
      switchToHttp: () => ({ getRequest: () => request }),
      getHandler: () => 'handler',
      getClass: () => 'class',
    } as any;
  };

  const mockMetadata = (isPublic: boolean, required?: string[]) =>
    reflector.getAllAndOverride.mockImplementation((key: string) =>
      key === 'isPublic' ? isPublic : required,
    );

  beforeEach(() => {
    jest.clearAllMocks();
    roleRepository.isRoot.mockResolvedValue(false);
    guard = new PermissionsGuard(reflector as any, roleRepository as any);
  });

  it('debe permitir una ruta publica sin consultar la base de datos', async () => {
    mockMetadata(true, ['users.read']);

    await expect(guard.canActivate(buildContext())).resolves.toBe(true);
    expect(roleRepository.getPermissionCodesByUserId).not.toHaveBeenCalled();
  });

  it('debe permitir cuando no se requieren permisos sin consultar la base de datos', async () => {
    mockMetadata(false, []);

    await expect(guard.canActivate(buildContext({ sub: 'u1' }))).resolves.toBe(true);
    expect(roleRepository.getPermissionCodesByUserId).not.toHaveBeenCalled();
  });

  it('debe fallar cuando falta request.user', async () => {
    mockMetadata(false, ['users.read']);

    await expect(guard.canActivate(buildContext())).rejects.toThrow(ForbiddenException);
  });

  it('debe fallar cuando al usuario le falta alguno de los permisos requeridos', async () => {
    mockMetadata(false, ['users.read', 'users.write']);
    roleRepository.getPermissionCodesByUserId.mockResolvedValue(['users.read']);

    await expect(guard.canActivate(buildContext({ sub: 'u1' }))).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('debe permitir cuando el usuario tiene todos los permisos requeridos', async () => {
    mockMetadata(false, ['users.read', 'users.write']);
    roleRepository.getPermissionCodesByUserId.mockResolvedValue(['users.write', 'users.read', 'x']);

    await expect(guard.canActivate(buildContext({ sub: 'u1' }))).resolves.toBe(true);
    expect(roleRepository.getPermissionCodesByUserId).toHaveBeenCalledWith('u1', 't1');
  });

  it('owner en A y employee en B: en B solo valen los permisos de employee', async () => {
    mockMetadata(false, ['employees:create']);
    const byTenant: Record<string, string[]> = { tA: ['employees:create', 'orders:read'], tB: ['orders:read'] };
    roleRepository.getPermissionCodesByUserId.mockImplementation(async (_userId: string, tenantId: string) => byTenant[tenantId]);

    await expect(guard.canActivate(buildContext({ sub: 'u1' }, { tenant_id: 'tA' }))).resolves.toBe(true);
    await expect(guard.canActivate(buildContext({ sub: 'u1' }, { tenant_id: 'tB' }))).rejects.toThrow(ForbiddenException);
    expect(roleRepository.getPermissionCodesByUserId).toHaveBeenLastCalledWith('u1', 'tB');
  });

  it('sin tenant un usuario que no es root no tiene permisos', async () => {
    mockMetadata(false, ['users.read']);

    await expect(guard.canActivate(buildContext({ sub: 'u1' }, null as any))).rejects.toThrow(ForbiddenException);
    expect(roleRepository.getPermissionCodesByUserId).not.toHaveBeenCalled();
  });

  it('debe permitir a root cualquier permiso sin consultar los codigos', async () => {
    mockMetadata(false, ['anything:delete']);
    roleRepository.isRoot.mockResolvedValue(true);

    await expect(guard.canActivate(buildContext({ sub: 'root' }))).resolves.toBe(true);
    expect(roleRepository.getPermissionCodesByUserId).not.toHaveBeenCalled();
  });
});
