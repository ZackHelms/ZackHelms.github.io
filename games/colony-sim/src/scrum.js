// scrum.js — the leader's guidebook, the votes, and the morning scrum (phase 3, item 9a, step W3b-2).
//
// The CD's answers (2026-12-10; TODO.md § Colony Sim, item 9a, W3b, verbatim there), asked what moves the
// leader to build the shore cabins now that settlers acclimatize and no cabin sleeps cooler than a lean-to:
// wet, windy nights (W3b-1) and better beds. How many complaints: "Leader should prioritize the task list
// appropriately. The first complaint that can be solved via cabin is like one vote in favor of that as a task
// at the bottom of the list if it is just a comfort increase. If the issue is harming the settler the vote
// carries more weight (ie cabin is potentially a "need" not just a "want"). The tasks must be prioritized and
// potentially adjusted (like adding windows to a cabin) based on colony status overall." Consulting: "Talk when
// they next meet, plus a daily scrum meeting for the island leadership (original 4 and any other specialists
// not covered by orig 4) where issues are discussed and plans/tasks are ironed out (similar to an agile dev
// team scrum). Meet in the morning after sunrise or after standard "wake up/eat/bathroom" routine." Then: the
// scrum is the four founders and any newcomer whose trade they do not cover, at the shore fire after the
// morning routine, about 15 game minutes, anyone away missing it; and a need or a want: "Both. The more sleep
// it costs them the more weight the complaint holds. Each night this happens they complain on those mornings
// too."
//
// How it works:
//  - **The guidebook** (data.js GUIDE): an idea, the complaints it answers and the trade to ask. A complaint the
//    leader hears (sim.js heardGripe: noted, said in passing or at the scrum) that an idea answers is a vote
//    for it, weighed by the sleep the night cost (heardVote: 1 + lost / TUNE.voteLost, TUNE.needMult times that
//    from TUNE.needLost: a need), kept TUNE.voteDays. One that only adjusts it (hot nights: windows and a ridge
//    vent) is a vote for that adjustment, which never puts the idea on the board.
//  - **The board.** The first vote puts the idea's goal at the bottom of the board, once (taken off, it stays
//    off; the CD can put it back). The idea's own reason (the CD's "better beds") puts it there without waiting
//    for complaints once the camp is settled (phase 1 done and the food store at its target), worth
//    TUNE.ownVote.
//  - **The scrum** (scrumTick, every game minute): called once a day from TUNE.scrumFrom, once the leader is at
//    the shore fire and has eaten (or from TUNE.scrumLatest), for the leadership (leadershipOf) awake within
//    TUNE.scrumR of it; each comes when their own needs are seen to (brain.js nextWork's first job), sits at the
//    fire, and it begins once all have come or TUNE.scrumWait hours after the call; TUNE.scrumMins later it is
//    held (holdScrum): each says the complaint they have kept, the leader moves each idea to the place its
//    votes earn (rankIdea: up a place each TUNE.voteStep of weight from the bottom, never past food, a build
//    begun or phase 1's builds, and not up while food is short) and asks the trade about it, and it is over.
//  - **Consulting**: at the scrum, or when the leader next meets the trade (meetTrade, from sim.js social); the
//    architect's answer is the design (walls, beds, and windows and a vent if there were hot-night votes), and a
//    later hot-night vote adjusts it at a scrum. W3b-3 builds it.
// Saved: sim.ideas, sim.scrum, s.met (the day a settler last sat in a scrum); checked by checkScrum.
import { TUNE, GOALS, GUIDE, GUIDE_WHY, FOUNDERS, PHASE1_BUILDS } from './data.js';
import { hourOf, dayOf, event, say, goalDone, mealUnits, foodTarget, heardGripe } from './sim.js';
import { countOf } from './materials.js';

const HOUR = 3600, DAY = 86400;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const ASLEEP = new Set(['sleep', 'collapsed']);
const leaderOf = (sim) => sim.settlers.find((o) => o.role === 'leader') || sim.settlers[0];
const keyOf = (g) => g.k + '|' + g.side + '|' + g.at;

