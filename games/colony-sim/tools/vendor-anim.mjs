#!/usr/bin/env node
// vendor-anim.mjs - copy zmhstudio's zmh-anim kit into src/ as anim-*.js (and its snap counter into
// tools/anim-snaps.mjs), byte for byte but for the header and the import paths (./x.mjs -> the
// host's names below).
//
//   node games/colony-sim/tools/vendor-anim.mjs <path to zmhstudio checkout>
//
// The commit in each header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-anim/lib, or the header would name a commit the files do not match.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// upstream file -> [host file, the skill it belongs to]; only what Colony Sim uses
const FILES = {
  'rig.mjs': ['src/anim-rig.js', 'procedural-animation'],
  'prims.mjs': ['src/anim-prims.js', 'humanoid-appearance'],
  'figure.mjs': ['src/anim-figure.js', 'humanoid-appearance'],
  'body-shapes.mjs': ['src/anim-shapes.js', 'humanoid-appearance'],
  'body-skinned.mjs': ['src/anim-skinned.js', 'humanoid-appearance'],
  'skin-gpu.mjs': ['src/anim-skin-gpu.js', 'humanoid-appearance'],
  'tooluse.mjs': ['src/anim-tooluse.js', 'procedural-animation'],
  'moves.mjs': ['src/anim-moves.js', 'procedural-animation'],
  'gait.mjs': ['src/anim-gait.js', 'procedural-animation'],
  'snaps.mjs': ['tools/anim-snaps.mjs', 'procedural-animation'],
};

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-anim.mjs <zmhstudio checkout>'); process.exit(1); }
const lib = join(zmh, 'plugins/zmh-anim/lib');
if (execSync('git status --porcelain -- plugins/zmh-anim/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-anim/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hostName = (f) => {
  const h = FILES[f + '.mjs'];
  if (!h) throw new Error(`a vendored module imports ./${f}.mjs, which is not in FILES`);
  return './' + h[0].split('/').pop();
};
for (const [f, [to, skill]] of Object.entries(FILES)) {
  const body = readFileSync(join(lib, f), 'utf8').replace(/from '\.\/([\w-]+)\.mjs'/g, (_, n) => `from '${hostName(n)}'`);
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-anim/lib/${f} at commit ${commit} (the zmh-anim kit, skill zmh-anim:${skill}).\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Only the import paths differ from upstream (./x.mjs -> ./anim-x.js). Copied by tools/vendor-anim.mjs.\n */\n';
  writeFileSync(join(root, to), head + body);
}
console.log(`vendored ${Object.keys(FILES).length} modules at ${commit}: ${Object.values(FILES).map((v) => v[0]).join(' ')}`);
