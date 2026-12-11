#!/usr/bin/env node
/**
 * drive-colony-sim.cjs — games/colony-sim/: the page in Chromium, plus the headless
 * simulation suite (games/colony-sim/tools/test-sim.mjs) so one gate covers both.
 *
 *   NODE_PATH=<dir-with-playwright-core>/node_modules node .claude/tests/drive-colony-sim.cjs [--shots <dir>]
 *
 * Page checks: loads with no console errors; WebGL draws (non-blank, several colours);
 * the follow dropdown selects each settler, opens their panel and flies the camera to them;
 * 1000x advances the clock at the full rate; a new island draws nothing of the old; starting over asks first; a ▲ in a settler's Next list reorders their plan (input logged);
 * a goal's ▲ reorders the board; a rightward drag (mouse, one finger) turns yaw up and Q / E keep
 * their direction (Q up, E down); a save survives a reload (Continue = same day and minute);
 * a corrupt save starts a fresh island without an error; a huge time backlog is capped at
 * 400 ticks in one frame (a hidden tab never bursts). The real sky (zmh-sky), each row rendering
 * G.R.frame itself at a set clock and camera and reading pixels in the same task: the frame handed to
 * the kit is right-handed; day 1 06:30's sun is east, north of east, and a hot disc sits where the kit
 * says (none on the anti-sun side); the sky does not change when only the camera slides; stars show
 * on a dark night; the moon waxes new (day 1) to full (day 15); the sea reaches the sky with no black
 * band from high up; the ⓘ panel names the sky's sources with no copyright line, the page keeping
 * the data's notice and its licence file. The campfire (zmh-vfx's particle fire): a built one draws 144 sprites (120
 * flames + 24 embers) and no box flames, glows at night over the hearth (built vs unbuilt), and an unbuilt
 * one draws nothing. The bodies (zmh-anim skinned meshes on the GPU): all four built within a minute,
 * then four skinned and no capsules, each standing where its rig is (against the capsule figure). Hand tools
 * (zmh-3d meshes posed by zmh-anim's tool use): a settler set to chop holds an axe, one mesh drawn per tool
 * in use, and drawing it changes the pixels round its head. Plants (zmh-flora): all nine grow in a worker with
 * none failing; then every standing tree and bush is a plant (only rocks and stumps left as boxes); the
 * default view uses 2+ levels of detail and a far one impostors only; a bush is drawn in its state of
 * picking; grass blades close in only, on grass cover and clear of sites. The wind wanders, mostly light with
 * spells of breeze, its direction swinging round, and the frame hands it to the plants. Settings: the Graphics level
 * (Auto/High/Medium/Low, kept) changes the grass drawn, and Show performance puts up a magenta readout.
 * Prints DRIVE: GREEN / RED.
 */
'use strict';
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const { pathToFileURL } = require('url');
const root = path.resolve(__dirname, '..', '..');
const PAGE = path.join(root, 'games', 'colony-sim', 'index.html');
const shots = (() => { const i = process.argv.indexOf('--shots'); return i > 0 ? process.argv[i + 1] : null; })();
let fails = 0, passes = 0;
const check = (n, c, d, show) => { if (c) { passes++; console.log('  ok   ' + n + (show && d !== undefined ? '  — ' + d : '')); } else { fails++; console.log('  FAIL ' + n + (d !== undefined ? '  — ' + d : '')); } };

