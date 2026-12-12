// ui.js — the DOM around the canvas: control panel (clock, speed, follow), the goals board
// (control A), the settler panel with their plan (control B), speech bubbles, overlays.
// Panels are rebuilt from signatures, in parts, never while a pointer is down in them.
import { TUNE, GOALS, GUIDE, LESSONS, FOUNDERS, NEWCOMERS, BUILDINGS, PHASE1_SLEEPS, CRATE_LIST, hhmm } from './data.js';
import { countOf, describe, isLog, LOGS } from './materials.js';
import { clockOf, mealUnits, foodTarget, goalDone, goalOpen, hourOf, known, bucketsWant, leantoSleepers } from './sim.js';
import { POIS, PATCH } from './patches.js';
import { DONE } from './paths.js';
import { forecastNeeds, bucketsToMake, openJobs, LABEL } from './brain.js';
import { lessonParam } from './beliefs.js';
import { weatherNow, latText } from './climate.js';
import { problemsOf, toleranceOf } from './comfort.js';
import { ideaStatus, ideaFor } from './scrum.js';
import { isProject, projectLine } from './colony.js';
import { weatherLine } from './weather.js';

const $ = (s) => document.querySelector(s);
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const SPEEDS = [0, 1, 10, 100, 1000];   // x game time; 1x is a 30-minute day (CD, 2026-12-05: 10x, 100x, 1000x)
const METERS = [['health', 'Health'], ['energy', 'Energy'], ['hunger', 'Fed'], ['thirst', 'Water'], ['mood', 'Mood'], ['clean', 'Clean'], ['bladder', 'Bladder'], ['bowel', 'Bowel']];
const ACT_WORD = { walk: 'walking', run: 'running', chop: 'chopping', mine: 'breaking stone', pick: 'picking up', build: 'building', cook: 'cooking', eat: 'eating', sleep: 'asleep', collapsed: 'collapsed', sit: 'resting', talk: 'talking', bathe: 'washing', forage: 'foraging', trap: 'setting snares', fish: 'fishing', squat: 'in private', maintain: 'sharpening tools', look: 'looking around', drop: 'setting down', idle: 'idle', 'sit-boat': 'in the boat', rope: 'making rope', lash: 'lashing' };