// The island's leadership: the founders, and any newcomer whose trade none of them has (the CD's answer)
export function leadershipOf(sim) {
  const titles = new Set(FOUNDERS.map((f) => f.title));
  return sim.settlers.filter((s) => s.founder || !titles.has(s.title));
}

/* ------------------------------ the votes ------------------------------ */
// A vote's weight: the sleep the night cost (the CD: "The more sleep it costs them the more weight"), doubled
// for a night that harmed them (a need, not a want)
export const voteWeight = (lost) => (1 + (lost || 0) / TUNE.voteLost) * ((lost || 0) >= TUNE.needLost ? TUNE.needMult : 1);
const ideaOf = (sim, id) => (sim.ideas[id] ??= { votes: [], placed: null, own: null, asked: null, design: null, rankedW: null });
const live = (sim, v) => sim.t - v.t < TUNE.voteDays * DAY;
// what an idea's votes weigh now (`use` 'for' puts it up the board; 'vents' adjusts its design), its own reason
// included
export function ideaWeight(sim, id, use = 'for') {
  const I = sim.ideas[id]; if (!I) return 0;
  let w = use === 'for' && I.own != null ? TUNE.ownVote : 0;
  for (const v of I.votes) if (v.use === use && live(sim, v)) w += v.w;
  return w;
}
// The complaint g, from s, heard by the leader: a vote for each idea in the guidebook that answers it or adjusts it
export function heardVote(sim, s, lead, g) {
  const key = keyOf(g);
  for (const id in GUIDE) {
    const B = GUIDE[id], use = B.answers.includes(key) ? 'for' : B.adjust[key] || null;
    if (!use) continue;
    const I = ideaOf(sim, id);
    I.votes = I.votes.filter((v) => live(sim, v));
    I.votes.push({ t: sim.t, sid: s.id, w: voteWeight(g.lost), use });
    if (use === 'for') placeIdea(sim, id, lead, B.placed);
  }
}
// The idea's goal at the bottom of the board, the first time (taken off, it stays off)
function placeIdea(sim, id, lead, words) {
  const I = ideaOf(sim, id), g = GUIDE[id].goal;
  if (I.placed != null || sim.goals.includes(g) || goalDone(sim, g)) return false;
  I.placed = sim.t; sim.goals.push(g);
  say(sim, lead, words, 'say');
  event(sim, lead, 'goal', lead.name + ' put ' + GOALS[g].label.toLowerCase() + ' at the bottom of the goals board.');
  return true;
}

// The idea a problem (kind|side|where) votes for, and how ('for' or the adjustment's name), or null (ui.js)
export function ideaFor(key) {
  for (const id in GUIDE) { const B = GUIDE[id]; if (B.answers.includes(key)) return { id, use: 'for' }; if (B.adjust[key]) return { id, use: B.adjust[key] }; }
  return null;
}
// An idea's line on the goals board: its votes, its own reason, and its design (ui.js)
export function ideaStatus(sim, id) {
  const I = sim.ideas[id] || { votes: [] }, n = I.votes.filter((v) => v.use === 'for' && live(sim, v)).length, w = ideaWeight(sim, id);
  const who = tradeOf(sim, id), D = I.design;
  return n + ' vote' + (n === 1 ? '' : 's') + (I.own != null ? ' and beds that sleep better' : '') + ', weighing ' + w.toFixed(1) + ' · ' +
    (D ? 'designed by ' + (who ? who.name : 'the ' + GUIDE[id].trade) + (D.vents ? ', windows and a ridge vent' : '') : 'to ask ' + (who ? who.name : 'the ' + GUIDE[id].trade));
}

