#!/usr/bin/env node
// Colony Sim - are the vendored files still what zmhstudio's plugins hold? (ADR 0001)
//   node games/colony-sim/tools/vendor-check.mjs [path to zmhstudio, default ../zmhstudio next to this repo]
// Runs every tools/vendor-*.mjs copier against the zmhstudio checkout, compares what each writes with the
// file in src/ or tools/ (the "at commit <sha>" stamp left out, since the copiers stamp zmhstudio's HEAD), then puts
// every file back exactly as it was. Prints each file that differs or is new, and VENDOR: GREEN|RED.
// A RED means a plugin moved on (or a vendored file was edited by hand): re-vendor with the copier and
// run the suites. Made by /colony-harden's first run (2026-12-08); no copier has a check mode of its own.
import { readFileSync, writeFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '..', 'src');
// the copiers write into src/ and, for zmh-anim's snap metric, into tools/ (anim-snaps.mjs): watch both
const dirs = [src, here], list = () => dirs.flatMap((d) => readdirSync(d).filter((f) => /\.m?js$/.test(f)).map((f) => join(d, f)));
const zmh = resolve(process.argv[2] || join(here, '..', '..', '..', '..', 'zmhstudio'));
if (!existsSync(join(zmh, 'plugins'))) { console.log('VENDOR: no zmhstudio checkout at ' + zmh); process.exit(2); }
const unstamp = (t) => t.replace(/(VENDORED from [^\n]*? at commit )[0-9a-f]{7,40}/g, '$1<sha>');
const before = new Map(list().map((p) => [p, readFileSync(p)]));
const vendored = [...before].filter(([, b]) => b.toString('utf8', 0, 600).includes('VENDORED from')).map(([f]) => f);
const bad = [];
try {
  for (const c of readdirSync(here).filter((f) => /^vendor-.*\.mjs$/.test(f) && f !== 'vendor-check.mjs')) {
    try { execFileSync(process.execPath, [join(here, c), zmh], { stdio: 'pipe' }); }
    catch (e) { bad.push(c + ': the copier failed: ' + String(e.stderr || e.message).split('\n')[0]); }
  }
  for (const p of list()) {
    const now = readFileSync(p), f = p.slice(join(here, '..').length + 1);
    if (!before.has(p)) bad.push(f + ': new (a copier writes it, the game does not have it)');
    else if (vendored.includes(p) && unstamp(now.toString('utf8')) !== unstamp(before.get(p).toString('utf8'))) bad.push(f + ': differs from zmhstudio');
  }
} finally {
  for (const p of list()) if (!before.has(p)) unlinkSync(p);
  for (const [p, b] of before) if (!readFileSync(p).equals(b)) writeFileSync(p, b);
}
for (const b of bad) console.log('  ' + b);
console.log(bad.length ? `VENDOR: RED (${bad.length} of ${vendored.length} vendored files)` : `VENDOR: GREEN (${vendored.length} vendored files match zmhstudio)`);
process.exit(bad.length ? 1 : 0);
