// The hillside, the road cut into it, and the far hills.
// The route is driven like a turtle: curvature along distance, integrated into a path. Five legs climb across the
// slope; four hairpins join them, each eased in and out so the steering builds the way a real bend does.
// The road's height is the hillside's own height along that path, smoothed over 60 m, so the legs sit on the
// slope and the hairpins are cut in. The terrain then bends to the road: a drain and a steep cut on the hill
// side, a fill slope falling away on the valley side.
import * as THREE from 'three';
import { fbm, sstep, clamp, lerp } from './noise.js';
import { asphalt, groundDetail, ROAD_W, ROAD_TILE } from './textures.js';

const G = .3;                                    // the hillside's gradient, rising to the north (-z)
export function baseHeight(x, z) {
  let h = -G * z;
  h += fbm(x / 110 + 10, z / 110, 4) * 14 + fbm(x / 30, z / 30, 3) * 2.5;
  h -= sstep(40, 300, z) * 140;                  // south: the hill falls away towards the plains
  if (h > 110) h = 110 + (h - 110) * .35;        // north: easing onto the plateau
  return h;
}

const LEGS = 5, LEG = 150, R = 11, A = .19, RAMP = 9, DS = .5;
export const HALF = ROAD_W / 2, LANE = 1.65;

export function buildRoute() {
  const ks = [], hair = [];
  for (let leg = 0; leg < LEGS; leg++) {
    const n = LEG / DS, side = leg % 2 ? 1 : -1;
    for (let i = 0; i < n; i++) { const s = i * DS; ks.push(Math.sin(2 * Math.PI * s / LEG) * .005 * side + Math.sin(4 * Math.PI * s / LEG) * .004); }
    if (leg === LEGS - 1) break;
    const sign = leg % 2 === 0 ? -1 : 1, turn = Math.PI - 2 * A, hold = turn * R - RAMP, k = sign / R;
    const start = ks.length * DS, len = hold + 2 * RAMP;
    for (let s = 0; s < len; s += DS) ks.push(k * (s < RAMP ? s / RAMP : s > RAMP + hold ? (len - s) / RAMP : 1));
    hair.push({ s0: start, s1: start + len, mid: start + len / 2, sign });
  }
  // integrate
  const N = ks.length, X = new Float32Array(N), Z = new Float32Array(N), H = new Float32Array(N), Y = new Float32Array(N);
  let x = -LEG / 2, z = 0, a = -A;
  for (let i = 0; i < N; i++) { X[i] = x; Z[i] = z; H[i] = a; a += ks[i] * DS; x += Math.cos(a) * DS; z += Math.sin(a) * DS; }
  // heights: the hillside along the path, smoothed (gaussian, sigma 22 m), so legs ride the slope and hairpins are cut in
  const raw = Float32Array.from({ length: N }, (_, i) => baseHeight(X[i], Z[i]));
  const sig = 22 / DS, W = Math.ceil(sig * 2.5);
  for (let i = 0; i < N; i++) {
    let s = 0, w = 0;
    for (let j = -W; j <= W; j++) { const k = clamp(i + j, 0, N - 1), g = Math.exp(-(j * j) / (2 * sig * sig)); s += raw[k] * g; w += g; }
    Y[i] = s / w;
  }
  const length = (N - 1) * DS;
  const tmp = { x: 0, y: 0, z: 0, dx: 0, dz: 0, k: 0, lx: 0, lz: 0 };
  function at(s, o = tmp) {
    const f = clamp(s / DS, 0, N - 1.001), i = Math.floor(f), t = f - i;
    o.x = lerp(X[i], X[i + 1], t); o.y = lerp(Y[i], Y[i + 1], t); o.z = lerp(Z[i], Z[i + 1], t);
    const h = lerp(H[i], H[i + 1], t); o.dx = Math.cos(h); o.dz = Math.sin(h);
    o.lx = o.dz; o.lz = -o.dx;                     // left = up × forward
    o.k = lerp(ks[i], ks[Math.min(i + 1, N - 1)], t);
    o.grade = (Y[Math.min(i + 1, N - 1)] - Y[i]) / DS;
    return o;
  }
  // a coarse spatial hash of the centreline, for distance queries
  const CELL = 10, grid = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
  for (let i = 0; i < N; i += 2) { const k = key(Math.floor(X[i] / CELL), Math.floor(Z[i] / CELL)); (grid.get(k) || grid.set(k, []).get(k)).push(i); }
  function near(x, z, rad, cb) {
    const r = Math.ceil(rad / CELL), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
    for (let i = ci - r; i <= ci + r; i++) for (let j = cj - r; j <= cj + r; j++) {
      const l = grid.get(key(i, j)); if (!l) continue;
      for (const n of l) { const d = Math.hypot(X[n] - x, Z[n] - z); if (d < rad) cb(n, d); }
    }
  }
  function dist(x, z, rad = 30) { let m = rad; near(x, z, rad, (n, d) => { if (d < m) m = d; }); return m; }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < N; i++) { minX = Math.min(minX, X[i]); maxX = Math.max(maxX, X[i]); minZ = Math.min(minZ, Z[i]); maxZ = Math.max(maxZ, Z[i]); }
  return { at, length, near, dist, X, Y, Z, H, N, DS, hair, bounds: { minX, maxX, minZ, maxZ } };
}

