#!/usr/bin/env node
// vendor-boats.mjs - copy zmh-3d's boats kit into src/: the rowboat (rowboat.mjs -> boat-rowboat.js),
// byte for byte but for a header and its one import path (the hand tools' mesh builder, which
// Colony Sim already vendors as handtools-mesh.js).
//
//   node games/colony-sim/tools/vendor-boats.mjs <path to zmhstudio checkout>
//
// The commit in the header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-3d/boats/lib.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-boats.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-3d/boats/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-3d/boats/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const body = readFileSync(join(zmh, 'plugins/zmh-3d/boats/lib/rowboat.mjs'), 'utf8');
const fixed = body.replace("from '../../handtools/lib/mesh.mjs'", "from './handtools-mesh.js'");
if (fixed === body || /from '\.\.?\//.test(fixed.replace("from './handtools-mesh.js'", ''))) { console.error('rowboat.mjs imports something this script does not map'); process.exit(1); }
const head = `/*\n * VENDORED from zmhstudio plugins/zmh-3d/boats/lib/rowboat.mjs at commit ${commit} (the zmh-3d boats kit, skill zmh-3d:boats).\n` +
  ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
  ' * Only the import path differs from upstream (../../handtools/lib/mesh.mjs -> ./handtools-mesh.js). Copied by tools/vendor-boats.mjs.\n */\n';
writeFileSync(join(out, 'boat-rowboat.js'), head + fixed);
console.log(`vendored boat-rowboat.js at ${commit}`);
