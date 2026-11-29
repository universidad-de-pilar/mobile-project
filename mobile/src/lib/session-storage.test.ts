jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// La clave guarda una sesión por tenant: cambiar de comercio no cierra la otra.
const store = new Map<string, string>();

function fakeWindow() {
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  };
}

function load(tenant: string | null) {
  jest.resetModules();
  fakeWindow();
  jest.doMock('react-native', () => ({ Platform: { OS: 'web' } }));
  jest.doMock('@/lib/tenant', () => ({ resolveTenantSlug: () => tenant }));
  let storage!: typeof import('./session-storage');
  jest.isolateModules(() => {
    storage = jest.requireActual<typeof import('./session-storage')>('./session-storage');
  });
  return storage;
}

describe('session-storage', () => {
  beforeEach(() => store.clear());

  it('guarda el token bajo el slug del tenant', async () => {
    const storage = load('local1');
    await storage.saveToken('abc');
    expect([...store.keys()]).toEqual(['mostrador.token.local1']);
  });

  it('sin tenant usa el separador con guion', async () => {
    const storage = load(null);
    await storage.saveToken('abc');
    expect([...store.keys()]).toEqual(['mostrador.token.-']);
  });

  it('lee y borra solo la clave del tenant actual', async () => {
    store.set('mostrador.token.local1', 'uno');
    store.set('mostrador.token.local2', 'dos');
    const storage = load('local1');
    expect(await storage.loadToken()).toBe('uno');
    await storage.clearToken();
    expect([...store.keys()]).toEqual(['mostrador.token.local2']);
  });
});
