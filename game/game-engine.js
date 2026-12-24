/* Game part 1 of 8: talks to the compiled engine in shared/wasm/, which knows the rules and holds the current game.
   The byte layouts used here are described in engine/sudoku.hpp and engine/state-format.cpp. Needs levels.js. */
'use strict';

const ACTIONS = { enter: 1, note: 2, erase: 3, undo: 4, hint: 5, keep: 6, giveUp: 7, tick: 8 };
const STATUS_NAMES = ['playing', 'won', 'failed', 'gaveup'];
const FLAGS = { daily: 1, unlimited: 2, practice: 4, missed: 8, oneMistake: 32 };
const TECHNIQUE_NAMES = ['Naked single', 'Hidden single', 'Locked candidates', 'Naked pair', 'Hidden pair',
  'Naked triple', 'Hidden triple', 'X-Wing', 'XY-Wing', 'Swordfish', 'Forcing chain'];
const NO_VALUE = 0xFF, NESTED_GUESSING = 0xFE;
const techniqueName = (id) => (id === NESTED_GUESSING ? 'Nested guessing' : TECHNIQUE_NAMES[id] || '');

const BUFFER_SIZE = 32768; // also the largest saved game the engine accepts
let engine = null, engineBuffer = 0;

async function loadEngine() {
  if (engine) return;
  const { default: create } = await import('../shared/wasm/sudoku.js');
  const loaded = await create();
  engineBuffer = loaded._malloc(BUFFER_SIZE);
  if (!engineBuffer) throw new Error('Out of memory');
  engine = loaded;
}
const readBuffer = (size) => engine.HEAPU8.slice(engineBuffer, engineBuffer + size);
const writeBuffer = (bytes, at = 0) => engine.HEAPU8.set(bytes, engineBuffer + at);
function check(result, what) {
  if (result < 0) throw new Error(`${what} failed (${result})`);
  return result;
}

// Starts a game. type is the technique being practised, if any; missed means no puzzle needing it was found.
// startedAt is when the clock started, for a ranked game handed out by the server a moment ago. oneMistake: the first
// wrong digit ends that game.
function engineStart(made, { diff, day = 0, type = '', missed = false, startedAt = Date.now(), oneMistake = false }) {
  writeBuffer(made.clues);
  writeBuffer(made.solution, 81);
  const flags = (day ? FLAGS.daily : 0) | (type ? (missed ? FLAGS.missed : FLAGS.practice) : 0) | (oneMistake ? FLAGS.oneMistake : 0);
  check(engine._game_new(engineBuffer, engineBuffer + 81, LEVEL_IDS.indexOf(diff), day,
    type ? TYPE_IDS.indexOf(type) : -1, flags, startedAt), 'Starting a game');
}

// Returns false, changing nothing, if the move isn't allowed.
const engineAct = (action, cell = -1, value = 0) => engine._game_action(ACTIONS[action], cell, value, Date.now()) === 0;

// What a hint would fill in: { cell, digit, technique, unit }, or null. technique is NO_VALUE for a cell the player chose.
function engineHint(cell) {
  if (engine._get_hint(cell, engineBuffer) !== 0) return null;
  const [at, digit, technique, unit] = readBuffer(4);
  return { cell: at, digit, technique, unit };
}

// Everything the screen shows about the current game.
function engineView() {
  const bytes = readBuffer(check(engine._game_view(engineBuffer, BUFFER_SIZE), 'Reading the game'));
  const v = new DataView(bytes.buffer);
  const flags = bytes[5], type = TYPE_IDS[bytes[14]] || '';
  const grid = (k) => [...bytes.subarray(52 + 81 * k, 52 + 81 * (k + 1))];
  return {
    diff: LEVEL_IDS[bytes[6]], status: STATUS_NAMES[bytes[7]], day: v.getUint32(8, true),
    unlimited: !!(flags & FLAGS.unlimited), oneMistake: !!(flags & FLAGS.oneMistake),
    practice: flags & FLAGS.practice ? type : '', missed: flags & FLAGS.missed ? type : '',
    hardest: techniqueName(bytes[15]), seconds: v.getUint32(16, true),
    startedAt: Number(v.getBigUint64(20, true)), lastMoveAt: Number(v.getBigUint64(28, true)),
    score: v.getUint16(36, true), mistakes: v.getUint16(38, true), hints: bytes[40], undoCount: v.getUint16(42, true),
    puzzle: grid(0), solution: grid(1), values: grid(2), hinted: grid(3), revealed: grid(4),
    notes: Array.from({ length: 81 }, (_, i) => v.getUint16(619 + 2 * i, true)),
  };
}

// Saved games are bytes, stored as text because Chrome's storage only keeps JSON.
function engineSave() {
  return btoa(String.fromCharCode(...readBuffer(check(engine._export_state(engineBuffer, BUFFER_SIZE), 'Saving'))));
}
// Throws if the bytes are damaged. The current game is then unchanged.
function engineOpen(bytes) {
  if (bytes.length > BUFFER_SIZE) throw new Error('The saved game is too big');
  writeBuffer(bytes);
  check(engine._import_state(engineBuffer, bytes.length), 'Opening the saved game');
}
const bytesFromText = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