export function makeUI(api) {
  const ui = { held: false, parts: {}, bubbleEls: new Map(), shown: new Set() };
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('.side')) ui.held = true; });
  document.addEventListener('pointerup', () => { ui.held = false; });

  // speeds
  const sp = $('#speeds');
  SPEEDS.forEach((v, i) => {
    const b = document.createElement('button'); b.className = 'spd'; b.textContent = v ? v + '×' : '⏸'; b.dataset.i = i;
    b.addEventListener('click', () => api.setSpeed(i)); sp.appendChild(b);
  });
  // follow
  const fsel = $('#follow-sel');
  // the follow list: one option per settler, rebuilt when the boat brings more (or a new island fewer)
  const followOpts = () => { while (fsel.options.length > 1) fsel.remove(1); api.sim().settlers.forEach((s) => { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name + ' · ' + s.title; fsel.appendChild(o); }); };
  followOpts();
  fsel.addEventListener('change', () => api.follow(fsel.value === '' ? null : +fsel.value));
  $('#settler-close').addEventListener('click', () => api.follow(null));
  // goals
  $('#goal-add').addEventListener('change', (e) => { if (e.target.value) api.input({ type: 'goalAdd', id: e.target.value }); e.target.value = ''; });
  $('#goal-list').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const sim = api.sim(), id = b.dataset.g, i = sim.goals.indexOf(id);
    if (b.dataset.a === 'up') api.input({ type: 'goalMove', id, to: i - 1 });
    if (b.dataset.a === 'down') api.input({ type: 'goalMove', id, to: i + 1 });
    if (b.dataset.a === 'rm') api.input({ type: 'goalRemove', id });
    if (b.dataset.a === 'unpin') api.input({ type: 'goalUnpin', id });
  });
  $('#settler-body').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const sid = api.selected(); if (sid == null) return;
    const i = +b.dataset.i, itemId = b.dataset.id == null ? null : +b.dataset.id;
    if (b.dataset.a === 'now') api.input({ type: 'doNow', sid, idx: i, itemId });
    if (b.dataset.a === 'up') api.input({ type: 'reorder', sid, from: i, to: i - 1, itemId });
    if (b.dataset.a === 'later') api.input({ type: 'later', sid, need: b.dataset.n, hours: 1 });
  });
  $('#info-btn').addEventListener('click', () => showInfo());
  $('#chron-btn').addEventListener('click', () => showChronicle());
  $('#gear-btn').addEventListener('click', () => showSettings());
  // the weather (item 9a, W1): a chip by the clock, and a card with the day under it when it is tapped
  $('#wx-btn').addEventListener('click', () => { $('#wx-card').classList.toggle('hidden'); wxSig = ''; });
  let wxSig = '';
  $('#phone-btn').addEventListener('click', () => { if (api.sim().phase1 && !api.sim().call) showPhase1(api.sim()); });
  $('#overlay').addEventListener('click', (e) => { if (e.target.id === 'overlay') hideOverlay(); });

  function part(name, sig, el, html) {
    if (ui.parts[name] === sig || (ui.held && el.closest('.side'))) return false;
    const sc = el.closest('.side'), top = sc ? sc.scrollTop : 0;
    el.innerHTML = html; ui.parts[name] = sig;
    if (sc) sc.scrollTop = top;
    return true;
  }

  function goals() {
    const sim = api.sim();
    // the job board (E3b, the CD's answer 3): each goal's open jobs, as the settlers last saw them, and who is on it
    const jobsOf = openJobs(sim), siteGoal = Object.fromEntries(sim.sites.map((x) => [x.id, x.goal]));
    const onIt = (g) => sim.settlers.filter((q) => q.task && (q.task.goal === g || (q.task.site != null && siteGoal[q.task.site] === g))).map((q) => q.name);
    const rows = sim.goals.map((g, i) => {
      const G = GOALS[g]; if (!G) return '';
      const done = goalDone(sim, g), open = goalOpen(sim, g);
      let st = done ? 'done ✓' : !open ? 'waits for ' + G.prereq.filter((p) => !goalDone(sim, p)).map((p) => GOALS[p].label).join(', ') : '';
      if (!done && open) {
        if (G.food) st = mealUnits(sim).toFixed(0) + ' / ' + foodTarget(sim) + ' meals stored';
        else if (G.explore) { const n = POIS.filter((k) => known(sim, k)).length; st = n + ' / ' + POIS.length + ' found' + (n ? ': ' + POIS.filter((k) => known(sim, k)).map((k) => (k === 'pond' ? 'fresh water' : PATCH[k].label)).join(', ') : ''); }
        else if (G.buckets) st = sim.buckets.length + ' / ' + bucketsWant(sim) + ' made' + (bucketsToMake(sim) && !((sim.stock.plank || 0) && (sim.stock.rope || 0)) ? ', wants a plank and rope' : '');
        else if (G.down) {
          // a lean-to coming down (W3d): how far, or who still sleeps under it
          const x = sim.sites.find((q) => q.type === G.down && q.done), n = leantoSleepers(sim, G.down);
          st = !x ? 'not built' : x.down ? 'taking down ' + Math.round(100 * x.down.prog / x.down.hours) + '%' : n ? 'waits: ' + n + ' sleep under it' : 'not started';
        }
        else if (G.path) {
          // a path: its stretches finished, and whether it waits for the food store (brain.js pathsOn)
          const x = sim.sites.find((q) => q.goal === g && q.path);
          st = !x ? 'not started' : x.path.segs.filter((q) => q.st >= DONE).length + ' / ' + x.path.segs.length + ' stretches' + (sim.pathsHeld ? ', waits for food' : '');
        }
        else {
          const xs = sim.sites.filter((x) => x.goal === g);
          if (!xs.length) st = 'not started';
          else { const need = xs.reduce((a, x) => a + countOf(x.need), 0), have = xs.reduce((a, x) => a + countOf(x.have), 0), prog = xs.reduce((a, x) => a + x.prog, 0) / xs.reduce((a, x) => a + x.hours, 0); st = prog > 0 ? 'building ' + Math.round(prog * 100) + '%' : 'materials ' + have + ' / ' + need; }
        }
      }
      // a project (E3a, colony.js): what it is worth a week and why, the idea's complaints and design (W3b-2), and
      // whether the CD pinned it where it is (the leader's ranking leaves it there)
      if (!done && isProject(g)) {
        const why = projectLine(sim, g), idea = Object.keys(GUIDE).find((k) => GUIDE[k].goal === g);
        st += (why ? (st ? ' · ' : '') + why : '') + (idea ? ' · ' + ideaStatus(sim, idea) : '');
      }
      if (!done) {
        const js = [...(jobsOf[g] || [])].map((k) => (LABEL[k] || k).toLowerCase()), who = onIt(g);
        if (js.length || who.length) st += (st ? ' · ' : '') + (js.length ? 'jobs: ' + js.join(', ') : 'no open jobs') + (who.length ? ' · on it: ' + who.join(', ') : '');
      }
      const pin = !done && sim.colony.pins[g] != null;
      return `<li class="${done ? 'done' : ''}${pin ? ' pinned' : ''}"><span class="gl">${i + 1}. ${esc(G.label)}<span class="gs">${esc(st)}</span></span>` +
        (pin ? `<button class="mini" data-a="unpin" data-g="${g}" aria-label="Unpin: let the leader rank it">📌</button>` : '') +
        `<button class="mini" data-a="up" data-g="${g}" aria-label="Move up" ${i ? '' : 'disabled'}>▲</button><button class="mini" data-a="down" data-g="${g}" aria-label="Move down">▼</button><button class="mini" data-a="rm" data-g="${g}" aria-label="Remove">✕</button></li>`;
    }).join('');
    part('goals', rows, $('#goal-list'), rows);
    const opts = Object.keys(GOALS).filter((g) => !sim.goals.includes(g) && (!GOALS[g].path || known(sim, GOALS[g].path)));   // a path only to a place the camp knows
    const sig = opts.join();
    part('goaladd', sig, $('#goal-add'), '<option value="">+ add a goal</option>' + opts.map((g) => `<option value="${g}">${esc(GOALS[g].label)}</option>`).join(''));
    // the leader's problems (item 9a, W2): the complaints said to the leader this week, by what and where
    // and the idea each votes for (W3b-2, the guidebook: scrum.js)
    const toIdea = (p) => { const f = ideaFor(p.k + '|' + p.side + '|' + p.at); return !f ? '' : ' · for ' + (f.use === 'for' ? GOALS[f.id].label.toLowerCase() : 'windows and a vent in ' + GOALS[f.id].label.toLowerCase()); };
    const P = problemsOf(sim), ph = P.length ? '<h3>Problems</h3><ul>' + P.map((p) => `<li>${esc(p.label)}<span class="gs">${p.n} this week · ${esc(p.who.map((id) => sim.settlers[id].name).join(', '))} · ${esc(p.worstText)}${esc(toIdea(p))}</span></li>`).join('') + '</ul>' : '';
    part('problems', ph, $('#problems'), ph);
  }

  function settler() {
    const sim = api.sim(), sid = api.selected(), box = $('#settler');
    if (sid == null) { box.classList.add('hidden'); ui.parts.sHead = null; return; }
    box.classList.remove('hidden');
    const s = sim.settlers[sid], F = [...FOUNDERS, ...NEWCOMERS][sid];
    const body = $('#settler-body');
    if (!body.querySelector('#s-head') || ui.parts.sId !== sid) {
      ui.parts.sId = sid; ui.parts.sMeters = ui.parts.sMind = ui.parts.sPlan = ui.parts.sThink = null;
      const L = s.look;
      body.innerHTML = `<div id="s-head"></div><h3>Now</h3><div id="s-now"></div><h3>Next</h3><div id="s-next"></div><h3>Thinking</h3><div id="s-think"></div><h3>Needs</h3><div id="s-meters"></div><div id="s-mind"></div>`;
      $('#s-head').innerHTML = `<div class="who"><div class="swatch" style="background:linear-gradient(${L.hair} 0 18%,${L.skin} 18% 34%,${L.shirt} 34% 66%,${L.pants} 66% 92%,${L.boots} 92%)"></div><div><h2 style="margin:0">${esc(s.name)}</h2><div class="role">${esc(s.title)} · ${s.founder ? 'founder' : 'newcomer'} · perseverance</div></div></div>` +
        `<h3>Attributes</h3><div class="attrs">${Object.entries(s.attrs).map(([k, v]) => `<div>${v}<small>${k}</small></div>`).join('')}</div>` +
        `<h3>Character</h3><div class="tags"><em>Strengths:</em> ${esc(F.strengths.join(', '))}<br><em>Weaknesses:</em> ${esc(F.weaknesses.join(', '))}<br><em>Likes:</em> ${esc(F.prefs.join(', '))}<br><em>Goals:</em> ${esc(F.goals.join(', '))}<br><em>Fears:</em> ${esc(F.fears.join(', '))}<br><em>Nights:</em> ${(() => { const T = toleranceOf(sim, s), f = (x) => Math.round(x * 10) / 10, sh = f(T.shift); return 'comfortable from ' + f(T.cold) + '° to ' + f(T.hot) + '° felt' + (T.note ? ' (' + esc(T.note) + ')' : '') + (sh !== 0 ? ', used to the ' + (sh > 0 ? 'warmth' : 'cool') + ' here: ' + (sh > 0 ? '+' : '') + sh + '°' : ''); })()}</div>`;
    }
    // meters: values change every tick, so update in place
    const mEl = $('#s-meters');
    if (!mEl.children.length) mEl.innerHTML = METERS.map(([k, l]) => `<div class="meter" data-k="${k}"><span>${l}</span><div class="bar"><i></i><b style="left:50%"></b><b style="left:80%"></b></div><span class="v"></span></div>`).join('');
    for (const row of mEl.children) {
      const k = row.dataset.k, v = s.m[k], i = row.querySelector('i');
      i.style.width = v.toFixed(1) + '%';
      i.style.background = v < 25 ? 'var(--red)' : v < 50 ? 'var(--gold)' : v > 80 ? 'var(--blue)' : 'var(--green)';
      row.querySelector('.v').textContent = Math.round(v) + '%';
    }
    // what they are doing now, and the plan
    const T = s.task;
    const nowSig = s.aboard ? 'boat:' + (s.aboard.m == null) : T ? T.id + ':' + T.i + ':' + s.act : 'none';
    part('sNow', nowSig, $('#s-now'), s.aboard ? `<div class="log">${s.aboard.m == null ? 'In the rowboat, coming ashore' : 'Stepping ashore'}</div>` : T ? `<div class="task now"><div class="tl"><b>${esc(T.label)}</b>${T.pinned ? ' <span class="role">(your order)</span>' : ''} <span class="role">· ${esc(ACT_WORD[s.act] || s.act)}</span><div class="steps">${T.steps.map((st, j) => `<span class="${j === T.i ? 'cur' : ''}">${j < T.i ? '✓ ' : j === T.i ? '▸ ' : '· '}${esc(st.label || st.act || st.do)}</span>`).join('<br>')}</div></div></div>` : '<div class="log">thinking…</div>');
    const fc = forecastNeeds(sim, s);
    const planSig = s.plan.map((it) => it.id + it.kind + (it.owner || '')).join() + '|' + fc.map((f) => f.label).join() + '|' + (s.delay ? JSON.stringify(s.delay) : '');
    part('sPlan', planSig, $('#s-next'), s.plan.map((it, i) => `<div class="task"><span class="tl">${esc(it.label || it.kind)}${it.owner === 'player' ? ' <span class="role">(moved by you)</span>' : it.steps ? ' <span class="role">(paused)</span>' : ''}</span><button class="mini" data-a="up" data-i="${i}" data-id="${it.id}" ${i ? '' : 'disabled'} aria-label="Earlier">▲</button><button class="mini" data-a="now" data-i="${i}" data-id="${it.id}">Do now</button></div>`).join('') +
      fc.map((f) => `<div class="task"><span class="tl" style="color:var(--dim)">${esc(f.label)}</span><button class="mini" data-a="later" data-n="${f.kind}">Later</button></div>`).join(''));
    // the last decision (utility.js, ADR 0002 step E2): its top five options, the one taken marked, each with
    // its score and what made it: a need's urgency x the gain (in quarter-meters, at most 1), the schedule's
    // multiplier, the walk's cost; a job off the board (E3b) its hours a week, then need x fit x role x needs met
    const M = s.mind, NW = { hunger: 'hunger', thirst: 'thirst', energy: 'energy', bladder: 'bladder', bowel: 'bowel', clean: 'clean', mood: 'mood', health: 'health' };
    const thinkHtml = !M ? '<div class="log">—</div>' : `<div class="log">decided ${(() => { const c = clockOf({ t: M.t }); return 'D' + c.day + ' ' + String(c.hour).padStart(2, '0') + ':' + String(c.minute).padStart(2, '0'); })()}</div>` + M.top.map((x) => `<div class="task"><span class="tl">${(x.key || x.kind) === M.chose ? '▸ <b>' + esc(x.label) + '</b>' : esc(x.label)} <span class="role">${x.score.toFixed(2)}${x.job ? ' · ' + x.job.h + ' h → need ' + x.job.need.toFixed(2) + ' × fit ' + x.job.fit.toFixed(2) + (x.job.role !== 1 ? ' × role ' + x.job.role : '') + ' × met ' + x.job.met.toFixed(2) : ''}${x.why.length ? ' · ' + x.why.map(([k, u, g]) => NW[k] + ' ' + u.toFixed(2) + '×' + g.toFixed(2)).join(' + ') : ''}${x.sched !== 1 ? ' · ×' + x.sched : ''}${x.travel > 0.0005 ? ' · walk −' + x.travel.toFixed(3) : ''}</span></span></div>`).join('');
    part('sThink', M ? M.t + M.chose : '', $('#s-think'), thinkHtml);
    // the mind: beliefs (step E4a: each written lesson held with a confidence, beliefs.js; the CD, 2026-12-12: its
    // words, a bar with the percent, what it makes them do and the last thing that moved it), friends, recent log
    const lessons = Object.entries(s.beliefs).sort((a, b) => b[1].c - a[1].c).map(([k, b]) => { const L = LESSONS[k], c = Math.round(b.c * 100), w = L.belief[0].toUpperCase() + L.belief.slice(1);
      return `<div class="belief"><div>${esc(w)}${b.c >= TUNE.b.refuse ? ' <span class="tag">refuses</span>' : ''}</div><div class="meter"><span class="role">${c}% sure</span><div class="bar"><i style="width:${c}%"></i><b style="left:${TUNE.b.refuse * 100}%"></b></div><span></span></div><div class="role">${esc(L.fmt(lessonParam(s, k)))} · day ${b.day}: ${esc(b.why)}</div></div>`; }).join('') || '<div class="role">none yet</div>';
    const friends = Object.entries(s.rel).sort((a, b) => b[1] - a[1]).map(([id, v]) => `${esc(sim.settlers[id].name)} ${Math.round(v)}`).join(' · ');
    const logs = s.log.slice(-6).reverse().map((l) => { const c = clockOf({ t: l.t }); return `<div>D${c.day} ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')} ${esc(l.text)}</div>`; }).join('');
    // the last night against their tolerance (item 9a, W2)
    const N = s.night, wetTxt = N && N.wetH > 0 ? `rained on ${Math.round(N.wetH * 10) / 10} h` : '';
    const nightTxt = !N ? '' : N.deg > 0.05 || wetTxt ? `<div class="log">Last night: ${[N.deg > 0.05 ? `${Math.round(N.deg * 10) / 10}° ${N.side === 'cold' ? 'too cold' : 'too hot'}` : '', wetTxt].filter(Boolean).join(', ')}${s.gripe ? ' · means to tell ' + esc((sim.settlers.find((o) => o.role === 'leader') || s).name) : ''}</div>` : '<div class="log">Last night: comfortable</div>';
    const mindSig = lessons + friends.replace(/\d+/g, (n) => Math.round(n / 5)) + logs + nightTxt;
    part('sMind', mindSig, $('#s-mind'), `${nightTxt}<h3>Beliefs</h3>${lessons}<h3>Friends</h3><div class="tags">${friends}</div><h3>Recently</h3><div class="log">${logs || '—'}</div>`);
  }

  function topbar() {
    const sim = api.sim(), c = clockOf(sim);
    $('#clock').textContent = `Day ${c.day} · ${String(c.hour).padStart(2, '0')}:${String(c.minute).padStart(2, '0')}${api.nightSkip() ? ' ⏩' : ''}`;
    for (const b of document.querySelectorAll('.spd')) b.classList.toggle('on', +b.dataset.i === api.speedIdx());
    if (fsel.options.length - 1 !== sim.settlers.length) followOpts();
    const v = api.selected() == null ? '' : String(api.selected());
    if (fsel.value !== v) fsel.value = v;
    // the phone (CD, 2026-12-05): blinks once phase 1 is done, until the call is made; then the boat
    const ph = $('#phone-btn'), can = !!sim.phase1 && !sim.call;
    if (ph.hidden === can) ph.hidden = !can;
    if (sim.call && sim.call.landed == null) $('#clock').textContent += ' · boat due ' + hhmm((sim.call.arrive % 86400) / 3600);
    weather(sim);
  }
  // The island's weather now (climate.js, zmh-weather): the temperature and the sky by the clock; the card
  // says the date and season, how it feels, the humidity and wind, the day's lowest and highest and its rain.
  // (Nothing on the island shows rain or cloud yet, and no settler feels the weather: W2 and later.)
  function weather(sim) {
    const a = weatherNow(sim), D = a.day, h = hourOf(sim), night = h < D.sunrise || h > D.sunset;
    const sky = a.rainMmH > 0 ? '🌧' : a.cloud > 0.7 ? '☁' : a.cloud > 0.4 ? (night ? '☁' : '⛅') : night ? '☾' : '☀';
    const chip = Math.round(a.tC) + '° ' + sky, btn = $('#wx-btn');
    if (btn.textContent !== chip) btn.textContent = chip;
    const card = $('#wx-card');
    if (card.classList.contains('hidden')) return;
    const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], s = D.season;
    const html = `<b>${D.date.d} ${MON[D.date.m - 1]} ${D.date.y}</b> · ${s.name}${s.rains ? ', the ' + s.rains + ' season' : ''}<br>` +
      `${esc(weatherLine(a))}<br>humidity ${Math.round(a.rh)}% · wind ${Math.round(a.windMs * 3.6)} km/h<br>` +
      `today ${Math.round(D.tMin)}–${Math.round(D.tMax)}°C, ${D.wet ? Math.round(D.rainMm) + ' mm of rain' : 'dry'}<br><span class="dim">the island lies at ${latText(sim.place.latDeg)}</span>`;
    if (html !== wxSig) { card.innerHTML = html; wxSig = html; }
    // under the bar wherever it ends (it wraps to two rows on a phone), lined up with the chip, on the screen
    const bar = $('#topbar').getBoundingClientRect(), chipAt = btn.getBoundingClientRect(), cw = card.offsetWidth;
    const top = Math.round(bar.bottom + 6) + 'px', left = Math.round(Math.max(8, Math.min(chipAt.left, innerWidth - cw - 8))) + 'px';
    if (card.style.top !== top) card.style.top = top;
    if (card.style.left !== left) card.style.left = left;
  }

  // speech bubbles over heads, for 8 real seconds each
  function bubbles(project, nowReal) {
    const sim = api.sim(), root = $('#bubbles');
    // a line is shown once: `shown` remembers it for as long as the sim still holds it
    const held = new Set(sim.bubbles.map((b) => b.id));
    for (const id of ui.shown) if (!held.has(id)) ui.shown.delete(id);
    for (const b of sim.bubbles) if (!ui.shown.has(b.id) && b.t >= api.loadedAt()) {
      ui.shown.add(b.id);
      const el = document.createElement('div'); el.className = 'bubble ' + (b.kind === 'refuse' ? 'refuse' : '');
      el.innerHTML = `<span class="bn">${esc(sim.settlers[b.sid].name)}</span>${esc(b.text)}`;
      root.appendChild(el); ui.bubbleEls.set(b.id, { el, born: nowReal, sid: b.sid });
    }
    const live = [...ui.bubbleEls.entries()];
    const perSettler = {};
    for (let i = live.length - 1; i >= 0; i--) {
      const [id, o] = live[i];
      const old = nowReal - o.born > 8 || (perSettler[o.sid] = (perSettler[o.sid] || 0) + 1) > 1 || live.length - i > 4;
      if (old) { o.el.remove(); ui.bubbleEls.delete(id); continue; }
      const p = project(o.sid);
      if (!p) { o.el.style.display = 'none'; continue; }
      o.el.style.display = ''; o.el.style.left = p.sx + 'px'; o.el.style.top = (p.sy - 14) + 'px';
    }
  }

  function overlay(html) { $('#overlay-card').innerHTML = html; $('#overlay').classList.remove('hidden'); api.overlayOpen(true); }
  function hideOverlay() { $('#overlay').classList.add('hidden'); api.overlayOpen(false); }
  function showInfo() {
    overlay(`<h1>Colony Sim</h1>
<p>Four settlers, chosen by the people paying for their expedition, have landed on an island with one set of tools and a crate of rations. Watch them make a camp, learn from their mistakes and get ready for a fifth.</p>
<h3>Camera</h3><p>Drag to orbit · right-drag or shift-drag to pan · wheel to zoom · WASD / arrows to move · Q / E to turn · click a settler to follow them · pick one from <em>follow</em> to fly to them.</p>
<h3>Time</h3><p>A day is 30 minutes at 1×. Space pauses; 1–5 pick a speed. A speed runs everything on the clock: walking, work, building, the sun, the moon and the turning stars. Legs and arms play at most 4× as fast, so above 4× the settlers glide over the ground and their work finishes sooner than their swings. While everyone sleeps the night runs at 16× (⏩).</p>
<h3>Goals (left)</h3><p>Each goal puts its jobs on a job board (building, carrying, chopping, planks, rope), worth the hours a week it would win back; a settler picks from it as from everything else, and each goal shows its open jobs and who is on it. Phase 1's camp is a fixed starting list. After it, the leader watches how the colony spends its time (hours walked on each route, sleep lost under the lean-tos and on the ground by the pond, hours fishing and washing) and each morning puts a project on the board once it would win back ${TUNE.c.propose} settler-hours a week, then ranks the projects by those hours: each shows them and the reason. Once the shore cabins' beds leave a lean-to with nobody to sleep under it, the leader proposes taking it down, its logs and rope carried back to the stack. A build begun can be passed by a higher one and is picked up again later. Reorder with ▲▼: a project you move is pinned there (📌, tap to let the leader rank it again). Remove with ✕, add from the list. A goal waits until the ones it needs are done.</p>
<h3>A settler (right)</h3><p>Needs: 50–80% is normal; below 50% they work worse; above 80% better, up to +20% at 100%. <b>Next</b> is their plan: ▲ moves a job earlier, <b>Do now</b> makes it their next order, <b>Later</b> puts off sleep or a meal. Until they have learned better they obey, even when it hurts them. <b>Beliefs</b> are what their mistakes have taught them, each held with a confidence: a mistake's harm raises it, more for a quick mind (INT), and a harm that shows only the next day counts only if they tie it to its cause (WIS and INT); a risk taken that costs nothing lowers it a little, so they can slide back into a mistake and learn it again. The confidence sets what the belief makes them do (how early they stop work, when they go to bed), and past ${Math.round(TUNE.b.refuse * 100)}% they refuse an order that repeats the mistake, and say why. <b>Thinking</b> is how they chose what they are doing: when a job ends they score everything they could do next, each need's urgency (low until the meter nears the line a lesson sets, then steep) times what the action would give it, times the hour's fit (meals at mealtimes, sleep near bedtime, washing by day), less the walk; and every job on the board, its hours a week (squashed, so a big project is not ten times a small one) times their fit for it (the attribute it wants: STR to chop and carry, INT for planks and building, DEX for rope and crafts, WIS for food), ×${TUNE.j.role} if it is their role's kind of work, times how well their own needs are met; and take one of the best few. Only a need past its line stops them mid-job.</p>
<h3>Chronicle (📜)</h3><p>The notable moments of the whole game, a day at a time: buildings finished, places found, beliefs learned and doubted, hurts, the leader's changes to the board, and your own nudges in italics. Every control you use is recorded with the moment it came, so a game replays exactly from its seed and those nudges.</p>
<h3>Phase 1</h3><p>Done when the camp has a fire, a lean-to, storage, a food store, a latrine, two huts, five beds and a tool bench, holds three days of food for five, and nobody has dropped below 50% on health, energy, food, water, mood or cleanliness for two days.</p>
<h3>Sky</h3><p>The real sky over an island at 15°S in the South Pacific, from 5 July 2027 on: each game day is the next date, so the moon runs through its phases. Drawn by zmh-sky from the XHIP star catalogue, the IAU constellation figures and JPL's planet elements.</p>
<p class="role">First draft. The land and the buildings are deliberately blocky for now.</p>
<button class="btn" id="ov-ok">Back to the island</button>`);
    $('#ov-ok').addEventListener('click', hideOverlay);
  }
  // the chronicle (E1): the bus's notable lines of the whole game, a day at a time, the latest day first;
  // a nudge (one of your own controls) in italics
  function showChronicle() {
    const sim = api.sim(), days = new Map();
    for (const e of sim.chronicle) { const c = clockOf({ t: e.t }), d = days.get(c.day) || []; d.push({ e, at: String(c.hour).padStart(2, '0') + ':' + String(c.minute).padStart(2, '0') }); days.set(c.day, d); }
    const body = [...days.keys()].sort((a, b) => b - a).map((d) => `<h3>Day ${d}</h3><ul class="chron">${days.get(d).map(({ e, at }) => `<li${e.type === 'nudge' ? ' class="nudge"' : ''}><span class="role">${at}</span> ${esc(e.text)}</li>`).join('')}</ul>`).join('');
    overlay(`<h1>Chronicle</h1>${body || '<p>Nothing yet.</p>'}<button class="btn" id="ov-ok">Back to the island</button>`);
    $('#ov-ok').addEventListener('click', hideOverlay);
  }
  function showSettings() {
    const g = api.graphics();
    overlay(`<h1>Settings</h1>
<p>Island seed: <b>${api.sim().seed}</b> · day ${clockOf(api.sim()).day} · ${latText(api.sim().place.latDeg)}</p>
<p><label>New island with seed <input id="seed-in" type="number" value="${Math.floor(Math.random() * 99999)}" style="width:110px;background:#141c16;color:var(--ink);border:1px solid var(--border);border-radius:5px;font:inherit;padding:2px 5px"></label></p>
<button class="btn" id="ov-new">Start a new island</button>
<h3>Graphics</h3>
<p><label>Level <select id="gfx-sel" style="background:#141c16;color:var(--ink);border:1px solid var(--border);border-radius:5px;font:inherit;padding:2px 5px">
${['high', 'medium', 'low'].map((v) => `<option value="${v}"${g.choice === v ? ' selected' : ''}>${v[0].toUpperCase() + v.slice(1)}</option>`).join('')}
</select></label></p>
<p class="role">High draws everything; Medium a little less; Low is for a slow phone: fewer pixels, fewer leaves on near trees and less detail sooner with distance, thin grass close in, a plainer ground and no loose stones.${g.url ? ` The link's <b>?flora=${g.url}</b> is in force until it is taken off the address.` : ''}</p>
<p><label><input type="checkbox" id="perf-chk"${api.perf() ? ' checked' : ''}> Show performance (frame rate, frame time, triangles drawn)</label></p>
<button class="btn alt" id="ov-ok">Back</button>`);
    $('#ov-ok').addEventListener('click', hideOverlay);
    $('#gfx-sel').addEventListener('change', (e) => api.setGraphics(e.target.value));
    $('#perf-chk').addEventListener('change', (e) => api.setPerf(e.target.checked));
    $('#ov-new').addEventListener('click', () => { const v = Math.max(1, Math.floor(+$('#seed-in').value) || 1); confirmNew(() => api.newGame(v), showSettings); });
  }
  // The status report the phone opens: what the camp has, then the call itself
  function showPhase1(sim) {
    const S = sim.settlers, built = sim.sites.filter((x) => x.done).map((x) => BUILDINGS[x.type].label);
    const logs = {}; for (const k in sim.stock) if (isLog(k)) logs[LOGS[k[0]].label] = (logs[LOGS[k[0]].label] || 0) + sim.stock[k];
    overlay(`<h1>Call the mainland</h1>
<p>Day ${sim.phase1.day}: phase 1 is done. The camp sleeps ${PHASE1_SLEEPS}, has three days of food in store and a tool bench, and everyone has stayed in good shape for two days running.</p>
<p><b>Built:</b> ${esc(built.join(', '))}<br><b>Logs in storage:</b> ${esc(Object.entries(logs).map(([k, n]) => n + ' ' + k).join(', ') || 'none')}<br><b>Water in the cask:</b> ${Math.round(sim.water || 0)} litres</p>
<p>${S.map((s) => `<b>${esc(s.name)}</b>: ${Object.values(s.beliefs).filter((b) => b.c >= TUNE.b.refuse).length} lessons believed, lowest ${Math.round(s.stats.lowest)}% (${s.stats.lowWhat})`).join('<br>')}</p>
<p class="role">The call asks for four more settlers, with rations, and a crate of tools for phase 2: ${CRATE_LIST}.</p>
<div style="display:flex;gap:12px;margin-top:20px"><button class="btn alt" id="ov-ok">Not yet</button><button class="btn" id="ov-call" style="margin-left:auto">Make the call</button></div>`);
    $('#ov-ok').addEventListener('click', hideOverlay);
    $('#ov-call').addEventListener('click', () => { api.input({ type: 'call' }); hideOverlay(); });
  }
  function showLoad(day, onGo, onNew) {
    overlay(`<h1>Colony Sim</h1><p>Your island is waiting on day ${day}.</p><button class="btn" id="ov-go">Continue</button><button class="btn alt" id="ov-new">New island</button>`);
    $('#ov-go').addEventListener('click', () => { hideOverlay(); onGo(); });
    $('#ov-new').addEventListener('click', () => confirmNew(onNew, () => showLoad(day, onGo, onNew)));
  }
  // Discarding an island asks first. "Keep" sits where the button that asked was (top left of the
  // card) and "Yes" at the far right of a row below the question, so a double tap keeps the island.
  function confirmNew(onYes, onBack) {
    overlay(`<h1>Start over?</h1>
<p>Are you sure you want to discard this island and start over? It cannot be brought back.</p>
<div style="display:flex;gap:12px;margin-top:28px"><button class="btn alt" id="ov-keep">No, keep this island</button><button class="btn" id="ov-yes" style="margin-left:auto">Yes, start over</button></div>`);
    $('#ov-keep').addEventListener('click', onBack);
    $('#ov-yes').addEventListener('click', () => { hideOverlay(); onYes(); });
  }
  ui.update = (project, nowReal, full) => { topbar(); if (full) { goals(); } settler(); bubbles(project, nowReal); };
  ui.refreshAll = () => { ui.parts = {}; ui.shown.clear(); $('#settler-body').innerHTML = ''; for (const [, o] of ui.bubbleEls) o.el.remove(); ui.bubbleEls.clear(); };
  ui.showPhase1 = showPhase1; ui.showLoad = showLoad; ui.hideOverlay = hideOverlay; ui.showInfo = showInfo;
  return ui;
}
