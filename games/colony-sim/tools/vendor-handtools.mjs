#!/usr/bin/env node
// vendor-handtools.mjs - copy zmh-3d's hand-tool kit into src/: handtools.mjs -> handtools.js and
// mesh.mjs -> handtools-mesh.js, byte for byte but for a header and the one import path.
//
//   node games/colony-sim/tools/vendor-handtools.mjs <path to zmhstudio checkout>
//
// The commit in the header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-3d/handtools/lib. (Until 2026-12-07 these two files were copied by hand.)
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-handtools.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-3d/handtools/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-3d/handtools/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = { 'handtools.mjs': 'handtools.js', 'mesh.mjs': 'handtools-mesh.js' };
for (const [src, dst] of Object.entries(FILES)) {
  const body = readFileSync(join(zmh, 'plugins/zmh-3d/handtools/lib', src), 'utf8');
  const fixed = body.replace(/from '\.\/mesh\.mjs'/g, "from './handtools-mesh.js'");
  if (/from '\.\.?\/(?!handtools-mesh\.js')/.test(fixed)) { console.error(`${src} imports something this script does not map`); process.exit(1); }
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-3d/handtools/lib/${src} at commit ${commit} (the zmh-3d hand-tool kit, skill zmh-3d:hand-tools).\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Only the import path differs from upstream (./mesh.mjs -> ./handtools-mesh.js). Copied by tools/vendor-handtools.mjs.\n */\n';
  writeFileSync(join(out, dst), head + fixed);
  console.log(`vendored ${dst} at ${commit}`);
}