/* ---------- the local terrain: 1.25 m grid, road-conforming ---------- */
export function buildTerrain(route, q) {
  const M = 95, cell = q.low ? 2 : 1.25, b = route.bounds;
  const x0 = b.minX - M, z0 = b.minZ - M, w = b.maxX - b.minX + 2 * M, d = b.maxZ - b.minZ + 2 * M;
  const nx = Math.ceil(w / cell), nz = Math.ceil(d / cell);
  const geo = new THREE.PlaneGeometry(nx * cell, nz * cell, nx, nz); geo.rotateX(-Math.PI / 2);
  geo.translate(x0 + nx * cell / 2, 0, z0 + nz * cell / 2);
  const pos = geo.attributes.position, n = pos.count, hts = new Float32Array(n), road = new Float32Array(n), cutA = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), z = pos.getZ(v), base = baseHeight(x, z);
    let dmin = 1e9; const hits = [];
    route.near(x, z, 24, (i, dd) => { hits.push(i, dd); if (dd < dmin) dmin = dd; });
    let h = base, cut = 0;
    if (hits.length) {
      let sw = 0, sh = 0;
      for (let k = 0; k < hits.length; k += 2) {
        const i = hits[k], dd = hits[k + 1], hr = route.Y[i], rel = base - hr;
        const ditch = rel > 0 ? Math.exp(-((dd - (HALF + .9)) ** 2) / .25) * .45 : 0;    // the hill-side drain
        const F = rel > 0 ? 3.5 + rel * .12 : 9 + Math.min(-rel, 30) * .25;
        const t = sstep(HALF + 1.3, HALF + 1.3 + F, dd);
        let hi = lerp(hr - .14 - (dd > HALF ? (dd - HALF) * .06 : 0) - ditch, base, t);
        if (rel > 0) hi += fbm(x / 8, z / 8, 3) * .7 * t * (1 - t) * 4;                   // a rough cut face (broad: finer than the grid would alias into streaks)
        const wgt = Math.exp(-(dd * dd - dmin * dmin) / 16);
        sw += wgt; sh += hi * wgt;
        if (dd === dmin) cut = rel > 0 ? t * (1 - t) * 4 : 0;
      }
      h = sh / sw;
    }
    hts[v] = h; road[v] = dmin; cutA[v] = cut; pos.setY(v, h);
  }
  geo.computeVertexNormals();
  // colour: grass and pine litter on the open slope, red laterite on the cut faces, gravel and dust at the shoulder
  const nrm = geo.attributes.normal, col = new Float32Array(n * 3), c = new THREE.Color();
  const GRASS = new THREE.Color('#3b4a22'), DRY = new THREE.Color('#5b5530'), LITTER = new THREE.Color('#4a3420'), LATERITE = new THREE.Color('#7a3f24'), ROCK = new THREE.Color('#5d5047'), GRAVEL = new THREE.Color('#6a5a4a');
  for (let v = 0; v < n; v++) {
    const x = pos.getX(v), z = pos.getZ(v), ny = nrm.getY(v), dd = road[v];
    const nz = fbm(x / 14, z / 14, 3), nn = fbm(x / 4 + 5, z / 4, 2);
    c.copy(GRASS).lerp(DRY, sstep(-.1, .4, nz)).lerp(LITTER, sstep(.1, .5, fbm(x / 9 + 30, z / 9, 3)) * .8);
    const steep = sstep(.86, .62, ny);
    c.lerp(LATERITE, steep * .9).lerp(ROCK, steep * sstep(0, .5, nn) * .6);
    c.lerp(GRAVEL, sstep(HALF + 2.2, HALF + .4, dd) * .9);
    c.multiplyScalar(.85 + nn * .15);
    col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const det = groundDetail(); det.map.repeat.set(1 / 6, 1 / 6); det.normalMap.repeat.set(1 / 6, 1 / 6);
  // world-space UVs so the detail tiles every 6 m
  const uv = geo.attributes.uv; for (let v = 0; v < n; v++) uv.setXY(v, pos.getX(v), pos.getZ(v));
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: det.map, normalMap: det.normalMap, normalScale: new THREE.Vector2(.9, .9), roughness: .93, metalness: 0 });
  triplanar(mat, 6);
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'terrain';
  // height lookup (bilinear on the grid), and the road distance per vertex for scattering
  function heightAt(x, z) {
    const fx = (x - x0) / cell, fz = (z - z0) / cell;
    if (fx < 0 || fz < 0 || fx >= nx || fz >= nz) return baseHeight(x, z);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j, s = nx + 1;
    const a = hts[j * s + i], bb = hts[j * s + i + 1], cc = hts[(j + 1) * s + i], dd = hts[(j + 1) * s + i + 1];
    return lerp(lerp(a, bb, tx), lerp(cc, dd, tx), tz);
  }
  return { mesh, heightAt, extent: { x0, z0, x1: x0 + nx * cell, z1: z0 + nz * cell } };
}