/* ------------------------------ the board ------------------------------ */
// a build already under way (the same rule as a wish moving the pond cabin up: brain.js tellLeader)
const begun = (sim, g) => sim.sites.some((x) => x.goal === g && !x.done && (x.prog > 0 || countOf(x.have) > 0));
// a goal an idea is never moved past (the colony's state first: food, what is being built, phase 1's camp)
const holds = (sim, g) => {
  const G = GOALS[g]; if (!G || goalDone(sim, g)) return false;
  return !!G.food || begun(sim, g) || (!sim.phase1 && !!G.builds && G.builds.some((b) => PHASE1_BUILDS.includes(b)));
};
export const foodShort = (sim) => mealUnits(sim) < foodTarget(sim) * TUNE.scrumFoodHold;
// The place an idea's votes earn: from the bottom of the board, up one unfinished goal for each TUNE.voteStep of
// weight, stopping below anything it is never moved past; not above where it is while food is short. Moves it
// there and returns how many places it went up (down if negative), or null if it is not on the board
export function rankIdea(sim, id) {
  const g = GUIDE[id].goal, at = sim.goals.indexOf(g);
  if (at < 0 || goalDone(sim, g)) return null;
  const L = sim.goals.filter((q) => q !== g);
  // (just above the last unfinished goal it passes: never up among finished ones for nothing)
  let j = L.length, k = L.length, n = Math.floor(ideaWeight(sim, id) / TUNE.voteStep);
  while (j > 0 && n > 0) { const q = L[j - 1]; if (!goalDone(sim, q)) { if (holds(sim, q)) break; n--; k = j - 1; } j--; }
  if (foodShort(sim) && k < at) k = at;
  if (k === at) return 0;
  L.splice(k, 0, g); sim.goals = L;
  // places counted in unfinished goals passed
  const pass = (a, b) => sim.goals.slice(a, b).filter((q) => q !== g && !goalDone(sim, q)).length;
  return k < at ? pass(k, at + 1) : -pass(at, k + 1);
}

/* ------------------------------ consulting ------------------------------ */
// The settler the guidebook says to ask about an idea: a founder of the trade first
const tradeOf = (sim, id) => { const r = GUIDE[id].trade, q = sim.settlers.filter((o) => o.role === r); return q.find((o) => o.founder) || q[0] || null; };
// The leader brings the idea's problem up with the trade, and the answer is its design
function consult(sim, id, lead, who, scrum) {
  const B = GUIDE[id], I = ideaOf(sim, id), vents = ideaWeight(sim, id, 'vents') > 0;
  // the problem in the leader's words: the most voted complaint it answers, or the guidebook's own reason
  const by = {}; for (const g of sim.gripes) if (B.answers.includes(keyOf(g))) by[keyOf(g)] = (by[keyOf(g)] || 0) + 1;
  const top = Object.keys(by).sort((a, b) => by[b] - by[a])[0], why = top ? GUIDE_WHY[top] : B.own;
  I.asked = sim.t; I.design = { walls: true, beds: true, vents };
  say(sim, lead, B.ask(why, who.name), 'say');
  say(sim, who, B.answer(vents), 'say');
  event(sim, lead, 'consult', lead.name + ' asked ' + who.name + (scrum ? ' at the morning scrum' : '') + ' about ' + GOALS[B.goal].label.toLowerCase() + '; ' + who.name + ' will design them: walls, beds off the floor' + (vents ? ', windows that open and a ridge vent' : '') + '.');
}
// A hot-night vote since the design: the windows and the vent added to it (the CD's "adding windows to a cabin")
function adjust(sim, id, lead, who) {
  const I = sim.ideas[id];
  if (!I || !I.design || I.design.vents || !(ideaWeight(sim, id, 'vents') > 0)) return false;
  I.design.vents = true;
  say(sim, who, GUIDE[id].vents, 'say');
  event(sim, who, 'consult', who.name + ' added windows that open and a ridge vent to the design of ' + GOALS[GUIDE[id].goal].label.toLowerCase() + ', after the hot nights.');
  return true;
}
// "Talk when they next meet": the trade the leader still has to ask, near and awake (sim.js social)
export function meetTrade(sim, lead) {
  for (const id in sim.ideas) {
    const I = sim.ideas[id], g = GUIDE[id] && GUIDE[id].goal;
    if (!g || I.asked != null || !sim.goals.includes(g) || goalDone(sim, g)) continue;
    const who = tradeOf(sim, id);
    if (who && who !== lead && !ASLEEP.has(who.act) && dist(who, lead) < TUNE.wishR) consult(sim, id, lead, who, false);
  }
}

