// audio.js — the island's sound is zmh-synth's ambient kit (src/synth-ambient.js: surf, birds by day,
// crickets at night, the thunk of an axe, baked to samples and played by its small WebAudio player).
// Colony Sim keeps only the glue: a lazy context made on the first gesture (iOS), the master gain and
// its persisted mute, and suspending the context while the page is hidden.
import { createAmbient } from './synth-ambient.js';

export function makeAudio() {
  const A = { ctx: null, amb: null, muted: localStorage.getItem('colonySim.mute') === '1' };
  let master;
  A.init = () => {
    if (A.ctx) { if (A.ctx.state === 'suspended') A.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const ctx = A.ctx = new AC();
    master = ctx.createGain(); master.gain.value = A.muted ? 0 : 0.6; master.connect(ctx.destination);
    A.amb = createAmbient(ctx, master, { seed: 1 });
  };
  A.setMuted = (m) => { A.muted = m; localStorage.setItem('colonySim.mute', m ? '1' : '0'); if (master) master.gain.value = m ? 0 : 0.6; };
  A.thunk = (vol) => { if (A.amb && !A.muted) A.amb.thunk(vol); };
  // night 0..1 (crickets from 0.5), shore 0..1, dt real seconds; the kit ignores a frame that is not finite
  A.tick = (night, shore, dt) => { if (A.amb && !A.muted) A.amb.tick(night, shore, dt); };
  document.addEventListener('visibilitychange', () => { if (!A.ctx) return; if (document.hidden) A.ctx.suspend(); else A.ctx.resume(); });
  return A;
}