// Triplanar detail: the map and normal are projected along all three axes and blended by the surface normal, so the
// vertical cut faces get undistorted texture instead of the top-down projection smeared down them.
function triplanar(mat, scale) {
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW, vTN;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.)).xyz; vTN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vTW, vTN;
      vec3 triW(){ vec3 b = pow(abs(normalize(vTN)), vec3(4.)); return b / dot(b, vec3(1.)); }`)
      .replace('#include <map_fragment>', `{ vec3 b = triW(); float k = ${(1 / scale).toFixed(5)};
        diffuseColor.rgb *= (texture2D(map, vTW.zy * k) * b.x + texture2D(map, vTW.xz * k) * b.y + texture2D(map, vTW.xy * k) * b.z).rgb; }`)
      .replace('#include <normal_fragment_maps>', `{ vec3 b = triW(), nW = normalize(vTN); float k = ${(1 / scale).toFixed(5)};
        vec2 a = texture2D(normalMap, vTW.zy * k).xy * 2. - 1., c = texture2D(normalMap, vTW.xz * k).xy * 2. - 1., d = texture2D(normalMap, vTW.xy * k).xy * 2. - 1.;
        vec3 pert = vec3(0., a.y, a.x) * b.x + vec3(c.x, 0., c.y) * b.y + vec3(d.x, d.y, 0.) * b.z;
        normal = normalize((viewMatrix * vec4(normalize(nW + pert * normalScale.x), 0.)).xyz); }`);
  };
}

/* ---------- the road surface: crowned, 0.5 m segments, UV in metres along the road ---------- */
export function buildRoad(route, q) {
  const tex = asphalt(), N = route.N, step = q.low ? 2 : 1, ACROSS = [-1, -.66, -.33, 0, .33, .66, 1];
  const rows = Math.floor((N - 1) / step) + 1, cols = ACROSS.length;
  const P = new Float32Array(rows * cols * 3), UV = new Float32Array(rows * cols * 2), idx = [];
  const p = {};
  for (let r = 0; r < rows; r++) {
    const s = r * step * route.DS; route.at(s, p);
    const bank = clamp(-p.k * 6, -.05, .05);        // a little superelevation into the hairpins
    for (let c = 0; c < cols; c++) {
      const o = ACROSS[c] * HALF, k = (r * cols + c);
      P[k * 3] = p.x + p.lx * o; P[k * 3 + 1] = p.y + .07 * (1 - ACROSS[c] ** 2) + bank * o; P[k * 3 + 2] = p.z + p.lz * o;
      UV[k * 2] = (ACROSS[c] + 1) / 2; UV[k * 2 + 1] = s / ROAD_TILE;
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
    const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1;
    idx.push(a, d, b, b, d, e);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2)); geo.setIndex(idx);
  geo.computeVertexNormals();
  // winding check: normals must point up
  if (geo.attributes.normal.getY(0) < 0) { idx.reverse(); geo.setIndex(idx); geo.computeVertexNormals(); }
  const mat = new THREE.MeshStandardMaterial({ map: tex.map, roughnessMap: tex.roughnessMap, normalMap: tex.normalMap, normalScale: new THREE.Vector2(.7, .7), roughness: 1, metalness: 0, envMapIntensity: .9 });
  const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.name = 'road';
  return mesh;
}

/* ---------- the far hills: ridged silhouettes all round, the plains far to the south ---------- */
// r: distance from the middle of the route (the ridges grow with it, so the local hillside stays the one the road is on)
export function farHeight(x, z, r) {
  let h = baseHeight(x, z);
  const ridge = 1 - Math.abs(fbm(x / 520, z / 520, 5)); h += ridge * ridge * 340 * sstep(320, 1100, r) * (1 - sstep(300, 1800, z) * .8);
  return Math.max(h, -230 + fbm(x / 300, z / 300, 3) * 12);      // the plains
}
export function buildFar(route, local, q) {
  const seg = q.low ? 120 : 200, S = 6000;
  const geo = new THREE.PlaneGeometry(S, S, seg, seg); geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, e = local.extent, cx = (route.bounds.minX + route.bounds.maxX) / 2, cz = (route.bounds.minZ + route.bounds.maxZ) / 2;
  const col = new Float32Array(pos.count * 3), c = new THREE.Color(), A = new THREE.Color('#1c2418'), B = new THREE.Color('#2a3326');
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v) + cx, z = pos.getZ(v) + cz, r = Math.hypot(x - cx, z - cz);
    let h = farHeight(x, z, r);
    const inside = x > e.x0 + 4 && x < e.x1 - 4 && z > e.z0 + 4 && z < e.z1 - 4;
    if (inside) h -= 12;
    pos.setX(v, x); pos.setZ(v, z); pos.setY(v, h);
    c.copy(A).lerp(B, fbm(x / 80, z / 80, 3) * .5 + .5);
    col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }));
  mesh.receiveShadow = false; mesh.name = 'far';
  return mesh;
}
