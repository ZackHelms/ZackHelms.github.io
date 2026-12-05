#!/usr/bin/env node
// vendor-materials.mjs - copy zmhstudio's zmh-materials kit into src/ as mat-*.js, byte for byte but for
// the header and the import paths (./x.mjs -> ./mat-x.js).
//
//   node games/colony-sim/tools/vendor-materials.mjs <path to zmhstudio checkout>
//
// The commit in each header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-materials/lib, or the header would name a commit the files do not match.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-materials.mjs <zmhstudio checkout>'); process.exit(1); }
const lib = join(zmh, 'plugins/zmh-materials/lib');
if (execSync('git status --porcelain -- plugins/zmh-materials/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-materials/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const files = readdirSync(lib).filter((f) => f.endsWith('.mjs')).sort();
for (const f of files) {
  const name = f.replace(/\.mjs$/, '');
  const body = readFileSync(join(lib, f), 'utf8').replace(/from '\.\/([\w-]+)\.mjs'/g, "from './mat-$1.js'");
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-materials/lib/${f} at commit ${commit} (the zmh-materials kit, skill zmh-materials:materials).\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Only the import paths differ from upstream (./x.mjs -> ./mat-x.js). Copied by tools/vendor-materials.mjs.\n */\n';
  writeFileSync(join(out, `mat-${name}.js`), head + body);
}
console.log(`vendored ${files.length} modules at ${commit}: ${files.map((f) => 'mat-' + f.replace('.mjs', '.js')).join(' ')}`);
