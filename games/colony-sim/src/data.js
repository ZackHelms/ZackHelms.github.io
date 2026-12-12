// data.js — every number and every written thing the simulation reads.
// Tuned by headless runs (tools/run.mjs); see .claude/colony-sim.md § Measured.
import { costOf } from './structures.js';

export const TUNE = {
  // per game hour
  energyWork: 3.6, energyLight: 2.6, energyIdle: 1.7,
  hungerAwake: 3.6, hungerSleep: 1.4,
  // (bladder and bowel slowed for step E2, 2026-12-11: a settler now goes between jobs, at about 60-70%, not at
  // the line, and the CD's two pees and one poo a day are kept by the rate; were 6.2/1.6 and 3.3/1.2)
  bladderAwake: 4.1, bladderSleep: 1.05,
  bowelAwake: 2.0, bowelSleep: 0.72,
  cleanAwake: 0.32, cleanDirty: 0.62, cleanSleep: 0.15,
  moodRate: 3,
  healIdle: 0.8, healSleep: 1.6, healWork: 0.25,
  // sleep: energy per hour and the cap each place allows
  sleep: { bed: [12, 100], leanto: [11.5, 96], hut: [10, 92], ground: [8, 72], wild: [6, 50] },
  // a night past a settler's tolerance of heat or cold (item 9a, W2; comfort.js): each degree past it, now,
  // takes restCapPerDeg off the energy the place lets them sleep up to and restRatePerDeg off how fast they
  // get it (never below restRateFloor of it); the day after, mood aims badNightMoodPerDeg lower for each
  // degree the night was past it on average (at most badNightMoodMax) for badNightHours. A complaint not said
  // to the leader within gripeDays is forgotten; the leader keeps what was said gripeKeepDays. The felt
  // temperature is read every feltStep seconds. Assumed, not decided: every number
  restCapPerDeg: 2.5, restRatePerDeg: 0.04, restRateFloor: 0.4,
  badNightMoodPerDeg: 1.5, badNightMoodMax: 10, badNightHours: 12,
  gripeDays: 7, gripeKeepDays: 30, feltStep: 600,
  // rain on a sleeper (item 9a, W3b-1): rests as if wetDegPerMm degrees past their tolerance a millimetre an
  // hour (at most wetDegMax); a night rained on wetNightH hours or more is complained of; a sleeper lies matH
  // over the ground. Assumed, not decided: every number
  wetDegPerMm: 2, wetDegMax: 6, wetNightH: 0.5, matH: 0.25,
  // the shore cabins' windows (item 9a, W3c): set otherwise only if that sleeps at least windowGain degrees better,
  // summed over the sleepers; a sleeper gets up to see to them at most once in windowGap hours of a night.
  // Assumed, not decided
  windowGain: 0.5, windowGap: 2,
  meal: 36, berry: 5, rawFish: 10,
  peeAt: 40, pooAt: 34,
  wakeHour: 6, latestWake: 9,
  injuryPerHour: 0.012,
  toolWear: 1.4, toolFloor: 50, toolFix: 60,
  spoil: { berries: 3, meat: 1.2, fish: 1, meal: 2, dried: 10 },     // days, outside the food store
  spoilStored: { berries: 5, meat: 2, fish: 1.6, meal: 5, dried: 14 },
  mealsPerDay: 2,
  foodGoalDays: 3,
  startMeals: 6,
  bushRegrowDays: 3,
  trapCatchPerDay: 0.45,
  fishPerHour: 1.8,
  // what is kept in storage beyond what the builds need (logs by class, so there is always wood
  // to hand): a gatherer with nothing else to do cuts until the stack holds this much. No large
  // logs kept: only the seats are built of them, and they ask for their own
  logBuffer: { L: 0, M: 6, S: 10, K: 24 },
  // sitting on bare ground (before the log seats): cleanliness lost per hour, soreness gained per
  // minute sat and lost per hour up, and the minutes a day that make it a lesson
  groundDirty: 2.5, soreFade: 40, groundLesson: 60,
  stepHours: 0.08,
  pierPartHours: 0.2,   // working hours a part of the pier, on average (assumed, not decided)
  planksPerLog: 3,      // planks ripped from a large 4 ft log (30 cm across: 25 x 4 cm boards, assumed)
  pierFish: 1.6,        // the catch from the pier's end against the shore's (deeper water, assumed)   // working hours a tread of the steps up the scarp (assumed, not decided)
  // trodden ground: wear a 2 m cell gains per metre walked across it (25 crossings of a cell wear
  // it bare), and the share of its wear the grass takes back each day it is left alone
  wearPerM: 0.02, wearRegrowDay: 0.1,
  // thirst (the CD, 2026-12-08: a thirst meter, full to empty in about two days, faster working hard;
  // at 0 a collapse, as hunger). Water a point of the meter takes (0.05 L: about 2.4 L a day), the
  // cask by the fire (zmh-materials' caskMesh holds 50 L) and what the rowboat lands in it (assumed,
  // not decided: 30 L with the founders, filled by the call's boat). The still (the CD: sea water
  // boiled, the steam caught on an angled leaf that drips into a container; here the cask itself, the
  // pot on a hearth at the fire's edge: zmh-materials' stillMesh({ into: 'cask' })): the pot (5.75 L of
  // sea water) boils by itself, making stillRate litres an hour of fresh water from stillSea times that
  // of sea water, until it is dry; someone fills it at the sea, from 06:00 to stillUntil, when what it
  // will make fits in the cask (brain.js stillWanted) (assumed, not decided, all of it)
  thirstAwake: 2.4, thirstSleep: 1.2, thirstHeavy: 1.3,
  litrePerThirst: 0.05, caskL: 50, startWater: 30,
  stillRate: 1.5, stillSea: 1.25, potL: 5.75, stillUntil: 20,
  // The camp by the pond (phase 3, 8a): a settler who slept rough there last night goes home to bed under
  // roughE energy, unless under roughWalkE, too tired for the walk (brain.js nightCamp; assumed, not decided)
  roughE: 55, roughWalkE: 25,
  // Buckets (phase 2 step 7b; the CD, 2026-12-08: coopered of planks and rope by the architect, one in
  // each hand, anyone fetches; "one pair of buckets initially", more when the leader sees a need; pond
  // water fetched only when the camp's state calls for it, the stills being the usual way). Assumed,
  // not decided: a bucket of one plank and one length of rope, filled to 10 L (12.7 to the rim), more
  // buckets a pair at a time to 8 when two trips to the pond in 3 days had none to carry.
  bucketL: 10, bucketsFirst: 2, bucketsMax: 8,
  // the shower stalls (phase 3, item 8b-ii; the CD's answers, 2026-12-08: the bather fills the tub with a
  // pair of buckets from the pond, one fill is one shower, quick, 100% clean and +5 mood): a tub holds
  // two buckets (zmh-materials' tub is of two buckets), the water runs showerMins game minutes; a pair of
  // buckets is kept at the stalls (within stallNear metres of them) once they are built. Assumed, not
  // decided: the minutes, the litres, the pair kept there.
  tubL: 20, showerMins: 15, showerMood: 5, stallNear: 30,
  // the cabin by the pond (phase 3, item 8c-i; the CD's answers, 2026-12-09: "Demand based ... leader
  // observes and identifies the need for new lodgings and adds it to the task board. Also other settlers
  // might wish they had a cabin there and mention it to the leader which either gets it on the leaders radar
  // (if not already there) or increases the perceived priority for it"): the leader counts the nights slept
  // rough by the pond fire: since E3a, the sleep they lost (colony.js), each wish said to the leader counting
  // TUNE.c.wishH hours more; a settler waking from a night out there makes the wish, at most once in cabinDays,
  // and says it to the leader within wishR metres while it is fresh (TUNE.c.days). Assumed, not decided.
  cabinDays: 7, wishR: 6,
  // a haul interrupted by a need sets its load down and comes back for it (item 8c-i½), unless it is on its
  // last leg and that is this many game seconds or less at the carrying pace. Assumed, not decided.
  haulFinish: 15 * 60,
  // the morning scrum, the guidebook and the votes (item 9a, W3b-2; scrum.js). The CD's rule: every night past
  // a settler's tolerance that cost them sleep is complained of that morning; a night that cost gripeLost energy
  // or more counts. A complaint the guidebook answers is a vote of weight 1 + lost / voteLost, needMult times
  // that when the night cost needLost or more (a need, harming them, not only a want), kept voteDays (since E3a
  // they shape the design and the board's text; the hours of sleep lost rank the cabins: colony.js).
  // The scrum: called from scrumFrom, the leader awake at the shore
  // fire, not after scrumEnd, for the leadership who slept at the shore (within scrumR m of its fire); each comes
  // once they have eaten (or from scrumLatest); it starts when everyone called is sitting there, or scrumWait
  // hours after the leader sat with whoever is, and lasts scrumMins minutes. Assumed, not decided: every number
  gripeLost: 1, voteLost: 10, needLost: 15, needMult: 2, voteDays: 14,
  scrumFrom: 6, scrumLatest: 8.5, scrumEnd: 10.5, scrumR: 120, scrumWait: 0.5, scrumMins: 15,
  // the utility AI (utility.js; ADR 0002, step E2): the job's flat duty score; idling's; how much a game hour
  // of walking takes off a score; a gain of gainUnit points is a full answer to a need; the schedule's
  // multipliers (a mealtime, another settler eating at the fire, the night and the day for sleep) and the
  // least a critical need's schedule can be; the noise (+/-) and the pick among the top pickTop within
  // pickNear of the best; the lines where mood and health want a rest. Assumed, not decided: every number
  // beliefs (step E4a; beliefs.js). Assumed, not decided: all of it. rate: how far one test moves a belief at
  // INT 12 (rateInt more a point of INT, between rateMin and rateMax; at 0.5 a single harm, realized, takes a
  // settler of INT 12 or more from nothing to the line, as one lesson learned did); calm: a risk that cost nothing
  // moves it that share of a harm's step, the other way; refuse: the confidence past which a settler refuses
  b: { rate: 0.5, rateInt: 0.04, rateMin: 0.25, rateMax: 0.7, calm: 0.15, refuse: 0.5 },
  u: { duty: 0.15, idle: 0.02, travel: 0.03, gainUnit: 25, mealtime: 3, company: 1.3, night: 4, day: 0.25, critFloor: 0.25, noise: 0.02, pickTop: 3, pickNear: 0.8, restMood: 32, restHealth: 35 },
  // the colony brain's first tier (E3a, colony.js): the leader's statistics and projects. Places: the camp within
  // campR of the fire, the pond or a fruit patch within poiR of it (the pond's edge); a walk home counts toward a
  // camp by the pond when it began within outR of the pond's edge; the statistics kept `days` days; a project
  // proposed at `propose` settler-hours a week. Assumed, not decided: all of it.
  // explore: the hours a week the leader gives exploring (the island past the beach unknown: a reason from the leader's
  // guidebook, not a statistic); bucketsOwn the first pair's (fresh water found, the CD's brief); stepsOwn the
  // steps' (the land above the falls only the long way round), pondCampOwn the camp by the pond's (the best water
  // on the island half a day's walk away), each with the hours it is measured to win back on top; a wish for a
  // cabin by the pond wishH hours; a shower saves showerSave of the time a wash takes; a trip to the pond for
  // water with no bucket shortH; the review at reviewAt when no scrum held it. A lean-to nobody sleeps under (W3d)
  // wins back the cutting and carrying its logs would cost, logH a log, and the rolling of its rope, ropeH a length.
  c: { campR: 30, poiR: 30, outR: 120, days: 7, propose: 4, explore: 6, bucketsOwn: 5, stepsOwn: 4, pondCampOwn: 4, wishH: 2, showerSave: 0.5, shortH: 1.5, reviewAt: 11, logH: 0.5, ropeH: 0.5 },
  // taking a building down (W3d: the lean-tos) takes downFrac of the hours it took to build, at the same rates
  // (assumed, not decided)
  downFrac: 0.4,
  // the job board (E3b, brain.js jobBoard, utility.js jobOption). A job's score: `job` x need x fit x role x met,
  // the need h / (h + `half`) of its settler-hours a week h; the fit 1 + fitPer x (the attribute - fitMid), within
  // fitMin..fitMax; `role` for a role's own kind of work; met 1 - metK x the worst urgency of their own needs (at
  // most 1). Needs: the camp's builds `camp` h for the first unfinished, x `campStep` each after; a pinned goal
  // `pin` x the most needed under it; anything on the board at least `floor`; a build `crowd` less for each settler
  // already on it; water for the cask `water`; the stalls' buckets `stall`; cooking at a mealtime `cook`; drying
  // `dry`; a word with someone low `cheer`; sharpening `maintain`; tidying `tidy`; the first trip inland `explore`;
  // a look from above the falls `lookout`; logs for the stack's buffer alone `buffer`; food `food` x (foodMax - the
  // store / its target) within foodMin..foodMax. Assumed, not decided: every number.
  j: { job: 0.2, half: 10, fitPer: 0.05, fitMid: 13, fitMin: 0.7, fitMax: 1.3, role: 1.3, metK: 0.5, camp: 24, campStep: 0.85, pin: 1.1, floor: 1, crowd: 0.6, water: 40, stall: 8, cook: 30, dry: 6, cheer: 8, maintain: 10, tidy: 5, explore: 30, lookout: 3, buffer: 3, food: 40, foodMin: 0.05, foodMax: 1 },
};
// Where the water is kept and boiled, in the camp's frame (metres toward the interior, to the right of
// the fire; assumed, not decided): the cask in the gap between the log seats to the fire's left; the
// stills' pots on their hearth stones at the fire's edge (rims STILL_RIM up: a cask's mouth wants 0.41
// m or more), each 0.72 m from the cask (zmh-materials' VESSELS.still.reach) and 0.4 rad either side of
// the line to the fire, so both leaves drip into the one cask (the second pot comes in the call's
// crate: brain.js potsOf); where the one filling a pot squats to set it on, beside it on the side away
// from the other; and where a settler stands to drink, on the cask's far side from the stills
// (standing by the cask's near side put them through the leaf); where one pours a bucket into it, the
// cask's mouth zmh-anim's POUR.ahead in front; and where the buckets stand, a pair either side of that.
const CASK_AT = [0, -1.57], POT_ARC = 0.4, STILL_REACH = 0.72;
const potAt = (k) => [k * STILL_REACH * Math.sin(POT_ARC), CASK_AT[1] + STILL_REACH * Math.cos(POT_ARC)];
export const WATER_AT = { cask: CASK_AT, pots: [potAt(1), potAt(-1)], tends: [[1, potAt(1)[1]], [-1, potAt(-1)[1]]], drink: [0, -2.2], pour: [0, CASK_AT[1] - 0.45],
  bucket: (k) => [(k & 1 ? 1 : -1) * (0.42 + 0.34 * (k >> 1)), CASK_AT[1] - 0.42] };
