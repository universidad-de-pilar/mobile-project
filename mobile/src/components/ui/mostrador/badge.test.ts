import { contrastRatio } from '@/lib/wcag';

import { LICENSE_BADGE_COLORS } from './badge';

describe('LicenseBadge contraste WCAG AA', () => {
  it.each(Object.entries(LICENSE_BADGE_COLORS))('%s cumple AA (>= 4.5)', (_status, { background, color }) => {
    expect(contrastRatio(color, background)).toBeGreaterThanOrEqual(4.5);
  });
});
