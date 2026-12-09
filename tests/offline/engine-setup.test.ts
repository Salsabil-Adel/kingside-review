/**
 * Tests the script that picks and copies the Stockfish files after "npm install".
 * File layouts below imitate the naming of the stockfish npm package (v16 and v17 style).
 * If a real package ever uses a layout we do not expect, the app says so clearly and the
 * in-app engine self-test is the real check.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chooseEngineFiles } from '../../scripts/engine-files.mjs';

const V17 = [
  'package.json', 'README.md', 'bin/stockfish-17.1.js',
  'src/stockfish-17.1-8e4d048.js', 'src/stockfish-17.1-8e4d048.wasm',
  'src/stockfish-17.1-lite-51f59da.js', 'src/stockfish-17.1-lite-51f59da.wasm',
  'src/stockfish-17.1-single-a496a04.js', 'src/stockfish-17.1-single-a496a04.wasm',
  'src/stockfish-17.1-lite-single-03e3232.js', 'src/stockfish-17.1-lite-single-03e3232.wasm',
  'src/stockfish-17.1-asm-341ff22.js',
];
const V16 = [
  'package.json', 'src/stockfish-nnue-16.js', 'src/stockfish-nnue-16.wasm',
  'src/stockfish-nnue-16-single.js', 'src/stockfish-nnue-16-single.wasm',
  'src/stockfish-nnue-16-no-simd.js', 'src/stockfish-nnue-16-no-simd.wasm',
  'src/stockfish-nnue-16-no-Worker.js', 'src/stockfish-nnue-16-no-Worker.wasm',
];

test('v17-style package: picks the lite single-thread build', () => {
  assert.deepEqual(chooseEngineFiles(V17), { script: 'src/stockfish-17.1-lite-single-03e3232.js', wasm: 'src/stockfish-17.1-lite-single-03e3232.wasm', flavor: 'lite-single' });
});

test('v16-style package: picks the single-thread build, never the multi-thread or no-Worker ones', () => {
  assert.deepEqual(chooseEngineFiles(V16), { script: 'src/stockfish-nnue-16-single.js', wasm: 'src/stockfish-nnue-16-single.wasm', flavor: 'single' });
});

test('a build whose .wasm is missing is skipped; asm.js is the last resort; nothing usable gives null', () => {
  const noWasm = V17.filter((f) => !f.includes('lite-single-03e3232.wasm'));
  assert.equal(chooseEngineFiles(noWasm)?.flavor, 'single');
  assert.deepEqual(chooseEngineFiles(['src/stockfish-17.1-asm-341ff22.js']), { script: 'src/stockfish-17.1-asm-341ff22.js', wasm: null, flavor: 'asm' });
  assert.equal(chooseEngineFiles(['src/stockfish-17.1-8e4d048.js', 'src/stockfish-17.1-8e4d048.wasm', 'README.md']), null);
  assert.equal(chooseEngineFiles([]), null);
});

test('with several versions, the newest name wins', () => {
  const files = ['src/stockfish-16-lite-single-aaa.js', 'src/stockfish-16-lite-single-aaa.wasm', 'src/stockfish-17-lite-single-bbb.js', 'src/stockfish-17-lite-single-bbb.wasm'];
  assert.equal(chooseEngineFiles(files)?.script, 'src/stockfish-17-lite-single-bbb.js');
});

function sandbox(layout: string[] | null) {
  const root = mkdtempSync(join(tmpdir(), 'ksr-'));
  mkdirSync(join(root, 'scripts'), { recursive: true });
  const scripts = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts');
  for (const f of ['setup-engine.mjs', 'engine-files.mjs']) cpSync(join(scripts, f), join(root, 'scripts', f));
  if (layout) {
    for (const f of layout) {
      const p = join(root, 'node_modules', 'stockfish', f);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, f === 'package.json' ? '{"name":"stockfish","version":"17.1.0"}' : `content of ${f}`);
    }
  }
  const out = execFileSync(process.execPath, [join(root, 'scripts', 'setup-engine.mjs')], { encoding: 'utf8' });
  const manifest = JSON.parse(readFileSync(join(root, 'public', 'engine', 'manifest.json'), 'utf8'));
  return { root, out, manifest, files: readdirSync(join(root, 'public', 'engine')).sort() };
}

test('setup script: copies exactly the chosen build (js + wasm) and writes a manifest', () => {
  const s = sandbox(V17);
  assert.deepEqual(s.files, ['manifest.json', 'stockfish-17.1-lite-single-03e3232.js', 'stockfish-17.1-lite-single-03e3232.wasm']);
  assert.deepEqual(s.manifest, { script: 'stockfish-17.1-lite-single-03e3232.js', wasm: 'stockfish-17.1-lite-single-03e3232.wasm', flavor: 'lite-single', version: '17.1.0' });
  assert.equal(readFileSync(join(s.root, 'public', 'engine', 'stockfish-17.1-lite-single-03e3232.wasm'), 'utf8'), 'content of src/stockfish-17.1-lite-single-03e3232.wasm');
  assert.match(s.out, /ready/);
});

test('setup script: replaces stale files from an earlier run', () => {
  const s = sandbox(V17);
  writeFileSync(join(s.root, 'public', 'engine', 'old-build.js'), 'x');
  execFileSync(process.execPath, [join(s.root, 'scripts', 'setup-engine.mjs')]);
  assert.equal(existsSync(join(s.root, 'public', 'engine', 'old-build.js')), false);
});

test('setup script: never fails the install; explains in the manifest when the package is missing or unusable', () => {
  const missing = sandbox(null);
  assert.equal(missing.manifest.script, null);
  assert.match(missing.manifest.reason, /not installed/);
  const unusable = sandbox(['package.json', 'src/something-else.js']);
  assert.equal(unusable.manifest.script, null);
  assert.match(unusable.manifest.reason, /no usable browser build/);
});
