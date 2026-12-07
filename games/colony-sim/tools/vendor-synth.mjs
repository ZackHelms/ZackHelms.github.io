#!/usr/bin/env node
// vendor-synth.mjs - copy zmh-synth's ambient module into src/synth-ambient.js, byte for byte but for a
// header (it imports nothing, so nothing else changes).
//
//   node games/colony-sim/tools/vendor-synth.mjs <path to zmhstudio checkout>
//
// The commit in the header is the checkout's HEAD; the checkout must be clean under plugins/zmh-synth/lib.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-synth.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-synth/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-synth/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const body = readFileSync(join(zmh, 'plugins/zmh-synth/lib/ambient.mjs'), 'utf8');
const head = `/*\n * VENDORED from zmhstudio plugins/zmh-synth/lib/ambient.mjs at commit ${commit} (the zmh-synth ambient kit,\n` +
  ' * skill zmh-synth:score-authoring, library library/synth/). Do not edit here: change it upstream, then copy\n' +
  ' * it again and put the new commit in this line. Unchanged but for this header. Copied by tools/vendor-synth.mjs.\n */\n';
writeFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'synth-ambient.js'), head + body);
console.log(`vendored synth-ambient.js at ${commit}`);
