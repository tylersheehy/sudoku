// Standalone Web App cloud client (ES module). Loaded lazily by shared/cloud.js outside Chrome extensions.
// Uses rulesWasm (_rules_read_save_meta, _rules_choose_sync_copy) so save inspection and sync match the extension.
const DEFAULT_SERVER = 'https://sudoku-for-fun.duckdns.org';
const STATUSES = ['playing', 'won', 'failed', 'gaveup'];
const RANKED_ENDINGS = ['won', 'failed', 'gaveup'];
const RESULT_DAYS = 7;

const toHex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (text) => Uint8Array.from(text.match(/../g) || [], (h) => parseInt(h, 16));
const toBase64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

function readLocal(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch (err) {
    return undefined;
  }
}
function getItem(key) {
  const value = readLocal(key);
  return value === undefined ? null : value;
}
function emitChanges(changes) {
  if (Object.keys(changes).length) window.dispatchEvent(new CustomEvent('sudoku:store', { detail: changes }));
}
function setItems(entries) {
  const changes = {};
  for (const [key, value] of Object.entries(entries)) {
    const oldValue = readLocal(key);
    localStorage.setItem(key, JSON.stringify(value));
    changes[key] = { oldValue, newValue: value };
  }
  emitChanges(changes);
}
function removeItems(keys) {
  const changes = {};
  for (const key of keys) {
    const oldValue = readLocal(key);
    if (localStorage.getItem(key) !== null) {
      localStorage.removeItem(key);
      changes[key] = { oldValue, newValue: undefined };
    }
  }
  emitChanges(changes);
}

function serverBase() {
  if (typeof globalThis.SUDOKU_SERVER === 'string' && globalThis.SUDOKU_SERVER) return globalThis.SUDOKU_SERVER.replace(/\/+$/, '');
  try {
    const saved = localStorage.getItem('sudoku.server.v1');
    if (saved) return saved.replace(/\/+$/, '');
  } catch (err) { /* ignore */ }
  return DEFAULT_SERVER;
}

class WebRequestError extends Error {
  constructor(status, reason, data = null) {
    super(reason);
    Object.assign(this, { status, reason, data });
  }
  get temporary() { return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500; }
}

const getAccount = () => getItem(SAVE_KEYS.account) || {};
const setAccount = (account) => setItems({ [SAVE_KEYS.account]: account });
const getSync = () => ({ offset: 0, slots: {}, progressText: '', progressEditedAt: 0, ...(getItem(SAVE_KEYS.sync) || {}) });
const saveSync = (sync) => setItems({ [SAVE_KEYS.sync]: sync });
const dailySlots = () => LEVEL_IDS.map((level, i) => ({ slot: 'daily-' + i, key: SAVE_KEYS.daily + level }));
const gameSlots = () => [{ slot: 'game', key: SAVE_KEYS.game }, ...dailySlots()];
const progressMap = () => ({ scores: SAVE_KEYS.scores, stats: SAVE_KEYS.stats, lessons: SAVE_KEYS.lessons, streak: SAVE_KEYS.streak });
const rankedKeys = () => [SAVE_KEYS.ranked, SAVE_KEYS.ranked + '.unreadable', SAVE_KEYS.rankedResult, SAVE_KEYS.rank];

let queue = Promise.resolve();
function inTurn(task) {
  const done = queue.then(task);
  queue = done.catch(() => {});
  return done;
}

