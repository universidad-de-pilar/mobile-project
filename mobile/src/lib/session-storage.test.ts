jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// Una sola sesión guardada: el comercio activo se resuelve aparte (active-tenant).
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
  let storage!: typeof import('./session-storage');
  let secureStore!: { getItemAsync: jest.Mock; setItemAsync: jest.Mock; deleteItemAsync: jest.Mock };
  jest.isolateModules(() => {
    storage = jest.requireActual<typeof import('./session-storage')>('./session-storage');
    secureStore = jest.requireMock('expo-secure-store');
  });
  return { storage, secureStore };
}

describe('session-storage', () => {
  beforeEach(() => store.clear());

  it('guarda el token bajo la clave única', async () => {
    const { storage } = load('web');
    await storage.saveToken('abc');
    expect([...store.keys()]).toEqual(['mostrador.token']);
  });

  it('lee el token guardado', async () => {
    store.set('mostrador.token', 'abc');
    const { storage } = load('web');
    await expect(storage.loadToken()).resolves.toBe('abc');
  });

  it('borra el token', async () => {
    store.set('mostrador.token', 'abc');
    const { storage } = load('web');
    await storage.clearToken();
    expect(store.size).toBe(0);
  });

  it('en nativo usa SecureStore', async () => {
    const { storage, secureStore } = load('ios');
    secureStore.getItemAsync.mockResolvedValueOnce('abc');
    await expect(storage.loadToken()).resolves.toBe('abc');
    expect(secureStore.getItemAsync).toHaveBeenCalledWith('mostrador.token');

    await storage.saveToken('otro');
    expect(secureStore.setItemAsync).toHaveBeenCalledWith('mostrador.token', 'otro');

    await storage.clearToken();
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('mostrador.token');
  });
});
