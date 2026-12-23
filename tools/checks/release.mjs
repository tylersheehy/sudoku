// Stops a release that would break sign-in or make the privacy policy untrue. publish.yml runs it first.
// Usage: node tools/checks/release.mjs
import fs from 'node:fs';

const read = (f) => fs.readFileSync(new URL('../../' + f, import.meta.url), 'utf8');
const problems = [];
if (!/^const SERVER = 'https:\/\/[^/']+';$/m.test(read('background/server-address.js'))) {
  problems.push('background/server-address.js must hold the public https address of the server.');
}
for (const f of ['privacy.md', 'CHROMEWEBSTORE.md']) {
  if (/never sent anywhere|or transmit any|never leaves the device|Nothing is synced|Nothing is collected or sent/i.test(read(f))) {
    problems.push(`${f} still says nothing is sent, but players can now sign in. See docs/privacy-1.2.0-draft.md.`);
  }
}
if (/\[[^\]]+\](?!\()/.test(read('privacy.md'))) problems.push('privacy.md has [parts in brackets] that need filling in.');
for (const p of problems) console.log((process.env.CI ? '::error::' : '- ') + p);
console.log(problems.length ? 'Not ready to release.' : 'Ready to release.');
process.exit(problems.length ? 1 : 0);
