// Runs the quick engine tests from a coverage build and fails if too little of the engine was exercised.
//   cmake -S . -B build/coverage -G Ninja -DCMAKE_CXX_COMPILER=clang++ -DSUDOKU_COVERAGE=ON
//   cmake --build build/coverage --parallel
//   node tools/checks/coverage.mjs build/coverage
// Set LLVM_BIN to the folder holding llvm-cov and llvm-profdata if they aren't on the PATH.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const MINIMUM = { lines: 95, branches: 85 };
const build = process.argv[2] || 'build/coverage';
const exe = process.platform === 'win32' ? '.exe' : '';
const llvm = (name) => (process.env.LLVM_BIN ? path.join(process.env.LLVM_BIN, name + exe) : name);
const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...env }, maxBuffer: 1 << 28 });
  if (r.status !== 0) { console.error(r.error?.message || r.stdout + r.stderr); process.exit(1); }
  return r.stdout;
};

const tests = path.join(build, 'engine-tests' + exe), parity = path.join(build, 'parity' + exe);
const profiles = [];
const record = (cmd, args) => {
  const file = path.join(build, `run-${profiles.length}.profraw`);
  run(cmd, args, { LLVM_PROFILE_FILE: file });
  profiles.push(file);
};
record(tests, []);
for (const kind of ['games', 'grids', 'dailies']) record(parity, [kind, `tests/fixtures/${kind}.txt`, '0', '1']);

const merged = path.join(build, 'all.profdata');
run(llvm('llvm-profdata'), ['merge', '-sparse', ...profiles, '-o', merged]);
const data = JSON.parse(run(llvm('llvm-cov'), ['export', '-summary-only', `-instr-profile=${merged}`, tests, '-object', parity])).data[0];

const total = { lines: [0, 0], branches: [0, 0] }, rows = [];
for (const f of data.files) {
  const name = f.filename.replaceAll('\\', '/');
  if (!/\/engine\/[^/]+$/.test(name) || name.includes('/tests/')) continue;
  const row = [path.posix.basename(name)];
  for (const k of ['lines', 'branches']) {
    total[k][0] += f.summary[k].covered;
    total[k][1] += f.summary[k].count;
    row.push(f.summary[k].count ? f.summary[k].percent.toFixed(1) + '%' : '-');
  }
  rows.push(row);
}
const pct = (k) => (100 * total[k][0]) / total[k][1];
rows.push(['Total', pct('lines').toFixed(1) + '%', pct('branches').toFixed(1) + '%']);
const table = ['| Engine file | Lines | Branches |', '|---|---|---|', ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
console.log(table);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, table + '\n');
for (const k of ['lines', 'branches']) {
  if (!(pct(k) >= MINIMUM[k])) { console.error(`Only ${pct(k).toFixed(1)}% of ${k} are tested; the minimum is ${MINIMUM[k]}%.`); process.exitCode = 1; }
}
