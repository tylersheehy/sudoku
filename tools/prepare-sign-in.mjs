// Makes a copy of the game that can use real Google sign-in, with a server on this computer (tools/local-server.py)
// or with the public one.
// Google only accepts the store item's ID, so the copy gets the public key of the installed store version.
// Usage: node tools/prepare-sign-in.mjs           the game, in build/real-sign-in
//        node tools/prepare-sign-in.mjs --public  the same, with the public server, in build/public-sign-in
//        node tools/prepare-sign-in.mjs --check   the small page that only tests Google, in build/sign-in-check
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const game = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
const id = 'gclkflfijgbgdkmilpoljdhbndkanebm'; // public, from the store listing's address
const client = game.oauth2.client_id;
const experiment = process.argv.includes('--check');
const online = process.argv.includes('--public');

function publicKey() {
  const profiles = join(process.env.LOCALAPPDATA, 'Google/Chrome/User Data');
  for (const profile of readdirSync(profiles)) {
    const directory = join(profiles, profile, 'Extensions', id);
    let versions;
    try { versions = readdirSync(directory); } catch { continue; }
    for (const version of versions) {
      const { key } = JSON.parse(readFileSync(join(directory, version, 'manifest.json'), 'utf8'));
      if (!key) continue;
      const digest = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex');
      const derived = [...digest.slice(0, 32)].map(c => 'abcdefghijklmnop'[parseInt(c, 16)]).join('');
      if (derived === id) return key;
    }
  }
  throw new Error('No installed copy with a matching Chrome public key.');
}

const manifest = !experiment ? { ...game, name: game.name + (online ? ' | Public server test' : ' | Local server'), key: publicKey() } : {
  manifest_version: 3,
  name: 'Sudoku for Fun | Sign-in check',
  description: 'Local developer experiment. Checks two Google responses without saving player data.',
  minimum_chrome_version: '116',
  version: '0.0.1',
  key: publicKey(),
  permissions: ['identity'],
  host_permissions: ['https://oauth2.googleapis.com/*'],
  oauth2: { client_id: client, scopes: ['openid'] },
  options_page: 'check.html',
};
const out = join(root, 'build', experiment ? 'sign-in-check' : online ? 'public-sign-in' : 'real-sign-in');
mkdirSync(out, { recursive: true });
if (experiment) {
  for (const file of ['check.html', 'check.mjs']) copyFileSync(join(root, 'tests/server', file), join(out, file));
} else {
  for (const part of ['background', 'home', 'game', 'daily', 'ranked', 'learn', 'stats', 'settings', 'shared', 'icons']) {
    cpSync(join(root, part), join(out, part), { recursive: true });
  }
  // Only in this copy: a button that solves all but the last cell, slowly enough for the server to accept the result.
  writeFileSync(join(out, 'game/test-button.js'), `const fill = document.createElement('button');
fill.textContent = 'Test: fill all but one';
fill.className = 'btn';
fill.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9';
fill.addEventListener('click', async () => {
  fill.disabled = true;
  for (;;) {
    const open = S.solution.flatMap((digit, i) => (S.values[i] === digit ? [] : [i]));
    if (!active() || open.length < 2) break;
    fill.textContent = 'Filling, ' + (open.length - 1) + ' to go';
    act('enter', open[0], S.solution[open[0]]);
    await new Promise((done) => setTimeout(done, 600));
  }
  fill.textContent = 'Now fill in the last one';
});
document.body.append(fill);
`);
  const page = join(out, 'game/game.html');
  writeFileSync(page, readFileSync(page, 'utf8').replace('</body>', '<script src="test-button.js"></script>\n</body>'));
  if (!online) writeFileSync(join(out, 'background/server-address.js'), "const SERVER = 'http://127.0.0.1:8080';\n");
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Verified the installed public key. Load in a separate Chrome profile only:', out);
