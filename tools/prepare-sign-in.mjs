// Build outside the shipped extension. Only inspect the requested item's public manifest.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const id = process.env.SUDOKU_EXTENSION_ID ?? '';
const client = process.env.SUDOKU_CLIENT_ID ?? '';
if (!/^[a-p]{32}$/.test(id) || !/^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(client)) {
  throw new Error('Set SUDOKU_EXTENSION_ID and SUDOKU_CLIENT_ID to the public Chrome and OAuth client IDs.');
}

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

const manifest = {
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
const out = fileURLToPath(new URL('../build/sign-in-check/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const file of ['check.html', 'check.mjs']) {
  copyFileSync(new URL('../tests/server/' + file, import.meta.url), join(out, file));
}
writeFileSync(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
console.log('Verified the installed public key. Load in a separate Chrome profile only:', out);