/* ------------------------------ the scrum ------------------------------ */
const settled = (sim) => !!sim.phase1 && mealUnits(sim) >= foodTarget(sim);
// Whether s is called to today's scrum and has not sat in it yet (brain.js nextWork: their first job). Not with
// anything in hand: a job that keeps its load through a need (the buckets to the showers) is finished first,
// or the scrum, cut short by a need of its own, would drop the load the job comes back for (soak, seed 1)
export function scrumFor(sim, s) {
  const S = sim.scrum, h = hourOf(sim);
  return !!S && !S.done && !s.carry && S.day === dayOf(sim) && S.who.includes(s.id) && s.met !== S.day && (s.ateAt >= sim.t - (h - 4) * HOUR || h >= TUNE.scrumLatest);
}
// at the fire for it (the scrum task's sitting step)
const sitting = (s) => s.task && s.task.kind === 'scrum' && s.act === 'sit';
// FX: sitting down at the fire for the scrum
export function scrumSit(sim, s) {
  const S = sim.scrum; if (!S || S.done) return;
  if (!S.sat.includes(s.id)) S.sat.push(s.id);
  if (s.id === leaderOf(sim).id && S.leadAt == null) S.leadAt = sim.t;
}
// UNTIL: sitting until the scrum is over (or an hour, whatever happens)
export function scrumOver(sim, s, st) { const S = sim.scrum; return !S || S.done || S.day !== dayOf(sim) || st.done >= st.mins * 60; }
export function scrumTick(sim) {
  const d = dayOf(sim), h = hourOf(sim), lead = leaderOf(sim), fire = sim.lay.fire;
  let S = sim.scrum;
  if (!S || S.day !== d) {
    if (h < TUNE.scrumFrom || !lead) return;
    if (h >= TUNE.scrumEnd) { sim.scrum = { day: d, t: sim.t, who: [], sat: [], start: null, done: true }; return; }   // none today
    if (ASLEEP.has(lead.act) || lead.aboard || dist(lead, fire) > TUNE.scrumR) return;
    // the leadership who slept at the shore (awake or not yet): each comes once they have eaten (scrumFor)
    const who = leadershipOf(sim).filter((o) => !o.aboard && dist(o, fire) <= TUNE.scrumR).map((o) => o.id);
    sim.scrum = S = { day: d, t: sim.t, who, sat: [], start: null, leadAt: null, done: false };
    say(sim, lead, 'Morning. Leadership to the fire when you have eaten.', 'say');
    const away = leadershipOf(sim).filter((o) => !who.includes(o.id)).map((o) => o.name);
    event(sim, lead, 'scrum', lead.name + ' called the morning scrum' + (away.length ? ' (' + away.join(', ') + ' away)' : '') + '.');
    return;
  }
  if (S.done) return;
  const here = S.who.filter((id) => sitting(sim.settlers[id]));
  if (S.start == null) {
    const all = here.length === S.who.length, late = S.leadAt != null && sim.t - S.leadAt >= TUNE.scrumWait * HOUR;
    if (here.includes(lead.id) && here.length >= 2 && (all || late)) S.start = sim.t;
    else if (sim.t - S.t >= 4 * HOUR || h >= TUNE.scrumEnd + 1) { S.done = true; event(sim, lead, 'scrum', 'No scrum this morning: too few came.'); }
    return;
  }
  // held with everyone who sat in it (one who stepped away for a need and came back, or did not, was there)
  if (sim.t - S.start >= TUNE.scrumMins * 60) { const ids = S.who.filter((id) => S.sat.includes(id)); holdScrum(sim, ids); S.done = true; S.held = ids; }
}
// The scrum itself: the complaints kept, the ideas weighed and moved, the trades asked
export function holdScrum(sim, ids) {
  const lead = leaderOf(sim), there = ids.map((id) => sim.settlers[id]);
  for (const s of there) s.met = sim.scrum ? sim.scrum.day : dayOf(sim);
  event(sim, lead, 'scrum', 'Morning scrum at the fire: ' + there.map((s) => s.name).join(', ') + '.');
  for (const s of there) if (s.gripe && s !== lead) { heardGripe(sim, s, lead, s.gripe, true); delete s.gripe; }
  for (const id in GUIDE) {
    const B = GUIDE[id], I = ideaOf(sim, id), g = B.goal;
    // the guidebook's own reason, once the camp is settled (the CD's "better beds")
    if (I.own == null && settled(sim) && I.placed == null && !sim.goals.includes(g) && !goalDone(sim, g)) {
      I.own = sim.t; placeIdea(sim, id, lead, B.own + ' ' + B.placed);
    } else if (I.own == null && settled(sim)) I.own = sim.t;
    if (!sim.goals.includes(g) || goalDone(sim, g)) continue;
    // moved only when its weight has changed since the last time (the CD may have placed it by hand)
    const w = ideaWeight(sim, id);
    if (I.rankedW == null || Math.abs(w - I.rankedW) > 1e-9) {
      const before = sim.goals.indexOf(g), up = rankIdea(sim, id);
      I.rankedW = w;
      if (up > 0) {
        say(sim, lead, (GUIDE_WHY[topKey(sim, B)] || B.own) + ' ' + GOALS[g].label + ' go up the board.', 'say');
        event(sim, lead, 'goal', 'At the morning scrum ' + lead.name + ' moved ' + GOALS[g].label.toLowerCase() + ' up ' + up + ' place' + (up === 1 ? '' : 's') + ', to ' + (sim.goals.indexOf(g) + 1) + ' (votes weighing ' + w.toFixed(1) + ').');
      } else if (up < 0) event(sim, lead, 'goal', 'At the morning scrum ' + lead.name + ' moved ' + GOALS[g].label.toLowerCase() + ' down ' + -up + ', its votes fading (' + w.toFixed(1) + ').');
      else if (foodShort(sim) && Math.floor(w / TUNE.voteStep) > 0 && before >= 0) say(sim, lead, 'Food first. ' + GOALS[g].label + ' wait.', 'say');
    }
    const who = tradeOf(sim, id);
    if (who && who !== lead && there.includes(who)) { if (I.asked == null) consult(sim, id, lead, who, true); else adjust(sim, id, lead, who); }
  }
}
const topKey = (sim, B) => { const by = {}; for (const g of sim.gripes) if (sim.t - g.t < TUNE.voteDays * DAY && B.answers.includes(keyOf(g))) by[keyOf(g)] = (by[keyOf(g)] || 0) + 1; return Object.keys(by).sort((a, b) => by[b] - by[a])[0]; };

