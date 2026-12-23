// Turns solver results into the bytes the engine's rate_steps() produces, and game states into comparable
// bytes. Layouts are documented in engine/sudoku.hpp.
import { crc32 } from 'node:zlib';
import { js, TYPES, techId } from './reference.mjs';

export const hex = (bytes) => crc32(Uint8Array.from(bytes)).toString(16).padStart(8, '0');
const u16 = (out, v) => out.push(v & 255, (v >> 8) & 255);

// One cell in 16 bits: 0x8000 | digit when filled in, otherwise its candidates.
const board = (out, s) => { for (let i = 0; i < 81; i++) u16(out, s.g[i] ? 0x8000 | s.g[i] : s.cand[i]); };

function pattern(out, p) {
  const lines = p.lines || [], trace = p.trace || [], wings = p.wings || [0xFF, 0xFF];
  out.push(TYPES.indexOf(p.type), p.digit || 0, p.unit ?? 0xFF, p.box ?? 0xFF, p.byRow === undefined ? 0xFF : +p.byRow);
  out.push(p.pivot ?? 0xFF, wings[0], wings[1]);
  u16(out, p.mask || 0);
  const cells = p.cells || [];
  out.push(cells.length, ...cells, lines.length, ...lines);
  u16(out, trace.length);
  for (const t of trace) out.push(t.cell ?? 0xFF, t.unit ?? 0xFF, t.digit || 0, t.none ? 1 : 0);
}

// Header: solved, level, hardest technique, 0, step count (u16), starting board. Then each step:
// technique, level, pattern, board after the step.
export function stepBytes(puzzle) {
  const run = js.rate(puzzle, { record: true });
  const out = [run.solved ? 1 : 0, run.level, techId(run.hardest), 0];
  u16(out, run.steps.length);
  if (run.steps.length) board(out, run.steps[0].before);
  else board(out, { g: puzzle, cand: startCandidates(puzzle) });
  for (const s of run.steps) {
    out.push(techId(s.tech), s.lv);
    pattern(out, s.pat);
    board(out, s.after);
  }
  return out;
}

function startCandidates(puzzle) {
  return puzzle.map((v, i) => {
    if (v) return 0;
    let m = 511;
    for (let k = 0; k < 81; k++) {
      const same = ((k / 9) | 0) === ((i / 9) | 0) || k % 9 === i % 9 ||
        (((k / 27) | 0) === ((i / 27) | 0) && (((k % 9) / 3) | 0) === (((i % 9) / 3) | 0));
      if (k !== i && puzzle[k] && same) m &= ~(1 << (puzzle[k] - 1));
    }
    return m;
  });
}

const STATUS = ['playing', 'won', 'failed', 'gaveup'];
export function gameBytes(S) {
  const out = [...S.values];
  S.notes.forEach((n) => u16(out, n));
  out.push(...S.hinted, ...S.revealed, ...S.awarded, ...S.tries);
  u16(out, S.score); u16(out, S.mistakes);
  out.push(S.hints, STATUS.indexOf(S.status), S.unlimited ? 1 : 0);
  u16(out, S.history.length);
  return out;
}
