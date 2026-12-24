/* Shared: loads the compiled C++ rules from shared/wasm/sudoku.wasm once per page. */
'use strict';

const RULES_BUFFER = 4096;
const rulesDecoder = new TextDecoder();
let rulesWasm = globalThis._testRulesWasm || null;
let rulesBuf = globalThis._testRulesBuf || 0;
let rulesLoading = null;

async function loadRules() {
  if (rulesWasm) return rulesWasm;
  if (!rulesLoading) {
    rulesLoading = (async () => {
      const { default: create } = await import('../shared/wasm/sudoku.js');
      const m = await create();
      const ptr = m._malloc(RULES_BUFFER);
      if (!ptr) throw new Error('Out of memory');
      rulesBuf = ptr;
      rulesWasm = m;
      return m;
    })();
  }
  return rulesLoading;
}

function rulesText(fn) {
  const n = fn(rulesBuf, RULES_BUFFER);
  if (n < 0) throw new Error(`Shared rules text failed (${n})`);
  return rulesDecoder.decode(rulesWasm.HEAPU8.subarray(rulesBuf, rulesBuf + n));
}

function rulesInts(count) {
  return Array.from(new Int32Array(rulesWasm.HEAPU8.buffer, rulesBuf, count));
}
