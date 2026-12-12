// bus.js — the event bus (step E1 of the course correction, ADR 0002; the design's section 11:
// "Single event bus: all notable things ... are events. The chronicle, UI, learning system, and future
// storyteller all read from it. Nudge interface: external events ... enter through the same bus").
//
// Everything notable in a game is one message through emit(): a line for the log, a speech bubble, a
// nudge from the CD's controls. A message is { t, type, sid, text } (sid: the settler it is about, or
// null), plus kind for a bubble ('say', 'refuse', 'learn') and rec for a nudge. Its readers, in order:
//   1. the log: sim.events (the last 400) and the settler's own log (their last 40), for every message
//      but a bubble;
//   2. the bubbles over heads: sim.bubbles (the last 30), for a message of type 'say';
//   3. the chronicle: sim.chronicle, the notable lines of the whole game (the types in CHRONICLE, the
//      last CHRONICLE_MAX), which the page lists by day (ui.js showChronicle);
//   4. whatever a module has added with listen(type, fn): sim.js records and applies a nudge so. The
//      last listener's answer is emit()'s answer (a nudge's: whether it was carried out).
// Readers change only the sim they are handed, so a game replays from its seed and its nudges. Later
// readers (the design's learning, a storyteller) are a listen() each, not a new path.
// The event() and say() every module calls (sim.js) are emit() with the right type.

// what the chronicle keeps: arrivals, the buildings finished, discoveries, lessons and refusals, hurts
// and collapses, the leader's board changes and designs, complaints, and every nudge (call, not the CD's)
export const CHRONICLE = new Set(['landed', 'arrive', 'call', 'boat', 'phase1', 'built', 'discover', 'lookout', 'learn', 'doubt', 'refuse',
  'collapse', 'injury', 'accident', 'badnight', 'goal', 'consult', 'gripe', 'nudge']);
const CHRONICLE_MAX = 3000;

const HANDLERS = {};   // type -> listeners added by modules (module state: the same for every sim)
export function listen(type, fn) { (HANDLERS[type] ||= []).push(fn); }

export function emit(sim, msg) {
  msg.t = sim.t;
  if (msg.sid === undefined) msg.sid = null;
  if (msg.type === 'say') {
    sim.bubbles.push({ id: sim.nextId++, sid: msg.sid, t: msg.t, text: msg.text, kind: msg.kind || 'say' });
    if (sim.bubbles.length > 30) sim.bubbles.shift();
  } else {
    sim.events.push({ t: msg.t, sid: msg.sid, type: msg.type, text: msg.text });
    if (sim.events.length > 400) sim.events.splice(0, sim.events.length - 400);
    const s = msg.sid != null ? sim.settlers.find((x) => x.id === msg.sid) : null;
    if (s && msg.text) { s.log.push({ t: msg.t, text: msg.text }); if (s.log.length > 40) s.log.shift(); }
  }
  if (CHRONICLE.has(msg.type) && msg.text) {
    sim.chronicle.push({ t: msg.t, type: msg.type, sid: msg.sid, text: msg.text });
    if (sim.chronicle.length > CHRONICLE_MAX) sim.chronicle.splice(0, sim.chronicle.length - CHRONICLE_MAX);
  }
  let out;
  for (const fn of HANDLERS[msg.type] || []) out = fn(sim, msg);
  return out;
}
