/*
 * VENDORED from zmhstudio plugins/zmh-synth/lib/ambient.mjs at commit 84bb45c (the zmh-synth ambient kit,
 * skill zmh-synth:score-authoring, library library/synth/). Do not edit here: change it upstream, then copy
 * it again and put the new commit in this line. Unchanged but for this header. Copied by tools/vendor-synth.mjs.
 */
// ambient.mjs - a place's sound as data: a surf bed, birdsong by day, crickets at night and the
// thunk of an axe, each baked to samples by plain JS DSP (deterministic: the same seed and sample
// rate give the same bytes) and played by a small WebAudio player. Made for Colony Sim's island
// (ZackHelms/ZackHelms.github.io games/colony-sim/src/audio.js, 2026-11-26), where the same
// sounds were built live from oscillators and filter nodes; moved here (ADR 0001 there) as zmh-synth's
// first runtime module. Dependency-free; imports nothing, so a host can vendor this one file.
//
// Three layers, each usable alone:
//   ambientBake(sampleRate, { seed, params })  -> { surf, birds[], cricket, thunks[] } Float32Arrays
//   ambientStep(state, { night, shore, dt })    -> what to start this frame (pure; seeded rng in state)
//   createAmbient(ctx, out, { seed, params })   -> { tick(night, shore, dt), thunk(vol), stop() }
//
// The rules a host must keep (house rules of the repo it came from): never hand an AudioParam a value
// that is not finite (setTargetAtTime(NaN) throws, and in a frame loop that stops the loop), so tick()
// ignores a frame whose inputs are not finite; and create the context on a user gesture (iOS).

export const AMBIENT_VERSION = 1;

// Every number of the sounds, named. Times in seconds, frequencies in Hz, gains linear.
export const AMBIENT_DEFAULTS = Object.freeze({
  // the sea: brown-ish noise (a leaky integrator of white noise) low-passed, as a seamless loop
  surf: Object.freeze({ seconds: 4, leak: 0.98, gain: 6, lowpass: 700, q: Math.SQRT1_2, crossfade: 0.25,
    level: Object.freeze({ base: 0.05, shore: 0.12 }), smooth: 0.5 }),
  // birdsong by day: a short rising sine chirp at random, about one every two seconds
  birds: Object.freeze({ variants: 8, f0: Object.freeze([2400, 4000]), f1: Object.freeze([3800, 4700]),
    dur: Object.freeze([0.09, 0.17]), attack: 0.01, vol: 0.05, rate: 0.5 }),
  // crickets at night: a 40 ms falling chirp, about six a second
  cricket: Object.freeze({ f0: 4300, f1: 4250, dur: 0.04, attack: 0.01, vol: 0.012, rate: 6 }),
  // an axe biting wood: band-passed noise with a fast exponential decay
  thunk: Object.freeze({ variants: 4, centre: 420, q: 2, decay: 0.18, length: 0.2 }),
  master: 0.6,
});

// ---- helpers ----
export function ambientRng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function ambientMerge(base, over, path) {
  if (over == null) return base;
  const out = {};
  for (const k of Object.keys(over)) if (!(k in base)) throw new TypeError(`ambient: unknown parameter ${path}.${k}`);
  for (const k of Object.keys(base)) {
    const b = base[k], o = over[k];
    out[k] = o === undefined ? b : b && typeof b === 'object' && !Array.isArray(b) && o && typeof o === 'object' && !Array.isArray(o) ? ambientMerge(b, o, path + '.' + k) : o;
  }
  return out;
}
export const ambientParams = (over) => ambientMerge(AMBIENT_DEFAULTS, over, 'params');
// RBJ biquad (cookbook): 'lowpass' or 'bandpass' (constant 0 dB peak gain), run in place
function ambientBiquad(x, sr, type, f, q) {
  const w = 2 * Math.PI * f / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
  let b0, b1, b2;
  if (type === 'lowpass') { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; } else { b0 = al; b1 = 0; b2 = -al; }
  const a0 = 1 + al, a1 = -2 * cw, a2 = 1 - al;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const x0 = x[i], y0 = (b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x0; y2 = y1; y1 = y0; x[i] = y0;
  }
  return x;
}
// an exponential envelope 0.0001 -> vol over `attack`, then -> 0.0001 at `dur` (WebAudio's
// exponentialRampToValueAtTime, as the live chirps used), clamped so a short dur still ends at the floor
function ambientEnv(t, attack, dur, vol) {
  const lo = 0.0001, a = Math.min(attack, dur / 2);
  if (t <= 0) return lo;
  if (t < a) return lo * Math.pow(vol / lo, t / a);
  if (t < dur) return vol * Math.pow(lo / vol, (t - a) / (dur - a));
  return 0;
}
// a sine swept exponentially from f0 to f1 over dur (the phase is the integral of the frequency)
export function ambientChirp(sr, f0, f1, dur, attack, vol) {
  const n = Math.ceil((dur + 0.02) * sr), out = new Float32Array(n), k = Math.log(f1 / f0) / dur;
  for (let i = 0; i < n; i++) {
    const t = i / sr, ph = Math.abs(k) < 1e-12 ? 2 * Math.PI * f0 * t : 2 * Math.PI * f0 * (Math.exp(k * Math.min(t, dur)) - 1) / k + (t > dur ? 2 * Math.PI * f1 * (t - dur) : 0);
    out[i] = Math.sin(ph) * ambientEnv(t, attack, dur, vol);
  }
  return out;
}