(async () => {
  console.log('[headless simulation]');
  try {
    const out = execFileSync(process.execPath, [path.join(root, 'games', 'colony-sim', 'tools', 'test-sim.mjs')], { encoding: 'utf8', maxBuffer: 1 << 24 });
    const last = out.trim().split('\n').pop();
    check('test-sim.mjs is green', /SIM-TESTS: GREEN/.test(last), last);
  } catch (e) { check('test-sim.mjs is green', false, String(e.stdout || e).split('\n').filter((l) => /FAIL|RED/.test(l)).join(' | ')); }

  let chromium;
  try { ({ chromium } = require('playwright-core')); } catch (e) { console.log('playwright-core not resolvable: set NODE_PATH (remote containers: /opt/node-tools/node_modules), or run .claude/scripts/gates.sh, which finds it'); console.log('DRIVE: RED'); process.exit(1); }
  const exe = [process.env.SMOKE_CHROMIUM, '/opt/pw-browsers/chromium'].filter(Boolean).find((p) => fs.existsSync(p));
  const browser = await chromium.launch({ executablePath: exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 860 } });
  const page = await ctx.newPage();
  // a real click waits for the element to hold still over two frames, and under software GL a frame here takes 1.6 s:
  // the ⚙ click after a new island took 21 s on a fresh page on both the E2 and the E3a builds (2026-12-11), and past
  // Playwright's 30 s default late in a full run, which crashed the suite. Wait as long as the frames need.
  page.setDefaultTimeout(120000);
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|net::ERR|Failed to load resource/.test(m.text())) errs.push(m.text()); });
  const frames = (n) => page.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
  console.log('[page]');
  await page.goto(pathToFileURL(PAGE).href);
  await frames(8);
  check('loads with no console errors', errs.length === 0, errs.join(' | '));

  // WebGL draws: render a frame and copy it in the same task (no preserveDrawingBuffer needed)
  const colours = await page.evaluate(() => {
    const G = window.__CS.G, c = document.getElementById('view');
    G.R.frame(G.sim, G.rigs, (i) => [], performance.now() / 1000, { colors: G.colors, selected: null });
    const k = document.createElement('canvas'); k.width = 64; k.height = 40; const x = k.getContext('2d'); x.drawImage(c, 0, 0, 64, 40);
    const d = x.getImageData(0, 0, 64, 40).data, set = new Set();
    for (let i = 0; i < d.length; i += 4) set.add((d[i] >> 4) + ',' + (d[i + 1] >> 4) + ',' + (d[i + 2] >> 4));
    return set.size;
  }).catch((e) => 'frame threw: ' + String(e.message).split('\n')[0]);
  check('the island draws (≥ 8 distinct colours)', colours >= 8, colours);
  if (shots) await page.screenshot({ path: path.join(shots, 'colony-overview.png') });

  // The real sky (zmh-sky). Each row sets the clock and the camera, calls G.R.frame itself and reads
  // pixels in the same task (no preserveDrawingBuffer needed), then puts the clock, the speed and the
  // camera back so the rows below see what they did before. A throw is a failed row, never a crash.
  await page.evaluate(() => {
    const G = window.__CS.G, cv = document.getElementById('view');
    const T = window.__skyT = {
      run(fn) {
        const k = G.R.cam, was = { t: G.sim.t, speed: G.speedIdx, following: G.following, cam: Object.assign({}, k) };
        G.speedIdx = 0; G.following = false;
        try { return fn(T); } catch (e) { return { err: String(e && e.message || e).split('\n')[0] }; }
        finally { G.sim.t = was.t; G.speedIdx = was.speed; G.following = was.following; Object.assign(k, was.cam); }
      },
      // set the clock and (part of) the camera, draw one frame, return what it returned
      draw(t, cam) { G.sim.t = t; Object.assign(G.R.cam, { fly: null }, cam); return G.R.frame(G.sim, G.rigs, () => [], performance.now() / 1000, { colors: G.colors, selected: null }); },
      // the canvas as 8-bit RGBA at full size, copied in the task that drew it
      px() { const k = document.createElement('canvas'); k.width = cv.width; k.height = cv.height; const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(cv, 0, 0); return x.getImageData(0, 0, k.width, k.height); },
      lum(d, i) { return Math.max(d[i], d[i + 1], d[i + 2]); },
      median(d, rows) { const h = new Uint32Array(256); for (let i = 0; i < rows * cv.width * 4; i += 4) h[T.lum(d, i)]++; let n = 0, half = rows * cv.width / 2; for (let v = 0; v < 256; v++) { n += h[v]; if (n >= half) return v; } return 255; },
    };
  });
  const HOT_FLOOR = 500, STAR_FLOOR = 60;   // measured: ~2300 pixels at 250+ round the sun (0 on the anti-sun side), ~121-125 star pixels over 3x the median; each floor is well under half
  const sky = (fn) => page.evaluate((src) => window.__skyT.run(new Function('T', 'return (' + src + ')(T)')), fn.toString());
  const f2 = (v) => Array.isArray(v) ? '[' + v.map(f2).join(', ') + ']' : (typeof v === 'number' ? +v.toFixed(3) : v);

  // 1. the frame handed to the kit is right-handed (a mirror passes every number except this one)
  const hand = await sky((T) => { const o = T.draw(12 * 3600, {}); return { h: o.light.handedness }; });
  check("the sky's frame is right-handed (handedness +1)", hand.h === 1, JSON.stringify(hand));

  // 2. day 1 just after sunrise: the sun is in the east, north of east, and the sky is bright where the kit says
  // it is. Each island has its own latitude (item 9a, W1) and the suite plays a random one, so 06:30 is not one
  // moment: at 30 N the sun is 15 deg up by then, at 30 S not yet risen (a run on a far-north island went red).
  // The row finds the minute the sun is 7 deg up on this island (day 1 is 5 July everywhere, so it rises north
  // of east at every latitude the game picks) and looks then.
  const rise = await sky((T) => {
    const G = window.__CS.G, k = G.R.cam, cv = document.getElementById('view');
    let lo = 3 * 3600, hi = 9 * 3600;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (T.draw(mid, {}).light.sun.altDeg < 7) lo = mid; else hi = mid; }
    const tRise = Math.round(hi);
    const probe = T.draw(tRise, {}), d = probe.light.sun.dir, alt = probe.light.sun.altDeg;
    // look along the sun's azimuth from high up (the sun is a few degrees up, so no hill can hide it);
    // the eye sits at target + (cos yaw, ., sin yaw), so yaw = atan2(-dz, -dx) looks along (dx, dz)
    T.draw(tRise, { ty: 150, dist: 300, pitch: 0.2, yaw: Math.atan2(-d[2], -d[0]) });
    const sp = G.R.project(k.tx + 1e5 * d[0], k.ty + 1e5 * d[1], k.tz + 1e5 * d[2]);
    if (!sp) return { d, alt, why: 'the sun is behind the camera' };
    const im = T.px(), s = cv.width / cv.clientWidth, cx = sp.sx * s, cy = sp.sy * s, R = 40 * s;
    // the brightest pixel within 40 px of the sun's screen point, and how many pixels there are hot (the disc)
    const near = (im) => { let peak = 0, hot = 0; for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(im.height, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(im.width, Math.ceil(cx + R)); x++) {
      if (Math.hypot(x - cx, y - cy) > R) continue;
      const i = (y * im.width + x) * 4, v = T.lum(im.data, i); if (v > peak) peak = v;
      if (v >= 250) hot++;
    } return { peak, hot }; };
    const a = near(im), median = T.median(im.data, im.height);
    // the same screen point with the camera turned round to the anti-sun side: no disc there
    T.draw(tRise, { yaw: k.yaw + Math.PI });
    const b = near(T.px());
    return { d, alt, at: [Math.round(cx), Math.round(cy)], peak: a.peak, hot: a.hot, median, awayPeak: b.peak, awayHot: b.hot, lat: G.sim.place.latDeg, at_h: +(tRise / 3600).toFixed(2) };
  });
  check('day 1 sunrise is in the east, north of east, and bright there',
    !rise.err && !rise.why && rise.d[0] > 0.8 && rise.d[2] < -0.2 && rise.alt > -2 && rise.peak >= 250 && rise.peak - rise.median >= 80 && rise.peak - rise.awayPeak >= 40 && rise.hot >= HOT_FLOOR && rise.awayHot === 0,
    JSON.stringify(f2(rise)), true);

  // 3. the sky is a function of the clock only: sliding the camera (and its eye) 28 m sideways changes nothing
  const still = await sky((T) => {
    const cv = document.getElementById('view'), out = {};
    for (const [name, t] of [['09:00', 9 * 3600], ['23:00', 23 * 3600]]) {
      const k = Object.assign({}, window.__CS.G.R.cam), base = { ty: 150, dist: 300, pitch: 0.15 };
      T.draw(t, Object.assign({ tx: k.tx, tz: k.tz }, base)); const a = T.px();
      T.draw(t, Object.assign({ tx: k.tx + 20, tz: k.tz + 20 }, base)); const b = T.px();
      const n = Math.floor(a.height * 0.2) * a.width * 4; let sum = 0, big = 0;
      for (let i = 0; i < n; i += 4) { let m = 0; for (let c = 0; c < 3; c++) { const df = Math.abs(a.data[i + c] - b.data[i + c]); sum += df; if (df > m) m = df; } if (m > 2) big++; }
      out[name] = { mean: sum / (n / 4 * 3), big };
    }
    return out;
  });
  check('the sky does not move when only the camera does (top fifth, 09:00 and 23:00)',
    !still.err && still['09:00'].mean < 0.05 && still['23:00'].mean < 0.05 && still['09:00'].big === 0 && still['23:00'].big === 0, JSON.stringify(f2(still)), true);

  // 4. stars: day 1 at 23:00, no moon up, the camera tilted to look up (target 250 m up, eye below it)
  const stars = await sky((T) => {
    const cv = document.getElementById('view'), o = T.draw(23 * 3600, { ty: 250, dist: 100, pitch: -0.6, yaw: 0 }), im = T.px();
    const rows = Math.floor(im.height * 0.6), med = T.median(im.data, rows), thr = 3 * Math.max(med, 4);
    let n = 0; for (let i = 0; i < rows * im.width * 4; i += 4) if (T.lum(im.data, i) > thr) n++;
    return { n, med, thr, moonAlt: o.light.moon.altDeg };
  });
  check('stars show on a dark night (pixels over 3x the sky\'s median, day 1 23:00)', !stars.err && stars.n >= STAR_FLOOR, JSON.stringify(f2(stars)), true);

  // 5. the calendar: each game day is the next date, so the moon waxes from new to full
  const moon = await sky((T) => ({ d1: T.draw(20 * 3600, {}).light.moon.illuminatedFraction, d15: T.draw(14 * 86400 + 20 * 3600, {}).light.moon.illuminatedFraction }));
  check('the calendar advances the moon (new on day 1, full on day 15)', !moon.err && moon.d1 < 0.1 && moon.d15 > 0.9, JSON.stringify(f2(moon)), true);

  // 5b. the sea reaches the sky: no black band between the far water and the horizon. The kit shades
  // below the horizon black and the sea mesh ends a few km out, so from high up a band showed there
  // (CD, 2026-11-27). In daylight from 900 m out and up, nothing on screen is near-black.
  const band = await sky((T) => {
    const out = {};
    // late afternoon is the minute the sun is 15 deg up on this island, not 17:30: the suite plays a random island,
    // and at 30 S in July the sun has set by 17:30 (a run went red on one, 2026-12-10)
    let lo = 12 * 3600, hi = 20 * 3600;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (T.draw(mid, {}).light.sun.altDeg > 15) lo = mid; else hi = mid; }
    out.lateH = +(lo / 3600).toFixed(2); out.lat = window.__CS.G.sim.place.latDeg;
    for (const [name, t, pitch] of [['noon', 12 * 3600, 0.5], ['late', Math.round(lo), 0.3]]) {
      T.draw(t, { dist: 900, pitch }); const im = T.px(); let n = 0;
      for (let i = 0; i < im.data.length; i += 4) if (T.lum(im.data, i) < 12) n++;
      out[name] = n;
    }
    return out;
  });
  check('the sea reaches the sky (no near-black pixels from high up in daylight, at noon and with the sun 15 deg up in the afternoon)', !band.err && band.noon === 0 && band.late === 0, JSON.stringify(band), true);

  // 6. the star data's BSD-3 notice travels with the data, not on the play screen (CD, 2026-12-05: the
  // ⓘ panel's "(c) 2015 Olaf Frohn" read as a claim on the whole game). The panel names the sources
  // and carries no copyright line; the page keeps the notice beside the data and the licence ships
  // beside index.html.
  const credit = await page.evaluate(() => {
    document.getElementById('info-btn').click();
    const card = document.getElementById('overlay-card'), r = { text: card.textContent, link: !!card.querySelector('a[href*="LICENSE-d3-celestial"]') };
    const ok = document.getElementById('ov-ok'); if (ok) ok.click();
    return r;
  });
  const html = fs.readFileSync(PAGE, 'utf8'), licFile = path.join(path.dirname(PAGE), 'LICENSE-d3-celestial.txt');
  const notice = { panelSources: /XHIP/.test(credit.text), panelCopyright: /\(c\)|©|Frohn|BSD/i.test(credit.text), panelLink: credit.link,
    pageNotice: html.includes('(c) 2015 Olaf Frohn, BSD-3-Clause'), licence: fs.existsSync(licFile) && /Redistribution/.test(fs.readFileSync(licFile, 'utf8')) };
  check('the ⓘ panel names the sky\'s sources with no copyright line; the data\'s notice stays in the page and its licence ships',
    notice.panelSources && !notice.panelCopyright && !notice.panelLink && notice.pageNotice && notice.licence, JSON.stringify(notice));

  // 7. the campfire's flame is zmh-vfx's particle fire (campfire.particles.embers): 120 flame sprites + 24
  // embers drawn per built fire, a warm glow over the hearth at night, and nothing before it is built.
  // Each draw is made with a campfire site forced built / unbuilt (one is pushed if the island has none)
  // and the island is put back in a finally, so the rows below see what they saw before.
  if (shots) await page.evaluate(() => { window.__fireShot = true; });
  const fire = await sky((T) => {
    const G = window.__CS.G, k = G.R.cam, cv = document.getElementById('view'), sites = G.sim.sites;
    let site = sites.find((x) => x.type === 'campfire'), pushed = null, was = null;
    try {
      if (!site) {
        const pos = G.sim.lay.slots.campfire;
        site = pushed = { id: G.sim.nextId++, type: 'campfire', goal: 'campfire', x: pos.x, z: pos.z, yaw: 0, need: { wood: 4, stone: 9 }, have: { wood: 4, stone: 9 }, prog: 1.5, hours: 1.5, done: true, doneT: G.sim.t };
        sites.push(pushed);
      } else was = { done: site.done, prog: site.prog };
      // aim at the fire at night: target on the ground at the site, a little above it, close in
      Object.assign(k, { fly: null, tx: site.x, tz: site.z }); G.R.pan(0, 0);
      const gy = k.ty, cam = { ty: gy + 0.6, dist: 6, pitch: 0.35 };
      const hours = site.hours || 1.5, t = 23 * 3600, s = cv.width / cv.clientWidth;
      // warm, bright pixels within 60 css px of the fire's base
      const hot = (cx, cy) => { const im = T.px(), R = 60 * s; let n = 0;
        for (let y = Math.max(0, Math.floor(cy - R)); y < Math.min(im.height, Math.ceil(cy + R)); y++) for (let x = Math.max(0, Math.floor(cx - R)); x < Math.min(im.width, Math.ceil(cx + R)); x++) {
          if (Math.hypot(x - cx, y - cy) > R) continue;
          const i = (y * im.width + x) * 4, r = im.data[i], g = im.data[i + 1], b = im.data[i + 2];
          if (r >= 200 && r > g && g > b) n++;
        } return n; };
      // the firelight (zmh-vfx's zmhVfxFireLight): the ground 1.6-2.6 m in front of the hearth, on the
      // camera's side so no flame sprite is drawn over it, summed r+g+b in a 5x5 css px box per point
      const ring = []; for (const d of [1.6, 2.1, 2.6]) for (const a of [-0.5, 0, 0.5]) ring.push([site.x + Math.cos(k.yaw + a) * d, site.z + Math.sin(k.yaw + a) * d]);
      const lit = () => { const im = T.px(); let sum = 0, n = 0;
        for (const [x, z] of ring) { const q = G.R.project(x, gy, z); if (!q) continue;
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const px = Math.round((q.sx + dx) * s), py = Math.round((q.sy + dy) * s); if (px < 0 || py < 0 || px >= im.width || py >= im.height) continue;
            const i = (py * im.width + px) * 4; sum += im.data[i] + im.data[i + 1] + im.data[i + 2]; n++; } }
        return n ? sum / n : -1; };
      site.done = true; site.prog = hours;
      const on = T.draw(t, cam), p = G.R.project(site.x, gy + 0.6, site.z);   // the screen point 0.6 m over the hearth
      const groundOn = lit();
      if (!p) return { why: 'the fire is behind the camera' };
      const cx = p.sx * s, cy = p.sy * s;
      const doneHot = hot(cx, cy), url = window.__fireShot ? cv.toDataURL('image/png') : null;
      site.done = false; site.prog = hours * 0.99;
      const off = T.draw(t, cam), undoneHot = hot(cx, cy), groundOff = lit();
      return { flames: on.flames, boxes: on.emissiveBoxes, doneHot, undoneHot, offFlames: off.flames, offBoxes: off.emissiveBoxes, groundOn: +groundOn.toFixed(1), groundOff: +groundOff.toFixed(1), url };
    } finally {
      if (pushed) sites.splice(sites.indexOf(pushed), 1); else if (was) { site.done = was.done; site.prog = was.prog; }
    }
  });
  if (fire.url) { fs.writeFileSync(path.join(shots, 'colony-campfire.png'), Buffer.from(fire.url.split(',')[1], 'base64')); delete fire.url; }
  const FIRE_FLOOR = 800;   // measured: 2033 warm pixels (r >= 200, r > g > b) within 60 css px of the lit fire at 23:00 vs 0 unbuilt; the floor is under half
  check('a built campfire draws 144 particle sprites (120 flames, 24 embers) and no box flames',
    !fire.err && !fire.why && fire.flames === 144 && fire.boxes === 0, JSON.stringify(fire), true);
  check('the fire glows at night (warm pixels over the hearth, built vs unbuilt)',
    !fire.err && !fire.why && fire.doneHot - fire.undoneHot >= FIRE_FLOOR && fire.doneHot > fire.undoneHot, JSON.stringify(fire), true);
  check('the firelight lights the ground in front of a built fire at night (zmh-vfx zmhVfxFireLight)',
    !fire.err && !fire.why && fire.groundOff >= 0 && fire.groundOn >= fire.groundOff * 2 + 20, JSON.stringify(fire), true);
  check('an unbuilt campfire draws no flame', !fire.err && !fire.why && fire.offFlames === 0 && fire.offBoxes === 0, JSON.stringify(fire), true);

  // 7b. the rowboat (the CD, 2026-12-07: "a row boat that brings them ... in from ocean to base camp
  // landing area"): a new game opens with the four founders seated in it and its rower at the oars. On
  // the boat at 07:00 (the clock only lights it), drawing it (hull, oars, rower and passengers) changes
  // pixels round it; each passenger's pelvis is over their seat and the rower's hands close on the oar
  // handles (zmh-anim's row move against main.js's oar grips). Then the trip is run out: the founders
  // step ashore, the crate is on the sand, the boat goes, and the rows below see the camp as before.
  const boat = await sky((T) => {
    const G = window.__CS.G, sim = G.sim, B = G.boat;
    if (!sim.boat || !B || !G.rower) return { why: 'no boat at load: ' + !!sim.boat + ' ' + !!B + ' ' + !!G.rower };
    const k = G.R.cam, P = B.P;
    Object.assign(k, { fly: null, tx: P.x, ty: 0.5, tz: P.z, dist: 8, pitch: 0.35, yaw: P.yaw + 2.2 });
    const n = G.sim.settlers.length, rigs = [...G.rigs, G.rower], skins = [...G.sim.settlers.map((s) => window.__CS.skinOf(s.look)), window.__CS.skinOf(G.rower && window.__CS.ROWER.look)];
    const colors = [...G.colors, G.rowerColors], all = new Set([...Array(n + 1).keys()]);
    const draw = (boat, rg) => { G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 7 * 3600; G.R.frame(G.sim, rg, () => [], 1, { colors, selected: null, skins, boat, inBoat: all }); return T.px().data; };
    const a = draw(B, rigs), b = draw(null, []);
    let changed = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) changed++;
    const seat = Object.entries(B.seats).map(([i, q]) => { const p = G.rigs[i].J[0]; return Math.hypot(p.x - q.o[0], p.z - q.o[2]) + Math.abs(p.y - (q.o[1] + 0.35)); });
    const J = G.rower.J, hands = [Math.hypot(J[8].x - B.oars[0].grip[0], J[8].y - B.oars[0].grip[1], J[8].z - B.oars[0].grip[2]), Math.hypot(J[12].x - B.oars[1].grip[0], J[12].y - B.oars[1].grip[1], J[12].z - B.oars[1].grip[2])];
    return { changed, seats: Object.keys(B.seats).length, seat: Math.max(...seat), hands: Math.max(...hands), move: G.rower.act };
  });
  check('a new game opens on the rowboat: the four founders seated, pelvis over the seat (within 12 cm), the rower at the oars with both hands on the handles (within 6 cm), and the boat drawn (3,000+ pixels change)',
    boat && !boat.why && boat.seats === 4 && boat.seat < 0.12 && boat.hands < 0.06 && boat.move === 'row' && boat.changed > 3000, JSON.stringify(f2(boat)));
  const ashore = await page.evaluate(() => {
    const G = window.__CS.G, sim = G.sim, t0 = sim.t; G.speedIdx = 0;
    while (sim.boat && sim.t - t0 < 4 * 3600) window.__CS.step(sim);
    G.prev = sim.settlers.map((s) => ({ x: s.x, z: s.z })); G.prevBoat = null;
    return { gone: !sim.boat, mins: Math.round((sim.t - t0) / 60), aboard: sim.settlers.filter((s) => s.aboard).length, crates: sim.crates.length };
  });
  await frames(6);
  const boatAfter = await page.evaluate(() => ({ rower: !!window.__CS.G.rower, boat: !!window.__CS.G.boat }));
  check('…the founders step ashore, their crate is set on the sand and the boat rows away (and is no longer drawn)', ashore.gone && ashore.aboard === 0 && ashore.crates === 1 && !boatAfter.rower && !boatAfter.boat, JSON.stringify({ ...ashore, ...boatAfter }));
  await page.evaluate(() => { window.__CS.G.speedIdx = 1; });

  // 8. the settlers' bodies are zmh-anim skinned meshes posed on the GPU (bodies.js, anim-skin-gpu.js).
  // Every founder's skin is built within a few seconds of load (one per frame, capsules standing in),
  // after which a frame draws four skinned bodies and no capsules. Each body is drawn where its rig is:
  // close on each settler at noon, the pixels a skinned body changes (against a frame with no bodies)
  // must span about the height of the capsule figure on the same rig, centred where it is centred.
  const skinT0 = Date.now();
  const built = await page.waitForFunction(() => !window.__CS.G.skinsPending, null, { timeout: 60000 }).then(() => Date.now() - skinT0).catch(() => null);
  check('every founder\'s skinned body is built within a minute of load', built != null, built == null ? 'timed out' : built + ' ms', true);
  const bodies = await sky((T) => {
    const G = window.__CS.G, k = G.R.cam, cv = document.getElementById('view'), out = [];
    const skins = G.sim.settlers.map((s) => window.__CS.skinOf(s.look));
    const caps = (i) => window.__CS.rigCapsules(G.rigs[i], G.views[i]);
    const none = G.sim.settlers.map(() => null);
    const all = G.R.frame(G.sim, G.rigs, caps, 1, { colors: G.colors, selected: null, skins });
    const off = G.R.frame(G.sim, G.rigs, caps, 1, { colors: G.colors, selected: null, skins: none });
    G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 12 * 3600;
    const bbox = (a, b) => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0;
      for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) { const i = (y * a.width + x) * 4;
        if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 30) { n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
      return { n, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 }; };
    // a settler can stand behind a wall or a tree, so try views round it until the capsule figure is
    // seen whole (tall enough), and only then compare; a settler seen from no view is reported hidden
    for (let id = 0; id < G.rigs.length; id++) {
      const r = G.rigs[id], only = (i) => (i === id ? caps(i) : []), sk = skins.map((s, i) => (i === id ? s : null));
      let got = null;
      for (let v = 0; v < 12 && !got; v++) {
        Object.assign(k, { fly: null, tx: r.J[0].x, ty: r.J[0].y, tz: r.J[0].z, dist: 4, pitch: v < 8 ? 0.15 : 0.5, yaw: r.yaw + 1.2 + v * Math.PI / 4 });
        G.R.frame(G.sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: none }); const empty = T.px();
        G.R.frame(G.sim, G.rigs, only, 1, { colors: G.colors, selected: null, skins: none }); const C = bbox(T.px(), empty);
        if (C.h < 0.3 * cv.height) continue;
        G.R.frame(G.sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: sk }); const S = bbox(T.px(), empty);
        got = { id, view: v, skin: S, cap: C };
      }
      out.push(got || { id, hidden: true });
    }
    return { skinned: all.skinned, capsules: all.capsules, offSkinned: off.skinned, offCapsules: off.capsules, out };
  });
  check('with skins built a frame draws four skinned bodies and no capsules (capsules when skins are off; tools are meshes now)',
    !bodies.err && bodies.skinned === 4 && bodies.capsules === 0 && bodies.offSkinned === 0 && bodies.offCapsules > 0, JSON.stringify(bodies && { s: bodies.skinned, c: bodies.capsules, os: bodies.offSkinned, oc: bodies.offCapsules, err: bodies.err }), true);
  const seen = bodies.err ? [] : bodies.out.filter((o) => !o.hidden);
  const placed = seen.length >= 3 && seen.every((o) => o.skin.n > 2000 && o.cap.h > 0 && Math.abs(o.skin.h / o.cap.h - 1) < 0.2 && Math.hypot(o.skin.cx - o.cap.cx, o.skin.cy - o.cap.cy) < 0.15 * o.cap.h);
  check('each skinned body stands where its rig is (height within 20% of the capsule figure, centred within 15%; at least 3 of 4 in clear view)',
    placed, JSON.stringify(bodies.out && bodies.out.map((o) => (o.hidden ? 'hidden' : [o.skin.n, o.skin.h, o.cap.h, Math.round(o.skin.cx - o.cap.cx), Math.round(o.skin.cy - o.cap.cy)]))), true);

  // 9. hand tools (zmh-3d's meshes, posed by zmh-anim's tool use in rig.js): a settler set to chop at
  // the tree nearest camp holds an axe. The frame draws one tool mesh per tool the rigs say is in use,
  // and drawing the tool changes the pixels round its head (against the same frame with it hidden).
  const tool = await page.evaluate(() => {
    const G = window.__CS.G, sim = G.sim, isl = sim.isl, s = sim.settlers[0], was = { speed: G.speedIdx, following: G.following };
    G.speedIdx = 0; G.following = false;
    const tr = isl.trees.filter((t) => !sim.world.felled[t.id]).sort((a, b) => Math.hypot(a.x - isl.camp.x, a.z - isl.camp.z) - Math.hypot(b.x - isl.camp.x, b.z - isl.camp.z))[0];
    window.__toolWas = { s: { x: s.x, z: s.z, act: s.act, task: s.task, speed: s.speed, yaw: s.yaw, carry: s.carry }, was };
    Object.assign(s, { x: tr.x - 1.3, z: tr.z + 0.4, speed: 0, act: 'chop', carry: null, task: { kind: 'chop', i: 0, steps: [{ do: 'work', act: 'chop', face: tr, tool: 'axe' }] } });
    s.yaw = Math.atan2(tr.z - s.z, tr.x - s.x); G.prev[0] = { x: s.x, z: s.z };
    return true;
  });
  await frames(45);
  // drawn with the axe up (the swing's clock runs on frames, so where it is after 45 of them depends on
  // how long a frame takes: catch it raised, where the head is in clear air, not in the trunk)
  let held = { retry: true };
  for (let n = 0; held.retry && n < 400; n++) { if (n) await frames(1); held = await sky((T) => {
    const G = window.__CS.G, k = G.R.cam, cv = document.getElementById('view'), r = G.rigs[0], w = r.work;
    if (!w || w.tool !== 'axe') return { why: 'no axe in hand: ' + (w && w.tool) };
    const ph = ((r.t / 1.35 + r.seed * 0.07) % 1 + 1) % 1;
    if (ph < 0.3 || ph > 0.58) return { retry: true };
    const skins = G.sim.settlers.map((s) => window.__CS.skinOf(s.look)), caps = (i) => window.__CS.rigCapsules(G.rigs[i], G.views[i]);
    G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 12 * 3600;
    const F = w.frame, head = [0, 1, 2].map((q) => F.o[q] + F.y[q] * 0.8 * r.s);
    Object.assign(k, { fly: null, tx: head[0], ty: head[1], tz: head[2], dist: 2.2, pitch: 0.3, yaw: r.yaw + Math.PI / 2 });
    const want = G.rigs.reduce((n, q) => n + (q.work ? (q.work.tool ? 1 : 0) + q.work.items.filter((i) => i.kind === 'tool').length : 0), 0);
    // the plants are left out of these two frames: on some islands the camera, 2.2 m off, stands
    // inside the next tree's crown, and this row is about the axe, not the wood round it
    const FL = G.R.flora, drawPlants = FL.gl.draw;
    FL.gl.draw = () => ({ instances: [0, 0, 0, 0], grassBlades: 0, grassCells: 0, triangles: 0 });
    let on, off, A, B;
    try {
      on = G.R.frame(G.sim, G.rigs, caps, 1, { colors: G.colors, selected: null, skins }); A = T.px();
      const keep = r.work; r.work = { ...keep, tool: null };
      off = G.R.frame(G.sim, G.rigs, caps, 1, { colors: G.colors, selected: null, skins }); B = T.px();
      r.work = keep;
    } finally { FL.gl.draw = drawPlants; }
    const sp = G.R.project(head[0], head[1], head[2]), sc = cv.width / cv.clientWidth;
    let near = 0, all = 0;
    for (let y = 0; y < A.height; y++) for (let x = 0; x < A.width; x++) { const i = (y * A.width + x) * 4;
      if (Math.abs(A.data[i] - B.data[i]) + Math.abs(A.data[i + 1] - B.data[i + 1]) + Math.abs(A.data[i + 2] - B.data[i + 2]) > 30) { all++; if (sp && Math.hypot(x - sp.sx * sc, y - sp.sy * sc) < 120 * sc) near++; } }
    return { tools: on.tools, want, offTools: off.tools, capsules: on.capsules, all, near, ph: +ph.toFixed(2) };
  }); }
  if (held.retry) held.why = 'the swing never came round to the raised axe';
  await page.evaluate(() => { const G = window.__CS.G, s = G.sim.settlers[0], w = window.__toolWas; Object.assign(s, w.s); G.prev[0] = { x: s.x, z: s.z }; G.speedIdx = w.was.speed; G.following = w.was.following; });
  check('a settler at work holds zmh-3d\'s tool: one tool mesh drawn per tool in use, none drawn as capsules',
    !held.err && !held.why && held.tools === held.want && held.want >= 1 && held.offTools === held.want - 1 && held.capsules === 0, JSON.stringify(held), true);
  check('the axe shows: drawing it changes 300+ pixels, 40%+ of them within 120 px of its head',
    !held.err && !held.why && held.all >= 300 && held.near > 0.4 * held.all, JSON.stringify(held), true);

  // 10. plants (zmh-flora, src/flora-*.js vendored, grown by src/flora-host.js). All nine grow in a
  // Web Worker made from the bundle (the page is file:// here, as on a phone's saved copy) with none
  // failing; then every standing tree and every bush is a plant and the only boxes left in the static
  // pass are rocks and stumps; the default view uses more than one level of detail and a far one only
  // impostors; a bush is drawn in its state of picking; grass blades only close in, never on a site.
  const floraT0 = Date.now();
  const grown = await page.waitForFunction(() => { const f = window.__CS.G.R.flora; return f.pending() === 0 || f.failed.length > 0; }, null, { timeout: 180000, polling: 500 }).then(() => Date.now() - floraT0).catch(() => null);
  const fl0 = await page.evaluate(() => { const f = window.__CS.G.R.flora; return { mode: f.mode, ready: f.ready, failed: f.failed, kinds: Object.fromEntries(Object.entries(f.plants).map(([k, v]) => [k, v.filter(Boolean).length])) }; });
  check('every plant grows in a worker within three minutes, none failing (oak, pine, palm x2; the currant, raspberry, blueberry and banana full, half and bare)',
    grown != null && fl0.mode === 'worker' && fl0.failed.length === 0 && fl0.ready === 18 && fl0.kinds.oak === 2 && fl0.kinds.pine === 2 && fl0.kinds.palm === 2 && ['currant', 'raspberry', 'blueberry', 'banana'].every((k) => fl0.kinds[k] === 3),
    JSON.stringify({ ms: grown, ...fl0 }), true);
  const plants = await page.evaluate(() => {
    const G = window.__CS.G, R = G.R, F = R.flora, sim = G.sim, isl = sim.isl, k = R.cam, was = { ...k, fly: null };
    G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 12 * 3600;
    const draw = (v) => { Object.assign(k, { fly: null }, v); return R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }); };
    const def = draw({ tx: isl.camp.x, tz: isl.camp.z, dist: 70, pitch: 0.6 });
    const ids = (key) => F.plants[key].filter(Boolean).map((p) => p.id), count = (key) => ids(key).reduce((n, id) => n + (F.inst[id] || []).length, 0) + cutCount(key);
    // a standing tree with limbs cut off is drawn as its plant grown without them (an extra plant, tag kind:v:cK)
    const cutCount = (key) => [...F.extra.values()].filter((e) => e.id != null && e.tag.startsWith(key + ':') && /:c\d+$/.test(e.tag)).reduce((n, e) => n + (F.inst[e.id] || []).length, 0);
    const standing = isl.trees.filter((t) => !sim.world.felled[t.id]).length;
    const rocksLeft = isl.rocks.filter((r) => (sim.world.rocks[r.id] ?? r.n) > 0).length, stumps = isl.trees.length - standing;
    const far = draw({ dist: 400, pitch: 0.7 });
    // a bush picked bare, then to 2 portions: drawn as the bare plant, then the half one
    const b = isl.bushes[7], had = sim.world.bushes[b.id], at = (key, v) => (F.inst[F.plants[key][v].id] || []).some((o) => Math.abs(o.x - b.x) < 1e-6 && Math.abs(o.z - b.z) < 1e-6);
    sim.world.bushes[b.id] = 0; draw({ tx: b.x, tz: b.z, dist: 70 }); const bare = [at('currant', 0), at('currant', 1), at('currant', 2)];
    sim.world.bushes[b.id] = 2; draw({}); const half = [at('currant', 0), at('currant', 1), at('currant', 2)];
    if (had === undefined) delete sim.world.bushes[b.id]; else sim.world.bushes[b.id] = had; draw({});
    // the fruit patches (patches.js): every plant drawn as its kind, full; one picked bare as the bare one
    const P = window.__CS.patchesOf(isl, sim.nav), drawnAs = (q) => ['raspberry', 'blueberry', 'banana'].flatMap((key) => [0, 1, 2].filter((v) => (F.inst[F.plants[key][v].id] || []).some((o) => Math.abs(o.x - q.x) < 1e-6 && Math.abs(o.z - q.z) < 1e-6)).map((v) => key + v));
    const pw = { ...sim.world.patch }, q0 = P[2].plants[0];
    draw({ tx: P[2].x, tz: P[2].z, dist: 40 }); const patchFull = P.flatMap((p) => p.plants.map((q) => drawnAs(q).join() === q.kind + '0'));
    // and drawable: every instance's numbers finite (a NaN scale draws nothing, and was how they first shipped unseen)
    const patchBad = ['raspberry', 'blueberry', 'banana'].flatMap((key) => F.plants[key].flatMap((p) => (F.inst[p.id] || []).filter((o) => ![o.x, o.y, o.z, o.yaw, o.scale, o.tint].every(Number.isFinite)))).length;
    sim.world.patch[q0.id] = 0; draw({}); const patchBare = drawnAs(q0).join();
    sim.world.patch = pw; draw({});
    // grass round a grassy target, close and far
    // (at the first site, where the rule about sites can bite; else on grass 20-60 m from camp)
    let gx = isl.camp.x, gz = isl.camp.z;
    // ...away from trodden ground (a worn cell grows no blades, and where the settlers have happened
    // to walk by now is not what this row is about: it moved when they began walking round trunks)
    const untrodden = (i) => { const cx = i % isl.W, cz = Math.floor(i / isl.W); for (let dz = -8; dz <= 8; dz++) for (let dx = -8; dx <= 8; dx++) if ((sim.world.wear[(cz + dz) * isl.W + cx + dx] || 0) > 0.3) return false; return true; };
    if (sim.sites.length) { gx = sim.sites[0].x; gz = sim.sites[0].z; } else for (let i = 0; i < isl.cover.length; i++) { const x = (i % isl.W + 0.5) * 2, z = (Math.floor(i / isl.W) + 0.5) * 2; if (isl.cover[i] === 3 && Math.hypot(x - isl.camp.x, z - isl.camp.z) < 60 && Math.hypot(x - isl.camp.x, z - isl.camp.z) > 20 && untrodden(i)) { gx = x; gz = z; break; } }
    const close = draw({ tx: gx, tz: gz, dist: 12, pitch: 0.4 }), cells = F.cells.slice();
    const onSite = cells.filter((c) => sim.sites.some((st) => Math.hypot(st.x - (c.x + 1), st.z - (c.z + 1)) < 3.2)).length;
    const notGrass = cells.filter((c) => isl.cover[Math.floor((c.z + 1) / 2) * isl.W + Math.floor((c.x + 1) / 2)] !== 3).length;
    const farGrass = draw({ dist: 70 }).flora.grassBlades;
    Object.assign(k, was);
    // a lean-to site (structures.js: its logs, then its thatch) drawn at half and at full progress
    const h = { type: 'leanto', x: isl.camp.x + 30, z: isl.camp.z + 30, prog: 5, hours: 10, done: false, have: {}, need: {} };
    const partsBefore = draw({ tx: isl.camp.x, tz: isl.camp.z, dist: 70, pitch: 0.6 }).mat.parts;
    sim.sites.push(h); const hutHalf = draw({}).mat.parts - partsBefore; h.done = true; const hutFull = draw({}).mat.parts - partsBefore; sim.sites.pop(); draw({});
    // a path (paths.js): a ribbon on every tilled stretch and none before, two edge logs on a finished
    // stretch and a waiting slab and two logs beside one not yet gravelled, a grubbed bush gone, and no
    // grass growing up through it
    const C = window.__CS, known0 = { ...sim.known }; sim.known.raspberry = 1;
    const PP = C.pathPlan(sim, 'raspberry'), n = PP.segs.length, st0 = PP.segs.map((g) => g.st);
    const ps = { id: sim.nextId++, type: 'path', goal: 'path-raspberry', x: PP.segs[0].a[0], z: PP.segs[0].a[1], yaw: 0, path: PP, need: C.pathCost(PP), have: {}, used: {}, prog: 0, hours: C.pathHours(PP), done: false };
    const mid = PP.segs[Math.floor(n / 2)], mx = (mid.a[0] + mid.b[0]) / 2, mz = (mid.a[1] + mid.b[1]) / 2;
    PP.segs.forEach((g) => { g.st = Math.min(g.st, C.PATH_ST.till); });
    sim.sites.push(ps);
    const p0 = draw({ tx: mx, tz: mz, dist: 30, pitch: 0.6 }).mat;
    const nDone = Math.floor(n / 3); PP.segs.forEach((g, i) => { g.st = i < nDone ? C.PATH_DONE : C.PATH_ST.rake; });
    ps.have = { sM: n, S8: 2 * n }; ps.used = { sM: nDone, S8: 2 * nDone };
    const p1 = draw({}).mat, ribbon = p1.pathTris, cellsOn = F.cells.filter((c) => PP.segs.some((g) => { const f = [g.b[0] - g.a[0], g.b[1] - g.a[1]], L = Math.hypot(...f), t = Math.max(0, Math.min(L, ((c.x + 1 - g.a[0]) * f[0] + (c.z + 1 - g.a[1]) * f[1]) / L)); return Math.hypot(g.a[0] + f[0] / L * t - c.x - 1, g.a[1] + f[1] / L * t - c.z - 1) < 0.7; })).length;
    const bb = isl.bushes.find((q) => Math.hypot(q.x - mx, q.z - mz) < 60) || isl.bushes[0], seenB = () => [0, 1, 2].some((v) => (F.inst[F.plants.currant[v].id] || []).some((o) => Math.abs(o.x - bb.x) < 1e-6 && Math.abs(o.z - bb.z) < 1e-6));
    draw({ tx: bb.x, tz: bb.z }); const bushBefore = seenB(); sim.world.bushes['g' + bb.id] = 1; draw({}); const bushAfter = seenB(); delete sim.world.bushes['g' + bb.id];
    const pathRow = { tris0: p0.pathTris, ribbon, parts: p1.parts - p0.parts, want: 2 * nDone + 3 * (n - nDone), cellsOn, bushBefore, bushAfter, n, nDone };
    sim.sites.pop(); PP.segs.forEach((g, i) => { g.st = st0[i]; }); sim.known = known0; draw({});
    // the ground is textured: looking straight down at sand, the picture is not one flat colour
    let sx = 0, sz = 0, sy = 0; for (let i = 0; i < isl.cover.length; i++) if (isl.cover[i] === 1 && isl.h[i] > 1) { sx = (i % isl.W + 0.5) * 2; sz = (Math.floor(i / isl.W) + 0.5) * 2; sy = isl.h[i]; break; }
    draw({ tx: sx, tz: sz, ty: sy, dist: 5, pitch: 1.35 });
    const cv = document.getElementById('view'), c2 = document.createElement('canvas'); c2.width = 48; c2.height = 48;
    c2.getContext('2d').drawImage(cv, cv.width * 0.35, cv.height * 0.35, cv.width * 0.3, cv.height * 0.3, 0, 0, 48, 48);
    const px = c2.getContext('2d').getImageData(0, 0, 48, 48).data; let m = 0, m2 = 0; for (let i = 0; i < px.length; i += 4) { const l = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11; m += l; m2 += l * l; }
    m /= px.length / 4; const sandStd = Math.sqrt(Math.max(0, m2 / (px.length / 4) - m * m));
    return { trees: count('oak') + count('pine') + count('palm'), cut: cutCount('oak') + cutCount('pine') + cutCount('palm'), standing, bushes: count('currant'), bushTotal: isl.bushes.length, boxes: def.staticBoxes, rocksLeft, stumps, ledges: isl.ledges.length, mat: def.mat, hutHalf, hutFull, sandStd: +sandStd.toFixed(2), sandAt: [sx, sz],
      defLod: def.flora.instances, farLod: far.flora.instances, bare, half, patchFull: [patchFull.filter(Boolean).length, patchFull.length], patchBare, patchBad, patchKinds: P.map((p) => p.kind + ':' + p.plants.length), blades: close.flora.grassBlades, cells: cells.length, onSite, notGrass, farGrass, sites: sim.sites.length, pathRow };
  });
  { const r = plants.pathRow;
    check('a path: no ribbon before it is tilled, a ribbon over every tilled stretch, two edge logs on each finished stretch and a slab and two logs waiting by each one not yet gravelled, a grubbed bush gone, no grass through it',
      r.tris0 === 0 && r.ribbon > 0 && r.parts === r.want && r.cellsOn === 0 && r.bushBefore && !r.bushAfter, JSON.stringify(r), true); }
  check('once grown, every standing tree and every bush is a plant, and no static boxes are left: the rocks, stumps and rock ledges are zmh-materials meshes',
    plants.trees === plants.standing && plants.bushes === plants.bushTotal && plants.boxes === 0 && plants.mat && plants.mat.rocks === plants.rocksLeft && plants.mat.stumps === plants.stumps && plants.ledges > 0 && plants.mat.ledges === plants.ledges && plants.mat.ledgesUp === plants.ledges && plants.mat.failed.length === 0,
    JSON.stringify({ trees: plants.trees, cut: plants.cut, standing: plants.standing, bushes: plants.bushes, boxes: plants.boxes, rocksLeft: plants.rocksLeft, stumps: plants.stumps, ledges: plants.ledges, mat: plants.mat }), true);
  check('a building goes up part by part: a lean-to half built draws some of its parts, built all of them',
    plants.hutHalf >= 8 && plants.hutFull > plants.hutHalf * 1.3, JSON.stringify({ half: plants.hutHalf, full: plants.hutFull }), true);
  // the steps up the scarp (steps.js) at half and at full progress: a hewn basalt mesh a tread laid so
  // far, from the foot up (its own evaluate: a frame's stats object is the renderer's, reused by every
  // frame, so drawing the scarp inside the one above changed what its earlier rows read)
  const stp = await page.evaluate(() => {
    const G = window.__CS.G, R = G.R, sim = G.sim, k = R.cam, was = { ...k, fly: null };
    const draw = (cam) => { Object.assign(k, cam, { fly: null }); let o; for (let i = 0; i < 2; i++) o = R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }); return o.mat.steps; };
    const Fl = window.__CS.scarpStairs(sim.isl, sim.nav), st = { id: 999, type: 'steps', goal: 'steps', x: Fl.x, z: Fl.z, yaw: Fl.yaw, stair: Fl, need: {}, have: {}, prog: 5, hours: 10, done: false };
    sim.sites.push(st); const half = draw({ tx: Fl.x, tz: Fl.z, dist: 40 }); st.done = true; const full = draw({}); sim.sites.pop(); const gone = draw({});
    Object.assign(k, was); draw({});
    return { treads: Fl.rises.length, half, full, gone };
  });
  check('the steps up the scarp are laid from the foot up, a hewn basalt mesh a tread (half the treads at half the work, all of them done, none once gone)',
    stp.treads > 50 && stp.half === Math.floor(stp.treads / 2) && stp.full === stp.treads && stp.gone === 0, JSON.stringify(stp), true);
  // rope (2026-12-07): a lean-to's three post-top lashings (zmh-materials' lashMesh) are drawn once the
  // building is past them and not before, each changing pixels round its joint; rope in the stock is
  // coils on the ground beside it, one a length (up to 12)
  const rope = await sky((T) => {
    const G = window.__CS.G, R = G.R, sim = G.sim, isl = sim.isl, k = R.cam, was = { ...k, fly: null }, P = window.__CS.STRUCTURES.leanto, L = sim.lay;
    const lash = P.map((p, i) => (p.lash ? i : -1)).filter((i) => i >= 0);
    const h = { id: 998, type: 'leanto', goal: 'none', x: isl.camp.x + 30, z: isl.camp.z + 30, prog: 0, hours: 10, done: false, have: {}, need: {} };
    const q = P[lash[1]], J = { x: h.x + L.right.x * q.x + L.fwd.x * q.z, z: h.z + L.right.z * q.x + L.fwd.z * q.z }, gy = window.__CS.heightAt(isl, h.x, h.z);
    const draw = (prog) => { h.prog = prog; Object.assign(k, { fly: null, tx: J.x, ty: gy + q.y, tz: J.z, dist: 2.2, pitch: 0.3, yaw: Math.atan2(L.fwd.z, L.fwd.x) + Math.PI + 0.5 }); G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 11 * 3600; let o; for (let i = 0; i < 2; i++) o = R.frame(sim, [], () => [], 1, { colors: G.colors, selected: null, skins: [] }); return { n: o.mat.lashings, px: T.px().data }; };
    sim.sites.push(h);
    const a = draw((lash[0] - 0.5) / P.length * 10), b = draw((lash[lash.length - 1] + 1.5) / P.length * 10);
    sim.sites.pop();
    let changed = 0; for (let i = 0; i < a.px.length; i += 4) if (Math.abs(a.px[i] - b.px[i]) + Math.abs(a.px[i + 1] - b.px[i + 1]) + Math.abs(a.px[i + 2] - b.px[i + 2]) > 30) changed++;
    const had = sim.stock.rope; sim.stock.rope = 4; Object.assign(k, was);
    let o; for (let i = 0; i < 2; i++) o = R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }); const coils = o.mat.coils;
    if (had) sim.stock.rope = had; else delete sim.stock.rope;
    for (let i = 0; i < 2; i++) R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] });
    return { before: a.n, after: b.n, want: lash.length, changed, coils };
  });
  check('a lean-to’s post tops are lashed with rope: none drawn before the build reaches them, all three after, changing 1,500+ pixels round a joint; rope in storage is coils, one a length',
    rope.before === 0 && rope.after === rope.want && rope.want === 3 && rope.changed > 1500 && rope.coils === 4, JSON.stringify(rope));
  // the pier (2026-12-07): its parts drawn as the work reaches them (none at the start, half at half,
  // all done, posts and planks and lashings and the ladder), changing the picture of the beach; planks
  // in storage are drawn as a pile
  const pier = await sky((T) => {
    const G = window.__CS.G, R = G.R, sim = G.sim, k = R.cam, was = { ...k, fly: null }, P = window.__CS.pierPlan(sim.isl, sim.lay);
    if (!P) return { none: true };
    const x = { id: 997, type: 'pier', goal: 'none', x: P.x, z: P.z, yaw: sim.lay.yaw, pier: P, prog: 0, hours: 10, done: false, have: {}, need: {} };
    const n = window.__CS.partsOf(x).length, mid = { x: P.x + P.ux * P.n * 1.2, z: P.z + P.uz * P.n * 1.2 };
    const draw = (prog, done) => { x.prog = prog; x.done = done; Object.assign(k, { fly: null, tx: mid.x, ty: 0.3, tz: mid.z, dist: P.n * 2.4 + 6, pitch: 0.45, yaw: Math.atan2(P.rz, P.rx) + 0.6 }); G.sim.t = Math.floor(G.sim.t / 86400) * 86400 + 11 * 3600; let o; for (let i = 0; i < 2; i++) o = R.frame(sim, [], () => [], 1, { colors: G.colors, selected: null, skins: [] }); return { parts: o.mat.parts, lash: o.mat.lashings, loose: o.mat.loose, px: T.px().data }; };
    sim.sites.push(x);
    const a = draw(0, false), b = draw(5, false), c = draw(10, true);
    sim.sites.pop();
    let changed = 0; for (let i = 0; i < a.px.length; i += 4) if (Math.abs(a.px[i] - c.px[i]) + Math.abs(a.px[i + 1] - c.px[i + 1]) + Math.abs(a.px[i + 2] - c.px[i + 2]) > 30) changed++;
    const had = sim.stock.plank; sim.stock.plank = 10; Object.assign(k, was);
    let o; for (let i = 0; i < 2; i++) o = R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }); const withPlanks = o.mat.loose;
    if (had) sim.stock.plank = had; else delete sim.stock.plank;
    for (let i = 0; i < 2; i++) o = R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] });
    return { n, at0: a.parts - c.parts + n, half: b.parts - a.parts, full: c.parts - a.parts, lash: c.lash - a.lash, changed, planks: withPlanks - o.mat.loose };
  });
  check('the pier is drawn as it is built: none of its parts at the start, half at half the work, all once done (its lashings among them), changing 3,000+ pixels of the beach; planks in storage are drawn, one a plank',
    !pier.none && pier.half === Math.floor(pier.n / 2) && pier.full === pier.n && pier.lash > 0 && pier.changed > 3000 && pier.planks === 10, JSON.stringify(pier));
  check('the ground is textured (sand seen from above is not one flat colour)', plants.sandStd > 3, JSON.stringify({ std: plants.sandStd, at: plants.sandAt }), true);
  // trodden ground: the terrain under a cell the sim has worn turns from turf to soil, and back when the
  // wear is gone; no wear is painted where the sim has none (the camp's old fixed ring of soil is gone)
  const trod = await page.evaluate(async () => {
    const G = window.__CS.G, R = G.R, sim = G.sim, isl = sim.isl, W = isl.W, k = R.cam, was = { ...k, fly: null };
    const wait = () => new Promise((r) => setTimeout(r, 600));
    const draw = () => R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] });
    // a grass cell 10-40 m from the camp that nobody has worn yet, with its eight neighbours unworn too
    let cell = -1;
    for (let i = 0; i < isl.cover.length && cell < 0; i++) {
      const cx = i % W, cz = Math.floor(i / W), d = Math.hypot((cx + 0.5) * 2 - isl.camp.x, (cz + 0.5) * 2 - isl.camp.z);
      if (isl.cover[i] !== 3 || d < 10 || d > 40) continue;
      let clean = true; for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (sim.world.wear[(cz + dz) * W + cx + dx] || isl.cover[(cz + dz) * W + cx + dx] !== 3) clean = false;
      if (clean) cell = i;
    }
    if (cell < 0) return { err: 'no clean grass cell near camp' };
    const cx = cell % W, cz = Math.floor(cell / W);
    // the cell's first corner is shared by it and the three cells up and left of it: wear all four
    const four = [cell, cell - 1, cell - W, cell - W - 1];
    await wait(); draw();
    const before = R.splatAt(cx, cz);
    for (const c of four) sim.world.wear[c] = 1;
    await wait(); draw(); const worn = R.splatAt(cx, cz);
    for (const c of four) delete sim.world.wear[c];
    await wait(); draw(); const healed = R.splatAt(cx, cz);
    // the camp's own cell with no wear on or around it draws its base splat
    const ccx = Math.floor(isl.camp.x / 2), ccz = Math.floor(isl.camp.z / 2), saved = { ...sim.world.wear };
    for (const key in sim.world.wear) delete sim.world.wear[key];
    await wait(); draw(); const camp = R.splatAt(ccx, ccz);
    const campGrass = [0, 1, W, W + 1].every((o) => isl.cover[(ccz - 1) * W + ccx - 1 + o] === 3);   // the four cells round that corner
    Object.assign(sim.world.wear, saved); await wait(); draw();
    Object.assign(k, was);
    return { before, worn, healed, camp, campGrass };
  });
  check('trodden ground: a cell the sim wears turns from turf to soil and grows back when the wear goes; none is painted without it',
    !trod.err && trod.before.now.join() === trod.before.base.join() && trod.before.base[1] > 100
      && trod.worn.now[1] < trod.before.base[1] * 0.3 && trod.worn.now[2] > trod.before.base[2] + 100
      && trod.healed.now.join() === trod.before.base.join() && trod.camp.now.join() === trod.camp.base.join() && trod.campGrass && trod.camp.base[2] === 0,
    JSON.stringify(trod), true);
  check('levels of detail: the default view draws plants at 2+ levels, a far one impostors only',
    plants.defLod.filter((n) => n > 0).length >= 2 && plants.farLod[3] > 0 && plants.farLod[0] + plants.farLod[1] + plants.farLod[2] === 0, JSON.stringify({ def: plants.defLod, far: plants.farLod }), true);
  check('a bush picked bare is drawn as the bare currant, one with 2 portions left as the half-picked one',
    plants.bare.join() === 'false,false,true' && plants.half.join() === 'false,true,false', JSON.stringify({ bare: plants.bare, half: plants.half }), true);
  check('the fruit patches: every raspberry, blueberry and banana plant drawn as zmh-flora’s own plant of its kind, full; one picked bare as the bare one',
    plants.patchFull[0] === plants.patchFull[1] && plants.patchFull[1] === 19 && plants.patchBare === 'banana2' && plants.patchBad === 0, JSON.stringify({ full: plants.patchFull, bare: plants.patchBare, bad: plants.patchBad, kinds: plants.patchKinds }), true);
  check('grass blades close in (on grass cover only, none within 3.2 m of a site), none at the default 70 m camera',
    plants.blades > 10000 && plants.cells > 50 && plants.onSite === 0 && plants.notGrass === 0 && plants.farGrass === 0,
    JSON.stringify({ blades: plants.blades, cells: plants.cells, onSite: plants.onSite, notGrass: plants.notGrass, farGrass: plants.farGrass, sites: plants.sites }), true);

  // 10c. carrying and limbing (CD, 2026-12-06). A carried load keeps its meshes while it moves (the
  // morph was a variant hashed from the world position). A limb cut off a standing tree falls as the
  // leafy limb (its own plant, grown in the worker) and raises dust when it lands; the tree is then
  // drawn as its plant regrown without that limb. Real time is the page's clock, so the row stands in
  // for performance.now and puts it back.
  const limb = await page.evaluate(async () => {
    const G = window.__CS.G, R = G.R, sim = G.sim, FL = R.flora, realNow = performance.now, was = { speed: G.speedIdx, following: G.following, limbs: JSON.stringify(sim.world.limbs), reserved: JSON.stringify(sim.world.reserved), carry: sim.settlers[0].carry, cam: Object.assign({}, R.cam) };
    G.speedIdx = 0; G.following = false;
    let fake = 1e6; performance.now = () => fake;
    const draw = () => R.frame(sim, G.rigs, () => [], fake / 1000, { colors: G.colors, selected: null, skins: [] });
    try {
      // the carry: two loads, the rig slid 0.5 m a frame for 6 frames
      const carry = [];
      for (const load of [{ M8: 2, sM: 1 }, { S2: 3, sS: 2 }]) {
        sim.settlers[0].carry = { load }; const r = G.rigs[0], sets = new Set();
        for (let i = 0; i < 6; i++) { for (const j of r.J) j.x += 0.5; draw(); sets.add(R.dynIds().join()); }
        for (const j of r.J) j.x -= 3;
        carry.push(sets.size);
      }
      sim.settlers[0].carry = was.carry;
      // the limb: an oak with limbs in reach and none cut, someone at it so both next plants grow
      const isl = sim.isl, camp = isl.camp;
      const tr = isl.trees.filter((t) => t.kind === 'oak' && !sim.world.felled[t.id] && !sim.world.limbs[t.id]).sort((a, b) => Math.hypot(a.x - camp.x, a.z - camp.z) - Math.hypot(b.x - camp.x, b.z - camp.z)).slice(0, 40)
        .find((t) => window.__CS.treeLimbs(isl, t).length > 0);
      if (!tr) return { carry, why: 'no oak with limbs in reach' };
      const v = tr.id % 2, cTag = 'oak:' + v + ':c1', lTag = 'oak:' + v + ':l0';
      Object.assign(R.cam, { fly: null, tx: tr.x, ty: 2, tz: tr.z, dist: 12, pitch: 0.3 });
      sim.world.reserved['t' + tr.id] = 99; draw();
      const t0 = realNow.call(performance);
      while (!(FL.extra.get(cTag)?.id != null && FL.extra.get(lTag)?.id != null) && realNow.call(performance) - t0 < 90000) { await new Promise((r) => setTimeout(r, 250)); fake += 1; draw(); }
      const grown = { c: FL.extra.get(cTag)?.id ?? null, l: FL.extra.get(lTag)?.id ?? null, ms: Math.round(realNow.call(performance) - t0) };
      delete sim.world.reserved['t' + tr.id];
      sim.world.limbs[tr.id] = { n: 1, down: [{ j: 0, t: sim.t, bucked: [], taken: [] }] };
      const seen = [];
      for (const dt of [0, 150, 300, 450, 700, 1000, 1500, 2500, 4500]) { fake += dt ? dt - (seen.length ? seen[seen.length - 1].dt : 0) : 1; const o = draw(); seen.push({ dt, falling: o.falling.length, leafy: o.falling.some((f) => f.leafy), dust: o.dust }); }
      const cut = FL.extra.get(cTag), drawn = cut && cut.id != null && (FL.inst[cut.id] || []).some((q) => Math.abs(q.x - tr.x) < 1e-6 && Math.abs(q.z - tr.z) < 1e-6);
      const base = FL.plants.oak[v], stillWhole = (FL.inst[base.id] || []).some((q) => Math.abs(q.x - tr.x) < 1e-6 && Math.abs(q.z - tr.z) < 1e-6);
      return { carry, tree: tr.id, grown, seen, drawn, stillWhole };
    } catch (e) { return { err: String(e && e.message || e) }; }
    finally {
      sim.world.limbs = JSON.parse(was.limbs); sim.world.reserved = JSON.parse(was.reserved); sim.settlers[0].carry = was.carry;
      Object.assign(R.cam, was.cam); G.speedIdx = was.speed; G.following = was.following; fake += 1e5; draw(); performance.now = realNow;
    }
  });
  check('a carried load keeps its meshes as it moves (a shoulder load with a stone, an armful with stones; 6 frames, 0.5 m apart)',
    !limb.err && limb.carry && limb.carry.every((n) => n === 1), JSON.stringify(limb.carry), true);
  const falls = (limb.seen || []).filter((x) => x.falling), lands = (limb.seen || []).filter((x) => !x.falling && x.dt > 0);
  check('a limb cut off a standing tree falls as the leafy limb, then raises dust where it lands, gone within 2.5 s',
    !limb.err && !limb.why && limb.grown.c != null && limb.grown.l != null && falls.length >= 1 && falls.every((x) => x.leafy && !x.dust) && lands.some((x) => x.dust > 10) && limb.seen[limb.seen.length - 1].dust === 0,
    JSON.stringify(limb), true);
  check('…and the tree is drawn as its plant regrown without that limb, not the whole one',
    !limb.err && limb.drawn === true && limb.stillWhole === false, JSON.stringify({ drawn: limb.drawn, stillWhole: limb.stillWhole }), true);

  // 10b. the wind wanders (CD, 2026-12-05): over a day of real seconds its speed is mostly light with
  // spells of a fresh breeze, and where it blows from swings round; and the frame hands it to the plants.
  // A day, not an hour: one hour's median is a handful of spells and ran to 0.31 on some islands (the
  // first full run hit one); over a day, 2000 seeds give a median of at most 0.17 and a swing of 89+ deg.
  const wind = await page.evaluate(() => {
    const R = window.__CS.G.R, xs = [];
    for (let t = 0; t <= 86400; t += 30) xs.push(R.windAt(t));
    const s = xs.map((w) => w.strength).sort((a, b) => a - b), ang = xs.map((w) => Math.atan2(w.dir[1], w.dir[0]));
    const a0 = ang[0], rel = ang.map((a) => Math.atan2(Math.sin(a - a0), Math.cos(a - a0)) * 180 / Math.PI);
    const G = window.__CS.G, out = R.frame(G.sim, G.rigs, () => [], 1234.5, { colors: G.colors, selected: null, skins: [] });
    const w = R.windAt(1234.5);
    return { median: +s[s.length >> 1].toFixed(3), max: +s[s.length - 1].toFixed(3), min: +s[0].toFixed(3), swing: Math.round(Math.max(...rel) - Math.min(...rel)),
      unit: xs.every((x) => Math.abs(Math.hypot(...x.dir) - 1) < 1e-9), handed: !!out.wind && out.wind.strength === w.strength && out.wind.dir[0] === w.dir[0] };
  });
  check('the wind wanders: mostly light (median under 0.25), spells over 0.45, its direction swinging 30+ degrees over a day, and the frame hands it to the plants',
    wind.median < 0.25 && wind.max > 0.45 && wind.min >= 0 && wind.swing >= 30 && wind.unit && wind.handed, JSON.stringify(wind), true);

  // 11. Settings: the graphics level (High, Medium or Low, nothing read from the device; kept in the
  // browser) and the performance readout (magenta, over the scene, never in the way of a tap)
  const gfx = await page.evaluate(async () => {
    const G = window.__CS.G, R = G.R, k = R.cam, sim = G.sim, isl = sim.isl;
    const raf = (n) => new Promise((r) => { let i = 0; const f = () => (++i >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); });
    document.getElementById('gear-btn').click();
    const sel = document.getElementById('gfx-sel'), chk = document.getElementById('perf-chk');
    if (!sel || !chk) return { err: 'no graphics select or performance box in Settings' };
    const opts = [...sel.options].map((o) => o.value), was = sel.value, cam0 = { ...k, fly: null };
    let gx = isl.camp.x, gz = isl.camp.z;
    for (let i = 0; i < isl.cover.length; i++) { const x = (i % isl.W + 0.5) * 2, z = (Math.floor(i / isl.W) + 0.5) * 2; if (isl.cover[i] === 3 && Math.hypot(x - isl.camp.x, z - isl.camp.z) > 20 && Math.hypot(x - isl.camp.x, z - isl.camp.z) < 60) { gx = x; gz = z; break; } }
    const blades = (v) => { sel.value = v; sel.dispatchEvent(new Event('change')); Object.assign(k, { fly: null, tx: gx, tz: gz, dist: 12, pitch: 0.4 });
      return { level: R.graphics().level, saved: localStorage.getItem('colonySim.graphics'), blades: R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }).flora.grassBlades }; };
    const hi = blades('high'), lo = blades('low');
    // what each level draws beside a tree (within 6 m: the full-leaf mesh on High) on a stony stretch
    const tree = isl.trees.find((t) => G.R.flora.inst && Object.values(G.R.flora.inst).some((l) => l.some((o) => o.x === t.x && o.z === t.z)) && !sim.world.felled[t.id]) || isl.trees[0];
    const look = (v) => { R.setGraphics(v); Object.assign(k, { fly: null, tx: tree.x, tz: tree.z, ty: 0, dist: 5, pitch: 0.3 });
      R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] });
      const o = R.frame(sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] });
      const g = R.graphics(); return { lod: o.flora.instances.slice(), scatter: o.mat.scatter, rocksTris: o.mat.rockTris, dpr: g.dpr, preset: g.preset }; };
    const lvHi = look('high'), lvLo = look('low'), lvHi2 = look('high');
    R.setGraphics(was); Object.assign(k, cam0);   // as it was: a close-up of a full-leaf tree is slow in software GL
    chk.checked = true; chk.dispatchEvent(new Event('change'));
    document.getElementById('ov-ok').click();
    await raf(45);
    const el = document.getElementById('perf'), cs = el && getComputedStyle(el);
    const perf = el && { shown: !el.hidden && cs.display !== 'none', text: el.textContent, color: cs.color, events: cs.pointerEvents, saved: localStorage.getItem('colonySim.perf') };
    const off = (() => { const c = document.getElementById('gear-btn'); c.click(); const b = document.getElementById('perf-chk'); b.checked = false; b.dispatchEvent(new Event('change')); document.getElementById('ov-ok').click(); return el.hidden; })();
    // nothing in the page's own code reads the device (the vendored kits included)
    const src = [...document.scripts].map((x) => x.textContent).join('\n');
    const sniff = (src.match(/matchMedia|userAgent|screen\.width|pointer: coarse|hardwareConcurrency|deviceMemory/g) || []);
    return { opts, hi, lo, lvHi, lvLo, lvHi2, sniff, perf, off };
  });
  check('Settings > Graphics offers High, Medium and Low and nothing read from the device; High grows more grass than Low, and the choice is kept',
    !gfx.err && gfx.opts.join() === 'high,medium,low' && gfx.hi.level === 'high' && gfx.lo.level === 'low' && gfx.hi.blades > 2 * gfx.lo.blades && gfx.lo.blades > 0 && gfx.lo.saved === 'low' && gfx.sniff.length === 0,
    JSON.stringify(gfx.err || { opts: gfx.opts, hi: gfx.hi, lo: gfx.lo, sniff: gfx.sniff }), true);
  check('Low draws no loose stones, never a near tree\'s full-leaf mesh, one canvas pixel per CSS pixel and lighter boulders; High has all of them back, live',
    !gfx.err && gfx.lvLo.scatter === 0 && gfx.lvLo.lod[0] === 0 && gfx.lvLo.lod[1] > 0 && gfx.lvLo.dpr === 1 && gfx.lvLo.rocksTris > 0 && gfx.lvLo.rocksTris < gfx.lvHi.rocksTris
      && gfx.lvHi.scatter > 0 && gfx.lvHi.lod[0] > 0 && gfx.lvHi2.scatter === gfx.lvHi.scatter && gfx.lvHi2.lod[0] === gfx.lvHi.lod[0] && gfx.lvHi2.rocksTris === gfx.lvHi.rocksTris,
    JSON.stringify(gfx.err || { hi: gfx.lvHi, lo: gfx.lvLo, hi2: gfx.lvHi2 }), true);
  check('Settings > Show performance puts a magenta readout of fps, frame time and triangles over the scene, out of the way of taps, and takes it off again',
    !gfx.err && gfx.perf && gfx.perf.shown && /\d+ fps · [\d.]+ ms/.test(gfx.perf.text) && /tris/.test(gfx.perf.text) && gfx.perf.color === 'rgb(255, 60, 255)' && gfx.perf.events === 'none' && gfx.perf.saved === '1' && gfx.off,
    JSON.stringify(gfx.err || gfx.perf), true);

  // follow each settler
  const follow = [];
  for (const id of [0, 1, 2, 3]) {
    await page.selectOption('#follow-sel', String(id));
    await frames(40);
    follow.push(await page.evaluate((id) => {
      const G = window.__CS.G, p = G.rigs[id].J[0], c = G.R.cam;
      const name = document.querySelector('#settler-body h2');
      return { shown: !document.getElementById('settler').classList.contains('hidden'), name: name && name.textContent, want: G.sim.settlers[id].name, d: Math.hypot(c.tx - p.x, c.tz - p.z), dist: c.dist };
    }, id));
  }
  check('follow menu selects each settler and opens their panel', follow.every((f) => f.shown && f.name === f.want), JSON.stringify(follow.map((f) => f.name)));
  check('…and flies the camera to them (target within 2 m, close in)', follow.every((f) => f.d < 2 && f.dist <= 12), JSON.stringify(follow.map((f) => f.d.toFixed(1) + '@' + f.dist.toFixed(0))));
  if (shots) await page.screenshot({ path: path.join(shots, 'colony-follow.png') });

  // camera rotation: a rightward drag turns yaw UP (inverted 2026-11-26); Q / E keep their direction
  const aim = await page.evaluate(() => {
    document.activeElement && document.activeElement.blur(); // the follow rows leave focus on a SELECT, which swallows every key
    const G = window.__CS.G; G.following = false; G.speedIdx = 0;
    const r = document.getElementById('view').getBoundingClientRect(), x = r.left + r.width * 0.3, y = r.top + r.height * 0.55, el = document.elementFromPoint(x, y);
    return { x, y, id: el && el.id, tag: el && el.tagName, cls: el && String(el.className) };
  });
  const yawNow = () => page.evaluate(() => window.__CS.G.R.cam.yaw);
  let y0 = await yawNow();
  await page.mouse.move(aim.x, aim.y); await page.mouse.down(); await page.mouse.move(aim.x + 120, aim.y, { steps: 6 }); await page.mouse.up();
  await frames(2);
  let y1 = await yawNow();
  check('a rightward mouse drag turns the camera the new way (yaw +0.72)', aim.id === 'view' && y1 - y0 > 0.6 && y1 - y0 < 0.85, (y1 - y0).toFixed(3) + ' from ' + JSON.stringify(aim));
  y0 = y1;
  const hasTouch = await page.evaluate(() => typeof Touch === 'function' && typeof TouchEvent === 'function');
  if (hasTouch) {
    await page.evaluate(({ x, y }) => {
      const c = document.getElementById('view');
      const mk = (cx) => new Touch({ identifier: 1, target: c, clientX: cx, clientY: y });
      const fire = (type, cx, live) => c.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: live ? [mk(cx)] : [], targetTouches: live ? [mk(cx)] : [], changedTouches: [mk(cx)] }));
      fire('touchstart', x, true);
      for (let i = 1; i <= 6; i++) fire('touchmove', x + 20 * i, true);
      fire('touchend', x + 120, false);
    }, aim);
  } else {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: aim.x, y: aim.y }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: aim.x + 20 * i, y: aim.y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  }
  await frames(2);
  y1 = await yawNow();
  check('a rightward one-finger drag turns the same way as the mouse', y1 - y0 > 0.6 && y1 - y0 < 0.85, (y1 - y0).toFixed(3) + (hasTouch ? ' (Touch events)' : ' (CDP)'));
  y0 = y1;
  await page.keyboard.down('q'); await frames(20); await page.keyboard.up('q');
  const dq = (await yawNow()) - y0; y0 += dq;
  await page.keyboard.down('e'); await frames(20); await page.keyboard.up('e');
  const de = (await yawNow()) - y0;
  check('Q / E still turn the way they did (Q yaw up, E yaw down)', dq > 0 && de < 0, 'Q ' + dq.toFixed(3) + ', E ' + de.toFixed(3));

  // 1000x advances the clock (a frame's step is capped at 0.1 s, so in software GL, where a frame of the
  // plants can take longer than that, the game day runs slower than on a phone: hence the long wait)
  // looked at from 400 m up (impostors only, no grass), so the row times the speed button, not the frame
  const cam16 = await page.evaluate(() => { const G = window.__CS.G, k = G.R.cam, was = { ...k, fly: null, following: G.following }; G.following = false; Object.assign(k, { fly: null, dist: 400, pitch: 0.7 }); return was; });
  const t0 = await page.evaluate(() => window.__CS.G.sim.t);
  const labels = await page.evaluate(() => [...document.querySelectorAll('.spd')].map((b) => b.textContent).join(' '));
  check('the speeds are pause, 1×, 10×, 100× and 1000× (CD, 2026-12-05)', labels === '⏸ 1× 10× 100× 1000×', labels);
  await page.click('.spd[data-i="4"]');
  await page.waitForFunction((t0) => window.__CS.G.sim.t - t0 >= 4 * 3600, t0, { timeout: 180000 }).catch(() => {});
  const t1 = await page.evaluate(() => window.__CS.G.sim.t);
  check('1000× advances the clock ≥ 4 game hours', t1 - t0 >= 4 * 3600, ((t1 - t0) / 3600).toFixed(1) + ' h');
  // ...at the full rate: a frame runs its real seconds (capped at 0.1) x 48 x 1000 game seconds of ticks,
  // so the sky (drawn from the sim's clock), the walking and the work all go 1000x, none held back by the tick cap
  const rate = await page.evaluate(async () => {
    const G = window.__CS.G, raf = () => new Promise((r) => requestAnimationFrame(r));
    await raf(); const ts0 = await raf(), k0 = G.sim.tick, a0 = G.acc; const ts1 = await raf();
    return { ran: G.sim.tick - k0, want: Math.floor((a0 + Math.min(0.1, (ts1 - ts0) / 1000) * 48 * 1000) / 10), dt: +((ts1 - ts0) / 1000).toFixed(3) };
  });
  check('…at the full rate: one frame runs dt × 48 × 1000 game seconds of ticks', Math.abs(rate.ran - rate.want) <= 1 && rate.want > 0, JSON.stringify(rate));
  await page.evaluate((w) => { const G = window.__CS.G; G.following = w.following; delete w.following; Object.assign(G.R.cam, w); }, cam16);
  await page.click('.spd[data-i="0"]');
  check('the clock label shows the day', /Day \d+ · \d\d:\d\d/.test(await page.textContent('#clock')));

  // the weather (item 9a, W1; zmh-weather via climate.js): a chip by the clock with the hour's temperature
  // and sky, and a tap opens a card under the bar (wherever the bar ends: it wraps on a phone) with the date,
  // the season and the island's latitude, inside the screen; a second tap closes it. At this size and a phone's.
  const vp0 = page.viewportSize(), wxRows = [];
  for (const vp of [vp0, { width: 390, height: 844 }]) {
    await page.setViewportSize(vp); await frames(4);
    const chip = (await page.textContent('#wx-btn')).trim();
    await page.evaluate(() => document.getElementById('wx-btn').click()); await frames(4);
    const r = await page.evaluate(() => {
      const c = document.getElementById('wx-card'), cr = c.getBoundingClientRect(), br = document.getElementById('topbar').getBoundingClientRect(), o = window.__CS.G.sim;
      return { open: !c.classList.contains('hidden'), text: c.innerText, top: cr.top, barBottom: br.bottom, left: cr.left, right: cr.right, w: innerWidth, lat: o.place.latDeg };
    });
    await page.evaluate(() => document.getElementById('wx-btn').click()); await frames(2);
    const shut = await page.evaluate(() => document.getElementById('wx-card').classList.contains('hidden'));
    const latOk = new RegExp((Math.abs(r.lat) >= 10 ? Math.round(Math.abs(r.lat)) : Math.round(Math.abs(r.lat) * 10) / 10) + '°' + (r.lat < 0 ? 'S' : 'N')).test(r.text);
    wxRows.push({ vp: vp.width + 'x' + vp.height, ok: /^-?\d+° \S/.test(chip) && r.open && /\d+ \w{3} 20\d\d · (winter|spring|summer|autumn)/.test(r.text) && /feels -?\d+°/.test(r.text) && latOk && r.top >= r.barBottom && r.left >= 0 && r.right <= r.w && shut, chip, r: { ...r, text: r.text.replace(/\n/g, ' | ') } });
  }
  await page.setViewportSize(vp0); await frames(4);
  check('the weather chip shows the temperature, and its card (date, season, felt temperature, latitude) opens under the bar, on the screen, and closes, at ' + wxRows.map((x) => x.vp).join(' and '),
    wxRows.every((x) => x.ok), JSON.stringify(wxRows), true);

  // the leader's problems (item 9a, W2; comfort.js): complaints said to her this week listed under the goals,
  // most said first; a settler's card shows the nights they are comfortable in and how the last one went;
  // with no complaints, no list
  {
    const put = await page.evaluate(() => {
      const o = window.__CS.G.sim, t = o.t;
      o.gripes = [{ t, sid: 1, k: 'night', side: 'hot', at: 'leanto', deg: 2.2 }, { t, sid: 2, k: 'night', side: 'hot', at: 'leanto', deg: 3.4 }, { t, sid: 3, k: 'night', side: 'cold', at: 'pond', deg: 1.1 }];
      o.settlers[1].night = { t, cold: 0, hot: 2.4, side: 'hot', deg: 2.4 };
      return o.settlers.slice(1, 4).map((q) => q.name);
    });
    await frames(4);
    const list = await page.evaluate(() => document.getElementById('problems').innerText);
    await page.selectOption('#follow-sel', '1'); await frames(4);
    const card = await page.evaluate(() => document.getElementById('settler-body').innerText);
    await page.evaluate(() => { const o = window.__CS.G.sim; o.gripes = []; o.settlers[1].night = null; }); await frames(4);
    const gone = await page.evaluate(() => document.getElementById('problems').innerText.trim());
    const lines = list.split('\n').filter(Boolean);
    // the card's range is the written 13-34 moved by what they are used to (W3a), and says by how much
    const nm = card.match(/Nights: comfortable from (-?[\d.]+)° to (-?[\d.]+)° felt \(Sleeps through heat and cold\)(?:, used to the (warmth|cool) here: ([+-][\d.]+)°)?/);
    const shift = nm ? (nm[4] ? +nm[4] : 0) : NaN, nightsOk = !!nm && Math.abs(+nm[1] - shift - 13) < 0.11 && Math.abs(+nm[2] - shift - 34) < 0.11 && (!nm[3] || (nm[3] === 'warmth') === (shift > 0));
    const ok = /^Problems$/i.test(lines[0]) && lines[1] === 'Nights too hot in the lean-tos' && lines[2].startsWith('2 this week · ' + put[0] + ', ' + put[1] + ' · up to 3° past') && lines[3] === 'Nights too cold on the ground by the pond' &&
      nightsOk && /Last night: 2\.4° too hot/.test(card) && gone === '';
    check('the leader\'s problems are listed under the goals (the most said first, who and how far past), a settler\'s card shows the nights they sleep well in and how the last one went, and with no complaints there is no list', ok, JSON.stringify({ lines, card: card.match(/Nights:.*|Last night:.*/g), gone }));
  }

  // control B: ▲ in the Next list
  await page.selectOption('#follow-sel', '1');
  await frames(10);
  const re = await page.evaluate(async () => {
    const G = window.__CS.G, s = G.sim.settlers[1];
    if (s.plan.length < 2) s.plan.push({ id: 99901, kind: 'gather', label: 'Gather stone', owner: 'leader' });
    window.__CS.G.R && (window.__CS.api.input({ type: 'noop' }));
    await new Promise((r) => setTimeout(r, 400));
    const before = s.plan.map((p) => p.id);
    const btn = document.querySelector('#s-next button[data-a="up"][data-i="1"]');
    if (!btn) return { ok: false, why: 'no ▲ button' };
    btn.click();
    const told = G.sim.chronicle.slice(-1)[0];
    return { ok: true, before, after: s.plan.map((p) => p.id), logged: G.sim.nudges.slice(-1)[0], told: told && told.type === 'nudge' && told.text };
  });
  check('▲ in Next moves a job earlier, and the nudge is recorded with its tick and told in the chronicle', re.ok && re.after[0] === re.before[1] && re.logged && re.logged.type === 'reorder' && Number.isInteger(re.logged.tick) && re.logged.by === 'player' && /moved a job up/.test(re.told || ''), JSON.stringify(re));

  // the chronicle (E1): 📜 lists it by day, the nudge just made in italics, and Back closes it
  const ch = await page.evaluate(async () => {
    document.getElementById('chron-btn').click();
    await new Promise((r) => requestAnimationFrame(() => r()));
    const card = document.getElementById('overlay-card'), open = !document.getElementById('overlay').classList.contains('hidden');
    const days = card.querySelectorAll('h3').length, nudge = [...card.querySelectorAll('li.nudge')].map((li) => li.textContent);
    const it = card.querySelector('li.nudge') && getComputedStyle(card.querySelector('li.nudge')).fontStyle;
    document.getElementById('ov-ok').click();
    return { open, days, nudge: nudge.slice(-1)[0], it, closed: document.getElementById('overlay').classList.contains('hidden'), lines: window.__CS.G.sim.chronicle.length };
  });
  check('📜 opens the chronicle by day (' + ch.days + ' days, ' + ch.lines + ' lines), the nudge in italics, and Back closes it', ch.open && ch.days >= 1 && /moved a job up/.test(ch.nudge || '') && ch.it === 'italic' && ch.closed, JSON.stringify(ch));

  // control A: goal ▲
  const gm = await page.evaluate(() => {
    const G = window.__CS.G, before = G.sim.goals.slice();
    const btn = document.querySelector('#goal-list button[data-a="up"][data-g="' + before[3] + '"]'); btn.click();
    return { before: before.slice(2, 4), after: G.sim.goals.slice(2, 4) };
  });
  check('a goal ▲ reorders the board', gm.after[0] === gm.before[1] && gm.after[1] === gm.before[0], JSON.stringify(gm));

  // save and reload
  const at = await page.evaluate(() => { const S = window.__CS.G.sim; return { t: S.t, seed: S.seed }; });
  await page.reload(); await frames(5);
  // read the clock in the same task as the click: the load screen holds it, and from Continue on it runs
  // at 1x, so three frames afterwards (1.7 s each under SwiftShader, 2026-12-07) had moved it 300 game
  // seconds and the row measured frame speed, not the restore
  const after = await page.evaluate(() => { const b = document.getElementById('ov-go'); if (!b) return null; b.click(); const S = window.__CS.G.sim; return { t: S.t, seed: S.seed }; });
  const cont = !!after;
  await frames(3);
  check('a reload offers Continue and restores the same island and minute', cont && after.seed === at.seed && Math.abs(after.t - at.t) < 60, JSON.stringify({ at, after }));

  // a corrupt save
  // (detach the game first, or its save-on-unload would overwrite the planted blob)
  await page.evaluate(() => { window.__CS.G.sim = null; localStorage.setItem('colonySim.v1', '{"v":1,"snap":{"seed":"x"'); });
  errs.length = 0;
  await page.reload(); await frames(8);
  const fresh = await page.evaluate(() => ({ day: window.__CS.G.sim && Math.floor(window.__CS.G.sim.t / 86400) + 1, bad: !!localStorage.getItem('colonySim.bad'), overlay: !!document.getElementById('ov-go') }));
  check('a corrupt save starts a fresh island, keeps the bad blob aside, no error', fresh.day === 1 && fresh.bad && !fresh.overlay && errs.length === 0, JSON.stringify(fresh) + ' ' + errs.join('|'));

  // a save that parses but is structurally wrong (an older build's shape) also starts fresh
  await page.evaluate(() => { const snap = JSON.parse(localStorage.getItem('colonySim.v1') || 'null') || null; window.__CS.G.sim = null; localStorage.removeItem('colonySim.bad');
    const o = snap || { v: 1, snap: { seed: 5, t: 0, tick: 0, settlers: [{}] } }; if (o.snap.settlers && o.snap.settlers[0]) delete o.snap.settlers[0].m; localStorage.setItem('colonySim.v1', JSON.stringify(o)); });
  errs.length = 0;
  await page.reload(); await frames(8);
  const half = await page.evaluate(() => ({ day: window.__CS.G.sim && Math.floor(window.__CS.G.sim.t / 86400) + 1, bad: !!localStorage.getItem('colonySim.bad'), overlay: !!document.getElementById('ov-go') }));
  check('a save with a settler missing its meters starts a fresh island, no error', half.day === 1 && half.bad && !half.overlay && errs.length === 0, JSON.stringify(half) + ' ' + errs.join('|'));

  // speech bubbles: shown once, gone after 8 real seconds, no churn
  const bub = await page.evaluate(async () => {
    const G = window.__CS.G, sim = G.sim; G.speedIdx = 0;
    sim.bubbles.push({ id: 900001, sid: 0, t: sim.t, text: 'first line', kind: 'say' }, { id: 900002, sid: 0, t: sim.t, text: 'second line', kind: 'say' });
    let created = 0; const root = document.getElementById('bubbles');
    const mo = new MutationObserver((ms) => { for (const m of ms) created += m.addedNodes.length; }); mo.observe(root, { childList: true });
    await new Promise((r) => setTimeout(r, 1500)); const early = root.children.length;
    await new Promise((r) => setTimeout(r, 8500)); mo.disconnect();
    return { early, late: root.children.length, created };
  });
  check('a speech bubble shows, then is gone after 8 s while paused', bub.early >= 1 && bub.late === 0, JSON.stringify(bub));
  check('…and is created once, not re-created every frame', bub.created <= 2, JSON.stringify(bub));

  // panning off the north edge with sound on must not stop the page
  errs.length = 0;
  const edge = await page.evaluate(async () => {
    const G = window.__CS.G, A = window.__CS.audio; A.init(); if (A.muted) A.setMuted(false); if (!A.ctx) return { noAudio: true };
    G.speedIdx = 3; G.R.cam.tz = -90; G.R.cam.tx = 500; G.R.cam.dist = 30;
    const t0 = G.sim.t, c0 = document.getElementById('clock').textContent;
    await new Promise((r) => setTimeout(r, 2500));
    return { advanced: G.sim.t - t0, clock: c0 !== document.getElementById('clock').textContent };
  });
  check('panned off the island with sound on: no errors and the clock still runs', errs.length === 0 && edge.advanced > 0 && edge.clock, JSON.stringify(edge) + ' ' + errs.join('|'));

  // the sound is zmh-synth's ambient kit (src/synth-ambient.js): the page hands it numbers every frame
  // (night 0..1, shore 0..1, real dt) and it answers with a surf level; a boolean night, as the old
  // glue passed, would be refused by the kit's finite check and silence the island
  const snd = await page.evaluate(async () => {
    const G = window.__CS.G, A = window.__CS.audio; A.init(); if (A.muted) A.setMuted(false); if (!A.amb) return { noAudio: !A.ctx, noKit: true };
    G.speedIdx = 1; G.R.cam.tx = G.sim.isl.camp.x; G.R.cam.tz = G.sim.isl.camp.z; G.R.cam.dist = 30;
    const calls = [], tick = A.amb.tick;
    A.amb.tick = (n, sh, dt) => { const r = tick(n, sh, dt); calls.push({ n, sh, dt, surf: r.surf }); return r; };
    // wait in frames, not milliseconds: inside gates.sh a frame can take 700 ms (1.5 s once gave 2 calls)
    for (let w = 0; w < 200 && calls.length < 8; w++) await new Promise((r) => setTimeout(r, 100));
    A.amb.tick = tick;
    const num = (v) => typeof v === 'number' && Number.isFinite(v);
    return { calls: calls.length, numbers: calls.every((c) => num(c.n) && c.n >= 0 && c.n <= 1 && num(c.sh) && num(c.dt)), levels: calls.filter((c) => num(c.surf)).length,
      surfSamples: A.amb.bake.surf.length / A.ctx.sampleRate, first: calls[0] };
  });
  check('the island sounds through zmh-synth ambient kit, which gets a number for night, shore and dt each frame and sets the surf',
    !snd.noKit && snd.calls > 5 && snd.numbers && snd.levels === snd.calls && snd.surfSamples === 4, JSON.stringify(snd));

  // a new island draws none of the old island's buildings, logs or stones: the materials meshes are
  // the page's, so the new renderer must empty them (CD, 2026-12-05: "structures from the previous game were left over")
  const left = await page.evaluate(() => {
    const C = window.__CS, G = C.G, fr = () => { let o; for (let i = 0; i < 2; i++) o = G.R.frame(G.sim, G.rigs, () => [], 1, { colors: G.colors, selected: null, skins: [] }); return o.mat; };
    const was = G.speedIdx; G.speedIdx = 0;
    const t1 = G.sim.t + 3 * 86400; while (G.sim.t < t1) C.step(G.sim);
    const a = fr(); C.api.newGame(4243); const b = fr(); G.speedIdx = was;
    const drawn = (m) => m.rocks + m.stumps + m.ledges + m.scatter + m.parts + m.loose + m.steps + m.water;   // water: the cask, there from day 1 (2026-12-08)
    return { partsBefore: a.parts, after: { instances: b.instances, drawn: drawn(b), parts: b.parts, sites: G.sim.sites.length } };
  });
  check('a new island draws nothing of the old one (the kit\'s instances are only the new island\'s rocks, stumps, ledges and stones, and its water cask)',
    left.partsBefore > 0 && left.after.parts === 0 && left.after.instances === left.after.drawn, JSON.stringify(left));
  // starting over asks first, with "Yes" nowhere near where "Start a new island" was
  await page.click('#gear-btn'); await page.waitForSelector('#ov-new');
  const seedWas = await page.evaluate(() => window.__CS.G.sim.seed);
  const startBox = await page.evaluate(() => { document.getElementById('seed-in').value = '777'; return JSON.parse(JSON.stringify(document.getElementById('ov-new').getBoundingClientRect())); });
  await page.click('#ov-new');
  const ask = await page.evaluate(() => { const y = document.getElementById('ov-yes'), k = document.getElementById('ov-keep'); return { yes: y && JSON.parse(JSON.stringify(y.getBoundingClientRect())), keep: !!k, text: document.getElementById('overlay-card').textContent, seed: window.__CS.G.sim.seed, paused: window.__CS.G.overlay }; });
  const apart = ask.yes && (ask.yes.left > startBox.right || ask.yes.right < startBox.left || ask.yes.top > startBox.bottom || ask.yes.bottom < startBox.top);
  check('"Start a new island" asks "discard this island and start over?" and changes nothing yet; its Yes does not overlap where the button was',
    !!ask.yes && ask.keep && /discard this island and start over/.test(ask.text) && ask.seed === seedWas && apart, JSON.stringify({ startBox, yes: ask.yes, seed: ask.seed }));
  await page.evaluate(() => { const b = document.getElementById('ov-keep'); if (b) b.click(); });   // dispatched: a missing button is a red row, not a timeout
  const kept = await page.evaluate(() => ({ seed: window.__CS.G.sim.seed, settings: !!document.getElementById('gfx-sel') }));
  check('…"No, keep this island" goes back to the settings with the same island', kept.seed === seedWas && kept.settings, JSON.stringify(kept));
  await page.evaluate(() => { const n = document.getElementById('ov-new'), si = document.getElementById('seed-in'); if (si) si.value = '777'; if (n) n.click(); const y = document.getElementById('ov-yes'); if (y) y.click(); else document.getElementById('overlay').click(); });
  const over = await page.evaluate(() => ({ seed: window.__CS.G.sim.seed, open: !document.getElementById('overlay').classList.contains('hidden') }));
  check('…and "Yes, start over" starts the new island with the seed asked for', over.seed === 777 && !over.open, JSON.stringify(over));

  // a new island autosaves on its own clock
  const ng = await page.evaluate(() => { const G = window.__CS.G; for (let i = 0; i < 8640 * 2; i++) window.__CS.step(G.sim); G.lastSave = G.sim.t; window.__CS.api.newGame(4242); return { lastSave: G.lastSave, t: G.sim.t }; });
  check('starting a new island resets the autosave clock', ng.lastSave === ng.t, JSON.stringify(ng));

  // a time backlog (a hidden tab) is capped
  const cap = await page.evaluate(async () => {
    const G = window.__CS.G; G.speedIdx = 4; const k0 = G.sim.tick; G.acc = 1e9;
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { ran: G.sim.tick - k0, acc: G.acc };
  });
  check('a backlog runs at most ~600 ticks a frame and is then dropped', cap.ran <= 1220 && cap.acc < 1e6, JSON.stringify(cap));
  check('no console errors through the whole drive', errs.length === 0, errs.join(' | '));
  await browser.close();
  console.log(fails ? `DRIVE: RED (${passes} passed, ${fails} failed)` : `DRIVE: GREEN (${passes} passed)`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('suite crashed: ' + (e && e.stack || e)); console.log('DRIVE: RED'); process.exit(1); });