export const STILL_RIM = 0.45;

// look.body names the zmh-anim library preset each founder's skinned body is built from
// (bodies.js); colours and height come from the rest of the look.
// The founders (CD: a leader, a gatherer, a hunter and an architect, chosen by the
// expedition's backers for a well-rounded set of skills). Immortal, with perseverance.
export const FOUNDERS = [
  {
    id: 0, name: 'Ada', role: 'leader', title: 'Leader',
    attrs: { STR: 10, DEX: 11, CON: 12, INT: 15, WIS: 16, CHA: 16 },
    strengths: ['Sees the critical path', 'Keeps people talking', 'Good cook'],
    weaknesses: ['Takes on too much herself', 'Weak swimmer'],
    prefs: ['Coffee at dawn', 'Everyone eating together', 'A tidy camp'],
    goals: ['Bring all four through the first season', 'Have the camp ready for newcomers'],
    fears: ['Losing someone on her watch', 'Deep water'],
    tol: { cold: 18, hot: 29, note: 'Sleeps badly when it is too hot or too cold' },
    look: { body: 'tunic', skin: '#c99a76', hair: '#3b2a1f', hairStyle: 'bun', beard: false, shirt: '#2f6f8f', pants: '#4a4237', boots: '#3a2a1c', hat: null, height: 1.0, width: 0.97 },
  },
  {
    id: 1, name: 'Bram', role: 'gatherer', title: 'Gatherer',
    attrs: { STR: 16, DEX: 12, CON: 16, INT: 11, WIS: 12, CHA: 10 },
    strengths: ['Strong and tireless', 'Fells a tree fast', 'Carries more'],
    weaknesses: ['Pushes on when he should stop', 'Impatient with planning'],
    prefs: ['Working outdoors', 'A big dinner', 'Sleeping by the fire'],
    goals: ['A woodpile that never runs low', 'A proper axe of his own one day'],
    fears: ['Being idle', 'Heights'],
    tol: { cold: 13, hot: 34, note: 'Sleeps through heat and cold' },
    look: { body: 'workwear', skin: '#7a4e2d', hair: '#151010', hairStyle: 'short', beard: true, shirt: '#a0452d', pants: '#3d4a5c', boots: '#2b211a', hat: null, height: 1.06, width: 1.12 },
  },
  {
    id: 2, name: 'Kit', role: 'hunter', title: 'Hunter',
    attrs: { STR: 12, DEX: 16, CON: 13, INT: 12, WIS: 15, CHA: 11 },
    strengths: ['Reads tracks and weather', 'Patient with traps', 'Knows edible plants'],
    weaknesses: ['Roams too far', 'Forgets to eat while out'],
    prefs: ['Dawn and dusk', 'Quiet', 'Fish over meat'],
    goals: ['Three days of food in store', 'Find fresh water inland'],
    fears: ['Being lost after dark', 'Snakes'],
    tol: { cold: 15, hot: 29, note: 'Likes a cool night; a hot one means little sleep' },
    look: { body: 'ranger', skin: '#e0b48e', hair: '#a8642a', hairStyle: 'pony', beard: false, shirt: '#4f6b34', pants: '#5b4a33', boots: '#3d2e20', hat: '#6b5a3a', height: 0.96, width: 0.95 },
  },
  {
    id: 3, name: 'Ines', role: 'architect', title: 'Architect',
    attrs: { STR: 12, DEX: 15, CON: 12, INT: 16, WIS: 13, CHA: 12 },
    strengths: ['Designs and builds', 'Measures twice', 'Steady hands'],
    weaknesses: ['Perfectionist: slow to call a job done', 'Hates being dirty'],
    prefs: ['Straight lines', 'A clean shirt', 'Quiet evenings'],
    goals: ['A hut for everyone before the rains', 'A real workshop'],
    fears: ['Fire getting loose', 'The dark'],
    tol: { cold: 20, hot: 32, note: 'Feels the cold at night' },
    look: { body: 'castaway', skin: '#a8754f', hair: '#1c1612', hairStyle: 'long', beard: false, shirt: '#d8c9a3', pants: '#2c3e50', boots: '#4a3322', hat: null, height: 1.0, width: 0.96 },
  },
];