// ---- the bake ----
export function ambientBake(sr, opts = {}) {
  if (!(sr >= 8000 && sr <= 192000)) throw new RangeError('ambient: sample rate ' + sr);
  const P = ambientParams(opts.params), rnd = ambientRng(opts.seed ?? 1);
  // surf: a run of brown-ish noise, low-passed (a warm-up second dropped, so the filter and the
  // integrator have settled), then made a seamless loop: the `crossfade` seconds that follow the loop's
  // end are faded (equal power, uncorrelated noise) into its head, so the sample after the last is the
  // one the run itself would have played next
  const S = P.surf, n = Math.round(S.seconds * sr), m = Math.round(S.crossfade * sr), w = sr, raw = new Float32Array(w + n + m);
  let b = 0;
  for (let i = 0; i < raw.length; i++) { b = S.leak * b + (1 - S.leak) * (rnd() * 2 - 1); raw[i] = b * S.gain; }
  ambientBiquad(raw, sr, 'lowpass', S.lowpass, S.q);
  const surf = raw.slice(w, w + n);
  for (let i = 0; i < m; i++) { const u = i / m; surf[i] = raw[w + n + i] * Math.cos(u * Math.PI / 2) + raw[w + i] * Math.sin(u * Math.PI / 2); }
  const B = P.birds, birds = [];
  for (let v = 0; v < B.variants; v++) {
    const f0 = B.f0[0] + rnd() * (B.f0[1] - B.f0[0]), f1 = B.f1[0] + rnd() * (B.f1[1] - B.f1[0]), dur = B.dur[0] + rnd() * (B.dur[1] - B.dur[0]);
    birds.push(ambientChirp(sr, f0, f1, dur, B.attack, B.vol));
  }
  const C = P.cricket, cricket = ambientChirp(sr, C.f0, C.f1, C.dur, C.attack, C.vol);
  const T = P.thunk, thunks = [];
  for (let v = 0; v < T.variants; v++) {
    const len = Math.round(T.length * sr), x = new Float32Array(len);
    let bb = 0; for (let i = 0; i < len; i++) { bb = S.leak * bb + (1 - S.leak) * (rnd() * 2 - 1); x[i] = bb * S.gain; }
    ambientBiquad(x, sr, 'bandpass', T.centre, T.q);
    for (let i = 0; i < len; i++) x[i] *= Math.pow(0.0001, (i / sr) / T.decay);   // 1 -> 0.0001 over `decay`
    thunks.push(x);
  }
  return { sampleRate: sr, surf, birds, cricket, thunks, params: P };
}

// ---- the scheduler (pure) ----
// state = ambientState(seed); each frame ambientStep(state, { night, shore, dt }) returns
// { surf: target level or null, starts: [{ voice: 'bird' | 'cricket', i }] }. night is 0..1 (birds when
// it is under 0.5, crickets over), shore 0..1 (how close the listener is to the sea). A frame whose
// inputs are not finite returns { surf: null, starts: [] } and draws nothing from the rng.
export const ambientState = (seed = 1) => ({ rnd: ambientRng(seed ^ 0x5eed) });
export function ambientStep(state, { night, shore, dt }, params = AMBIENT_DEFAULTS) {
  if (!Number.isFinite(night) || !Number.isFinite(shore) || !Number.isFinite(dt) || dt < 0) return { surf: null, starts: [] };
  const P = params, starts = [], dark = night >= 0.5, r = state.rnd;
  const sh = Math.min(1, Math.max(0, shore));
  if (!dark && r() < dt * P.birds.rate) starts.push({ voice: 'bird', i: Math.floor(r() * P.birds.variants) });
  if (dark && r() < dt * P.cricket.rate) starts.push({ voice: 'cricket', i: 0 });
  return { surf: P.surf.level.base + P.surf.level.shore * sh, starts };
}

// ---- the WebAudio player ----
// ctx: an AudioContext (or OfflineAudioContext); out: the node to play into (the host's own master,
// so its mute stays the host's). Returns { tick(night, shore, dt), thunk(vol), stop(), bake, gains }.
export function createAmbient(ctx, out, opts = {}) {
  const bake = ambientBake(ctx.sampleRate, opts), P = bake.params, state = ambientState(opts.seed ?? 1);
  const buf = (x) => { const b = ctx.createBuffer(1, x.length, ctx.sampleRate); b.getChannelData(0).set(x); return b; };
  const surfBuf = buf(bake.surf), birdBufs = bake.birds.map(buf), cricketBuf = buf(bake.cricket), thunkBufs = bake.thunks.map(buf);
  const surf = ctx.createGain(); surf.gain.value = 0; surf.connect(out);
  const birds = ctx.createGain(); birds.gain.value = 1; birds.connect(out);
  const crickets = ctx.createGain(); crickets.gain.value = 1; crickets.connect(out);
  const src = ctx.createBufferSource(); src.buffer = surfBuf; src.loop = true; src.connect(surf); src.start();
  let thunkI = 0;
  const play = (b, g, vol = 1) => {
    const s = ctx.createBufferSource(); s.buffer = b;
    if (vol === 1) s.connect(g); else { const e = ctx.createGain(); e.gain.value = vol; s.connect(e); e.connect(g); }
    s.start();
  };
  return {
    bake, gains: { surf, birds, crickets },
    tick(night, shore, dt) {
      const st = ambientStep(state, { night, shore, dt }, P);
      if (st.surf != null) surf.gain.setTargetAtTime(st.surf, ctx.currentTime, P.surf.smooth);
      for (const e of st.starts) play(e.voice === 'bird' ? birdBufs[e.i] : cricketBuf, e.voice === 'bird' ? birds : crickets);
      return st;
    },
    thunk(vol) { if (!Number.isFinite(vol) || vol <= 0) return; play(thunkBufs[thunkI++ % thunkBufs.length], out, vol); },
    stop() { try { src.stop(); } catch (e) { /* already stopped */ } },
  };
}
