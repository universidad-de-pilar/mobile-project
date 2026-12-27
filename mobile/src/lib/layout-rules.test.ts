import {
  DENSE_ROW_MIN,
  OPTION_SIDE_MIN,
  SINGLE_COLUMN_MAX,
  breakpointFor,
  chunk,
  formLayout,
  masterDetailLayout,
  previewPaneWidth,
  splitLayout,
} from './layout-rules';

describe('breakpointFor', () => {
  it.each([
    [0, 'compact'],
    [599, 'compact'],
    [600, 'medium'],
    [899, 'medium'],
    [900, 'expanded'],
    [1279, 'expanded'],
    [1280, 'wide'],
    [2560, 'wide'],
  ])('%i => %s', (width, expected) => {
    expect(breakpointFor(width)).toBe(expected);
  });
});

describe('formLayout', () => {
  it.each([
    [360, 1, 360],
    [519, 1, 519],
    [520, 2, 520],
    [712, 2, 712],
    [880, 2, 712],
    [900, 2, 712],
    [959, 2, 712],
  ])('without side panel, %i => %i columns on a main column of %i', (width, columns, mainWidth) => {
    expect(formLayout(width)).toEqual({ columns, sidePanel: false, mainWidth, denseRows: false });
  });

  it('caps the single column at SINGLE_COLUMN_MAX', () => {
    expect(SINGLE_COLUMN_MAX).toBe(712);
    expect(formLayout(959).mainWidth).toBe(SINGLE_COLUMN_MAX);
  });

  it('shows the side panel from 960 and measures columns on the main column', () => {
    // 960 - 320 - 24 = 616: dos columnas.
    expect(formLayout(960)).toEqual({ columns: 2, sidePanel: true, mainWidth: 616, denseRows: false });
    // 1223 - 344 = 879; 1224 - 344 = 880.
    expect(formLayout(1223)).toMatchObject({ columns: 2, sidePanel: true, mainWidth: 879 });
    expect(formLayout(1224)).toMatchObject({ columns: 3, sidePanel: true, mainWidth: 880 });
  });

  it('enables dense rows from DENSE_ROW_MIN of main column', () => {
    // 1103 - 344 = 759; 1104 - 344 = 760.
    expect(formLayout(1103).denseRows).toBe(false);
    expect(formLayout(1104).denseRows).toBe(true);
    // Ventana de 1280 con menú lateral: contenido 1000, columna principal 656.
    expect(formLayout(1000)).toMatchObject({ mainWidth: 656, denseRows: false });
    expect(DENSE_ROW_MIN).toBe(760);
  });
});

describe('masterDetailLayout', () => {
  it('navigates from list to detail below 720', () => {
    expect(masterDetailLayout(719)).toEqual({ split: false, masterWidth: 719, detailWidth: 719, priceColumn: false });
  });

  it('splits from 720 with a 280 master', () => {
    // 720 - 280 - 24 = 416.
    expect(masterDetailLayout(720)).toEqual({ split: true, masterWidth: 280, detailWidth: 416, priceColumn: false });
  });

  it('widens the master to 320 from 1000', () => {
    expect(masterDetailLayout(999)).toMatchObject({ masterWidth: 280, detailWidth: 695 });
    expect(masterDetailLayout(1000)).toMatchObject({ masterWidth: 320, detailWidth: 656 });
  });

  it('shows the price column from a 560 detail', () => {
    // 863 - 304 = 559; 864 - 304 = 560.
    expect(masterDetailLayout(863)).toMatchObject({ detailWidth: 559, priceColumn: false });
    expect(masterDetailLayout(864)).toMatchObject({ detailWidth: 560, priceColumn: true });
  });
});

describe('splitLayout', () => {
  const options = { sideWidth: 320, mainMin: DENSE_ROW_MIN };

  it('moves the side panel aside from OPTION_SIDE_MIN keeping dense rows', () => {
    expect(OPTION_SIDE_MIN).toBe(1104);
    // 1103 - 344 = 759: sin panel, la columna principal es todo el contenido.
    expect(splitLayout(1103, options)).toEqual({ split: false, mainWidth: 1103, denseRows: true });
    expect(splitLayout(1104, options)).toEqual({ split: true, mainWidth: 760, denseRows: true });
  });

  it('enables dense rows from DENSE_ROW_MIN of main column', () => {
    expect(splitLayout(759, options)).toEqual({ split: false, mainWidth: 759, denseRows: false });
    expect(splitLayout(760, options)).toEqual({ split: false, mainWidth: 760, denseRows: true });
  });
});

describe('previewPaneWidth', () => {
  it.each([
    [1152, 462],
    [744, 380],
    [620, 280],
    [584, 280],
  ])('%i => %i', (width, expected) => {
    expect(previewPaneWidth(width)).toBe(expected);
  });
});

describe('chunk', () => {
  it('splits in groups of N without padding', () => {
    expect(chunk([], 2)).toEqual([]);
    expect(chunk([1, 2, 3, 4], 2)).toEqual([[1, 2], [3, 4]]);
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('treats a size below 1 as 1', () => {
    expect(chunk([1, 2], 0)).toEqual([[1], [2]]);
    expect(chunk([1, 2], -3)).toEqual([[1], [2]]);
  });
});
