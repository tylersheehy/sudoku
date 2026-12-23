/* Shared: asks for a new puzzle. The work happens in puzzle-worker.js, in the background. Needs levels.js. */
'use strict';

const PUZZLE_WORKER = new URL('puzzle-worker.js', document.currentScript.src);
let puzzleJob = null; // the search under way, if any

// Resolves with { clues, solution, hit, steps? }, or null if another request or cancelPuzzle() replaced this one.
// options: day (YYYYMMDD) for a daily puzzle; type for a technique the puzzle must need; withSteps for the solution
// step by step. hit is false if the search ran out of tries and returned the closest puzzle it found.
function requestPuzzle(diff, { day = 0, type = '', withSteps = false } = {}) {
  cancelPuzzle();
  return new Promise((resolve, reject) => {
    const worker = new Worker(PUZZLE_WORKER, { type: 'module' });
    const job = puzzleJob = { cancel: () => finish(() => resolve(null)) };
    function finish(answer) {
      worker.terminate();
      if (puzzleJob === job) puzzleJob = null;
      answer();
    }
    worker.addEventListener('message', ({ data }) => finish(() => (data.error ? reject(new Error(data.error)) : resolve(data.puzzle))));
    worker.addEventListener('error', (e) => finish(() => reject(new Error(e.message || 'The puzzle maker could not start'))));
    worker.postMessage({ level: LEVEL_IDS.indexOf(diff), day, technique: type ? TYPE_IDS.indexOf(type) : -1, withSteps });
  });
}
function cancelPuzzle() { puzzleJob?.cancel(); }
