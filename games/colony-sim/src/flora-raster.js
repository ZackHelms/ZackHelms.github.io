/*
 * VENDORED from zmhstudio plugins/zmh-flora/lib/raster.mjs at commit 4377d9a (the zmh-flora foliage kit, skill zmh-flora:foliage).
 * Do not edit here: change it upstream, then copy it again and put the new commit in this line.
 * Only the import paths differ from upstream (./x.mjs -> ./flora-x.js). Copied by tools/vendor-flora.mjs.
 */
// raster.mjs - a small deterministic software rasteriser with a G-buffer, for zmh-flora's bakes
// (twig cards, impostor atlases) and its library previews. No GPU, no dependencies.
//
//   const T = makeTarget(w, h);
//   drawMesh(T, mesh, cam, MATERIALS);        // fills depth, albedo+alpha, normal, material, position
//   drawDepth(S, mesh, sunCam, MATERIALS);    // depth only (shadow maps), alpha-tested
//   const rgb = shadeTarget(T, light, { shadow: S, shadowCam: sunCam });
//
// A mesh is { pos, nrm, tan, uv, ao, col?, idx, groups: [{ material, start, count }] } (typed arrays,
// col: an optional linear colour multiplier, 3 a vertex, as zmh-materials' meshes carry;
// tangent-space normal maps along tan / cross(nrm, tan)). A material is
// { albedo, normal?, mat?, alphaTest?, twoSided? }: textures are { w, h, data: Uint8Array RGBA,
// wrap: 'repeat' | 'clamp' }, albedo display-encoded with alpha = coverage, normal in tangent
// space (0..255 -> -1..1), mat = R roughness, G translucency, B occlusion, A unused.
// cam = { viewProj: column-major 16 numbers, eye: [x, y, z] (omit for orthographic: then
// `dir`, the view direction) }.

export const GAMMA = 2.2;
const toLin = new Float32Array(256);
for (let i = 0; i < 256; i++) toLin[i] = Math.pow(i / 255, GAMMA);

export function makeTarget(w, h) {
  const n = w * h;
  return {
    w, h, depth: new Float32Array(n).fill(Infinity), alb: new Float32Array(n * 4), nrm: new Float32Array(n * 3),
    mat: new Float32Array(n * 4), pos: new Float32Array(n * 3), id: new Int32Array(n).fill(-1),
  };
}

// Bilinear sample into out[0..3] (0..1, raw bytes / 255).
export function sample(tex, u, v, out) {
  const w = tex.w, h = tex.h, d = tex.data;
  let x = u * w - 0.5, y = v * h - 0.5;
  const rep = tex.wrap === 'repeat';
  let x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  let x1 = x0 + 1, y1 = y0 + 1;
  if (rep) {
    x0 = ((x0 % w) + w) % w; x1 = ((x1 % w) + w) % w; y0 = ((y0 % h) + h) % h; y1 = ((y1 % h) + h) % h;
  } else {
    x0 = x0 < 0 ? 0 : x0 >= w ? w - 1 : x0; x1 = x1 < 0 ? 0 : x1 >= w ? w - 1 : x1;
    y0 = y0 < 0 ? 0 : y0 >= h ? h - 1 : y0; y1 = y1 < 0 ? 0 : y1 >= h ? h - 1 : y1;
  }
  const i00 = (y0 * w + x0) * 4, i10 = (y0 * w + x1) * 4, i01 = (y1 * w + x0) * 4, i11 = (y1 * w + x1) * 4;
  const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, e = fx * fy;
  for (let k = 0; k < 4; k++) out[k] = (d[i00 + k] * a + d[i10 + k] * b + d[i01 + k] * c + d[i11 + k] * e) / 255;
  return out;
}

const S4 = new Float64Array(4), N4 = new Float64Array(4), M4 = new Float64Array(4);

function project(m, x, y, z, out, o) {
  out[o] = m[0] * x + m[4] * y + m[8] * z + m[12];
  out[o + 1] = m[1] * x + m[5] * y + m[9] * z + m[13];
  out[o + 2] = m[2] * x + m[6] * y + m[10] * z + m[14];
  out[o + 3] = m[3] * x + m[7] * y + m[11] * z + m[15];
}

