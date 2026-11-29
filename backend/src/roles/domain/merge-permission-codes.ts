// Permisos efectivos: los del rol mas los otorgados a la persona, sin repetir.
export const mergePermissionCodes = (roleCodes: string[], directCodes: string[]): string[] =>
    [...new Set([...roleCodes, ...directCodes])];