// How warm or cool each settler likes a night (item 9a, W2; the CD, 2026-12-10: "Each settler has a temperature
// tolerance. Some prefer it warmer, some prefer it colder, some tolerate very hot or very cold, some are very
// sensitive to temp extremes"): the felt temperature (zmh-weather's apparent temperature, deg C) they sleep
// well between. The founders' are written above, by the CD's call (each the same on every island: the leader
// sensitive to both, the gatherer hardy, the hunter liking it cool, the architect warm); each newcomer's is
// drawn from the seed within TOL_RANGE (comfort.js toleranceOf). On this scale a muggy night at the equator
// feels about 28 deg in the open and 30 under a lean-to (the air 25-26), so a typical edge is 17 and 31.
// Assumed, not decided: every number
export const TOL_RANGE = { cold: [15, 20], hot: [29, 33] };

// The four who come on the boat when the leader calls the mainland after phase 1 (CD, 2026-12-05:
// "call in additional settlers (4)"). Their names, roles and looks are assumed.
export const NEWCOMERS = [
  {
    id: 4, name: 'Dov', role: 'gatherer', title: 'Woodcutter',
    attrs: { STR: 15, DEX: 11, CON: 15, INT: 10, WIS: 11, CHA: 11 },
    strengths: ['Knows a saw', 'Steady pace'], weaknesses: ['New to island life'],
    prefs: ['Early starts'], goals: ['Planks for proper walls'], fears: ['Storms'],
    look: { body: 'workwear', skin: '#b5835a', hair: '#5a3b22', hairStyle: 'short', beard: true, shirt: '#6b5a2e', pants: '#3a3f4a', boots: '#2e2219', hat: null, height: 1.03, width: 1.06 },
  },
  {
    id: 5, name: 'Esme', role: 'hunter', title: 'Forager',
    attrs: { STR: 11, DEX: 15, CON: 12, INT: 13, WIS: 14, CHA: 12 },
    strengths: ['Sharp eyes', 'Good with snares'], weaknesses: ['New to island life'],
    prefs: ['Quiet mornings'], goals: ['A garden'], fears: ['Deep water'],
    look: { body: 'ranger', skin: '#8a5a3a', hair: '#24170f', hairStyle: 'pony', beard: false, shirt: '#7a3f5a', pants: '#4a4033', boots: '#3a2a1c', hat: null, height: 0.97, width: 0.95 },
  },
  {
    id: 6, name: 'Fenn', role: 'architect', title: 'Carpenter',
    attrs: { STR: 13, DEX: 15, CON: 12, INT: 14, WIS: 12, CHA: 11 },
    strengths: ['Planes a board true', 'Patient'], weaknesses: ['New to island life'],
    prefs: ['A clean bench'], goals: ['A workshop with walls'], fears: ['Fire'],
    look: { body: 'castaway', skin: '#d9a77f', hair: '#8a7a5a', hairStyle: 'short', beard: false, shirt: '#3f5f6f', pants: '#2f3a2a', boots: '#4a3322', hat: null, height: 1.02, width: 1.0 },
  },
  {
    id: 7, name: 'Gus', role: 'gatherer', title: 'Mason',
    attrs: { STR: 16, DEX: 11, CON: 15, INT: 11, WIS: 12, CHA: 10 },
    strengths: ['Splits stone clean', 'Strong back'], weaknesses: ['New to island life'],
    prefs: ['Hot food'], goals: ['Gravel for the footings'], fears: ['Heights'],
    look: { body: 'tunic', skin: '#5e3b24', hair: '#0f0c0a', hairStyle: 'bun', beard: true, shirt: '#8f6f3f', pants: '#3d4a5c', boots: '#2b211a', hat: null, height: 1.05, width: 1.1 },
  },
];
export const ARRIVAL_RATIONS = 24;           // dried meals the boat brings (assumed)
export const ARRIVAL_HOURS = 3;              // game hours from the call to the rowboat setting out (assumed)
// The rowboat's rower (the CD, 2026-12-07: "one person always on the boat rowing"), not a settler: a
// boatman from the mainland who rows every trip. The look is assumed.
export const ROWER = { name: 'The boatman', look: { body: 'workwear', skin: '#a8774f', hair: '#7a7a74', hairStyle: 'short', beard: true, shirt: '#2c3e57', pants: '#3b3a36', boots: '#2a1f17', hat: '#23344a', height: 1.0, width: 1.04 } };