// The shared triangle walker. mode 'g' writes the G-buffer, 'd' depth only.
function raster(T, mesh, cam, materials, mode, idTag = 0) {
  const { pos, nrm, tan, uv, ao, idx } = mesh, col = mesh.col || null;
  const W = T.w, H = T.h, m = cam.viewProj;
  const nv = pos.length / 3;
  const clip = new Float64Array(nv * 4);
  for (let i = 0; i < nv; i++) project(m, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], clip, i * 4);
  const sx = new Float64Array(nv), sy = new Float64Array(nv), sz = new Float64Array(nv), iw = new Float64Array(nv);
  for (let i = 0; i < nv; i++) {
    const w = clip[i * 4 + 3], q = 1 / w;
    iw[i] = q; sx[i] = (clip[i * 4] * q * 0.5 + 0.5) * W; sy[i] = (0.5 - clip[i * 4 + 1] * q * 0.5) * H; sz[i] = clip[i * 4 + 2] * q;
  }
  const eye = cam.eye;
  for (const g of mesh.groups) {
    const M = materials[g.material];
    if (!M) throw new Error(`raster: no material '${g.material}'`);
    const at = M.alphaTest ?? 0.5;
    for (let t = g.start; t < g.start + g.count; t += 3) {
      const a = idx[t], b = idx[t + 1], c = idx[t + 2];
      if (clip[a * 4 + 3] <= 1e-4 || clip[b * 4 + 3] <= 1e-4 || clip[c * 4 + 3] <= 1e-4) continue;
      const ax = sx[a], ay = sy[a], bx = sx[b], by = sy[b], cx = sx[c], cy = sy[c];
      const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 1e-12) continue;
      if (!M.twoSided && area > 0) continue;   // y is flipped: counter-clockwise front faces have area < 0
      let x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
      let y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const inv = 1 / area;
      const wa = iw[a], wb = iw[b], wc = iw[c];
      for (let py = y0; py <= y1; py++) {
        const yc = py + 0.5;
        for (let px = x0; px <= x1; px++) {
          const xc = px + 0.5;
          const l0 = ((bx - xc) * (cy - yc) - (by - yc) * (cx - xc)) * inv;
          const l1 = ((cx - xc) * (ay - yc) - (cy - yc) * (ax - xc)) * inv;
          const l2 = 1 - l0 - l1;
          if (l0 < 0 || l1 < 0 || l2 < 0) continue;
          const z = l0 * sz[a] + l1 * sz[b] + l2 * sz[c];
          if (z < -1 || z > 1) continue;
          const pi = py * W + px;
          if (z >= T.depth[pi]) continue;
          // perspective-correct weights
          const q0 = l0 * wa, q1 = l1 * wb, q2 = l2 * wc, qs = 1 / (q0 + q1 + q2);
          const u0 = q0 * qs, u1 = q1 * qs, u2 = q2 * qs;
          const tu = u0 * uv[a * 2] + u1 * uv[b * 2] + u2 * uv[c * 2];
          const tv = u0 * uv[a * 2 + 1] + u1 * uv[b * 2 + 1] + u2 * uv[c * 2 + 1];
          let alpha = 1;
          if (M.albedo) { sample(M.albedo, tu, tv, S4); alpha = S4[3]; if (alpha < at) continue; }
          T.depth[pi] = z;
          if (mode === 'd') continue;
          T.id[pi] = idTag;
          // world position
          const wx = u0 * pos[a * 3] + u1 * pos[b * 3] + u2 * pos[c * 3];
          const wy = u0 * pos[a * 3 + 1] + u1 * pos[b * 3 + 1] + u2 * pos[c * 3 + 1];
          const wz = u0 * pos[a * 3 + 2] + u1 * pos[b * 3 + 2] + u2 * pos[c * 3 + 2];
          T.pos[pi * 3] = wx; T.pos[pi * 3 + 1] = wy; T.pos[pi * 3 + 2] = wz;
          // normal frame
          let nx = u0 * nrm[a * 3] + u1 * nrm[b * 3] + u2 * nrm[c * 3];
          let ny = u0 * nrm[a * 3 + 1] + u1 * nrm[b * 3 + 1] + u2 * nrm[c * 3 + 1];
          let nz = u0 * nrm[a * 3 + 2] + u1 * nrm[b * 3 + 2] + u2 * nrm[c * 3 + 2];
          let nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          // two-sided: face the viewer
          const vx = eye ? eye[0] - wx : -cam.dir[0], vy = eye ? eye[1] - wy : -cam.dir[1], vz = eye ? eye[2] - wz : -cam.dir[2];
          let flip = 1;
          if (M.twoSided && nx * vx + ny * vy + nz * vz < 0) { nx = -nx; ny = -ny; nz = -nz; flip = -1; }
          if (M.normal && tan) {
            let tx = u0 * tan[a * 3] + u1 * tan[b * 3] + u2 * tan[c * 3];
            let ty = u0 * tan[a * 3 + 1] + u1 * tan[b * 3 + 1] + u2 * tan[c * 3 + 1];
            let tz = u0 * tan[a * 3 + 2] + u1 * tan[b * 3 + 2] + u2 * tan[c * 3 + 2];
            const td = tx * nx + ty * ny + tz * nz; tx -= nx * td; ty -= ny * td; tz -= nz * td;
            const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
            const bx2 = (ny * tz - nz * ty) * flip, by2 = (nz * tx - nx * tz) * flip, bz2 = (nx * ty - ny * tx) * flip;
            sample(M.normal, tu, tv, N4);
            const mx = N4[0] * 2 - 1, my = N4[1] * 2 - 1, mz = N4[2] * 2 - 1;
            nx = tx * mx + bx2 * my + nx * mz; ny = ty * mx + by2 * my + ny * mz; nz = tz * mx + bz2 * my + nz * mz;
            nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          }
          T.nrm[pi * 3] = nx; T.nrm[pi * 3 + 1] = ny; T.nrm[pi * 3 + 2] = nz;
          const tint = M.tint || null;
          const back = flip < 0 && M.backTint ? M.backTint : null;
          for (let k = 0; k < 3; k++) {
            let v = M.albedo ? toLin[Math.round(S4[k] * 255)] : M.color[k];
            if (tint) v *= tint[k];
            if (back) v *= back[k];
            if (col) v *= u0 * col[a * 3 + k] + u1 * col[b * 3 + k] + u2 * col[c * 3 + k];
            T.alb[pi * 4 + k] = v;
          }
          T.alb[pi * 4 + 3] = 1;
          let occ = ao ? u0 * ao[a] + u1 * ao[b] + u2 * ao[c] : 1;
          if (M.mat) { sample(M.mat, tu, tv, M4); T.mat[pi * 4] = M4[0]; T.mat[pi * 4 + 1] = M4[1]; occ *= M4[2]; }
          else { T.mat[pi * 4] = M.roughness ?? 0.8; T.mat[pi * 4 + 1] = M.translucency ?? 0; }
          T.mat[pi * 4 + 2] = occ; T.mat[pi * 4 + 3] = M.kind ?? 0;
        }
      }
    }
  }
}

