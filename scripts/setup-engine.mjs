// Copies the Stockfish WebAssembly files from node_modules into public/engine so the app can load
// them in a Web Worker. Runs automatically after "npm install" and before "npm run dev".
// It never fails the install: if something is wrong it writes a manifest that explains why,
// and the app shows a clear message.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseEngineFiles, listFiles } from './engine-files.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkgDir = join(root, 'node_modules', 'stockfish');
const outDir = join(root, 'public', 'engine');

function writeManifest(m) {
  writeFileSync(join(outDir, 'manifest.json'), JSON.stringify(m, null, 2));
}

mkdirSync(outDir, { recursive: true });
for (const f of readdirSync(outDir)) rmSync(join(outDir, f), { force: true, recursive: true }); // drop stale builds

if (!existsSync(pkgDir)) {
  writeManifest({ script: null, wasm: null, flavor: null, version: null, reason: 'the "stockfish" package is not installed' });
  console.log('[engine] The "stockfish" package is not installed yet. Run "npm install".');
  process.exit(0);
}

let version = null;
try {
  version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version ?? null;
} catch {
  /* version is optional */
}

const files = listFiles(pkgDir);
const choice = chooseEngineFiles(files);
if (!choice) {
  writeManifest({ script: null, wasm: null, flavor: null, version, reason: 'no usable browser build was found in the stockfish package' });
  console.log('[engine] Could not find a browser build of Stockfish in node_modules/stockfish. Files seen:');
  console.log(files.slice(0, 40).join('\n'));
  process.exit(0);
}

// Copy the script plus every sibling that shares its name (the .wasm, and anything else it needs).
const stem = basename(choice.script).replace(/\.js$/, '');
const srcDir = join(pkgDir, dirname(choice.script));
let copied = 0;
for (const name of readdirSync(srcDir)) {
  if (name === `${stem}.js` || name.startsWith(`${stem}.`)) {
    copyFileSync(join(srcDir, name), join(outDir, name));
    copied++;
  }
}
writeManifest({
  script: basename(choice.script),
  wasm: choice.wasm ? basename(choice.wasm) : null,
  flavor: choice.flavor,
  version,
});
console.log(`[engine] Stockfish ${version ?? ''} (${choice.flavor}) ready: ${basename(choice.script)} (${copied} files copied to public/engine)`);
