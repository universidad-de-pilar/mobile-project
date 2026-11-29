import { mergePermissionCodes } from 'src/roles/domain/merge-permission-codes';

describe('mergePermissionCodes', () => {
  it('debe unir los codigos del rol y los directos sin repetir', () => {
    expect(mergePermissionCodes(['orders:read', 'orders:update'], ['metrics:read', 'orders:read']))
      .toEqual(['orders:read', 'orders:update', 'metrics:read']);
  });

  it('debe deduplicar dentro de cada lista', () => {
    expect(mergePermissionCodes(['a', 'a'], ['b', 'b'])).toEqual(['a', 'b']);
  });

  it('debe devolver la lista del rol cuando no hay permisos directos', () => {
    expect(mergePermissionCodes(['a', 'b'], [])).toEqual(['a', 'b']);
  });

  it('debe devolver los directos cuando el rol no aporta codigos', () => {
    expect(mergePermissionCodes([], ['metrics:read'])).toEqual(['metrics:read']);
  });

  it('debe devolver vacio cuando no hay codigos', () => {
    expect(mergePermissionCodes([], [])).toEqual([]);
  });
});