// Tools (CD): one indestructible set whose effectiveness wears from 100% to 50%. The crate the boat
// brings (CD) adds a sledgehammer, a hand planer and large saws for phase 2, and (the CD's phase 2
// brief, 2026-12-07) a brace and bit (the hand drill), a twist tiller, a rake and a tamper for the pier
// and the paths: zmh-3d's hand tools v2, worked with zmh-anim's drill, till, rake and tamp. CRATE_LIST
// is how the call and the landing name them.
// how deep the sea is where a settler washes: zmh-anim's bathe move stands in water WATER_Y (0.55 m)
// deep, so the bath spot is where the sea floor is that far under the surface (y = 0). The CD's call,
// 2026-12-06: wade into the sea
export const BATH_DEPTH = 0.55;
export const TOOLS = ['axe', 'pick', 'hammer', 'knife', 'spear'];
export const CRATE_TOOLS = ['sledge', 'planer', 'saw', 'brace', 'tiller', 'rake', 'tamper'];
export const CRATE_LIST = 'a sledgehammer, a hand planer, large saws, a brace and bit, a twist tiller, a rake and a tamper';

// Buildings; f = metres toward the island's interior from the campfire, r = metres to its right.
// What each costs is counted off its parts (structures.js), never written here.
const B = (o, type) => ({ ...o, cost: costOf(type) });
export const BUILDINGS = {
  campfire: B({ label: 'Campfire', hours: 1.5, f: 0, r: 0, size: [1.8, 1.8, 0.5] }, 'campfire'),
  seats: B({ label: 'Log seats', hours: 2.0, f: 0, r: 0, size: [5.6, 5.6, 0.5] }, 'seats'),
  leanto: B({ label: 'Lean-to', hours: 5.0, f: 7, r: -9, size: [5, 3, 1.8], sleeps: 4, sleep: 'leanto' }, 'leanto'),
  leanto2: B({ label: 'Newcomers\' lean-to', hours: 3.0, f: 15, r: -5, size: [2.6, 3, 1.8], sleeps: 2, sleep: 'leanto' }, 'leanto2'),
  leanto3: B({ label: 'Second newcomers\' lean-to', hours: 3.0, f: 15, r: 5, size: [2.6, 3, 1.8], sleeps: 2, sleep: 'leanto' }, 'leanto3'),
  storage: B({ label: 'Storage', hours: 3.0, f: 6, r: 10, size: [2.6, 3, 1.2] }, 'storage'),
  foodstore: B({ label: 'Food store', hours: 6.5, f: -6, r: 9, size: [2.6, 2.6, 2.6] }, 'foodstore'),
  latrine: B({ label: 'Latrine', hours: 3.0, f: 24, r: 18, size: [1.6, 1.6, 1.8] }, 'latrine'),
  toolbench: B({ label: 'Tool bench', hours: 4.0, f: -5, r: -9, size: [2.4, 0.6, 0.82] }, 'toolbench'),
  dryrack: B({ label: 'Drying rack', hours: 3.0, f: -9, r: 1, size: [2.4, 1, 1.7] }, 'dryrack'),
  // far from camp, where steps.js finds the flight: no slot; its hours go by its treads (TUNE.stepHours)
  steps: B({ label: 'Steps up the scarp', hours: 0, size: [1.2, 40, 20] }, 'steps'),
  // off the landing beach, where pier.js finds the place: no slot; its hours go by its parts (TUNE.pierPartHours)
  pier: B({ label: 'Pier', hours: 0, size: [1.2, 10, 1] }, 'pier'),
  // from camp to a point of interest, where paths.js finds the way: no slot; its hours go by its
  // stretches and their stages (paths.js STAGE)
  path: B({ label: 'Path', hours: 0, size: [1, 1, 0.2] }, 'path'),
  // the camp by the pond's fire (phase 3, item 8a): no slot; where it goes is the island's (sim.js pondCampOf)
  pondfire: B({ label: 'Campfire by the pond', hours: 1.5, size: [1.8, 1.8, 0.5] }, 'pondfire'),
  // the camp by the pond's three shower stalls (phase 3, item 8b-i): where sim.js showersOf finds room, no slot;
  // `fed`: work for a fed camp, held with the paths while the food store is low (brain.js pathsOn): 150
  // things carried 370 m out took the camp's food to nothing on every seed until it was (soak, 2026-12-09)
  showers: B({ label: 'Three shower stalls', hours: 12, size: [4.2, 1.9, 2.6], fed: true }, 'showers'),
  // the camp by the pond's cabin (phase 3, item 8c-i): where sim.js cabinOf finds room, no slot; fed, as
  // the stalls are (work far out, held while the food store is low). Assumed, not decided: its hours
  pondcabin: B({ label: 'Cabin by the pond', hours: 20, size: [3.05, 4.88, 3.3], fed: true }, 'pondcabin'),
  // a cabin at the shore camp (item 9a, W3b-3; E3a): the pond's cabin, where sim.js shoreCabinsOf finds room; fed,
  // as the pond's is (assumed, not decided: a comfort build waits for a fed camp; slept in from W3c)
  shorecabin: B({ label: 'Cabin at the shore', hours: 20, size: [3.05, 4.88, 3.3], fed: true }, 'shorecabin'),
};
// Where people sleep, in order: settler i sleeps in the first building of this list with room
// for them counting from the first settler (the founders in the big lean-to, the newcomers two to
// each of the small ones)
export const SLEEP_ORDER = ['leanto', 'leanto2', 'leanto3'];

