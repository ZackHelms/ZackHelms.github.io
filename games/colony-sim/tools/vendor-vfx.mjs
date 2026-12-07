#!/usr/bin/env node
// vendor-vfx.mjs - copy the zmh-vfx campfire modules Colony Sim uses into src/, byte for byte but
// for a header: the particle flame (campfire-particles.mjs -> campfire-particles.js) and the
// "boxes" module, whose firelight lights the camp (campfire-boxes.mjs -> campfire-boxes.js).
//
//   node games/colony-sim/tools/vendor-vfx.mjs <path to zmhstudio checkout>
//
// The modules import nothing (zmh-vfx's bundler rules), so nothing else changes. The commit in each
// header is the checkout's HEAD; the checkout must be clean under plugins/zmh-vfx/lib.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-vfx.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-vfx/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-vfx/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = {
  'campfire-particles.mjs': 'the flame (library asset campfire.particles.embers)',
  'campfire-boxes.mjs': "the firelight only (campfireBoxesLight, CAMPFIRE_BOXES_GLSL.fireLight); the hearth is Colony Sim's campfire structure of hewn stones and split logs, src/structures.js",
};
for (const [f, what] of Object.entries(FILES)) {
  const body = readFileSync(join(zmh, 'plugins/zmh-vfx/lib', f), 'utf8');
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-vfx/lib/${f} at commit ${commit} (the zmh-vfx kit, skill zmh-vfx:vfx-pipeline).\n` +
    ` * Colony Sim uses ${what}.\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Unchanged from upstream but for this header. Copied by tools/vendor-vfx.mjs.\n */\n';
  writeFileSync(join(out, f.replace(/\.mjs$/, '.js')), head + body);
}
console.log(`vendored ${Object.keys(FILES).length} modules at ${commit}: ${Object.keys(FILES).map((f) => f.replace('.mjs', '.js')).join(' ')}`);
