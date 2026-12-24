/* Game part 7.5 of 8: friend challenges, completion house waves, and share card controls.
   Needs shared/share.js, game-engine.js, game-rules.js and game-screen.js. */
'use strict';

const {
  openChallenge,
  completedHousesMask,
  completedDigitsMask,
  flashCompletedHouses,
  renderShareBar,
  syncFriendTarget,
} = (() => {
  let friendTarget = 0;
  const waveTimers = new Map();

  function syncFriendTarget() {
    friendTarget = S.challenge?.targetSeconds || 0;
  }

  function unitCellsAndStep(unit) {
    return UNITS[unit].map((cell, k) => [cell, unit >= 18 ? Math.floor(k / 3) + (k % 3) : k]);
  }

  function completedMask(fnName, before, after, solution) {
    if (!rulesWasm || typeof rulesWasm[fnName] !== 'function') return 0;
    const ptr = rulesWasm._malloc(243);
    if (!ptr) return 0;
    try {
      rulesWasm.HEAPU8.set(before, ptr);
      rulesWasm.HEAPU8.set(after, ptr + 81);
      rulesWasm.HEAPU8.set(solution, ptr + 162);
      return rulesWasm[fnName](ptr, ptr + 81, ptr + 162) >>> 0;
    } finally {
      rulesWasm._free(ptr);
    }
  }

  const completedHousesMask = (before, after, solution) => completedMask('_rules_completed_houses', before, after, solution);
  const completedDigitsMask = (before, after, solution) => completedMask('_rules_completed_digits', before, after, solution);

  function flashCompletedHouses(housesMask) {
    if (!housesMask) return;
    const steps = new Map();
    for (let u = 0; u < 27; u++) {
      if (!(housesMask & (1 << u))) continue;
      for (const [cell, step] of unitCellsAndStep(u)) {
        const prev = steps.get(cell);
        if (prev === undefined || step < prev) steps.set(cell, step);
      }
    }
    if (!steps.size) return;
    for (const [idx, step] of steps) {
      const el = cells[idx]?.el;
      if (!el) continue;
      const oldTimer = waveTimers.get(idx);
      if (oldTimer) clearTimeout(oldTimer);
      el.classList.remove('wave');
      el.style.setProperty('--wave-step', String(step));
      void el.offsetWidth; // restart wave if the same cell completes two houses back-to-back
      el.classList.add('wave');
      const timer = setTimeout(() => {
        el.classList.remove('wave');
        el.style.removeProperty('--wave-step');
        waveTimers.delete(idx);
      }, 900);
      waveTimers.set(idx, timer);
    }
  }

  function challengeUrl(code) {
    if (location.protocol === 'http:' || location.protocol === 'https:') {
      return `${location.origin}${location.pathname}#challenge=${code}`;
    }
    return '';
  }

  function challengeMessage(code, levelLabel, seconds) {
    const url = challengeUrl(code);
    const intro = `Can you beat my ${fmt(seconds)} ${levelLabel} Sudoku?`;
    return url ? `${intro}\n${url}` : `${intro}\nChallenge code: ${code}`;
  }

  function comparisonText() {
    if (!S.challenge || friendTarget <= 0 || S.status !== 'won') return '';
    const diff = friendTarget - S.seconds;
    if (diff > 0) return `You beat your friend\u2019s ${fmt(friendTarget)} by ${fmt(diff)}!`;
    if (diff === 0) return `Tied with your friend at ${fmt(friendTarget)}!`;
    return `Your friend was faster (${fmt(friendTarget)} vs ${fmt(S.seconds)}).`;
  }

  function renderShareBar() {
    const bar = $('#shareBar');
    if (!bar) return;
    const show = !S.ranked && !S.busy && S.status === 'won';
    bar.hidden = !show;
    if (!show) return;
    const cmp = comparisonText();
    const resultLine = $('#challengeResult');
    if (resultLine) {
      resultLine.textContent = cmp;
      resultLine.hidden = !cmp;
    }
    const shareBtn = $('#shareSolveBtn');
    if (shareBtn) shareBtn.textContent = S.day ? 'Share daily result' : 'Share result';
  }

  async function openChallenge(rawCode) {
    closeAsk();
    await loadRules();
    const decoded = decodeChallengeCode(rawCode);
    if (!decoded) {
      showProblem('challenge', 'medium');
      return;
    }
    const diff = LEVEL_IDS[decoded.level] || 'medium';
    const waiting = S = Object.assign(fresh(diff), { busy: true });
    render();
    try {
      await loadEngine();
      if (S !== waiting) return;
      engineStart({ clues: decoded.clues, solution: decoded.solution }, { diff });
    } catch (err) {
      if (S !== waiting) return;
      console.warn('The challenge could not start:', err);
      showProblem('engine', diff);
      return;
    }
    S = Object.assign(fresh(diff), {
      busy: false,
      challenge: { code: decoded.code, targetSeconds: decoded.targetSeconds },
    });
    syncFriendTarget();
    sync();
    render();
    save();
  }

  const shareSolveBtn = $('#shareSolveBtn');
  if (shareSolveBtn) {
    shareSolveBtn.addEventListener('click', () => {
      if (!rulesWasm || S.status !== 'won') return;
      const level = LEVEL_IDS.indexOf(S.diff);
      let text;
      if (S.day) {
        const streakDays = isDailyPuzzle() ? streakNow(streak) : 0;
        text = dailyShareCard({
          day: S.day, level, seconds: S.seconds, mistakes: S.mistakes,
          hintsUsed: 3 - S.hints, streak: streakDays, clues: S.puzzle, hinted: S.hinted,
        });
      } else {
        const cmp = comparisonText();
        const code = encodeChallengeCode(level, S.puzzle, S.seconds);
        text = `${cmp ? cmp + '\n' : ''}${challengeMessage(code, DIFFS[S.diff].label, S.seconds)}`;
      }
      copyTextWithFeedback(text, shareSolveBtn, $('#shareStatus'), S.day ? 'Daily result copied.' : 'Result copied.');
    });
  }

  const challengeBtn = $('#challengeBtn');
  if (challengeBtn) {
    challengeBtn.addEventListener('click', () => {
      if (!rulesWasm || S.status !== 'won') return;
      const code = encodeChallengeCode(LEVEL_IDS.indexOf(S.diff), S.puzzle, S.seconds);
      copyTextWithFeedback(challengeMessage(code, DIFFS[S.diff].label, S.seconds), challengeBtn, $('#shareStatus'), 'Challenge copied.');
    });
  }

  const shareRankedBtn = $('#shareRankedBtn');
  if (shareRankedBtn) {
    shareRankedBtn.addEventListener('click', async () => {
      if (!rulesWasm || !S.ranked) return;
      const saved = await storeGet(SAVE_KEYS.rankedResult);
      const r = saved?.id === S.ranked.id && saved.state === 'sent' ? saved.result : null;
      if (!r) return;
      const was = rankOf(r.before), now = rankOf(r.player.points);
      const promoted = r.change > 0 && now.name !== was.name;
      const card = rankedShareCard({
        points: r.player.points,
        change: r.change,
        level: r.difficulty,
        seconds: Math.floor((r.elapsed_ms || 0) / 1000),
        streak: r.player.streak || 0,
        won: !!r.won,
        promoted,
      });
      copyTextWithFeedback(card, shareRankedBtn, $('#rankedShareStatus'), 'Ranked result copied.');
    });
  }

  return {
    openChallenge,
    completedHousesMask,
    completedDigitsMask,
    flashCompletedHouses,
    renderShareBar,
    syncFriendTarget,
  };
})();
