// What grows on the hillside: Khasi pines (tall, straight, the crown in the upper half), roadside scrub, grass that
// moves in the wind, and rocks fallen from the cut. Everything is instanced, so a few draw calls carry it all.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, fbm, lerp, sstep } from './noise.js';
import { needles, bark, leaves } from './textures.js';
import { HALF } from './terrain.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(), p3 = new THREE.Vector3();

// a card (PlaneGeometry, +X along `dir`) placed at `at`, rolled about dir
function card(w, h, at, dir, roll) {
  const g = new THREE.PlaneGeometry(w, h); g.translate(w * .45, 0, 0);
  const X = dir.clone().normalize(), up = Math.abs(X.y) > .9 ? V(1, 0, 0) : V(0, 1, 0);
  let Y = up.clone().sub(X.clone().multiplyScalar(up.dot(X))).normalize();
  Y.applyAxisAngle(X, roll); const Z = X.clone().cross(Y);
  m4.makeBasis(X, Y, Z).setPosition(at); g.applyMatrix4(m4); return g;
}
function stick(r0, r1, len, at, dir) {
  const g = new THREE.CylinderGeometry(r1, r0, len, 5, 1, true); g.translate(0, len / 2, 0);
  q4.setFromUnitVectors(V(0, 1, 0), dir.clone().normalize()); m4.compose(at, q4, s3.set(1, 1, 1)); g.applyMatrix4(m4); return g;
}

function pine(seed, q) {
  const r = rng(seed), H = 1, wood = [], leaf = [];
  const tr = .017, lean = (r() - .5) * .04;
  const trunk = new THREE.CylinderGeometry(tr * .3, tr, H, 8, 10, true); trunk.translate(0, H / 2, 0);
  { const p = trunk.attributes.position, uv = trunk.attributes.uv; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 2.2) * lean); uv.setY(i, uv.getY(i) * 14); } }
  wood.push(trunk);
  const crown0 = .45 + r() * .12, whorls = q.low ? 8 : 11;
  for (let w = 0; w < whorls; w++) {
    const t = w / (whorls - 1), y = lerp(crown0, .97, t), nb = 4 + (r() * 3 | 0);
    const len = lerp(.2, .05, t) * (.75 + r() * .5);
    for (let b = 0; b < nb; b++) {
      const az = b / nb * Math.PI * 2 + r() * .7 + w * 1.3, droop = lerp(-.22, .4, t) + (r() - .5) * .25;
      const dir = V(Math.cos(az) * Math.cos(droop), Math.sin(droop), Math.sin(az) * Math.cos(droop));
      const at = V(Math.sin(y * 2.2) * lean, y, 0);
      wood.push(stick(tr * .3, tr * .07, len, at, dir));
      for (const f of q.low ? [.55] : [.35, .75]) {
        const p = at.clone().add(dir.clone().multiplyScalar(len * f)), cw = len * .7 + .02, ch = cw * .55;
        const sag = dir.clone(); sag.y -= .25;
        const roll = r() * Math.PI;
        leaf.push(card(cw, ch, p, sag, roll), card(cw, ch, p, sag, roll + Math.PI / 2));
      }
    }
  }
  for (let k = 0; k < 4; k++) leaf.push(card(.06, .05, V(Math.sin(2.2) * lean, .97, 0), V(Math.cos(k * 1.6) * .3, 1, Math.sin(k * 1.6) * .3), k));
  const W = mergeGeometries(wood), L = mergeGeometries(leaf);
  // foliage normals point out from the crown's axis, half-blended with up: soft, volumetric shading on flat cards
  const p = L.attributes.position, n = L.attributes.normal, cy = (crown0 + 1) / 2;
  for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), (p.getY(i) - cy) * .6, p.getZ(i)).normalize(); v.y += .25; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return { wood: W, leaf: L };
}

