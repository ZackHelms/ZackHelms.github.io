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
const FLORA = ['rng', 'vec', 'species', 'wind', 'grass', 'raster', 'tree', 'palm', 'shrub', 'mesh', 'textures', 'bake', 'lod', 'shaders', 'flora', 'gl'].map((n) => 'flora-' + n + '.js');
const ORDER = ['rng.js', 'island.js', 'nav.js', 'data.js', 'brain.js', 'sim.js', 'anim-rig.js', 'anim-prims.js', 'anim-figure.js', 'anim-shapes.js', 'anim-skinned.js', 'anim-skin-gpu.js', 'anim-tooluse.js', 'handtools-mesh.js', 'handtools.js', 'bodies.js', 'rig.js', 'sky.js', 'campfire-particles.js', ...FLORA, 'flora-host.js', 'render.js', 'audio.js', 'ui.js', 'main.js'];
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
// Names each module imports from a sibling (`a as b` counts as `a`), checked against `exported`
// once every block is wrapped: a name no module exports would only fail at run time in the page.
const imported = [];
const wrap = (f) => {
  const text = src(f);
  for (const m of text.matchAll(/^\s*import\s*\{([^}]*)\}\s*from\s*(['"])\.\/[^'"]*\2/gm)) {
    for (const part of m[1].split(',')) { const name = part.trim().split(/\s+as\s+/)[0]; if (name) imported.push({ name, f }); }
  }
  let code = text.replace(/^\s*import\s+[^;]*?\s+from\s*(['"])[^'"]*\1\s*;?/gm, '');
  // `export { a, b };` (names only) re-exports bindings the module already declares; drop the line.
  // Its names stay local to the block and are not claimed (the vendored kit ends with `export { UP };`).
  code = code.replace(/^[ \t]*export\s*\{\s*[\w$]+(?:\s*,\s*[\w$]+)*\s*,?\s*\}\s*;?[ \t]*\r?$\n?/gm, '');
  code = code.replace(/\bexport\s+(async\s+)?function\s+([A-Za-z_$][\w$]*)/g, (m, as, name) => { claim(name, f); return name + ' = ' + (as || '') + 'function ' + name; });
  code = code.replace(/\bexport\s+class\s+([A-Za-z_$][\w$]*)/g, (m, name) => { claim(name, f); return name + ' = class ' + name; });
  code = code.replace(/\bexport\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)/g, (m, name) => { claim(name, f); return name; });
  return '/* ===== ' + f + ' ===== */\n{\n' + code + '\n}';
};
const missing = ORDER.filter((f) => !existsSync(join(here, 'src', f)));
if (missing.length) throw new Error('missing modules: ' + missing.join(', '));
const blocks = [];
for (const f of ORDER) {
  if (f === FLORA[0]) {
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
