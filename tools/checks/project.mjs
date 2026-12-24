// Checks the project's own rules (AGENTS.md) that general tools don't know about.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { root, pages, backgroundScripts, topLevelNames } from './pages.mjs';

const problems = [];
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const exists = (f) => fs.existsSync(path.join(root, f));
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter((f) => f && exists(f) && !/^\.(agents|claude)\//.test(f));

// Every code file stays under 400 lines. Generated files are exempt.
const generated = /^(tests\/fixtures|shared\/wasm)\/|ios\/ios\/Learn\/lessons\.json$/;
for (const f of files) {
  if (generated.test(f) || !/\.(js|mjs|css|html|cpp|hpp|h|swift|ps1|sql|yml|txt)$/.test(f)) continue;
  const lines = read(f).split('\n').length - 1;
  if (lines >= 400) problems.push(`${f} has ${lines} lines; the limit is under 400. Split it by purpose.`);
}

// The manifest points at real files and stays within the store's limits.
const manifest = JSON.parse(read('manifest.json'));
const wanted = [manifest.background?.service_worker, ...Object.values(manifest.icons || {}), ...Object.values(manifest.action?.default_icon || {})];
for (const f of wanted) if (f && !exists(f)) problems.push(`manifest.json points at ${f}, which doesn't exist.`);
if (manifest.manifest_version !== 3) problems.push('manifest.json must use Manifest V3.');
if (!/^\d+(\.\d+){1,3}$/.test(manifest.version)) problems.push(`manifest.json has an invalid version: ${manifest.version}`);
if (manifest.description.length > 132) problems.push('The manifest description is longer than 132 characters.');

// Repeats until nothing changes, because removing one comment can join up the pieces of another.
function withoutComments(html) {
  let before;
  do {
    before = html;
    html = html.replace(/<!--[\s\S]*?-->/g, '');
  } while (html !== before);
  return html;
}

// Pages: no inline code or remote scripts (Chrome blocks them), no broken links, no name defined twice.
for (const { file, html, scripts } of pages()) {
  const markup = withoutComments(html);
  if (/<script\b(?![^>]*\bsrc=)/i.test(markup)) problems.push(`${file} has an inline script.`);
  if (/<[^>]+\son[a-z]+\s*=/i.test(markup)) problems.push(`${file} has an inline event handler.`);
  if (/<(script|link)\b[^>]*\b(src|href)="(https?:)?\/\//i.test(markup)) problems.push(`${file} loads code or styles from another site.`);
  for (const [, link] of markup.matchAll(/\b(?:src|href)="([^"#?]+)/g)) {
    if (/^[a-z]+:/i.test(link)) continue;
    const target = path.posix.join(path.posix.dirname(file), link);
    if (!exists(target)) problems.push(`${file} links to ${target}, which doesn't exist.`);
  }
  findRepeatedNames(file, scripts);
}
findRepeatedNames('background/background.js', backgroundScripts());

// Scripts loaded together share their top-level names.
function findRepeatedNames(file, scripts) {
  const owner = new Map();
  for (const s of scripts.filter(exists)) {
    for (const n of topLevelNames(s)) {
      if (owner.has(n)) problems.push(`${file}: "${n}" is defined in both ${owner.get(n)} and ${s}.`);
      owner.set(n, s);
    }
  }
}

// The folder map in README.md mentions every file in the main folders.
const readme = read('README.md');
for (const f of files) {
  if (!/^(home|game|learn|stats|daily|ranked|settings|shared|background|engine|rules|server)\//.test(f) || generated.test(f)) continue;
  if (!readme.includes(path.posix.basename(f))) problems.push(`README.md doesn't mention ${f}.`);
}

if (problems.length) {
  for (const p of problems) console.error(process.env.GITHUB_ACTIONS ? `::error::${p}` : `- ${p}`);
  process.exit(1);
}
console.log(`Project rules: ${files.length} files checked, no problems.`);
