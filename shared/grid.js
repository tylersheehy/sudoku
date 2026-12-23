/* Shared: which row, column and box each cell is in. Cells are numbered 0 to 80, left to right, top to bottom. */
const ROW = [], COL = [], BOX = [];
for (let i = 0; i < 81; i++) {
  ROW[i] = Math.floor(i / 9);
  COL[i] = i % 9;
  BOX[i] = Math.floor(ROW[i] / 3) * 3 + Math.floor(COL[i] / 3);
}
// The cells of each unit: rows 0-8, columns 9-17, boxes 18-26.
const UNITS = [ROW, COL, BOX].flatMap((of) =>
  [...Array(9).keys()].map((n) => [...Array(81).keys()].filter((i) => of[i] === n)));
const sees = (i, j) => i !== j && (ROW[i] === ROW[j] || COL[i] === COL[j] || BOX[i] === BOX[j]);
const PEERS = ROW.map((_, i) => [...Array(81).keys()].filter((k) => sees(i, k)));
