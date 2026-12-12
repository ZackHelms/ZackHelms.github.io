#!/usr/bin/env node
/**
 * build.mjs — bundles src/ into the single self-contained games/colony-sim/index.html
 * (the repo's one-file-per-game convention; the Interlock pattern without a vendored lib).
 *
 *   node games/colony-sim/build.mjs
 *
 * Edit src/*, never index.html. The sim modules stay plain ES modules so Node can import
 * them directly (tools/test-sim.mjs, tools/run.mjs); here their import/export statements
 * are stripped and every module is concatenated, in dependency order, inside one IIFE.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
// zmh-flora's modules (vendored, tools/vendor-flora.mjs), in load order. They go in one function,
// FLORA_KIT, run once where they stand: its source is also the Web Worker that grows the plants
// (src/flora-host.js), so FLORA_KIT.names lists the names those modules export.
const FLORA = ['rng', 'vec', 'species', 'wind', 'grass', 'raster', 'tree', 'palm', 'shrub', 'banana', 'mesh', 'textures', 'bake', 'lod', 'shaders', 'flora', 'gl'].map((n) => 'flora-' + n + '.js');
// zmh-materials' modules (vendored, tools/vendor-materials.mjs), in load order. Their exported names
// (MeshBuilder, hash32, MATERIALS...) collide with flora's and the game's, so the kit is SCOPED: it
// runs in its own closure, and only the names some module outside it imports come out (MAT_KIT).
// It goes before structures.js, which lays its lashings out with the kit's lashPath as it loads.
const MAT = ['rng', 'noise', 'textures', 'mesh', 'rope', 'lumber', 'vessels', 'rocks', 'hewn', 'roof', 'structures', 'ground', 'shaders', 'gl'].map((n) => 'mat-' + n + '.js');
const ORDER = ['rng.js', 'island-rng.js', 'island-terrain.js', 'island-water.js', 'nav.js', 'steps.js', 'patches.js', 'materials.js', ...MAT, 'structures.js', 'boat-rowboat.js', 'boat.js', 'weather-stations.js', 'weather.js', 'weather-comfort.js', 'climate.js', 'data.js', 'bus.js', 'comfort.js', 'scrum.js', 'colony.js', 'paths.js', 'utility.js', 'beliefs.js', 'brain.js', 'sim.js', 'anim-rig.js', 'anim-prims.js', 'anim-figure.js', 'anim-shapes.js', 'anim-skinned.js', 'anim-skin-gpu.js', 'anim-tooluse.js', 'anim-moves.js', 'anim-gait.js', 'pier.js', 'handtools-mesh.js', 'handtools.js', 'bodies.js', 'rig.js', 'sky.js', 'campfire-particles.js', 'campfire-boxes.js', ...FLORA, 'flora-host.js', 'trees.js', 'render.js', 'synth-ambient.js', 'audio.js', 'ui.js', 'main.js'];
const src = (f) => readFileSync(join(here, 'src', f), 'utf8');

// Each module becomes its own block, so private helpers (HOUR, clamp, lerp...) never collide.
// Exported names are declared once outside every block and assigned inside it; imports are
// simply removed, since an imported name is one of those outer bindings. Nothing runs across
// modules at load time, so assignment order is enough (sim.js and brain.js import each other).
const exported = new Map();
function claim(name, f) {
  if (exported.has(name)) throw new Error(name + ' is exported by both ' + exported.get(name) + ' and ' + f);
  exported.set(name, f);
}
// Names each module imports from a sibling, checked against `exported` once every block is wrapped:
// a name no module exports would only fail at run time in the page. An import renamed with `as` is
// refused: imports are removed, so the new name would be bound to nothing (rig.js imported
// `carryArms as wearCarry` on 2026-12-06 and the page threw `wearCarry is not defined` while the
// Node suites, which import the modules themselves, passed).
const imported = [];
const wrap = (f) => {
  const text = src(f);
  for (const m of text.matchAll(/^\s*import\s*\{([^}]*)\}\s*from\s*(['"])\.\/[^'"]*\2/gm)) {
    for (const part of m[1].split(',')) {
      const [name, alias] = part.trim().split(/\s+as\s+/);
      if (alias && alias !== name) throw new Error(f + ' imports ' + name + ' as ' + alias + ': the bundle cannot rename an import; use the name it is exported as');
      if (name) imported.push({ name, f });
    }
  }
  let code = text.replace(/^\s*import\s+[^;]*?\s+from\s*(['"])[^'"]*\1\s*;?/gm, '');
  // `export { a, b };` (names only) re-exports bindings the module already declares; drop the line.
  // Its names stay local to the block and are not claimed (the vendored kit ends with `export { UP };`).
  code = code.replace(/^[ \t]*export\s*\{\s*[\w$]+(?:\s*,\s*[\w$]+)*\s*,?\s*\}\s*;?[ \t]*\r?$\n?/gm, '');
  code = code.replace(/\bexport\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/g, (m, as, name) => { claim(name, f); return name + ' = ' + (as || '') + 'function ' + name; });
  code = code.replace(/\bexport\s+class\s+([A-Za-z_$][\w$]*)/g, (m, name) => { claim(name, f); return name + ' = class ' + name; });
  // `export const a = 1, b = 2;` declares every name: stripping only the keyword would leave the
  // later names assigned but never declared outside (it did, 2026-12-06: SH_U is not defined), so a
  // statement of several names becomes one assignment per name (zmh-anim's moves writes them so)
  code = splitExports(code, f);
  code = code.replace(/\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g, (m, name) => { claim(name, f); return name; });
  return '/* ===== ' + f + ' ===== */\n{\n' + code + '\n}';
};
// Each `export const|let|var` statement with more than one declarator becomes `a = ...; b = ...;`,
// each name claimed. Declarators are split at commas outside brackets, quotes and comments; the
// statement ends at its first `;` outside them. One with no `;` is refused rather than guessed at.
function splitExports(code, f) {
  const re = /\bexport\s+(?:const|let|var)\s+(?=[A-Za-z_$])/g;
  let out = '', last = 0, m;
  while ((m = re.exec(code))) {
    const start = m.index + m[0].length;
    let i = start, depth = 0, q = null;
    const cuts = [];
    for (; i < code.length; i++) {
      const c = code[i];
      if (q) { if (c === '\\') i++; else if (c === q) q = null; continue; }
      if (c === '/' && code[i + 1] === '/') { i = code.indexOf('\n', i); if (i < 0) i = code.length; continue; }
      if (c === '/' && code[i + 1] === '*') { i = code.indexOf('*/', i + 2) + 1; continue; }
      if (c === "'" || c === '"' || c === '`') q = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (depth === 0 && c === ',') cuts.push(i);
      else if (depth === 0 && c === ';') break;
    }
    if (!cuts.length) continue;
    if (code[i] !== ';') throw new Error(f + ': an export statement of several names needs its closing ;');
    const parts = []; let a = start;
    for (const k of [...cuts, i]) { parts.push(code.slice(a, k).trim()); a = k + 1; }
    const decl = parts.map((d) => {
      const n = d.match(/^([A-Za-z_$][\w$]*)\s*=/);
      if (!n) throw new Error(f + ': an export statement of several names has a declarator without a value: ' + d);
      claim(n[1], f); return d + ';';
    });
    out += code.slice(last, m.index) + decl.join(' ');
    last = i + 1;
    re.lastIndex = last;
  }
  return out + code.slice(last);
}
const missing = ORDER.filter((f) => !existsSync(join(here, 'src', f)));
if (missing.length) throw new Error('missing modules: ' + missing.join(', '));
const blocks = [];
// what the game imports from the scoped kit: those names are the outer bindings the kit hands back
const fromKit = new Set();
for (const f of ORDER.filter((g) => !MAT.includes(g))) {
  for (const m of src(f).matchAll(/^\s*import\s*\{([^}]*)\}\s*from\s*(['"])\.\/mat-[^'"]*\2/gm)) {
    for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/)[0]; if (name) fromKit.add(name); }
  }
}
for (const f of ORDER) {
  if (f === MAT[0]) {
    const outer = new Map(exported), outerImported = imported.length;
    exported.clear();
    const kit = MAT.map(wrap), inner = [...exported.keys()];
    for (const { name, f: g } of imported.splice(outerImported)) if (!exported.has(name)) throw new Error(name + ' is imported by ' + g + ' but no kit module exports it');
    for (const n of fromKit) if (!exported.has(n)) throw new Error(n + ' is imported from the materials kit, which does not export it');
    exported.clear(); for (const [k, v] of outer) exported.set(k, v);
    for (const n of fromKit) claim(n, 'mat-*.js');
    blocks.push('const MAT_KIT = (() => {\nlet ' + inner.join(', ') + ';\n' + kit.join('\n') + '\nreturn { ' + [...fromKit].join(', ') + ' };\n})();\n'
      + [...fromKit].map((n) => n + ' = MAT_KIT.' + n + ';').join(' '));
  } else if (MAT.includes(f)) continue;
  else if (f === FLORA[0]) {
    const before = new Set(exported.keys());
    const kit = FLORA.map(wrap);
    const names = [...exported.keys()].filter((n) => !before.has(n));
    blocks.push('function FLORA_KIT() {\n' + kit.join('\n') + '\n}\nFLORA_KIT.names = ' + JSON.stringify(names.join(', ')) + ';\nFLORA_KIT();');
  } else if (!FLORA.includes(f)) blocks.push(wrap(f));
}
for (const { name, f } of imported) {
  if (!exported.has(name)) throw new Error(name + ' is imported by ' + f + ' but no module exports it');
}
const js = 'let '+ [...exported.keys()].join(', ') + ';\n' + blocks.join('\n');
for (const bad of [/^\s*import\b.*from/m, /^\s*export\b/m]) {
  if (bad.test(js)) throw new Error('a module statement survived stripping: ' + bad);
}
if (js.includes('</script')) throw new Error('bundle contains a </script — it would close its own tag');

let html = src('page.html');
const once = (needle, replacement) => {
  const i = html.indexOf(needle);
  if (i < 0) throw new Error('page.html: could not find ' + needle);
  if (html.indexOf(needle, i + 1) >= 0) throw new Error('page.html: ambiguous ' + needle);
  html = html.slice(0, i) + replacement + html.slice(i + needle.length);
};
once('<link rel="stylesheet" href="style.css">', '<style>' + src('style.css').trim() + '</style>');
once('<script type="module" src="main.js"></script>', '<script>\n(function(){\n"use strict";\n' + js + '\n})();\n</script>');
const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
html = html.replace(/(<div id="build-badge"[^>]*>)[^<]*/, '$1build ' + stamp);
writeFileSync(join(here, 'index.html'), html);
console.log('wrote index.html (' + (html.length / 1024).toFixed(0) + ' KB), badge: build ' + stamp);
