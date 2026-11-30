import { shouldAnimateSpinner } from '@/lib/spinner-rules';

describe('shouldAnimateSpinner', () => {
  it('animates only when reduce motion is known to be off', () => {
    expect(shouldAnimateSpinner(false)).toBe(true);
  });

  it('stays still with reduce motion on or while it is unknown', () => {
    expect(shouldAnimateSpinner(true)).toBe(false);
    expect(shouldAnimateSpinner(null)).toBe(false);
  });
});
