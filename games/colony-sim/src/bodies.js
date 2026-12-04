// bodies.js — the settlers' bodies as zmh-anim skinned meshes (technique B, "skinned mesh v1",
// the CD's pick for Colony Sim, 2026-12-04). A founder's look names a preset from the kit's
// library (data.js look.body); its colours and height still come from Colony Sim's own look,
// which stays the source of truth (the panels and the capsule fallback read it too).
//
// A skin takes about half a second to build, so they are built one per frame after the first
// frames are drawn, and a settler whose skin is not ready yet is drawn as capsules meanwhile.
// Built skins are kept per look, so a new game with the same founders builds nothing.
import { makeLook } from './anim-figure.js';
import { buildSkin } from './anim-skinned.js';

const cache = new Map();   // key of the body look -> skin

// The kit's look for a Colony Sim look.
export function bodyLookOf(look) {
  const L = makeLook(look.body || 'tunic');
  L.height = look.height || 1;
  const c = L.colors;
  c.skin = look.skin; c.hair = look.hair; c.top = look.shirt; c.bottom = look.pants; c.shoes = look.boots;
  if (look.hat) c.hat = look.hat;
  return L;
}

const keyOf = (L) => JSON.stringify(L);
const keys = new WeakMap();   // a Colony Sim look object -> its key, so a frame does not re-derive it
const keyFor = (look) => { let k = keys.get(look); if (k == null) { k = keyOf(bodyLookOf(look)); keys.set(look, k); } return k; };

// The skin for a settler's look if it is built, else null.
export function skinOf(look) {
  return cache.get(keyFor(look)) || null;
}

// Build at most one missing skin; true while any are still missing.
export function buildNextSkin(looks) {
  for (const look of looks) {
    const k = keyFor(look);
    if (cache.has(k)) continue;
    cache.set(k, buildSkin(bodyLookOf(look)));
    return looks.some((l) => !cache.has(keyFor(l)));
  }
  return false;
}
