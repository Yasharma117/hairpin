// Road furniture that makes it this road and no other: black-and-yellow parapets on the drop, NH 6 kilometre stones
// counting down to Shillong, the hairpin warning and the chevrons round each bend, electricity poles with sagging
// wires, and a chai shack on a hairpin, its bulb the only warm light on the hill.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { rng, lerp } from './noise.js';
import { parapet, kmStone, hairpinSign, chevron } from './textures.js';
import { HALF } from './terrain.js';

const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), s3 = new THREE.Vector3(1, 1, 1), p3 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
const yaw = (dx, dz) => Math.atan2(-dz, dx);          // rotation.y that turns +x onto (dx, dz)

export function buildProps(scene, route, terrain, q) {
  const H = terrain.heightAt, r = rng(31), p = {}, out = { lamp: null };
  const sideOf = s => {                                 // which side falls away: +1 left, -1 right, 0 neither
    route.at(s, p);
    const hl = H(p.x + p.lx * 9, p.z + p.lz * 9), hr = H(p.x - p.lx * 9, p.z - p.lz * 9), drop = Math.max(p.y - hl, p.y - hr);
    return drop < 1.6 ? 0 : hl < hr ? 1 : -1;
  };
  const inHair = s => route.hair.find(h => s > h.s0 - 6 && s < h.s1 + 6);
  // where the shack goes (decided first: the parapet and chevrons leave a gap for it)
  const SH = (() => { const hp = route.hair[1]; route.at(hp.mid, p); const o = HALF + 3.4, vx = p.lx * hp.sign, vz = p.lz * hp.sign;
    return { x: p.x + vx * o, y: p.y + .02, z: p.z + vz * o, vx, vz }; })();

  /* parapets: 1.2 m blocks with gaps on the legs, continuous round the hairpins */
  const pg = new RoundedBoxGeometry(1.2, .55, .32, 2, .03); pg.translate(0, .275, 0);
  const pmat = new THREE.MeshStandardMaterial({ map: parapet(), roughness: .85 });
  const maxN = Math.ceil(route.length / 1.25), pm = new THREE.InstancedMesh(pg, pmat, maxN);
  let n = 0;
  for (let s = 4; s < route.length - 4;) {
    const hp = inHair(s), side = hp ? hp.sign : sideOf(s);   // round a hairpin the outside is the drop (sign -1: a left turn, so the right side)
    route.at(s, p);
    if (side && Math.hypot(p.x - SH.x, p.z - SH.z) > 6) {
      route.at(s, p);
      const o = HALF + .55, x = p.x + p.lx * o * side, z = p.z + p.lz * o * side;
      m4.compose(p3.set(x, Math.min(p.y, H(x, z) + .05) - .02, z), q4.setFromAxisAngle(Y, yaw(p.dx, p.dz)), s3.set(1, 1, 1));
      pm.setMatrixAt(n++, m4);
    }
    s += hp ? 1.22 : 2.4;
  }
  pm.count = n; pm.castShadow = pm.receiveShadow = true; scene.add(pm);

  /* chevrons and the hairpin warning before each bend */
  const chev = new THREE.MeshStandardMaterial({ map: chevron(), roughness: .35 });
  const post = new THREE.MeshStandardMaterial({ color: '#9a9a96', roughness: .6, metalness: .3 });
  const back = new THREE.MeshStandardMaterial({ color: '#6c6e70', roughness: .5, metalness: .5 });
  const sign = (tex, w, h, x, y, z, ry, poleH, flip = false) => {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.035, .035, poleH, 8), post); pole.position.y = poleH / 2; pole.castShadow = true;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), tex); face.position.set(.03, poleH + h / 2 - .05, 0); face.rotation.y = Math.PI / 2; if (flip) face.scale.x = -1;
    const bk = new THREE.Mesh(new THREE.PlaneGeometry(w, h), back); bk.position.set(.02, poleH + h / 2 - .05, 0); bk.rotation.y = -Math.PI / 2;
    face.castShadow = true; g.add(pole, face, bk); scene.add(g); return g;
  };
  for (const hp of route.hair) {
    // chevrons on the outside, facing the oncoming driver
    for (let s = hp.s0 + 3; s < hp.s1 - 3; s += 5.5) {
      route.at(s, p); const o = (HALF + 1.2) * hp.sign, x = p.x + p.lx * o, z = p.z + p.lz * o;
      if (Math.hypot(x - SH.x, z - SH.z) > 5) sign(chev, .45, .65, x, H(x, z), z, yaw(-p.dx, -p.dz), .7, hp.sign < 0);
    }
    // the warning, 70 m before, on the left verge
    route.at(hp.s0 - 70, p); { const o = HALF + 1.1, x = p.x + p.lx * o, z = p.z + p.lz * o;
      sign(new THREE.MeshStandardMaterial({ map: hairpinSign(hp.sign < 0), roughness: .35, transparent: true, alphaTest: .5 }), .9, .9, x, H(x, z), z, yaw(-p.dx, -p.dz), 1.6); }
  }

  /* kilometre stones on the left verge, every 200 m, counting down */
  const stoneG = new THREE.Group();
  for (let k = 0, s = 60; s < route.length - 20; k++, s += 200) {
    route.at(s, p); const o = HALF + 1.0, x = p.x + p.lx * o, z = p.z + p.lz * o;
    const tex = kmStone('SHILLONG', 44 - k), mat = new THREE.MeshStandardMaterial({ map: tex, roughness: .7 }), plain = new THREE.MeshStandardMaterial({ color: '#d9d4c6', roughness: .8 });
    const st = new THREE.Group(); st.position.set(x, H(x, z) - .05, z); st.rotation.y = yaw(-p.dx, -p.dz);
    const bodyG = new THREE.BoxGeometry(.18, .52, .4); bodyG.translate(0, .26, 0);
    const b = new THREE.Mesh(bodyG, [plain, plain, plain, plain, plain, plain]);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(.2, .2, .18, 20, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#e5b21c', roughness: .6 }));
    cap.rotation.z = Math.PI / 2; cap.position.y = .52;
    mat.alphaTest = .5; const face = new THREE.Mesh(new THREE.PlaneGeometry(.4, .6), mat); face.position.set(.091, .42, 0); face.rotation.y = Math.PI / 2;
    // the face texture is drawn with the arched top: clip it with alphaTest on a matching shape instead of a plane
    b.castShadow = cap.castShadow = true; st.add(b, cap, face); stoneG.add(st);
  }
  scene.add(stoneG);

  /* electricity poles on the uphill side with sagging wires */
  const poleMat = new THREE.MeshStandardMaterial({ color: '#8f8b82', roughness: .8 }), poles = [];
  for (let s = 20; s < route.length; s += 38) {
    if (inHair(s)) continue;
    route.at(s, p); const side = -(sideOf(s) || 1), o = HALF + 2.6, x = p.x + p.lx * o * side, z = p.z + p.lz * o * side, y = H(x, z) - .2;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(.08, .13, 8.5, 8), poleMat); pole.position.set(x, y + 4.25, z); pole.castShadow = true; scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(.08, .08, 1.3), poleMat); arm.position.set(x, y + 8, z); arm.rotation.y = yaw(p.dx, p.dz); arm.castShadow = true; scene.add(arm);
    poles.push({ x, y: y + 8, z, ax: p.lx, az: p.lz });
  }
  const wireMat = new THREE.LineBasicMaterial({ color: '#05060a', transparent: true, opacity: .8 }), pts = [];
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i], b = poles[i + 1], span = Math.hypot(b.x - a.x, b.z - a.z); if (span > 60) continue;
    for (const off of [-.55, .55]) for (let k = 0; k < 16; k++) {
      const t0 = k / 16, t1 = (k + 1) / 16, sag = t => -4 * t * (1 - t) * span * .03;
      const P = t => [lerp(a.x + a.ax * off, b.x + b.ax * off, t), lerp(a.y, b.y, t) + sag(t), lerp(a.z + a.az * off, b.z + b.az * off, t)];
      pts.push(...P(t0), ...P(t1));
    }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  scene.add(new THREE.LineSegments(wg, wireMat));

  /* the chai shack, on stilts over the drop on the outside of the second hairpin, its front to the road */
  const shack = new THREE.Group(); shack.position.set(SH.x, SH.y, SH.z); shack.rotation.y = Math.atan2(-SH.vx, -SH.vz);
  const wood = new THREE.MeshStandardMaterial({ color: '#5a3e28', roughness: .9 }), tin = new THREE.MeshStandardMaterial({ color: '#7d8287', roughness: .45, metalness: .7, side: THREE.DoubleSide });
  const tarp = new THREE.MeshStandardMaterial({ color: '#1d4f8a', roughness: .7, side: THREE.DoubleSide });
  const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = m.receiveShadow = true; shack.add(m); return m; };
  for (const [x, z] of [[-1.6, -1.2], [1.6, -1.2], [-1.6, 1.2], [1.6, 1.2]]) {
    add(new THREE.CylinderGeometry(.06, .07, 2.6, 6), wood, x, 1.3, z);
    add(new THREE.CylinderGeometry(.08, .1, 12, 6), wood, x, -6, z);                               // stilts down the slope
  }
  add(new THREE.BoxGeometry(3.5, .1, 2.8), wood, 0, -.05, 0);                                       // the deck, at road level
  add(new THREE.BoxGeometry(3.3, 2.1, .06), wood, 0, 1.05, -1.2);                                  // back wall
  add(new THREE.BoxGeometry(.06, 2.1, 2.4), wood, -1.62, 1.05, 0);
  add(new THREE.BoxGeometry(3.0, .9, .5), wood, 0, .45, .95);                                       // the counter
  const roofG = new THREE.PlaneGeometry(3.8, 3.2, 40, 1); { const pp = roofG.attributes.position; for (let i = 0; i < pp.count; i++) pp.setZ(i, Math.sin(pp.getX(i) * 18) * .025); }
  add(roofG, tin, 0, 2.7, 0, -Math.PI / 2 + .14);
  add(new THREE.PlaneGeometry(3.4, .9, 1, 1), tarp, 0, 2.2, 1.6, .5);
  // the counter's things: jars, a kettle, glasses, a stool
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#cfe3d8', roughness: .05, transmission: 0, transparent: true, opacity: .45 });
  for (let i = 0; i < 5; i++) add(new THREE.CylinderGeometry(.09, .09, .26, 12), glassM, -1.0 + i * .26, 1.03, .95);
  add(new THREE.CylinderGeometry(.12, .15, .22, 14), new THREE.MeshStandardMaterial({ color: '#b8b2a6', metalness: .9, roughness: .3 }), .9, 1.01, .9);
  add(new THREE.CylinderGeometry(.2, .2, .45, 10), wood, .6, .22, 1.8);
  // the bulb
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(.06, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffb45a', emissiveIntensity: 30 }));
  bulb.position.set(0, 2.25, .5); shack.add(bulb);
  const wireB = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .35, 4), new THREE.MeshBasicMaterial({ color: '#000' })); wireB.position.set(0, 2.45, .5); shack.add(wireB);
  const lamp = new THREE.PointLight('#ffa64a', 60, 40, 2); lamp.position.set(0, 2.2, .7); lamp.castShadow = false;   // a point-light shadow re-renders the hill six times a frame; not worth it for one bulb lamp.shadow.mapSize.set(512, 512); lamp.shadow.bias = -.002;
  shack.add(lamp); scene.add(shack);
  out.lamp = lamp; out.bulb = bulb; out.shack = { x: SH.x, z: SH.z, r: 6 };
  return out;
}
