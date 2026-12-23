// Loads the compiled engine that ships in the extension, for tests running in Node.
import fs from 'node:fs';
const folder = new URL('../../shared/wasm/', import.meta.url);

export async function loadEngine() {
  const { default: create } = await import(new URL('sudoku.js', folder));
  // The shipped loader is built for browsers and would fetch the file, so hand it over directly instead.
  const wasm = new WebAssembly.Module(fs.readFileSync(new URL('sudoku.wasm', folder)));
  const m = await create({
    instantiateWasm(imports, done) {
      const instance = new WebAssembly.Instance(wasm, imports);
      done(instance, wasm);
      return instance.exports;
    },
  });
  const SIZE = 262144, base = m._malloc(SIZE);
  const read = (offset, n) => m.HEAPU8.slice(base + offset, base + offset + n);
  const write = (offset, bytes) => m.HEAPU8.set(bytes, base + offset);
  return { m, base, SIZE, read, write };
}
