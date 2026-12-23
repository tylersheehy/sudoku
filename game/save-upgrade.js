/* Game part 2 of 7: turns a game saved by version 1.0.x into the engine's format (engine/state-format.cpp).
   The old save is only read, never changed. Remove this file once 1.0.x saves no longer matter. Needs game-engine.js. */
'use strict';

const OLD_UNDO_LIMIT = 100;

// Returns bytes for engineOpen(), which checks them. Throws if the old save is unusable.
function upgradeOldSave(old) {
  const isGrid = (g) => Array.isArray(g) && g.length === 81;
  if (!old || !DIFFS[old.diff] || ![old.puzzle, old.solution, old.values, old.notes].every(isGrid)) {
    throw new Error('Not a saved game');
  }
  const out = [];
  const whole = (v, max) => Math.min(max, Math.max(0, Math.floor(Number(v) || 0)));
  const number = (v, bytes) => { for (let i = 0, n = BigInt(v); i < bytes; i++, n >>= 8n) out.push(Number(n & 255n)); };
  // Packs 81 small numbers, `width` bits each, lowest bit first.
  const pack = (cells, width) => {
    let buffer = 0, bits = 0;
    for (let i = 0; i < 81; i++) {
      buffer |= whole(cells?.[i], (1 << width) - 1) << bits;
      for (bits += width; bits >= 8; bits -= 8, buffer >>= 8) out.push(buffer & 255);
    }
    if (bits) out.push(buffer & 255);
  };

  const undo = (Array.isArray(old.history) ? old.history : []).filter((h) => isGrid(h?.v) && isGrid(h?.n)).slice(-OLD_UNDO_LIMIT);
  const type = old.practice || old.missed || '';
  const typeId = TYPE_IDS.indexOf(type);
  const flags = (old.unlimited ? FLAGS.unlimited : 0) | (typeId < 0 ? 0 : old.practice ? FLAGS.practice : FLAGS.missed);
  const hardest = old.hardest === techniqueName(NESTED_GUESSING) ? NESTED_GUESSING : TECHNIQUE_NAMES.indexOf(old.hardest);
  const seconds = whole(old.seconds, 0xFFFFFFFF), now = Date.now();

  out.push(...'SDKU'.split('').map((c) => c.charCodeAt(0)), 1, flags, LEVEL_IDS.indexOf(old.diff));
  number(Math.max(0, STATUS_NAMES.indexOf(old.status)), 1);
  number(0, 4); // not a daily puzzle
  number(1, 2); // generator version
  number(typeId < 0 ? NO_VALUE : typeId, 1);
  number(hardest < 0 ? NO_VALUE : hardest, 1);
  number(seconds, 4);
  number(Math.max(0, now - seconds * 1000), 8);
  number(now, 8);
  number(whole(old.score, 0xFFFF), 2);
  number(whole(old.mistakes, 0xFFFF), 2);
  number(whole(old.hints, 3), 1);
  number(0, 1);
  number(undo.length, 2);
  number(0, 4); // no move log, and two unused bytes
  number(329 + 133 * undo.length, 4);
  for (const g of [old.puzzle, old.solution, old.values]) pack(g, 4);
  pack(old.notes, 9);
  for (const g of [old.hinted, old.revealed, old.awarded]) pack(g, 1);
  for (let i = 0; i < 81; i++) number(whole(old.tries?.[i], 255), 1);
  for (const h of undo) { pack(h.v, 4); pack(h.n, 9); }
  number(crc32(out), 4);
  return Uint8Array.from(out);
}

function crc32(bytes) {
  let crc = ~0;
  for (const b of bytes) {
    crc ^= b;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xEDB88320 : 0);
  }
  return ~crc >>> 0;
}
