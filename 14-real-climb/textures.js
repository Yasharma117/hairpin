// Procedural textures, painted into canvases at load. No downloaded images: every surface here is generated, so the
// study runs offline and the look can be tuned in code. Each one is a stand-in for a scanned material later
// (asphalt, laterite, bark, needles), and it has the same channels that scan would have: colour, roughness, normal.
import * as THREE from 'three';
import { rng, vnoise, fbm, clamp, sstep, lerp } from './noise.js';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function toTexture(c, srgb, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// height field (Float32Array, w*h) → tangent-space normal map
function normalMap(H, w, h, strength) {
  const c = canvas(w, h), g = c.getContext('2d'), img = g.createImageData(w, h), d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const l = H[y * w + ((x - 1 + w) % w)], r = H[y * w + ((x + 1) % w)];
    const u = H[((y - 1 + h) % h) * w + x], dn = H[((y + 1) % h) * w + x];
    let nx = (l - r) * strength, ny = (dn - u) * strength, nz = 1;
    const k = 1 / Math.hypot(nx, ny, nz); nx *= k; ny *= k; nz *= k;
    const i = (y * w + x) * 4;
    d[i] = (nx * .5 + .5) * 255; d[i + 1] = (ny * .5 + .5) * 255; d[i + 2] = (nz * .5 + .5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, false);
}

/* ---------- the road: worn, patched, damp two-lane asphalt with Indian NH markings ----------
   One tile is the full road width (u) by 28 m of road (v). Markings: a 3 m dash every 7.5 m on the centre line,
   worn solid white edge lines. Wet: the wheel tracks are polished, puddles sit in the ruts and along the edge. */
export const ROAD_W = 6.6, ROAD_TILE = 28;
export function asphalt() {
  const W = 512, H = 2048, r = rng(11);
  const col = new Float32Array(W * H * 3), rough = new Float32Array(W * H), hgt = new Float32Array(W * H);
  // tar patches: rectangles of newer, darker, smoother asphalt
  const patches = Array.from({ length: 9 }, () => ({ x: (r() - .5) * 5, y: r() * ROAD_TILE, w: .6 + r() * 1.8, h: 1 + r() * 4, k: .8 + r() * .12, o: r() * 50 }));
  const pmY = ROAD_TILE / H, pmX = ROAD_W / W;
  for (let py = 0; py < H; py++) {
    const ym = py * pmY, vy = ym / ROAD_TILE;
    for (let px = 0; px < W; px++) {
      const xm = px * pmX - ROAD_W / 2, ax = Math.abs(xm), i = py * W + px;
      // aggregate: fine stones in a binder; tiles along v (period = tile)
      const grain = vnoise(px * .9, py * .9, 0, H * .9) * .5 + vnoise(px * .3, py * .3, 0, H * .3) * .5;
      const speck = r();
      const mottle = fbm(xm * .5, vy * 14, 4, 0, 14);
      let a = .30 + mottle * .05 + grain * .035 + (speck > .985 ? .12 : speck < .02 ? -.06 : 0);
      let ro = .78 + grain * .06, h = grain * .6 + (speck > .985 ? .8 : 0);
      // tyre tracks: two per lane, polished and darker
      for (const c of [-2.45, -.85, .85, 2.45]) { const t = Math.exp(-((xm - c) ** 2) / .07); a -= t * .05; ro -= t * .22; }
      // patches
      for (const p of patches) {
        let dy = Math.abs(ym - p.y); dy = Math.min(dy, ROAD_TILE - dy);
        // ragged, hand-laid edges: the outline wanders with noise and the tar feathers out
        const rag = fbm(xm * 4 + p.o, ym * 4, 3) * .18, ex = Math.abs(xm - p.x) - p.w / 2 + rag, ey = dy - p.h / 2 + rag;
        const inP = sstep(.04, -.04, Math.max(ex, ey));
        if (inP > 0) { a = lerp(a, a * p.k, inP); ro -= .08 * inP; h -= .12 * inP; }
      }
      // crumbling edges: the tar breaks up into gravel and red soil
      const crumble = sstep(2.95, 3.3, ax + fbm(vy * 40, xm, 3, 40) * .35);
      if (crumble > 0) { a += crumble * (.08 + grain * .06); ro += crumble * .1; h -= crumble * .7; }
      // markings, worn by tyres and rain
      const wear = sstep(-.15, .25, fbm(xm * 3, vy * 60, 4, 0, 60) + grain * .3);
      const dash = ax < .07 && (ym % 7.5) < 3;
      const edge = ax > 2.9 && ax < 3.02;
      let paint = 0;
      if (dash) paint = .85 * wear; if (edge) paint = .7 * wear * (1 - crumble);
      // puddles: low spots in the ruts and against the edge
      const pud = fbm(xm * .7 + 3, vy * 9, 4, 0, 9) + Math.exp(-((ax - 2.45) ** 2) / .25) * .3 + sstep(2.6, 3.1, ax) * .25;
      const wet = sstep(.28, .38, pud);
      let R = a, G = a, B = a * 1.02;
      if (crumble > 0) { R += crumble * .06; G += crumble * .02; }   // laterite red in the broken edge
      if (paint > 0) { R = R + (.86 - R) * paint; G = G + (.85 - G) * paint; B = B + (.8 - B) * paint; ro = ro * (1 - paint) + .55 * paint; h += paint * .4; }
      R *= 1 - wet * .35; G *= 1 - wet * .35; B *= 1 - wet * .3; ro = ro * (1 - wet) + .04 * wet; h = h * (1 - wet * .8);
      col[i * 3] = R; col[i * 3 + 1] = G; col[i * 3 + 2] = B; rough[i] = clamp(ro, .03, 1); hgt[i] = h;
    }
  }
  // cracks: random walks, darker and a little damp
  const crack = (x, y, n) => {
    let a = r() * Math.PI * 2;
    for (let k = 0; k < n; k++) {
      a += (r() - .5) * .9; x += Math.cos(a) * 1.5; y += Math.sin(a) * 1.5;
      const ix = Math.round(x), iy = ((Math.round(y) % H) + H) % H;
      if (ix < 2 || ix > W - 3) break;
      for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]]) { const j = (iy + oy) % H * W + ix + ox; col[j * 3] *= .55; col[j * 3 + 1] *= .55; col[j * 3 + 2] *= .55; rough[j] = .4; hgt[j] -= .9; }
      if (r() < .02) crack(x, y, n * .5);
    }
  };
  for (let k = 0; k < 40; k++) crack(r() * W, r() * H, 60 + r() * 220);
  const cc = canvas(W, H), rc = canvas(W, H), g1 = cc.getContext('2d'), g2 = rc.getContext('2d');
  const i1 = g1.createImageData(W, H), i2 = g2.createImageData(W, H);
  for (let i = 0; i < W * H; i++) {
    i1.data[i * 4] = clamp(col[i * 3], 0, 1) * 255; i1.data[i * 4 + 1] = clamp(col[i * 3 + 1], 0, 1) * 255; i1.data[i * 4 + 2] = clamp(col[i * 3 + 2], 0, 1) * 255; i1.data[i * 4 + 3] = 255;
    const v = rough[i] * 255; i2.data[i * 4] = v; i2.data[i * 4 + 1] = v; i2.data[i * 4 + 2] = v; i2.data[i * 4 + 3] = 255;
  }
  g1.putImageData(i1, 0, 0); g2.putImageData(i2, 0, 0);
  const map = toTexture(cc, true), roughnessMap = toTexture(rc, false);
  map.wrapS = roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  const nm = normalMap(hgt, W, H, 1.4); nm.wrapS = THREE.ClampToEdgeWrapping;
  return { map, roughnessMap, normalMap: nm };
}