function shrub(seed) {
  const r = rng(seed), cards = [];
  for (let k = 0; k < 16; k++) {
    const d = V(r() - .5, r() * .7, r() - .5).normalize(), at = d.clone().multiplyScalar(.25 + r() * .3); at.y += .3;
    cards.push(card(.9, .9, at.clone().sub(d.clone().multiplyScalar(.4)), d, r() * Math.PI));
  }
  const g = mergeGeometries(cards), p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) { const v = V(p.getX(i), p.getY(i) - .3, p.getZ(i)).normalize(); v.y += .5; v.normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

function rock(seed) {
  const r = rng(seed), g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
  const sx = .7 + r() * .6, sy = .45 + r() * .35, sz = .7 + r() * .6, o = r() * 100;
  for (let i = 0; i < p.count; i++) {
    const v = V(p.getX(i), p.getY(i), p.getZ(i)), k = 1 + fbm(v.x * 1.4 + o, v.y * 1.4 + v.z * 1.1, 4) * .55;
    p.setXYZ(i, v.x * k * sx, v.y * k * sy, v.z * k * sz);
  }
  g.computeVertexNormals(); return g;
}

function addWind(mat, time, k) {
  mat.onBeforeCompile = s => {
    s.uniforms.uTime = time;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 ip = instanceMatrix[3].xyz; float h = max(position.y, 0.);
        float w = sin(uTime * 1.3 + ip.x * .21 + ip.z * .17) * .6 + sin(uTime * 2.9 + ip.x * .8) * .25;
        transformed.x += w * h * h * ${k.toFixed(3)}; transformed.z += w * h * h * ${(k * .5).toFixed(3)}; }`);
  };
}

export function buildNature(scene, route, terrain, q, time, avoid) {
  const r = rng(21), e = terrain.extent, H = terrain.heightAt;
  const slope = (x, z) => { const a = H(x + 1, z) - H(x - 1, z), b = H(x, z + 1) - H(x, z - 1); return Math.hypot(a, b) / 2; };
  const free = (x, z, rad) => !avoid.some(a => Math.hypot(a.x - x, a.z - z) < a.r + rad);
  const out = [];

  /* pines */
  const barkT = bark(), needleT = needles();
  barkT.map.wrapS = barkT.map.wrapT = THREE.RepeatWrapping;
  const woodMat = new THREE.MeshStandardMaterial({ map: barkT.map, normalMap: barkT.normalMap, roughness: .95 });
  const leafMat = new THREE.MeshStandardMaterial({ map: needleT, alphaTest: .42, side: THREE.DoubleSide, roughness: 1, color: '#5f6e4c', envMapIntensity: .12 });
  addWind(leafMat, time, .006);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: needleT, alphaTest: .42 });
  const VARS = q.low ? 2 : 4, COUNT = q.low ? 260 : 620;
  const pines = Array.from({ length: VARS }, (_, i) => pine(100 + i, q));
  const spots = Array.from({ length: VARS }, () => []);
  for (let tries = 0; tries < COUNT * 12 && spots.flat().length < COUNT; tries++) {
    const x = lerp(e.x0 + 4, e.x1 - 4, r()), z = lerp(e.z0 + 4, e.z1 - 4, r());
    const d = route.dist(x, z, 40);
    if (d < HALF + 4.5 || !free(x, z, 3)) continue;
    const dens = sstep(-.2, .35, fbm(x / 60, z / 60, 3)) * .85 + .15;
    if (r() > dens || slope(x, z) > 1.1) continue;
    const h = 16 + r() * 14;
    spots[(r() * VARS) | 0].push([x, H(x, z) - .3, z, h, r() * Math.PI * 2]);
  }
  pines.forEach((g, i) => {
    const list = spots[i]; if (!list.length) return;
    const wood = new THREE.InstancedMesh(g.wood, woodMat, list.length), leaf = new THREE.InstancedMesh(g.leaf, leafMat, list.length);
    list.forEach(([x, y, z, h, a], k) => { m4.compose(p3.set(x, y, z), q4.setFromAxisAngle(V(0, 1, 0), a), s3.set(h * (.9 + (k % 5) * .05), h, h)); wood.setMatrixAt(k, m4); leaf.setMatrixAt(k, m4); });
    wood.castShadow = leaf.castShadow = true; wood.receiveShadow = leaf.receiveShadow = true; leaf.customDepthMaterial = depth;
    scene.add(wood, leaf); out.push(wood, leaf);
  });

  /* scrub along the road and under the pines */
  const leafT = leaves(), shrubMat = new THREE.MeshStandardMaterial({ map: leafT, alphaTest: .5, side: THREE.DoubleSide, roughness: 1, color: '#7f8e6a', envMapIntensity: .15 });
  addWind(shrubMat, time, .08);
  const shrubDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: leafT, alphaTest: .5 });
  const SHR = q.low ? 260 : 700, sg = shrub(5), sm = new THREE.InstancedMesh(sg, shrubMat, SHR);
  let ns = 0;
  for (let tries = 0; tries < SHR * 20 && ns < SHR; tries++) {
    const x = lerp(e.x0, e.x1, r()), z = lerp(e.z0, e.z1, r()), d = route.dist(x, z, 30);
    if (d < HALF + 1.6 || !free(x, z, 1)) continue;
    if (r() > (d < 14 ? .9 : .25)) continue;
    const s = .5 + r() * 1.3;
    m4.compose(p3.set(x, H(x, z) - .1, z), q4.setFromAxisAngle(V(0, 1, 0), r() * 6.28), s3.set(s, s * (.6 + r() * .5), s));
    sm.setMatrixAt(ns, m4); sm.setColorAt(ns++, new THREE.Color().setHSL(.2 + r() * .08, .35, .35 + r() * .2));
  }
  sm.count = ns; sm.castShadow = true; sm.receiveShadow = true; sm.customDepthMaterial = shrubDepth;
  scene.add(sm); out.push(sm);

  /* grass: tapered blades, dark at the root */
  const blade = new THREE.PlaneGeometry(.032, 1, 1, 3); blade.translate(0, .5, 0);
  { const p = blade.attributes.position, c = new Float32Array(p.count * 3), n = blade.attributes.normal;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (1 - y) * 1.2); p.setZ(i, y * y * .15); const k = .25 + y * .75; c.set([k, k, k], i * 3); n.setXYZ(i, 0, 1, 0); }
    blade.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
  const grassMat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .85, envMapIntensity: .3 });
  addWind(grassMat, time, .35);
  const GR = q.low ? 18000 : 60000, gm = new THREE.InstancedMesh(blade, grassMat, GR);
  let ng = 0; const gc = new THREE.Color();
  for (let tries = 0; tries < GR * 6 && ng < GR; tries++) {
    // cluster in tufts: a seed point then a few blades around it
    const x0 = lerp(e.x0 + 20, e.x1 - 20, r()), z0 = lerp(e.z0 + 20, e.z1 - 20, r()), d = route.dist(x0, z0, 30);
    if (d < HALF + .25 || r() > (d < 10 ? 1 : d < 25 ? .25 : .05) || slope(x0, z0) > .6) continue;   // none on the fresh cut faces
    const dry = fbm(x0 / 12, z0 / 12, 2);
    for (let k = 0; k < 14 && ng < GR; k++) {
      const x = x0 + (r() - .5) * .7, z = z0 + (r() - .5) * .7, h = .15 + r() * r() * .8;
      m4.compose(p3.set(x, H(x, z) - .03, z), q4.setFromEuler(new THREE.Euler((r() - .5) * .9, r() * 6.28, (r() - .5) * .9)), s3.set(1, h, 1));
      gm.setMatrixAt(ng, m4); gc.setHSL(lerp(.22, .13, sstep(-.2, .4, dry)), .45, .22 + r() * .14); gm.setColorAt(ng++, gc);
    }
  }
  gm.count = ng; gm.receiveShadow = true;
  scene.add(gm); out.push(gm);

  /* rocks fallen from the cut, along the drain */
  const rockMat = new THREE.MeshStandardMaterial({ color: '#7a6a5e', roughness: .92 });
  const RK = q.low ? 120 : 320, rocks = [0, 1, 2].map(i => new THREE.InstancedMesh(rock(40 + i), rockMat, RK));
  const nr = [0, 0, 0];
  for (let tries = 0; tries < RK * 40 && nr[0] + nr[1] + nr[2] < RK * 3 - 3; tries++) {
    const x = lerp(e.x0, e.x1, r()), z = lerp(e.z0, e.z1, r()), d = route.dist(x, z, 30);
    if (d < HALF + .7 || d > 30 || !free(x, z, 1)) continue;
    const near = d < HALF + 4, sl = slope(x, z);
    if (!(near && r() < .35) && !(sl > .7 && r() < .5)) continue;
    const v = (r() * 3) | 0, s = near ? .15 + r() * .35 : .4 + r() * 1.4;
    m4.compose(p3.set(x, H(x, z) - s * .25, z), q4.setFromEuler(new THREE.Euler(r() * 3, r() * 3, r() * 3)), s3.set(s, s, s));
    rocks[v].setMatrixAt(nr[v]++, m4);
  }
  rocks.forEach((m, i) => { m.count = nr[i]; m.castShadow = m.receiveShadow = true; scene.add(m); out.push(m); });
  return out;
}
