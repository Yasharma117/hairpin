// Seeded randomness and value noise, shared by the terrain, the scatter and the procedural textures.
// Everything is deterministic: the same seed builds the same road, so QA stills are repeatable.

export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const P = new Uint8Array(256);
{ const r = rng(7); for (let i = 0; i < 256; i++) P[i] = i; for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [P[i], P[j]] = [P[j], P[i]]; } }
const hash = (ix, iy) => P[(P[ix & 255] + iy) & 255] / 255;
const fade = t => t * t * (3 - 2 * t);

// value noise in [-1, 1]; px/py > 0 make it periodic (for tiling textures)
export function vnoise(x, y, px = 0, py = 0) {
  let ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy, u = fade(fx), v = fade(fy);
  let ix1 = ix + 1, iy1 = iy + 1;
  if (px) { ix = ((ix % px) + px) % px; ix1 = ((ix1 % px) + px) % px; }
  if (py) { iy = ((iy % py) + py) % py; iy1 = ((iy1 % py) + py) % py; }
  const a = hash(ix, iy), b = hash(ix1, iy), c = hash(ix, iy1), d = hash(ix1, iy1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

export function fbm(x, y, oct = 5, px = 0, py = 0) {
  let s = 0, a = .5, f = 1, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x * f, y * f, px * f, py * f); n += a; f *= 2; a *= .5; }
  return s / n;
}

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (k, dt) => 1 - Math.exp(-k * dt);
