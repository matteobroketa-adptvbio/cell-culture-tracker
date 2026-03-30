export type PlateFormat = 6 | 12 | 24 | 36 | 48 | 96;

export interface PlateDimensions {
  rows: number;
  cols: number;
}

export function getPlateDimensions(format: PlateFormat): PlateDimensions {
  switch (format) {
    case 6:
      return { rows: 2, cols: 3 };
    case 12:
      return { rows: 3, cols: 4 };
    case 24:
      return { rows: 4, cols: 6 };
    case 36:
      return { rows: 6, cols: 6 };
    case 48:
      return { rows: 6, cols: 8 };
    case 96:
      return { rows: 8, cols: 12 };
    default:
      return { rows: 8, cols: 12 };
  }
}

export function buildWellKeys(format: PlateFormat): string[] {
  const { rows, cols } = getPlateDimensions(format);
  const keys: string[] = [];
  for (let row = 0; row < rows; row += 1) {
    const rowChar = String.fromCharCode("A".charCodeAt(0) + row);
    for (let col = 1; col <= cols; col += 1) {
      keys.push(`${rowChar}${col}`);
    }
  }
  return keys;
}
