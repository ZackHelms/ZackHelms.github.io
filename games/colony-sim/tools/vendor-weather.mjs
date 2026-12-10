#!/usr/bin/env node
// vendor-weather.mjs - copy zmh-weather's kit into src/: the model (weather.mjs -> weather.js) and its
// stations (weather-stations.mjs -> weather-stations.js) and comfort under a shelter (weather-comfort.mjs ->
// weather-comfort.js), byte for byte but for a header and the import
// path (./weather-stations.mjs -> ./weather-stations.js).
//
//   node games/colony-sim/tools/vendor-weather.mjs <path to zmhstudio checkout>
//
// The commit in each header is the checkout's HEAD; the checkout must be clean under
// plugins/zmh-weather/lib.
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const zmh = process.argv[2];
if (!zmh) { console.error('usage: vendor-weather.mjs <zmhstudio checkout>'); process.exit(1); }
if (execSync('git status --porcelain -- plugins/zmh-weather/lib', { cwd: zmh }).toString().trim()) {
  console.error('zmh-weather/lib has uncommitted changes: commit them first'); process.exit(1);
}
const commit = execSync('git rev-parse --short HEAD', { cwd: zmh }).toString().trim();
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const FILES = ['weather-stations', 'weather', 'weather-comfort'];
for (const f of FILES) {
  const body = readFileSync(join(zmh, 'plugins/zmh-weather/lib', f + '.mjs'), 'utf8').replace(/from '\.\/([\w-]+)\.mjs'/g, "from './$1.js'");
  const head = `/*\n * VENDORED from zmhstudio plugins/zmh-weather/lib/${f}.mjs at commit ${commit} (the zmh-weather kit, skill zmh-weather:weather).\n` +
    ' * Do not edit here: change it upstream, then copy it again and put the new commit in this line.\n' +
    ' * Only the import path differs from upstream (./x.mjs -> ./x.js). Copied by tools/vendor-weather.mjs.\n */\n';
  writeFileSync(join(out, f + '.js'), head + body);
}
console.log(`vendored ${FILES.length} modules at ${commit}: ${FILES.map((f) => f + '.js').join(' ')}`);
