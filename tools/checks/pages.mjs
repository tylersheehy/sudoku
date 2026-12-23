// Finds which scripts each page loads and the top-level names each script defines. Pages load plain scripts
// that share those names, so the checks need to know what is available where.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as espree from 'espree';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const PAGE_FOLDERS = ['home', 'game', 'learn', 'stats', 'daily', 'ranked', 'settings'];

export function pages() {
  return PAGE_FOLDERS.filter((d) => fs.existsSync(path.join(root, d))).flatMap((d) =>
    fs.readdirSync(path.join(root, d)).filter((f) => f.endsWith('.html')).map((f) => {
      const html = fs.readFileSync(path.join(root, d, f), 'utf8');
      const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => path.posix.join(d, m[1]));
      return { file: `${d}/${f}`, html, scripts };
    }));
}

// The scripts of the background worker, which loads the others with importScripts().
export function backgroundScripts() {
  const main = 'background/background.js';
  const list = /importScripts\(([^)]*)\)/.exec(fs.readFileSync(path.join(root, main), 'utf8'))?.[1] || '';
  return [...[...list.matchAll(/'([^']+)'/g)].map((m) => path.posix.join('background', m[1])), main];
}

const names = (p) => {
  if (!p) return [];
  if (p.type === 'Identifier') return [p.name];
  if (p.type === 'ObjectPattern') return p.properties.flatMap((x) => names(x.value || x.argument));
  if (p.type === 'ArrayPattern') return p.elements.flatMap(names);
  return names(p.left || p.argument);
};

export function topLevelNames(file) {
  const tree = espree.parse(fs.readFileSync(path.join(root, file), 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
  return tree.body.flatMap((s) => (s.type === 'VariableDeclaration' ? s.declarations.flatMap((d) => names(d.id))
    : s.type === 'FunctionDeclaration' || s.type === 'ClassDeclaration' ? [s.id.name] : []));
}
