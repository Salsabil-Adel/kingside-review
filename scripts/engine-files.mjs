// Chooses which Stockfish build to use from the files shipped in the "stockfish" npm package.
// Kept free of side effects so it can be unit-tested.
import { readdirSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';

/**
 * Preference: the "lite single-thread" WebAssembly build (small, and needs no special web-server
 * headers), then any other single-thread WebAssembly build, then the slow pure-JavaScript build.
 * @param {string[]} files relative paths using "/" separators
 * @returns {{ script: string, wasm: string | null, flavor: string } | null}
 */
export function chooseEngineFiles(files) {
  const set = new Set(files);
  const js = files.filter(
    (f) => f.endsWith('.js') && !/(no-?worker|\.min\.|test|node_modules)/i.test(f) && !/\.map$/.test(f),
  );
  const rank = (name) => {
    const base = posix.basename(name);
    if (/lite-single/i.test(base)) return { r: 1, flavor: 'lite-single', needsWasm: true };
    if (/-single/i.test(base)) return { r: 2, flavor: 'single', needsWasm: true };
    if (/asm/i.test(base)) return { r: 3, flavor: 'asm', needsWasm: false };
    return null;
  };
  const candidates = [];
  for (const f of js) {
    const k = rank(f);
    if (!k) continue;
    const wasm = f.replace(/\.js$/, '.wasm');
    if (k.needsWasm && !set.has(wasm)) continue;
    candidates.push({ script: f, wasm: k.needsWasm ? wasm : null, flavor: k.flavor, r: k.r, inBin: /(^|\/)bin\//.test(f) });
  }
  candidates.sort((a, b) => a.r - b.r || Number(a.inBin) - Number(b.inBin) || (a.script < b.script ? 1 : -1));
  const best = candidates[0];
  return best ? { script: best.script, wasm: best.wasm, flavor: best.flavor } : null;
}

/** All files under dir (max depth 3), as relative "/" paths. */
export function listFiles(dir, depth = 3, prefix = '') {
  const out = [];
  let entries = [];
  try {
    entries = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of entries) {
    if (name === 'node_modules') continue;
    const full = join(dir, name);
    const rel = prefix ? `${prefix}/${name}` : name;
    let st;
    try {
      st = statSync(full);
    } catch {
      continue;
    }
    if (st.isDirectory()) {
      if (depth > 1) out.push(...listFiles(full, depth - 1, rel));
    } else out.push(rel);
  }
  return out;
}