async function request(method, path, { body, token } = {}) {
  const signedInWith = token === undefined ? getAccount().token : token;
  const headers = {};
  if (signedInWith) headers.Authorization = 'Bearer ' + signedInWith;
  if (body) headers['Content-Type'] = 'application/json';
  let reply;
  try {
    reply = await fetch(serverBase() + path, {
      method, headers, body: body && JSON.stringify(body), credentials: 'omit', signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    throw new WebRequestError(0, 'offline');
  }
  const data = await reply.json().catch(() => null);
  const account = getAccount();
  const current = signedInWith && account.token === signedInWith;
  const renewed = reply.headers.get('X-Session-Token');
  if (renewed && current) setAccount({ ...account, token: renewed });
  if (reply.status === 401 && current) setAccount({ ...account, token: '', expired: true });
  if (!reply.ok) throw new WebRequestError(reply.status, data?.error || 'error', data);
  if (!data) throw new WebRequestError(502, 'unreadable reply');
  return data;
}

function requireSignIn() {
  if (!getAccount().token) throw new WebRequestError(401, 'sign in required');
}

function readSaveMeta(bytes) {
  if (!rulesWasm || !bytes?.length) return null;
  const ptr = rulesWasm._malloc(bytes.length);
  if (!ptr) return null;
  try {
    rulesWasm.HEAPU8.set(bytes, ptr);
    if (rulesWasm._rules_read_save_meta(ptr, bytes.length, rulesBuf) !== 0) return null;
    const view = new DataView(rulesWasm.HEAPU8.buffer, rulesBuf, 96);
    const num = (i) => Number(view.getBigInt64(i * 8, true));
    const level = num(0), day = num(1), statusIdx = num(2), startedAt = num(3), lastMoveAt = num(4);
    const elapsedS = num(5), hints = num(6), mistakes = num(7), tech = num(8), flags = num(9);
    const movesOffset = num(10), movesLength = num(11);
    const status = STATUSES[statusIdx] || 'playing';
    const end = status === 'won' || status === 'gaveup' ? lastMoveAt : Date.now();
    return {
      difficulty: level, day, status, startedAt, lastMoveAt, hints, mistakes,
      seconds: day ? Math.max(0, Math.floor((end - startedAt) / 1000)) : elapsedS,
      practice: tech >= 0, technique: tech,
      tooManyMoves: (flags & 1) !== 0, touched: (flags & 2) !== 0,
      moves: bytes.subarray(movesOffset, movesOffset + movesLength),
    };
  } finally {
    rulesWasm._free(ptr);
  }
}

function readRecord(record) {
  if (!record?.state) return null;
  let game = null;
  try { game = readSaveMeta(fromBase64(record.state)); } catch (err) { /* invalid save */ }
  return game && { ...game, editedAt: game.touched ? record.movedAt || game.lastMoveAt : 0 };
}

function recordFromCloud(bytes, movedAt) {
  const g = readSaveMeta(bytes);
  if (!g) return null;
  return {
    state: toBase64(bytes), diff: LEVEL_IDS[g.difficulty], day: g.day, status: g.status, seconds: g.seconds,
    mistakes: g.mistakes, hints: g.hints, practice: g.practice ? TYPE_IDS[g.technique] || '' : '',
    sel: -1, notesMode: false, entryId: '', rank: 0, movedAt, fromCloud: true,
  };
}

const sorted = (v) => (Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);

function progressText() {
  const entries = Object.entries(progressMap()).map(([name, key]) => [name, getItem(key)]).filter(([, val]) => val !== null);
  return entries.length ? JSON.stringify(sorted({ v: 1, ...Object.fromEntries(entries) })) : '';
}

function localCopy({ slot, key }, sync) {
  if (slot === 'progress') {
    const blob = progressText();
    return { editedAt: blob && blob !== sync.progressText ? sync.progressEditedAt || 1 : 0, blob, day: 0 };
  }
  const record = getItem(key), game = record && readRecord(record);
  return game ? { editedAt: game.editedAt, blob: toHex(fromBase64(record.state)), day: game.day } : { editedAt: 0, blob: '', day: 0 };
}

function chooseCopy(slot, local, cloud, sync) {
  const known = sync.slots[slot];
  const isDaily = slot.startsWith('daily-');
  const flags = (isDaily ? 1 : 0) | (slot === 'progress' ? 2 : 0) | (known ? 4 : 0) | (cloud?.state_blob ? 8 : 0);
  const cloudDay = isDaily && cloud?.state_blob ? (readSaveMeta(fromHex(cloud.state_blob))?.day || 0) : 0;
  const pick = rulesWasm._rules_choose_sync_copy(
    flags, known?.revision || 0, known?.editedAt || 0, local.editedAt, local.day,
    cloud?.revision || 0, cloud?.edited_at || 0, cloudDay, sync.offset
  );
  return pick === 1 ? 'cloud' : pick === 2 ? 'local' : '';
}

function takeCloudCopy({ slot, key }, cloud, sync) {
  const movedAt = cloud.edited_at - sync.offset;
  if (slot === 'progress') {
    const progress = JSON.parse(cloud.state_blob), before = progressText();
    if (!sync.slots.progress && before) setItems({ [SAVE_KEYS.beforeSignIn]: before });
    sync.progressText = JSON.stringify(sorted(progress));
    sync.slots[slot] = { revision: cloud.revision, editedAt: movedAt };
    saveSync(sync);
    const updates = {};
    for (const [name, k] of Object.entries(progressMap())) if (progress[name] !== undefined) updates[k] = progress[name];
    setItems(updates);
    return;
  }
  const record = recordFromCloud(fromHex(cloud.state_blob), movedAt);
  if (record) setItems({ [key]: record });
  sync.slots[slot] = { revision: cloud.revision, editedAt: movedAt };
  saveSync(sync);
}

async function syncSlot(where, cloud, sync) {
  for (let tries = 0; tries < 3; tries++) {
    const local = localCopy(where, sync);
    const keep = chooseCopy(where.slot, local, cloud, sync);
    if (keep === 'cloud') return takeCloudCopy(where, cloud, sync);
    if (!keep) return undefined;
    try {
      const { revision } = await request('PUT', '/v1/sync/' + where.slot, {
        body: { base_revision: cloud?.revision || 0, edited_at: Math.max(0, local.editedAt + sync.offset), state_blob: local.blob },
      });
      sync.slots[where.slot] = { revision, editedAt: local.editedAt };
      if (where.slot === 'progress') sync.progressText = local.blob;
      return saveSync(sync);
    } catch (err) {
      if (err.status !== 409) throw err;
      cloud = err.data;
    }
  }
  throw new WebRequestError(0, 'busy');
}

async function syncAll() {
  requireSignIn();
  await loadRules();
  const asked = Date.now();
  const { slots, server_time: serverTime } = await request('GET', '/v1/sync');
  const sync = getSync();
  const offset = Math.round(serverTime - (asked + Date.now()) / 2);
  sync.offset = Math.abs(offset) > 2000 ? offset : 0;
  for (const where of [...gameSlots(), { slot: 'progress' }]) {
    try { await syncSlot(where, slots[where.slot], sync); }
    catch (err) { if (!(err instanceof WebRequestError) || err.temporary || err.status === 401) throw err; }
  }
  saveSync(sync);
  return sync.offset;
}

async function sendResults(clockOffset) {
  const results = getItem(SAVE_KEYS.results) || {};
  for (const r of Object.values(results)) {
    if (r.state !== 'waiting' || Date.now() - r.finishedAt > (RESULT_DAYS + 1) * 86400000) continue;
    try {
      r.result = await request('POST', '/v1/daily/submit', {
        body: { day: r.day, difficulty: r.difficulty, finished_at: r.finishedAt + clockOffset, move_log: r.moves },
      });
      r.state = 'sent';
    } catch (err) {
      if (!(err instanceof WebRequestError) || err.temporary || err.status === 401) throw err;
      Object.assign(r, { state: 'refused', reason: err.reason });
    }
    delete r.moves;
    setItems({ [SAVE_KEYS.results]: results });
  }
}

function storeRanked(id, state, more = {}) {
  const result = { id, state, ...more };
  const player = more.result?.player;
  setItems({ [SAVE_KEYS.rankedResult]: result, ...(player && { [SAVE_KEYS.rank]: player }) });
  return result;
}

async function sendRanked() {
  await loadRules();
  const record = getItem(SAVE_KEYS.ranked);
  if (!record?.game || !RANKED_ENDINGS.includes(record.status)) return null;
  const { id } = record.game, known = getItem(SAVE_KEYS.rankedResult);
  if (known?.id === id && known.state !== 'waiting') return known;
  let body = null;
  if (record.status === 'gaveup') body = { game_id: id, give_up: true };
  else {
    const game = readRecord(record);
    if (game) {
      const { offset, rankedOffset = offset } = getSync();
      body = { game_id: id, move_log: toHex(game.moves), finished_at: game.lastMoveAt + rankedOffset };
    }
  }
  if (!body) return storeRanked(id, 'refused', { reason: 'unreadable save' });
  if (known?.id !== id) storeRanked(id, 'waiting');
  requireSignIn();
  try { return storeRanked(id, 'sent', { result: await request('POST', '/v1/ranked/finish', { body }) }); }
  catch (err) {
    if (!(err instanceof WebRequestError) || err.temporary || err.status === 401) throw err;
    return storeRanked(id, 'refused', { reason: err.reason });
  }
}

async function finishRanked() {
  try {
    const result = await sendRanked();
    if (result) return result;
  } catch (err) {
    if (!(err instanceof WebRequestError) || (!err.temporary && err.status !== 401)) throw err;
    return getItem(SAVE_KEYS.rankedResult);
  }
  throw new WebRequestError(400, 'not finished');
}

async function startRanked(level = 0) {
  requireSignIn();
  await sendRanked();
  const game = await request('POST', '/v1/ranked/start', { body: { one_mistake: true, ...(level && { level }) } });
  const rankedOffset = game.server_time - Date.now();
  saveSync({ ...getSync(), rankedOffset });
  setItems({ [SAVE_KEYS.rank]: game.player });
  if (getItem(SAVE_KEYS.rankedResult)?.id === game.game_id) removeItems([SAVE_KEYS.ranked, SAVE_KEYS.rankedResult]);
  return {
    id: game.game_id, startedAt: game.started_at - rankedOffset, diff: LEVEL_IDS[game.difficulty],
    clues: game.clues, solution: game.solution, player: game.player, oneMistake: !!game.one_mistake,
  };
}

async function getRanked() {
  requireSignIn();
  const reply = await request('GET', '/v1/ranked?limit=50');
  if (reply.player) setItems({ [SAVE_KEYS.rank]: reply.player });
  return reply;
}

const COMMANDS = {
  sync: () => inTurn(async () => { if (!getAccount().token) return; await sendRanked().catch(() => {}); await sendResults(await syncAll()); }),
  signIn: async () => { throw new WebRequestError(400, 'google'); },
  signOut: () => inTurn(() => { const { id = 0, nickname = '' } = getAccount(); setAccount({ token: '', id, nickname }); }),
  deleteAccount: () => inTurn(async () => { await request('DELETE', '/v1/me'); removeItems([SAVE_KEYS.account, SAVE_KEYS.sync, SAVE_KEYS.results, ...rankedKeys()]); }),
  nickname: async ({ nickname }) => { const saved = (await request('PUT', '/v1/me/nickname', { body: { nickname } })).nickname; setAccount({ ...getAccount(), nickname: saved }); return saved; },
  leaderboard: ({ day, difficulty }) => request('GET', `/v1/leaderboard?day=${day}&difficulty=${difficulty}`),
  ranked: () => inTurn(getRanked),
  rankedStart: ({ level }) => inTurn(() => startRanked(level)),
  rankedFinish: () => inTurn(finishRanked),
  report: ({ user }) => request('POST', '/v1/leaderboard/report', { body: { user_id: user } }),
};

export async function webAskCloud(cloud, details = {}) {
  const command = Object.hasOwn(COMMANDS, cloud) ? COMMANDS[cloud] : null;
  if (!command) throw new WebRequestError(-1, 'unknown command');
  return command(details);
}
