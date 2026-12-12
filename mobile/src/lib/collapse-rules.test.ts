import { toggleOpenKey } from './collapse-rules';

describe('toggleOpenKey', () => {
  it('opens a closed key and closes an open one', () => {
    expect([...toggleOpenKey(new Set(), 'a', false)]).toEqual(['a']);
    expect([...toggleOpenKey(new Set(['a', 'b']), 'a', false)]).toEqual(['b']);
  });

  it('keeps a forced key open and stores it as open', () => {
    expect([...toggleOpenKey(new Set(['a']), 'a', true)]).toEqual(['a']);
    expect([...toggleOpenKey(new Set(), 'a', true)]).toEqual(['a']);
  });

  it('returns a new set without touching the given one', () => {
    const open = new Set(['a']);
    const next = toggleOpenKey(open, 'b', false);
    expect(next).not.toBe(open);
    expect([...open]).toEqual(['a']);
  });
});
