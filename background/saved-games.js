// Reads the parts of a saved game that syncing needs. The engine can't run in the background, but the start of
// a save and its list of moves are easy to read. The layout is described in engine/state-format.cpp.
const HEADER = 52, SMALLEST = 385, SNAPSHOT = 133, MOVE = 6;
const STATUSES = ['playing', 'won', 'failed', 'gaveup'];

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (text) => Uint8Array.from(text.match(/../g) || [], (h) => parseInt(h, 16));
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

// Returns null if the bytes aren't a saved game.
function readSave(bytes) {
  if (bytes.length < SMALLEST || String.fromCharCode(...bytes.subarray(0, 4)) !== 'SDKU') return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const flags = bytes[5], undoCount = v.getUint16(42, true), moves = v.getUint16(44, true);
  const movesAt = HEADER + 329 + undoCount * SNAPSHOT;
  if (bytes.length !== movesAt + moves * MOVE + 4 || bytes[6] > 5 || bytes[7] > 3) return null;
  const startedAt = Number(v.getBigUint64(20, true)), lastMoveAt = Number(v.getBigUint64(28, true));
  const day = v.getUint32(8, true), status = STATUSES[bytes[7]], hints = bytes[40];
  const end = status === 'won' || status === 'gaveup' ? lastMoveAt : Date.now();
  return {
    difficulty: bytes[6], day, status, startedAt, lastMoveAt, hints, mistakes: v.getUint16(38, true),
    seconds: day ? Math.max(0, Math.floor((end - startedAt) / 1000)) : v.getUint32(16, true),
    practice: !!(flags & 4), technique: bytes[14], tooManyMoves: !!(flags & 16),
    touched: undoCount > 0 || hints < 3 || status !== 'playing',
    moves: bytes.subarray(movesAt, movesAt + moves * MOVE),
  };
}

// The same for what the game page stores (save() in game/game-rules.js), with the time of the last change.
// That is 0 for a puzzle nobody has played yet, so opening one never replaces a real game on another computer.
function readRecord(record) {
  let game = null;
  try { game = readSave(fromBase64(record.state)); } catch (err) { /* not a saved game */ }
  return game && { ...game, editedAt: game.touched ? record.movedAt || game.lastMoveAt : 0 };
}

// Turns a save from the server into what the game page stores. `fromCloud` tells an open game page to show it.
function recordFromCloud(bytes, movedAt) {
  const g = readSave(bytes);
  if (!g) return null;
  return {
    state: toBase64(bytes), diff: LEVEL_IDS[g.difficulty], day: g.day, status: g.status, seconds: g.seconds,
    mistakes: g.mistakes, hints: g.hints, practice: g.practice ? TYPE_IDS[g.technique] || '' : '',
    sel: -1, notesMode: false, entryId: '', rank: 0, movedAt, fromCloud: true,
  };
}