// Colony goals the leader works from (CD: goals board, control A).
export const GOALS = {
  campfire: { label: 'Campfire', builds: ['campfire'], prereq: [] },
  leanto: { label: 'Lean-to shelter', builds: ['leanto'], prereq: ['campfire'] },
  storage: { label: 'Storage area', builds: ['storage'], prereq: ['campfire'] },
  food3: { label: '3 days of food', food: true, prereq: [] },
  foodstore: { label: 'Food store', builds: ['foodstore'], prereq: ['campfire'] },
  latrine: { label: 'Latrine', builds: ['latrine'], prereq: ['campfire'] },
  toolbench: { label: 'Tool bench', builds: ['toolbench'], prereq: ['campfire'] },
  leanto2: { label: "Newcomers' lean-to", builds: ['leanto2'], prereq: ['leanto'] },
  leanto3: { label: "Second newcomers' lean-to", builds: ['leanto3'], prereq: ['leanto'] },
  dryrack: { label: 'Drying rack', builds: ['dryrack'], prereq: ['campfire'] },
  // not on the board at first: the leader puts it there once someone learns not to sit on the ground
  seats: { label: 'Log seats', builds: ['seats'], prereq: ['campfire'] },
  // not on the board at first: the leader puts it there once phase 1 is done and the scarp has been
  // seen (the CD, 2026-12-07: steps the settlers build, up the scarp first); the CD can add it sooner
  steps: { label: 'Steps up the scarp', builds: ['steps'], prereq: ['campfire'] },
  // not on the board at first: the leader puts it there once the call's crate has landed with the
  // sledgehammer, the saws and the planer (the CD's phase 2 brief, 2026-12-07: a pier with a ladder)
  pier: { label: 'Pier with a ladder', builds: ['pier'], prereq: ['toolbench'] },
  // not on the board at first: the leader puts it there once the call's crate has landed (the CD's
  // phase 2 brief: explore for the points of interest, fresh water and three patches of fruit);
  // done when all four are known (patches.js POIS)
  explore: { label: 'Explore the island', explore: true, prereq: [] },
  // not on the board at first: the leader puts it there once the pond is known and the tool bench and the
  // crate's saw and planer are there (the CD's phase 2 brief: "Once they find freshwater source, they
  // will build buckets using planks and rope"), a pair; and again, a pair more, when a need is seen;
  // done when the camp has the buckets wanted (sim.bucketsWanted)
  buckets: { label: 'Buckets', buckets: true, prereq: ['toolbench'] },
  // not on the board at first: the leader puts each there once its point of interest is known and the
  // crate has brought the tiller, the rake and the tamper (the CD's phase 2 brief: a path from camp
  // to each point of interest, cleared, tilled, raked, gravelled, tamped and edged with logs)
  // not on the board at first: the leader puts it there once the pond is known and the first pair of
  // buckets is made (phase 3, the CD's answers of 2026-12-08: "Pond known + buckets"); a fire by the pond,
  // and whoever works out there sleeps on the ground by it rather than walking back (brain.js nearCamp)
  pondcamp: { label: 'A camp by the pond', builds: ['pondfire'], prereq: [] },
  // proposed by the leader once the pond fire is lit and the washing says so (colony.js PROJECTS), ranked by its hours
  showers: { label: 'Three shower stalls', builds: ['showers'], prereq: [] },
  // proposed by the leader once the nights slept rough out there say a cabin is wanted (colony.js PROJECTS), a
  // settler's wish said aloud counting toward its hours
  pondcabin: { label: 'A cabin by the pond', builds: ['pondcabin'], cabin: 0, prereq: [] },
  // another, each at its own place by the pond (sim.js cabinOf), offered once the one before is built and the
  // nights slept rough out there since say its beds are full (phase 3, item 8c-ii(b); colony.js PROJECTS)
  pondcabin2: { label: 'Another cabin by the pond', builds: ['pondcabin'], cabin: 1, prereq: [] },
  pondcabin3: { label: 'A third cabin by the pond', builds: ['pondcabin'], cabin: 2, prereq: [] },
  // the shore cabins (item 9a, W3b-3; built since E3a): an idea from the leader's guidebook (GUIDE, scrum.js),
  // designed by the architect when asked at the scrum, and put on the board by the sleep lost under the lean-tos
  // (colony.js); the second once the first is built and the lean-tos still lose sleep. Each at its own place
  // (sim.js shoreCabinsOf)
  shorecabins: { label: 'A cabin at the shore', builds: ['shorecabin'], shore: 0, prereq: [] },
  shorecabins2: { label: 'Another cabin at the shore', builds: ['shorecabin'], shore: 1, prereq: [] },
  // the lean-tos taken down (item 9a, W3d; the CD, 2026-12-12: "When the leader proposes it"): each a project the
  // leader proposes once nobody sleeps under it (sim.js leantoPlace: the settlers with no shore bed fill the
  // lean-tos left, the big one first), ranked by the logs and rope it gives back (colony.js); taken down part by
  // part from the job board, its logs and rope to a pile beside it that the tidying carries to the stack. Done when
  // it is down (its site `gone`).
  leantodown: { label: 'Take down the lean-to', down: 'leanto', prereq: [] },
  leantodown2: { label: "Take down the newcomers' lean-to", down: 'leanto2', prereq: [] },
  leantodown3: { label: "Take down the second newcomers' lean-to", down: 'leanto3', prereq: [] },
  'path-pond': { label: 'A path to the pond', builds: ['path'], path: 'pond', prereq: [] },
  'path-raspberry': { label: 'A path to the raspberries', builds: ['path'], path: 'raspberry', prereq: [] },
  'path-blueberry': { label: 'A path to the blueberries', builds: ['path'], path: 'blueberry', prereq: [] },
  'path-banana': { label: 'A path to the bananas', builds: ['path'], path: 'banana', prereq: [] },
};
export const DEFAULT_GOALS = ['campfire', 'leanto', 'food3', 'storage', 'foodstore', 'latrine', 'toolbench', 'leanto2', 'leanto3', 'dryrack'];
// Phase 1's finish line (CD, 2026-12-05): sleeping places for eight, so four more can come
// The leader's guidebook (item 9a, W3b-2; scrum.js): an idea, the complaints it answers (kind|side|where, as
// comfort.js keeps them; the ground at camp is answered by the lean-tos, which are on the board from the start), the ones that only adjust its design (hot nights: the cabins' windows and ridge vent,
// since walls alone sleep hotter than a lean-to: W3a), the trade to ask, and its own reason, which the leader
// brings up without waiting for complaints once the camp is settled (the CD's "better beds": a bed in walls
// rests to 100 against a lean-to's 96, TUNE.sleep). The words are the leader's and the architect's.
export const GUIDE = {
  shorecabins: {
    goal: 'shorecabins', trade: 'architect',
    answers: ['wet|wet|leanto', 'night|cold|leanto'],
    adjust: { 'night|hot|leanto': 'vents' },
    own: 'Beds in walls sleep better than mats under a lean-to.',
    placed: 'Cabins at the shore go on the list, at the bottom for now.',
    ask: (why, name) => why + ' ' + name + ', what could we build here at the shore?',
    answer: (vents) => 'Two cabins, walls and a roof to keep the rain and the wind out, and beds off the floor.' + (vents ? ' Windows that open and a vent along the ridge, or they will sleep hotter than the lean-tos.' : '') + ' I will draw them up.',
    vents: 'And the hot nights: windows that open, and a vent along the ridge. I will add them.',
  },
};
// what a problem is called when the leader brings it up (the most voted first)
export const GUIDE_WHY = {
  'wet|wet|leanto': 'Rain keeps blowing into the lean-tos.', 'night|cold|leanto': 'Cold nights under the lean-tos.',
};
export const PHASE1_BUILDS = ['campfire', 'leanto', 'storage', 'foodstore', 'latrine', 'toolbench', 'leanto2', 'leanto3'];
export const PHASE1_SLEEPS = 8;

