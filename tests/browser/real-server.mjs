// For tests against the real server from server/, with only Google faked (tests/server/test-server.cpp).
// They run when SUDOKU_TEST_SERVER is the path of the built test-server program, as in CI's "Server" job.
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test as base, expect, extensionOrigin } from './computers.mjs';

const program = process.env.SUDOKU_TEST_SERVER;
export const test = base.extend({
  server: async ({}, use, testInfo) => {
    base.skip(!program, 'SUDOKU_TEST_SERVER is not set');
    const child = spawn(path.resolve(program), [testInfo.outputPath('online.db'), extensionOrigin], { stdio: ['ignore', 'pipe', 'inherit'] });
    const [port] = await Promise.race([
      once(child.stdout, 'data'),
      once(child, 'exit').then(([code]) => { throw new Error(`The test server stopped (${code}). Can it find its libraries?`); }),
    ]);
    await use({ address: `http://127.0.0.1:${String(port).trim()}` });
    child.kill();
    if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
  },
});
export { expect };