/* ---------- ground detail: a tiling multiplier and normal for grass, soil and laterite (vertex colours carry hue) ---------- */
export function groundDetail() {
  const S = 512, P = 16;
  const c = canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), hgt = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * P, v = y / S * P;
    // isotropic: clods and grit, no directional grain (it read as fur once projected onto the cut faces)
    const n = fbm(u, v, 5, P, P), grit = vnoise(x * .6, y * .6, S * .6, S * .6);
    const val = .78 + n * .18 + grit * .05, i = y * S + x;
    hgt[i] = n * 1.5 + grit * .35;
    img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = clamp(val, 0, 1) * 255; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { map: toTexture(c, false), normalMap: normalMap(hgt, S, S, 2.5) };
}

/* ---------- Khasi pine: needle sprays (alpha cards) and fissured red-grey bark ---------- */
export function needles() {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = rng(3);
  g.clearRect(0, 0, S, S);
  // a twig from left to right with long drooping needles in threes
  g.lineCap = 'round';
  for (let k = 0; k < 520; k++) {
    const t = r(), x0 = 12 + t * (S - 30), y0 = S * .5 + Math.sin(t * 3) * 10 + (r() - .5) * 8;
    const ang = (r() < .5 ? -1 : 1) * (.5 + r() * 1.1) + .35, len = 28 + r() * 46;
    const sh = 22 + r() * 40, gr = 50 + r() * 45, bl = 22 + r() * 20;
    g.strokeStyle = `rgba(${sh},${gr},${bl},${.75 + r() * .25})`; g.lineWidth = .9 + r() * .9;
    g.beginPath(); g.moveTo(x0, y0);
    g.quadraticCurveTo(x0 + Math.cos(ang) * len * .5, y0 + Math.sin(ang) * len * .5, x0 + Math.cos(ang) * len, y0 + Math.sin(ang) * len + len * .25);
    g.stroke();
  }
  g.strokeStyle = 'rgb(58,40,28)'; g.lineWidth = 3;
  g.beginPath(); g.moveTo(4, S * .5); g.quadraticCurveTo(S * .5, S * .5 + 6, S - 14, S * .5 - 4); g.stroke();
  const t = toTexture(c, true, false); t.premultiplyAlpha = false; return t;
}

