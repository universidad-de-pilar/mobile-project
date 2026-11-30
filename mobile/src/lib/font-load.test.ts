import { fontGateOpen, isLazyFont, startFontLoad, type FontStatus } from '@/lib/font-load';

describe('startFontLoad', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const flush = () => Promise.resolve().then(() => Promise.resolve());

  it('reports ready when the font loads before the deadline', async () => {
    const seen: FontStatus[] = [];
    startFontLoad(() => Promise.resolve(), (s) => seen.push(s), 3500);
    await flush();
    jest.advanceTimersByTime(5000);
    expect(seen).toEqual(['ready']);
  });

  it('falls back to classic at the deadline and swaps in when the font arrives late', async () => {
    const seen: FontStatus[] = [];
    let resolve!: () => void;
    startFontLoad(() => new Promise<void>((r) => (resolve = r)), (s) => seen.push(s), 3500);
    jest.advanceTimersByTime(3499);
    expect(seen).toEqual([]);
    jest.advanceTimersByTime(1);
    expect(seen).toEqual(['fallback']);
    resolve();
    await flush();
    expect(seen).toEqual(['fallback', 'ready']);
  });

  it('stays on fallback when the load fails', async () => {
    const seen: FontStatus[] = [];
    startFontLoad(() => Promise.reject(new Error('offline')), (s) => seen.push(s), 3500);
    await flush();
    jest.advanceTimersByTime(5000);
    expect(seen).toEqual(['fallback']);
  });

  it('cancel stops every later notification', async () => {
    const seen: FontStatus[] = [];
    let resolve!: () => void;
    const cancel = startFontLoad(() => new Promise<void>((r) => (resolve = r)), (s) => seen.push(s), 3500);
    cancel();
    jest.advanceTimersByTime(5000);
    resolve();
    await flush();
    expect(seen).toEqual([]);
  });
});

describe('font helpers', () => {
  it('only serif and rounded are downloaded', () => {
    expect(['classic', 'sans', 'serif', 'rounded'].map(isLazyFont)).toEqual([false, false, true, true]);
  });

  it('the gate waits only while the font is loading', () => {
    expect(fontGateOpen('loading')).toBe(false);
    expect(fontGateOpen('ready')).toBe(true);
    expect(fontGateOpen('fallback')).toBe(true);
  });
});
