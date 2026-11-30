import { contrastRatio, relativeLuminance } from '@/lib/wcag';

describe('relativeLuminance', () => {
  it('matches the WCAG reference values', () => {
    // Valor oficial del entendimiento de WCAG 1.4.3.
    expect(relativeLuminance('#000000')).toBeCloseTo(0, 10);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 10);
    expect(relativeLuminance('#808080')).toBeCloseTo(0.2158605, 5);
  });

  it('expands shorthand hex', () => {
    expect(relativeLuminance('#FFF')).toBeCloseTo(relativeLuminance('#FFFFFF'), 10);
  });
});

describe('contrastRatio', () => {
  it('is 21 for black on white and symmetric', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 10);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 10);
  });

  it('is 1 for a color against itself', () => {
    expect(contrastRatio('#EA580C', '#EA580C')).toBeCloseTo(1, 10);
  });
});