export function bark() {
  const W = 256, H = 512, c = canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), hgt = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const u = x / W * 8, v = y / H * 4;
    const plates = Math.abs(fbm(u, v * .5, 4, 8, 2));
    const fiss = sstep(.0, .12, plates);
    const n = fbm(u * 3, v * 3, 3, 24, 12), i = y * W + x;
    hgt[i] = fiss + n * .3;
    const k = .35 + fiss * .4 + n * .08;
    img.data[i * 4] = k * 255 * 1.05; img.data[i * 4 + 1] = k * 255 * .82; img.data[i * 4 + 2] = k * 255 * .7; img.data[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return { map: toTexture(c, true), normalMap: normalMap(hgt, W, H, 3) };
}

// broad leaves for the roadside scrub (alpha card)
export function leaves() {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), r = rng(9);
  for (let k = 0; k < 70; k++) {
    const x = 20 + r() * (S - 40), y = 20 + r() * (S - 40), a = r() * Math.PI * 2, l = 18 + r() * 22;
    g.save(); g.translate(x, y); g.rotate(a);
    const gr = 55 + r() * 50; g.fillStyle = `rgb(${25 + r() * 25},${gr},${20 + r() * 18})`;
    g.beginPath(); g.ellipse(0, 0, l, l * .38, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
    g.restore();
  }
  return toTexture(c, true, false);
}

/* ---------- road furniture ---------- */
// the parapet: black and yellow bands, weathered, with dirt splashed up from the road
export function parapet() {
  const W = 256, H = 128, c = canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const band = Math.floor(x / (W / 4)) % 2 === 0, i = (y * W + x) * 4;
    const n = fbm(x / 18, y / 18, 4), dirt = sstep(.55, 1, y / H + n * .25);
    let R = band ? .9 : .07, G = band ? .68 : .07, B = band ? .1 : .07;
    const wear = sstep(.35, .6, fbm(x / 9 + 9, y / 9, 3));   // paint flaking to grey concrete
    R = R + (.55 - R) * wear * .6; G = G + (.53 - G) * wear * .6; B = B + (.5 - B) * wear * .6;
    R = R + (.32 - R) * dirt * .7; G = G + (.22 - G) * dirt * .7; B = B + (.15 - B) * dirt * .7;
    const k = .92 + n * .1;
    img.data[i] = clamp(R * k, 0, 1) * 255; img.data[i + 1] = clamp(G * k, 0, 1) * 255; img.data[i + 2] = clamp(B * k, 0, 1) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return toTexture(c, true, false);
}