// Lessons (CD: learned by trial and error, at a rate set by INT and WIS). The list of
// what can be learned is written here; since step E4a (beliefs.js) each is a belief (`belief`, its words)
// held with a confidence, and the number a settler acts on is `start` moved toward `target` by it.
export const LESSONS = {
  overwork: { label: 'Stop before exhaustion', belief: 'working on empty gets me hurt', param: 'stopEnergy', start: 10, target: 32, fmt: (v) => 'stops work at ' + v.toFixed(0) + '% energy' },
  lateNight: { label: 'Bed at a sane hour', belief: 'late nights spoil the next day', param: 'bedHour', start: 23.6, target: 21.4, fmt: (v) => 'in bed by ' + hhmm(v) },
  skipMeal: { label: "Don't skip meals", belief: 'going hungry wears me down', param: 'eatHunger', start: 12, target: 52, fmt: (v) => 'eats below ' + v.toFixed(0) + '% hunger' },
  hygiene: { label: 'Wash regularly', belief: 'staying dirty gets to me', param: 'washAt', start: 42, target: 62, fmt: (v) => 'bathes below ' + v.toFixed(0) + '% clean' },
  farAtDusk: { label: 'Head home before dark', belief: 'working after dark gets me hurt', param: 'homeHour', start: 19.8, target: 17.6, fmt: (v) => 'heads home by ' + hhmm(v) },
  dullTools: { label: 'Keep tools sharp', belief: 'dull tools hurt people', param: 'fixAt', start: 0, target: 70, fmt: (v) => 'sharpens tools below ' + v.toFixed(0) + '%' },
  thirst: { label: 'Drink before going out', belief: 'going thirsty wears me down', param: 'drinkAt', start: 12, target: 45, fmt: (v) => 'drinks below ' + v.toFixed(0) + '% water' },
  groundSit: { label: "Don't sit on the bare ground", belief: 'the bare ground leaves me sore', param: 'groundMins', start: 60, target: 12, fmt: (v) => 'sits on the ground ' + v.toFixed(0) + ' min at most' },
  // how far a settler due a wash will walk to the shower stalls (the CD, 2026-12-08: "walks there from
  // anywhere if they think it worth the walk"), learned from the showers they take. Assumed, not decided:
  // the metres (from about the camp by the pond to a good part of the island)
  showerWalk: { label: 'A shower is worth the walk', belief: 'a shower is worth the walk', param: 'showerWalk', start: 120, target: 450, fmt: (v) => 'walks ' + v.toFixed(0) + ' m for a shower' },
};
export function hhmm(h) { const H = Math.floor(h), M = Math.round((h - H) * 60); return String(H % 24).padStart(2, '0') + ':' + String(M % 60).padStart(2, '0'); }

