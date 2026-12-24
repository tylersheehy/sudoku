/* Shared: emoji share cards, friend challenge encoding/decoding, and accessible clipboard copy feedback.
   Needs rules-wasm.js. */
'use strict';

const {
  dailyShareCard,
  rankedShareCard,
  encodeChallengeCode,
  decodeChallengeCode,
  extractChallengeCode,
  unpackSaveBits,
  copyTextWithFeedback,
} = (() => {
  const encoder = new TextEncoder();
  const feedbackTimers = new WeakMap();

  function dailyShareCard({ day = 0, level, seconds, mistakes, hintsUsed = 0, streak = 0, clues, hinted }) {
    const ptr = rulesWasm._malloc(162);
    if (!ptr) throw new Error('Out of memory');
    try {
      rulesWasm.HEAPU8.set(clues, ptr);
      rulesWasm.HEAPU8.set(hinted, ptr + 81);
      return rulesText((p, cap) => rulesWasm._rules_daily_share_card(
        day | 0, level | 0, seconds | 0, mistakes | 0, hintsUsed | 0, streak | 0, ptr, ptr + 81, p, cap
      ));
    } finally {
      rulesWasm._free(ptr);
    }
  }

  function rankedShareCard({ points, change, level, seconds, streak = 0, won = true, promoted = false }) {
    return rulesText((p, cap) => rulesWasm._rules_ranked_share_card(
      points | 0, change | 0, level | 0, seconds | 0, streak | 0, won ? 1 : 0, promoted ? 1 : 0, p, cap
    ));
  }

  function encodeChallengeCode(level, clues, targetSeconds) {
    const ptr = rulesWasm._malloc(81);
    if (!ptr) throw new Error('Out of memory');
    try {
      rulesWasm.HEAPU8.set(clues, ptr);
      return rulesText((p, cap) => rulesWasm._rules_encode_challenge(level | 0, ptr, targetSeconds | 0, p, cap));
    } finally {
      rulesWasm._free(ptr);
    }
  }

  function extractChallengeCode(input) {
    const text = String(input || '').trim();
    if (!text) return '';
    const hashMatch = /(?:^|[#?&])challenge=([0-9A-Za-z]+)/.exec(text);
    if (hashMatch) return hashMatch[1];
    if (/^[0-9A-Za-z]+$/.test(text)) return text;
    const tokenMatch = /[0-9A-Za-z]{40,80}/.exec(text);
    return tokenMatch ? tokenMatch[0] : text;
  }

  function decodeChallengeCode(input) {
    const code = extractChallengeCode(input);
    if (!code) return null;
    const bytes = encoder.encode(code);
    const total = bytes.length + 170; // bytes + 81 clues + 81 solution + 8 meta
    const base = rulesWasm._malloc(total);
    if (!base) return null;
    // Place int32 metadata first so it stays 4/8-byte aligned from malloc().
    const metaPtr = base, cluesPtr = base + 8, solPtr = cluesPtr + 81, inPtr = solPtr + 81;
    try {
      rulesWasm.HEAPU8.set(bytes, inPtr);
      if (rulesWasm._rules_decode_challenge(inPtr, bytes.length, cluesPtr, solPtr, metaPtr) !== 0) return null;
      const view = new DataView(rulesWasm.HEAPU8.buffer, metaPtr, 8);
      return {
        code,
        level: view.getInt32(0, true),
        targetSeconds: view.getInt32(4, true),
        clues: Array.from(rulesWasm.HEAPU8.subarray(cluesPtr, cluesPtr + 81)),
        solution: Array.from(rulesWasm.HEAPU8.subarray(solPtr, solPtr + 81)),
      };
    } finally {
      rulesWasm._free(base);
    }
  }

  // Unpacks 81 values stored little-endian bit-packed inside SDKU save bytes (engine/state-format.cpp).
  function unpackSaveBits(bytes, offset, width) {
    const out = new Uint8Array(81);
    const mask = (1 << width) - 1;
    let at = offset, buf = 0, bits = 0;
    for (let i = 0; i < 81; i++) {
      while (bits < width) {
        buf |= bytes[at++] << bits;
        bits += 8;
      }
      out[i] = buf & mask;
      buf >>>= width;
      bits -= width;
    }
    return out;
  }

  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }

  async function copyTextWithFeedback(text, buttonEl, statusEl, message = 'Copied!') {
    let copied;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch (err) {
      try { copied = fallbackCopy(text); } catch (fallbackErr) { copied = false; }
    }
    if (buttonEl) {
      const prev = feedbackTimers.get(buttonEl);
      if (prev) clearTimeout(prev);
      delete buttonEl.dataset.copied;
      delete buttonEl.dataset.failed;
      buttonEl.dataset[copied ? 'copied' : 'failed'] = 'true';
    }
    if (statusEl) {
      const label = copied ? message : 'Could not copy. Select and copy manually.';
      const next = statusEl.textContent === label ? label + '\u00A0' : label;
      statusEl.textContent = next;
      statusEl.classList.toggle('error', !copied);
      statusEl.classList.add('show');
    }
    const timer = setTimeout(() => {
      if (buttonEl) {
        delete buttonEl.dataset.copied;
        delete buttonEl.dataset.failed;
      }
      if (statusEl) {
        statusEl.classList.remove('show', 'error');
        statusEl.textContent = '';
      }
    }, 2200);
    if (buttonEl) feedbackTimers.set(buttonEl, timer);
    return copied;
  }

  return {
    dailyShareCard,
    rankedShareCard,
    encodeChallengeCode,
    decodeChallengeCode,
    extractChallengeCode,
    unpackSaveBits,
    copyTextWithFeedback,
  };
})();
