jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// Comercio activo del backoffice: memoria + una única clave persistida.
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

function load(os: 'web' | 'ios') {
  jest.resetModules();
  if (os === 'web') fakeWindow();
  else delete (globalThis as { window?: unknown }).window;
  jest.doMock('react-native', () => ({ Platform: { OS: os } }));
  let tenant!: typeof import('./active-tenant');
  let secureStore!: { getItemAsync: jest.Mock; setItemAsync: jest.Mock; deleteItemAsync: jest.Mock };
  jest.isolateModules(() => {
    tenant = jest.requireActual<typeof import('./active-tenant')>('./active-tenant');
    secureStore = jest.requireMock('expo-secure-store');
  });
  return { tenant, secureStore };
}

describe('active-tenant', () => {
  beforeEach(() => store.clear());

  it('guarda el comercio activo en memoria y en la clave única', async () => {
    const { tenant } = load('web');
    await tenant.setActiveTenant('local1');
    expect(tenant.getActiveTenant()).toBe('local1');
    expect(store.get('mostrador.active-tenant')).toBe('local1');
  });

  it('al limpiar borra el valor persistido', async () => {
    const { tenant } = load('web');
    await tenant.setActiveTenant('local1');
    await tenant.setActiveTenant(null);
    expect(tenant.getActiveTenant()).toBeNull();
    expect(store.has('mostrador.active-tenant')).toBe(false);
  });

  it('en web hidrata al cargar el módulo y también con hydrate', async () => {
    store.set('mostrador.active-tenant', 'local2');
    const { tenant } = load('web');
    expect(tenant.getActiveTenant()).toBe('local2');
    await expect(tenant.hydrateActiveTenant()).resolves.toBe('local2');
  });

  it('en nativo usa SecureStore', async () => {
    const { tenant, secureStore } = load('ios');
    secureStore.getItemAsync.mockResolvedValueOnce('demo');
    await expect(tenant.hydrateActiveTenant()).resolves.toBe('demo');
    expect(secureStore.getItemAsync).toHaveBeenCalledWith('mostrador.active-tenant');

    await tenant.setActiveTenant('otro');
    expect(secureStore.setItemAsync).toHaveBeenCalledWith('mostrador.active-tenant', 'otro');

    await tenant.setActiveTenant(null);
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('mostrador.active-tenant');
    expect(tenant.getActiveTenant()).toBeNull();
  });
});
