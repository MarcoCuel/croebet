import type { CSSProperties } from "react";

type Position = readonly [row: number, column: number];

const compactPositions: readonly (readonly Position[])[] = [
  [], [[1, 5]], [[1, 2], [1, 8]], [[2, 1], [1, 5], [2, 9]],
  [[2, 1], [1, 3], [1, 7], [2, 9]],
  [[2, 1], [1, 1], [1, 5], [1, 9], [2, 9]],
  [[3, 1], [2, 1], [1, 3], [1, 7], [2, 9], [3, 9]],
];

const widePositions: Partial<Record<number, readonly Position[]>> = {
  6: [[3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9]],
  7: [[3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9]],
  8: [[4, 1], [3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9], [4, 9]],
  9: [[4, 1], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 9]],
  10: [[4, 1], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 9], [4, 5]],
};

const spectatorPositions: readonly (readonly Position[])[] = [
  [], [[1, 5]],
  [[1, 5], [3, 5]],
  [[1, 2], [1, 8], [3, 5]],
  [[2, 1], [1, 5], [2, 9], [3, 5]],
  [[3, 2], [1, 1], [1, 5], [1, 9], [3, 8]],
  [[3, 1], [1, 1], [1, 5], [1, 9], [3, 9], [3, 5]],
  [[3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9], [3, 5]],
  [[4, 2], [3, 1], [2, 1], [1, 2], [1, 8], [2, 9], [3, 9], [4, 8]],
  [[4, 2], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 8]],
  [[4, 1], [3, 1], [2, 1], [1, 1], [1, 5], [1, 9], [2, 9], [3, 9], [4, 9], [4, 5]],
];

export function tableSeats(count: number, localSeat?: number) {
  const seats = Array.from({ length: count - Number(localSeat !== undefined) }, (_, index) =>
    (index + (localSeat === undefined ? 0 : localSeat + 1)) % count);
  const expanded = count > 6;
  const positions = localSeat === undefined ? spectatorPositions[count]
    : (expanded && widePositions[seats.length]) || compactPositions[seats.length];
  const lastRow = positions ? (expanded && seats.length >= 8 ? 4 : 3) : Math.ceil(seats.length / 3);
  return {
    expanded, lastRow,
    seats: seats.map((seat, index) => {
      const [row, column] = positions?.[index] ?? [Math.floor(index / 3) + 1, 1 + index % 3 * 4];
      const edgeRow = row === 1 || row === lastRow;
      const desktopColumn = column === 5 ? 10
        : edgeRow && (column === 2 || column === 8) ? (column < 5 ? 6 : 14)
        : edgeRow ? (column < 5 ? 5 : 15)
        : (column < 5 ? 1 : 19);
      return { seat, row, column, style: (expanded ? {
        gridRow: row, "--table-seat-column": column, "--table-desktop-column": desktopColumn,
      } : { gridRow: row, gridColumn: `${column} / span 4` }) as CSSProperties };
    }),
  };
}

