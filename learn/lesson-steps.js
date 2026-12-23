/* Learn: reads the step-by-step solution that comes with a puzzle made with { withSteps: true }.
   The byte layout is described above encode_steps() in engine/sudoku.hpp. Needs levels.js. */
'use strict';

// Returns [{ before, after, pat }], one per step. before and after are boards: { g: digits, cand: candidate bits }.
// pat is the first pattern used in the step, in the same shape as the ones in lessons-data.js.
function readSteps(bytes) {
  let at = 4; // the first four bytes describe the whole puzzle and aren't needed here
  const u8 = () => bytes[at++];
  const u16 = () => u8() | (u8() << 8);
  const optional = () => { const v = u8(); return v === 0xFF ? undefined : v; };
  const many = (n, read) => Array.from({ length: n }, read);
  const board = () => {
    const cells = many(81, u16);
    return { g: cells.map((v) => (v & 0x8000 ? v & 15 : 0)), cand: cells.map((v) => (v & 0x8000 ? 0 : v)) };
  };
  const link = () => {
    const x = { cell: optional(), unit: optional(), digit: u8() };
    if (u8()) x.none = true;
    return x;
  };
  const pattern = () => {
    const p = { type: TYPE_IDS[u8()], digit: u8(), unit: optional(), box: optional() };
    p.byRow = u8() === 1;
    p.pivot = optional();
    p.wings = many(2, optional);
    p.mask = u16();
    p.cells = many(u8(), u8);
    p.lines = many(u8(), u8);
    p.trace = many(u16(), link);
    return p;
  };

  const count = u16(), steps = [];
  let before = board();
  for (let k = 0; k < count; k++) {
    at += 2; // the technique and level; the pattern already says which technique it is
    const pat = pattern(), after = board();
    steps.push({ before, after, pat });
    before = after;
  }
  return steps;
}
