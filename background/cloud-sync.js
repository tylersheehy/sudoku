// Keeps saved games and progress the same on every computer the player signs in on. The newest save wins.
// Saved: { offset, slots: { <slot>: { revision, editedAt } }, progressText, progressEditedAt }
//   offset: how far this computer's clock is behind the server's, in milliseconds
//   rankedOffset: the same as offset, measured when the ranked game started
//   progressText: the scores, statistics, lessons and daily streak as last sent or received
const DAILY_SLOTS = LEVEL_IDS.map((level, i) => ({ slot: 'daily-' + i, key: SAVE_KEYS.daily + level }));
const GAME_SLOTS = [{ slot: 'game', key: SAVE_KEYS.game }, ...DAILY_SLOTS];
const PROGRESS = { scores: SAVE_KEYS.scores, stats: SAVE_KEYS.stats, lessons: SAVE_KEYS.lessons, streak: SAVE_KEYS.streak };

const getSync = async () => ({ offset: 0, slots: {}, progressText: '', progressEditedAt: 0, ...await storeGet(SAVE_KEYS.sync) });
const saveSync = (sync) => chrome.storage.local.set({ [SAVE_KEYS.sync]: sync });

// Chrome's storage may reorder names, so sort them before comparing.
const sorted = (v) => (Array.isArray(v) ? v.map(sorted)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
async function progressText() {
  const saved = await chrome.storage.local.get(Object.values(PROGRESS));
  const parts = Object.entries(PROGRESS).filter(([, key]) => saved[key] !== undefined).map(([name, key]) => [name, saved[key]]);
  return parts.length ? JSON.stringify(sorted({ v: 1, ...Object.fromEntries(parts) })) : '';
}
// Called when scores, statistics, lessons or the streak change, to remember when.
async function noteProgress() {
  const sync = await getSync();
  if (await progressText() === sync.progressText) return false; // our own change, from another computer
  await saveSync({ ...sync, progressEditedAt: Date.now() });
  return true;
}

// This computer's copy of a slot: { editedAt, blob, day }. editedAt is 0 if there is nothing worth sending.
async function localCopy({ slot, key }, sync) {
  if (slot === 'progress') {
    const blob = await progressText();
    return { editedAt: blob && blob !== sync.progressText ? sync.progressEditedAt || 1 : 0, blob, day: 0 };
  }
  const record = await storeGet(key), game = record && readRecord(record);
  return game ? { editedAt: game.editedAt, blob: toHex(fromBase64(record.state)), day: game.day } : { editedAt: 0, blob: '', day: 0 };
}

// Puts the server's copy in place of this computer's. An open page notices and shows it.
async function takeCloudCopy({ slot, key }, cloud, sync) {
  const movedAt = cloud.edited_at - sync.offset;
  if (slot === 'progress') {
    const progress = JSON.parse(cloud.state_blob), before = await progressText();
    // The first time on a computer, its own scores are replaced. Keep a copy, just in case.
    if (!sync.slots.progress && before) await chrome.storage.local.set({ [SAVE_KEYS.beforeSignIn]: before });
    sync.progressText = JSON.stringify(sorted(progress));
    sync.slots[slot] = { revision: cloud.revision, editedAt: movedAt };
    await saveSync(sync); // first, so noteProgress knows this change isn't the player's
    // Older versions don't send a streak. This computer's own is kept then.
    const values = Object.entries(PROGRESS).filter(([name]) => progress[name] !== undefined);
    await chrome.storage.local.set(Object.fromEntries(values.map(([name, k]) => [k, progress[name]])));
    return;
  }
  const record = recordFromCloud(fromHex(cloud.state_blob), movedAt);
  if (record) await chrome.storage.local.set({ [key]: record });
  else console.warn('The server sent a saved game that could not be read:', slot);
  sync.slots[slot] = { revision: cloud.revision, editedAt: movedAt };
  await saveSync(sync);
}

// Which copy to keep: 'cloud', 'local' (send it), or '' (leave both alone).
function choose(slot, local, cloud, sync) {
  const known = sync.slots[slot];
  const changed = local.editedAt > (known?.editedAt || 0) ? 'local' : '';
  if (!cloud?.state_blob) return changed;
  const isNew = cloud.revision !== known?.revision;
  if (slot.startsWith('daily-')) {
    // Only the latest day's puzzle of each level is kept. Finishing an earlier one here must not replace it there.
    const day = readSave(fromHex(cloud.state_blob))?.day || 0;
    if (day < local.day) return changed;
    if (day > local.day) return isNew ? 'cloud' : '';
    if (!local.editedAt) return 'cloud'; // the same puzzle, only just opened here
  }
  if (!isNew) return changed;
  if (slot === 'progress' && !known) return 'cloud'; // the first time on this computer
  return !changed || cloud.edited_at >= local.editedAt + sync.offset ? 'cloud' : 'local';
}

async function syncSlot(where, cloud, sync) {
  const { slot } = where;
  for (let tries = 0; tries < 3; tries++) {
    const local = await localCopy(where, sync); // read again each time: the player may have moved meanwhile
    const keep = choose(slot, local, cloud, sync);
    if (keep === 'cloud') return takeCloudCopy(where, cloud, sync);
    if (!keep) return undefined;
    try {
      const { revision } = await request('PUT', '/v1/sync/' + slot,
        { body: { base_revision: cloud?.revision || 0, edited_at: Math.max(0, local.editedAt + sync.offset), state_blob: local.blob } });
      sync.slots[slot] = { revision, editedAt: local.editedAt };
      if (slot === 'progress') Object.assign(sync, { progressText: local.blob });
      return await saveSync(sync);
    } catch (err) {
      if (err.status !== 409) throw err;
      cloud = err.data; // another computer saved first
    }
  }
  throw new RequestError(0, 'busy'); // try again later
}

async function syncAll() {
  const asked = Date.now();
  const { slots, server_time: serverTime } = await request('GET', '/v1/sync');
  const sync = await getSync();
  // Half the wait is a fair guess at when the server read its clock. Small differences don't matter.
  const offset = Math.round(serverTime - (asked + Date.now()) / 2);
  sync.offset = Math.abs(offset) > 2000 ? offset : 0;
  for (const where of [...GAME_SLOTS, { slot: 'progress' }]) {
    try {
      await syncSlot(where, slots[where.slot], sync);
    } catch (err) {
      if (!(err instanceof RequestError) || err.temporary || err.status === 401) throw err;
      console.warn(`"${where.slot}" could not be synced:`, err.reason); // one bad save shouldn't stop the others
    }
  }
  await saveSync(sync);
  return sync.offset;
}
