import { filterOptions } from './select-rules';

const options = [
  { id: '1', label: 'Café de la mañana' },
  { id: '2', label: 'Promos del día' },
  { id: '3', label: 'Desayunos' },
  { id: '4', label: 'CAFETERÍA' },
];

describe('filterOptions', () => {
  it('returns every option when the query is empty', () => {
    expect(filterOptions(options, '  ', 10)).toEqual({ visible: options, hidden: 0 });
  });

  it('matches ignoring case and accents', () => {
    expect(filterOptions(options, 'cafe', 10).visible.map((o) => o.id)).toEqual(['1', '4']);
    expect(filterOptions(options, 'DIA', 10).visible.map((o) => o.id)).toEqual(['2']);
  });

  it('cuts the result at the limit and reports how many were left out', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ id: String(i), label: `Lista ${i}` }));
    const result = filterOptions(many, 'lista', 50);
    expect(result.visible).toHaveLength(50);
    expect(result.hidden).toBe(70);
  });

  it('returns nothing when no option matches', () => {
    expect(filterOptions(options, 'pizza', 10)).toEqual({ visible: [], hidden: 0 });
  });
});
