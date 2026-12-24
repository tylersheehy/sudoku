// Copies the lessons and rank badges from the extension into the iPhone app, so both always show the same ones.
//   node tools/make-ios-files.mjs
// Run it after changing learn/lesson-list.js, learn/lessons-data.js or shared/ranks.svg. Don't edit its output by hand.
import fs from 'node:fs';
import vm from 'node:vm';
import { chromium } from '@playwright/test';

/* ---------- Lessons ---------- */
const context = vm.createContext({ window: {} });
const load = (file, result) => vm.runInContext(fs.readFileSync(file, 'utf8') + '\n;' + result, context);
const { LESSONS, PROMPTS } = load('learn/lesson-list.js', '({ LESSONS, PROMPTS })');
const examples = load('learn/lessons-data.js', 'window.LESSON_DATA');
// On a phone you tap instead of clicking.
const forPhone = (text) => text.replace(/\bClick\b/g, 'Tap').replace(/\bclick\b/g, 'tap');
const lessons = LESSONS.map((l) => ({
  id: l.id, group: l.group, title: l.title, what: forPhone(l.what), look: forPhone(l.look),
  ...(PROMPTS[l.id] && { prompt: forPhone(PROMPTS[l.id]) }),
}));
const wanted = ['type', 'puzzle', 'solution', 'g', 'cand', 'pat', 'elims', 'placed'];
const kept = Object.fromEntries(Object.entries(examples).map(([id, ex]) => [id, Object.fromEntries(wanted.map((k) => [k, ex[k]]))]));
fs.mkdirSync('ios/ios/Learn', { recursive: true });
fs.writeFileSync('ios/ios/Learn/lessons.json', JSON.stringify({ lessons, examples: kept }) + '\n');

/* ---------- Rank badges, at three times the largest size they are shown ---------- */
const RANKS = ['bronze', 'silver', 'gold', 'emerald', 'diamond', 'master', 'grandmaster', 'legend'];
const SIZE = 288;
const art = fs.readFileSync('shared/ranks.svg', 'utf8');
const browser = await chromium.launch({ channel: 'chromium' });
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE } });
for (const rank of RANKS) {
  const folder = `ios/ios/Assets.xcassets/rank-${rank}.imageset`;
  fs.mkdirSync(folder, { recursive: true });
  await page.setContent(`<style>body{margin:0}</style><div style="position:absolute;width:0;height:0;overflow:hidden">${art}</div>
    <svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" style="display:block"><use href="#${rank}"/></svg>`);
  await page.screenshot({ path: `${folder}/${rank}.png`, omitBackground: true });
  fs.writeFileSync(`${folder}/Contents.json`, JSON.stringify({
    images: [{ filename: `${rank}.png`, idiom: 'universal' }], info: { author: 'xcode', version: 1 },
  }, null, 2) + '\n');
}
await browser.close();
