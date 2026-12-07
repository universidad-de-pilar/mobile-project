jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));

// Local activo del backoffice: un mapa por comercio en una única clave persistida.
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
  let activeStore!: typeof import('./active-store');
  let secureStore!: { getItemAsync: jest.Mock; setItemAsync: jest.Mock; deleteItemAsync: jest.Mock };
  jest.isolateModules(() => {
    activeStore = jest.requireActual<typeof import('./active-store')>('./active-store');
    secureStore = jest.requireMock('expo-secure-store');
  });
  return { activeStore, secureStore };
}

describe('active-store', () => {
  beforeEach(() => store.clear());

  it('guarda el local elegido por comercio sin pisar los demás', async () => {
    const { activeStore } = load('web');
    await activeStore.setActiveStoreId('local1', 's1');
    await activeStore.setActiveStoreId('local2', 's2');
    expect(activeStore.getActiveStoreId('local1')).toBe('s1');
    expect(activeStore.getActiveStoreId('local2')).toBe('s2');
    expect(JSON.parse(store.get('mostrador.active-store') ?? '{}')).toEqual({ local1: 's1', local2: 's2' });
  });

  it('con null quita solo el comercio indicado', async () => {
    const { activeStore } = load('web');
    await activeStore.setActiveStoreId('local1', 's1');
    await activeStore.setActiveStoreId('local2', 's2');
    await activeStore.setActiveStoreId('local1', null);
    expect(activeStore.getActiveStoreId('local1')).toBeNull();
    expect(activeStore.getActiveStoreId('local2')).toBe('s2');
  });

  it('en web hidrata al cargar el módulo y también con hydrate', async () => {
    store.set('mostrador.active-store', JSON.stringify({ local1: 's9' }));
    const { activeStore } = load('web');
    expect(activeStore.getActiveStoreId('local1')).toBe('s9');
    await expect(activeStore.hydrateActiveStore()).resolves.toEqual({ local1: 's9' });
  });

  it('ignora un valor guardado que no es un mapa válido', async () => {
    store.set('mostrador.active-store', 'no-es-json');
    const { activeStore } = load('web');
    expect(activeStore.getActiveStoreId('local1')).toBeNull();
  });

  it('en nativo usa SecureStore y serializa el mapa', async () => {
    const { activeStore, secureStore } = load('ios');
    secureStore.getItemAsync.mockResolvedValueOnce(JSON.stringify({ demo: 's1' }));
    await expect(activeStore.hydrateActiveStore()).resolves.toEqual({ demo: 's1' });
    expect(secureStore.getItemAsync).toHaveBeenCalledWith('mostrador.active-store');

    await activeStore.setActiveStoreId('demo', 's2');
    expect(secureStore.setItemAsync).toHaveBeenCalledWith('mostrador.active-store', JSON.stringify({ demo: 's2' }));

    await activeStore.clearActiveStores();
    expect(secureStore.deleteItemAsync).toHaveBeenCalledWith('mostrador.active-store');
    expect(activeStore.getActiveStoreId('demo')).toBeNull();
  });
});

describe('resolveActiveStore', () => {
  const stores = [
    { store_id: 's1', name: 'Palermo' },
    { store_id: 's2', name: 'Centro' },
  ];

  it('prefiere el local guardado si sigue existiendo', () => {
    const { activeStore } = load('web');
    expect(activeStore.resolveActiveStore(stores, 's2')).toEqual(stores[1]);
  });

  it('cae al primero cuando el guardado no está en la lista', () => {
    const { activeStore } = load('web');
    expect(activeStore.resolveActiveStore(stores, 's9')).toEqual(stores[0]);
    expect(activeStore.resolveActiveStore(stores, null)).toEqual(stores[0]);
  });

  it('devuelve undefined sin locales', () => {
    const { activeStore } = load('web');
    expect(activeStore.resolveActiveStore([], 's1')).toBeUndefined();
  });
});