export const drawMesh = (T, mesh, cam, materials, idTag = 0) => raster(T, mesh, cam, materials, 'g', idTag);
export const drawDepth = (T, mesh, cam, materials) => raster(T, mesh, cam, materials, 'd');

// Light the G-buffer. light = { sun: unit vector toward the sun, sunColor, sky, ground (ambient
// colours, linear), exposure }. Returns display-encoded RGB bytes. opts.background(x, y) -> linear rgb.
export function shadeTarget(T, light, opts = {}) {
  const { w, h } = T, out = new Uint8Array(w * h * 3);
  const L = light.sun, sc = light.sunColor, sky = light.sky, gr = light.ground, ex = light.exposure ?? 1;
  const S = opts.shadow, Sm = opts.shadowCam?.viewProj;
  const eye = opts.eye;
  const c = [0, 0, 0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (T.depth[i] === Infinity) {
      const bg = opts.background ? opts.background(x, y) : [0.5, 0.6, 0.7];
      c[0] = bg[0]; c[1] = bg[1]; c[2] = bg[2];
    } else {
      const nx = T.nrm[i * 3], ny = T.nrm[i * 3 + 1], nz = T.nrm[i * 3 + 2];
      const px = T.pos[i * 3], py = T.pos[i * 3 + 1], pz = T.pos[i * 3 + 2];
      const rough = T.mat[i * 4], trans = T.mat[i * 4 + 1], occ = T.mat[i * 4 + 2];
      let vis = 1;
      if (S) {
        // shadow-map lookup, 2x2 PCF, a small normal-offset bias
        const ox = px + nx * 0.03, oy = py + ny * 0.03, oz = pz + nz * 0.03;
        const cx = Sm[0] * ox + Sm[4] * oy + Sm[8] * oz + Sm[12], cy = Sm[1] * ox + Sm[5] * oy + Sm[9] * oz + Sm[13];
        const cz = Sm[2] * ox + Sm[6] * oy + Sm[10] * oz + Sm[14], cw = Sm[3] * ox + Sm[7] * oy + Sm[11] * oz + Sm[15];
        const u = (cx / cw * 0.5 + 0.5) * S.w, v = (0.5 - cy / cw * 0.5) * S.h, zz = cz / cw;
        let lit = 0;
        for (let k = 0; k < 4; k++) {
          const sx = Math.floor(u - 0.5 + (k & 1)), sy = Math.floor(v - 0.5 + (k >> 1));
          if (sx < 0 || sy < 0 || sx >= S.w || sy >= S.h) { lit++; continue; }
          if (zz <= S.depth[sy * S.w + sx] + 0.004) lit++;
        }
        vis = lit / 4;
      }
      const ndl = nx * L[0] + ny * L[1] + nz * L[2];
      const hemi = ny * 0.5 + 0.5;
      let vx = 0, vy = 0, vz = 1;
      if (eye) { vx = eye[0] - px; vy = eye[1] - py; vz = eye[2] - pz; const l = Math.hypot(vx, vy, vz) || 1; vx /= l; vy /= l; vz /= l; }
      // Blinn-Phong highlight from roughness
      let hx = L[0] + vx, hy = L[1] + vy, hz = L[2] + vz; const hl = Math.hypot(hx, hy, hz) || 1;
      const ndh = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl);
      const shin = 2 / Math.max(0.02, rough * rough * rough * rough) - 2;
      const spec = ndl > 0 ? Math.pow(ndh, shin) * (shin + 8) / 25 * 0.04 * vis : 0;
      // translucency: sun through the leaf toward the viewer
      const back = trans > 0 ? Math.max(0, -ndl) * trans * vis * (0.6 + 0.4 * Math.max(0, -(vx * L[0] + vy * L[1] + vz * L[2]))) : 0;
      for (let k = 0; k < 3; k++) {
        const al = T.alb[i * 4 + k];
        const amb = (gr[k] + (sky[k] - gr[k]) * hemi) * occ;
        c[k] = al * (amb + sc[k] * Math.max(0, ndl) * vis) + al * al * 1.6 * sc[k] * back + sc[k] * spec;
      }
    }
    for (let k = 0; k < 3; k++) {
      const v = 1 - Math.exp(-c[k] * ex);   // a soft shoulder
      out[i * 3 + k] = Math.round(Math.pow(Math.min(1, Math.max(0, v)), 1 / GAMMA) * 255);
    }
  }
  return out;
}

// Box-filter an RGB byte image down by an integer factor.
export function downsample(rgb, w, h, f) {
  const W = w / f, H = h / f, out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let k = 0; k < 3; k++) {
    let s = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += rgb[((y * f + j) * w + x * f + i) * 3 + k];
    out[(y * W + x) * 3 + k] = Math.round(s / (f * f));
  }
  return out;
}

// Camera helpers (column-major).
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
}
export function ortho(l, r, b, t, n, f) {
  return [2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1];
}
export function lookAt(eye, target, up = [0, 1, 0]) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1];
}
export function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