// What a settler says when they refuse an order a lesson tells them is a mistake.
export const REFUSALS = {
  overwork: "I'm running on empty. Last time I pushed on like this I got hurt. Sleep first.",
  lateNight: "It's late. Every time I stay up, tomorrow is wasted. I'm going to bed.",
  skipMeal: "I need to eat first. I collapsed the last time I worked through hunger.",
  hygiene: "I'm filthy, and it's getting to me. I'm washing first.",
  farAtDusk: "Not this late. I got caught out after dark once already.",
  dullTools: "These tools are dull enough to be dangerous. They get sharpened first.",
  groundSit: "Not on that wet ground again. My back is still sore.",
  thirst: "Water first. I keeled over the last time I worked with nothing to drink.",
  showerWalk: "I'm going for a shower first. It's worth the walk.",
};
export const LEARNED = {
  overwork: 'Lesson learned: stop before I drop.',
  lateNight: 'Lesson learned: no more late nights.',
  skipMeal: 'Lesson learned: eat before I fade.',
  hygiene: 'Lesson learned: a wash keeps me sane.',
  farAtDusk: 'Lesson learned: start home before dusk.',
  dullTools: 'Lesson learned: sharp tools, safe hands.',
  groundSit: 'Lesson learned: the bare ground leaves me sore and filthy. We need seats.',
  thirst: 'Lesson learned: drink before I go out.',
  showerWalk: 'Lesson learned: a shower is worth the walk.',
};
// What a settler says when a belief slips back under the line where they would refuse (step E4a)
export const DOUBTED = {
  overwork: "Maybe I don't need to stop so early. I've been fine.",
  lateNight: 'A late night never hurt me lately.',
  skipMeal: "I can go a bit longer before eating. I've managed.",
  hygiene: 'A bit of dirt never hurt anyone.',
  farAtDusk: "The dark isn't so bad. Nothing's happened.",
  dullTools: 'Those tools are sharp enough for now.',
  groundSit: 'The ground is fine for a bit.',
  thirst: "I can wait for a drink. I've been fine.",
  showerWalk: "A shower's a long way to go.",
};