/* ------------------------------ saves ------------------------------ */
export function checkScrum(o, bad) {
  const num = (v) => Number.isFinite(v), opt = (v) => v == null || num(v);
  if (o.ideas != null) {
    if (typeof o.ideas !== 'object' || Array.isArray(o.ideas)) bad('ideas');
    for (const id in o.ideas) {
      const I = o.ideas[id];
      if (!GUIDE[id] || !I || !Array.isArray(I.votes) || !I.votes.every((v) => v && num(v.t) && Number.isInteger(v.sid) && num(v.w) && v.w > 0 && (v.use === 'for' || v.use === 'vents'))) bad('idea ' + id);
      if (![I.placed, I.own, I.asked, I.rankedW].every(opt)) bad('idea times ' + id);
      if (I.design != null && !(typeof I.design === 'object' && ['walls', 'beds', 'vents'].every((k) => typeof I.design[k] === 'boolean'))) bad('idea design ' + id);
    }
  }
  if (o.scrum != null) {
    const S = o.scrum, ints = (a) => Array.isArray(a) && a.every(Number.isInteger);
    if (!(Number.isInteger(S.day) && num(S.t) && ints(S.who) && ints(S.sat) && opt(S.start) && opt(S.leadAt) && typeof S.done === 'boolean' && (S.held == null || ints(S.held)))) bad('scrum');
  }
  for (const s of o.settlers) if (s.met != null && !Number.isInteger(s.met)) bad('settler met');
}
