#!/usr/bin/env node
// vendor-island.mjs - copy zmh-3d's island kit into src/: the generator (terrain.mjs ->
// island-terrain.js), its water (water.mjs -> island-water.js) and its seeded generator (rng.mjs ->
// island-rng.js), byte for byte but for a header and the import paths (./x.mjs -> ./island-x.js).
//
//   node games/colony-sim/tools/vendor-island.mjs <path to zmhstudio checkout>
//
// The commit in each header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-3d/island/lib.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-island.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-3d/island/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-3d/island/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = ['rng', 'terrain', 'water'];
for (const f of FILES) {
  const body = readFileSync(join(zmh, 'plugins/zmh-3d/island/lib', f + '.mjs'), 'utf8').replace(/from '\.\/([\w-]+)\.mjs'/g, "from './island-$1.js'");
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-3d/island/lib/${f}.mjs at commit ${commit} (the zmh-3d island kit, skill zmh-3d:island).\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Only the import paths differ from upstream (./x.mjs -> ./island-x.js). Copied by tools/vendor-island.mjs.\n */\n';
  writeFileSync(join(out, 'island-' + f + '.js'), head + body);
}
console.log(`vendored ${FILES.length} modules at ${commit}: ${FILES.map((f) => 'island-' + f + '.js').join(' ')}`);
