// JavaScript checks. Looks for mistakes, not style.
import js from '@eslint/js';
import globals from 'globals';
import { pages, backgroundScripts, topLevelNames } from './tools/checks/pages.mjs';

const rules = {
  ...js.configs.recommended.rules,
  // Scripts on a page share top-level names, so a name unused in its own file may be used in another.
  'no-unused-vars': ['error', { vars: 'local', args: 'none', caughtErrors: 'none' }],
  'no-empty': ['error', { allowEmptyCatch: true }],
  'no-eval': 'error',
  'no-implied-eval': 'error',
  'no-new-func': 'error',
  eqeqeq: 'error',
};

// Each script may use the names defined by the other scripts on its page. A name from a script the page
// forgot to load is reported as undefined.
const others = new Map();
for (const { scripts } of [...pages(), { scripts: backgroundScripts() }]) {
  for (const s of scripts) {
    const set = others.get(s) || others.set(s, new Set()).get(s);
    for (const o of scripts) if (o !== s) topLevelNames(o).forEach((n) => set.add(n));
  }
}
const pageScripts = [...others].map(([file, names]) => ({
  files: [file],
  languageOptions: {
    sourceType: 'script',
    globals: { ...globals.browser, ...(file.startsWith('background/') ? globals.serviceworker : {}), chrome: 'readonly', ...Object.fromEntries([...names].map((n) => [n, 'writable'])) },
  },
  rules: { ...rules, 'no-redeclare': 'off' },
}));

export default [
  { ignores: ['build/', 'dist/', 'shared/wasm/', 'tests/reference-js/', '.agents/', '.claude/'] },
  ...pageScripts,
  { files: ['shared/puzzle-worker.js'], languageOptions: { sourceType: 'module', globals: globals.worker }, rules },
  {
    files: ['shared/web-cloud.js'],
    languageOptions: {
      sourceType: 'module',
      globals: { ...globals.browser, SAVE_KEYS: 'readonly', LEVEL_IDS: 'readonly', TYPE_IDS: 'readonly', loadRules: 'readonly', rulesWasm: 'readonly', rulesBuf: 'readonly' },
    },
    rules,
  },
  { files: ['**/*.mjs'], languageOptions: { globals: globals.node }, rules },
  {
    files: ['tools/store-screenshots.mjs'], // this too
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly',
      ...Object.fromEntries(['S', 'PEERS', 'ROW', 'COL', '$', 'act', 'engineAct', 'gainTimer', 'sync', 'render', 'save', 'today', 'dailyLevel'].map((n) => [n, 'readonly'])) } },
    rules,
  },
  {
    files: ['tests/browser/*.mjs'], // these also contain small pieces that run inside the page
    languageOptions: { globals: { ...globals.node, ...globals.browser, chrome: 'readonly', LESSONS: 'readonly',
      S: 'readonly', saveKey: 'readonly', engineSave: 'readonly', newGame: 'readonly', inTurn: 'readonly', catchUp: 'readonly', act: 'readonly', rulesWasm: 'readonly' } },
    rules: { ...rules, 'no-empty-pattern': 'off' }, // Playwright requires the {} argument
  },
];
