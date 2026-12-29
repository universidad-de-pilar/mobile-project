import {
  COVER_TEXT,
  COVER_TEXT_RATIO_START,
  NEUTRAL_PALETTE,
  PALETTES,
  THEME_PALETTES,
  THEME_STATUS,
  coverScrimOpacityAt,
  paletteContrastPairs,
  themeContrastPairs,
} from '@/lib/theme';
import { contrastRatio } from '@/lib/wcag';

// Requisito de UX aprobado: cualquier combinación de variantes es legible.
// Este test recorre TODAS las paletas y todos los pares texto/fondo que el
// catálogo temático renderiza; si alguno baja de AA, falla.
describe('WCAG AA sobre las paletas del catálogo', () => {
  it.each(THEME_PALETTES)('palette %s cumple AA en todos los pares', (palette) => {
    const failures = themeContrastPairs(palette)
      .map((pair) => ({ ...pair, ratio: contrastRatio(pair.fg, pair.bg) }))
      .filter((pair) => pair.ratio < pair.min);
    if (failures.length > 0) {
      throw new Error(
        `Paleta ${palette} fuera de AA: ` +
          failures.map((f) => `${f.label} ${f.fg} sobre ${f.bg} = ${f.ratio.toFixed(2)} (mínimo ${f.min})`).join('; '),
      );
    }
  });

  it('the neutral first-paint palette also meets AA on every pair', () => {
    const failures = paletteContrastPairs(NEUTRAL_PALETTE).filter((pair) => contrastRatio(pair.fg, pair.bg) < pair.min);
    expect(failures).toEqual([]);
  });

  it('covers every palette and at least the text pairs per palette', () => {
    for (const palette of THEME_PALETTES) {
      const pairs = themeContrastPairs(palette);
      expect(pairs.filter((p) => p.min === 4.5).length).toBeGreaterThanOrEqual(14);
      expect(pairs.filter((p) => p.min === 3).length).toBeGreaterThanOrEqual(4);
    }
  });

  it('the classic accent pair is the tightest one and still passes', () => {
    // Par verificado en el diseño: 4.52. Si baja, el look default dejó de cumplir AA.
    expect(contrastRatio(PALETTES.classic.accentText, PALETTES.classic.accentSoft)).toBeGreaterThanOrEqual(4.5);
  });

  it('status tokens keep AA on their soft backgrounds', () => {
    expect(contrastRatio(THEME_STATUS.successText, THEME_STATUS.successSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(THEME_STATUS.dangerText, THEME_STATUS.dangerSoft)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#FFFFFF', THEME_STATUS.whatsappStrong)).toBeGreaterThanOrEqual(4.5);
  });

  it('integrated cover keeps its upper area clean and AA behind the full text block on a white image', () => {
    // El peor caso es una imagen blanca: el texto blanco se mide contra el gris que deja el velo.
    const grayOverWhite = (alpha: number) => {
      const value = Math.round(255 * (1 - alpha))
        .toString(16)
        .padStart(2, '0');
      return `#${value}${value}${value}`;
    };
    expect(coverScrimOpacityAt(0.2)).toBe(0);
    expect(COVER_TEXT).toBe('#FFFFFF');
    const lowest = coverScrimOpacityAt(COVER_TEXT_RATIO_START);
    expect(contrastRatio(COVER_TEXT, grayOverWhite(lowest))).toBeGreaterThanOrEqual(4.5);
    for (let ratio = COVER_TEXT_RATIO_START; ratio <= 1; ratio += 0.01) {
      const alpha = coverScrimOpacityAt(ratio);
      expect(contrastRatio(COVER_TEXT, grayOverWhite(alpha))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