// a national-highway kilometre stone: yellow cap, white body, place and distance
export function kmStone(place, km) {
  const W = 256, H = 384, c = canvas(W, H), g = c.getContext('2d');
  g.clearRect(0, 0, W, H); g.fillStyle = '#e9e4d6'; g.fillRect(0, 128, W, H - 128);
  g.fillStyle = '#e8b41c'; g.beginPath(); g.moveTo(0, 150); g.lineTo(0, 128); g.arc(W / 2, 128, W / 2, Math.PI, 0); g.lineTo(W, 150); g.closePath(); g.fill();
  g.fillStyle = '#181818'; g.textAlign = 'center'; g.font = 'bold 44px "DejaVu Sans", Arial, sans-serif';
  g.fillText('NH 6', W / 2, 108);
  g.font = 'bold 34px "DejaVu Sans", Arial, sans-serif'; g.fillText(place, W / 2, 220);
  g.font = 'bold 80px "DejaVu Sans", Arial, sans-serif'; g.fillText(String(km), W / 2, 310);
  // grime from the road, rising from the bottom
  const r = rng(km);
  for (let k = 0; k < 900; k++) { const y = H - Math.pow(r(), 2.2) * H * .6; g.fillStyle = `rgba(70,45,30,${r() * .08})`; g.fillRect(r() * W, y, 2 + r() * 6, 2 + r() * 6); }
  return toTexture(c, true, false);
}

// the red-bordered warning triangle with the hairpin symbol
export function hairpinSign(left) {
  const S = 256, c = canvas(S, S), g = c.getContext('2d');
  const tri = (pad) => { g.beginPath(); g.moveTo(S / 2, pad); g.lineTo(S - pad, S - pad * 1.2); g.lineTo(pad, S - pad * 1.2); g.closePath(); };
  g.fillStyle = '#c8241c'; tri(6); g.fill(); g.fillStyle = '#f3f1ea'; tri(34); g.fill();
  g.strokeStyle = '#111'; g.lineWidth = 13; g.lineCap = 'butt';
  g.save(); if (left) { g.translate(S, 0); g.scale(-1, 1); }
  g.beginPath(); g.moveTo(108, 205); g.lineTo(108, 125); g.arc(128, 125, 20, Math.PI, 0); g.lineTo(148, 172); g.stroke();
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(134, 170); g.lineTo(162, 170); g.lineTo(148, 194); g.closePath(); g.fill();
  g.restore();
  return toTexture(c, true, false);
}

export function chevron() {
  const W = 128, H = 192, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#e8b41c'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(34, 30); g.lineTo(78, 96); g.lineTo(34, 162); g.lineTo(58, 162); g.lineTo(102, 96); g.lineTo(58, 30); g.closePath(); g.fill();
  g.strokeStyle = '#111'; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, H - 6);
  return toTexture(c, true, false);
}

// Meghalaya commercial plate: black on yellow
export function plate(text) {
  const W = 256, H = 64, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#efc020'; g.fillRect(0, 0, W, H);
  g.strokeStyle = '#111'; g.lineWidth = 3; g.strokeRect(3, 3, W - 6, H - 6);
  g.fillStyle = '#111'; g.font = 'bold 38px "DejaVu Sans", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, W / 2, H / 2 + 2);
  return toTexture(c, true, false);
}

/* ---------- the low beam: a light cookie with the hard horizontal cut-off and the kerb-side step-up ----------
   India drives on the left, so the step-up (the beam reaching further along the kerb) is on the left. */
export function lowBeam() {
  const S = 256, c = canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / S * 2 - 1, v = 1 - y / S * 2, i = (y * S + x) * 4;
    // a real low beam: a hot band just under a sharp cut-off, wide sideways, and only a few per cent aimed at the
    // foreground (so the road at your bumper doesn't burn out). The cookie spans the cone (about ±35°).
    const cut = u < -.05 ? .06 + (-.05 - u) * .35 : .0;        // the step-up on the left
    const below = sstep(cut + .02, cut - .03, v);
    const hot = Math.exp(-((u + .04) ** 2 / .05 + (v + .045) ** 2 / .0035));
    const band = Math.exp(-(u * u / .45 + (v + .06) ** 2 / .012));
    const fore = .055 * sstep(-.95, -.15, v) * Math.exp(-u * u / .5);
    const rim = sstep(1, .8, Math.hypot(u, v));
    const k = clamp((hot + band * .45 + fore) * below * rim, 0, 1);
    img.data[i] = k * 255; img.data[i + 1] = k * 248; img.data[i + 2] = k * 232; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = toTexture(c, true, false); return t;
}
