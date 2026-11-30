// Contraste WCAG 2.x: funciones puras usadas por el test de paletas del catálogo.

/** Luminancia relativa de un color hex (#RGB o #RRGGBB). */
export function relativeLuminance(hex: string): number {
  const value = hex.replace('#', '');
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value;
  const channel = (text: string) => {
    const c = parseInt(text, 16) / 255;
    // Umbral oficial: los canales oscuros se expanden linealmente.
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const r = channel(full.slice(0, 2));
  const g = channel(full.slice(2, 4));
  const b = channel(full.slice(4, 6));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Ratio de contraste WCAG (1 a 21); texto AA >= 4.5, texto grande e íconos >= 3. */
export function contrastRatio(foreground: string, background: string): number {
  const front = relativeLuminance(foreground);
  const back = relativeLuminance(background);
  const lighter = Math.max(front, back);
  const darker = Math.min(front, back);
  return (lighter + 0.05) / (darker + 0.05);
}
