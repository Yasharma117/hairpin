// The taxi (Hairpin's black hatchback with the yellow roof and the yellow commercial plates) and the oncoming goods
// truck, as physically based models built in code. Each is a stand-in a scanned or Spline-made GLB can replace:
// ?taxi=path/to/model.glb swaps the taxi's body and keeps its lights, wheels and driving.
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { sstep, lerp } from './noise.js';
import { plate, lowBeam } from './textures.js';

const BLACK = new THREE.Color('#0b0c0e'), YELLOW = new THREE.Color('#f2b91e');
export const WHEELBASE = 2.14, WHEEL_R = .31;

function tyre() {
  const prof = [[.205, -.085], [.27, -.092], [.3, -.083], [.316, -.05], [.32, 0], [.316, .05], [.3, .083], [.27, .092], [.205, .085]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 40); g.rotateX(Math.PI / 2); return g;
}
function rim() {
  const prof = [[.0, .07], [.06, .072], [.13, .06], [.175, .045], [.205, .05], [.21, -.07], [.0, -.07]].map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(prof, 32); g.rotateX(Math.PI / 2); return g;
}

function wheel(mats) {
  const w = new THREE.Group(), spin = new THREE.Group();
  const t = new THREE.Mesh(tyre(), mats.rubber), r = new THREE.Mesh(rim(), mats.steel);
  // lug pattern: small dark dimples so the spin reads
  for (let i = 0; i < 4; i++) { const n = new THREE.Mesh(new THREE.CylinderGeometry(.018, .018, .02, 8).rotateX(Math.PI / 2), mats.dark); const a = i / 4 * Math.PI * 2; n.position.set(Math.cos(a) * .08, Math.sin(a) * .08, .075); spin.add(n); }
  t.castShadow = r.castShadow = true; spin.add(t, r); w.add(spin); w.userData.spin = spin; return w;
}

export function makeTaxi(env) {
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body); car.name = 'taxi';
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .3, metalness: .05, clearcoat: 1, clearcoatRoughness: .05, envMap: env, envMapIntensity: 1.4 }),
    glass: new THREE.MeshPhysicalMaterial({ color: '#07090b', roughness: .03, metalness: 0, clearcoat: 1, envMap: env, envMapIntensity: 2.2, side: THREE.DoubleSide }),
    rubber: new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: .88 }),
    steel: new THREE.MeshStandardMaterial({ color: '#8c9096', roughness: .32, metalness: .9, envMap: env }),
    chrome: new THREE.MeshStandardMaterial({ color: '#d7dadf', roughness: .12, metalness: 1, envMap: env, envMapIntensity: 1.5 }),
    dark: new THREE.MeshStandardMaterial({ color: '#111214', roughness: .6 }),
    head: new THREE.MeshStandardMaterial({ color: '#fff4df', emissive: '#fff1d6', emissiveIntensity: 6, roughness: .1 }),
    tail: new THREE.MeshStandardMaterial({ color: '#4a0805', emissive: '#ff0a02', emissiveIntensity: 1.6, roughness: .2 }),
    amber: new THREE.MeshStandardMaterial({ color: '#8a4a08', emissive: '#ff8a1a', emissiveIntensity: .0, roughness: .2 }),
  };
  /* the body: one bevelled extrusion of the side profile, wheel arches cut in, tumblehome and plan rounding bent in */
  const s = new THREE.Shape();
  s.moveTo(-1.6, .27); s.lineTo(-1.44, .27); s.lineTo(-1.44, .3); s.absarc(-1.07, .3, .37, Math.PI, 0, true); s.lineTo(-.7, .27);
  s.lineTo(.7, .27); s.lineTo(.7, .3); s.absarc(1.07, .3, .37, Math.PI, 0, true); s.lineTo(1.44, .27);
  s.lineTo(1.58, .27); s.quadraticCurveTo(1.66, .3, 1.66, .4); s.lineTo(1.65, .64); s.quadraticCurveTo(1.63, .74, 1.5, .77);
  s.lineTo(.98, .88); s.lineTo(.44, 1.36); s.quadraticCurveTo(.4, 1.39, .3, 1.39); s.lineTo(-1.3, 1.4); s.quadraticCurveTo(-1.42, 1.4, -1.46, 1.33);
  s.lineTo(-1.6, .88); s.quadraticCurveTo(-1.66, .7, -1.64, .5); s.lineTo(-1.6, .27);
  const DEPTH = 1.36, BT = .06;
  let g = new THREE.ExtrudeGeometry(s, { depth: DEPTH, bevelEnabled: true, bevelThickness: BT, bevelSize: .045, bevelSegments: 5, curveSegments: 18 });
  g.translate(0, 0, -DEPTH / 2);
  const taper = (x, y) => lerp(1, .8, sstep(.9, 1.42, y)) * (1 - .06 * sstep(1.15, 1.7, Math.abs(x)) - .03 * sstep(.3, .9, y) * 0);
  { const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * taper(p.getX(i), p.getY(i))); }
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); g.computeVertexNormals();
  { // paint: black body, yellow roof panel
    const p = g.attributes.position, n = g.attributes.normal, c = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) { const roof = p.getY(i) > 1.37 && p.getX(i) < .36 && p.getX(i) > -1.42 && n.getY(i) > .55; const k = roof ? YELLOW : BLACK; c.set([k.r, k.g, k.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  }
  const shell = new THREE.Mesh(g, mats.paint); shell.castShadow = shell.receiveShadow = true; body.add(shell);
  const halfW = (x, y) => (DEPTH / 2 + BT) * taper(x, y);

  /* glass: side windows follow the tumblehome; windscreen and hatch sit on their slopes */
  const sideWin = pts => {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), out = [];
    for (const sgn of [1, -1]) {
      const wg = new THREE.ShapeGeometry(sh, 4), p = wg.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, sgn * (halfW(p.getX(i), p.getY(i)) + .003));
      wg.computeVertexNormals(); out.push(new THREE.Mesh(wg, mats.glass));
    }
    return out;
  };
  body.add(...sideWin([[-.3, .95], [.86, .95], [.42, 1.32], [-.3, 1.32]]));
  body.add(...sideWin([[-.98, .95], [-.42, .95], [-.42, 1.33], [-.98, 1.33]]));
  body.add(...sideWin([[-1.5, .95], [-1.1, .95], [-1.1, 1.33], [-1.37, 1.33]]));
  const slopeGlass = (a, b, inset) => {
    const d = new THREE.Vector2(b[0] - a[0], b[1] - a[1]), L = d.length(); d.normalize();
    const nrm = new THREE.Vector2(d.y, -d.x); if (nrm.x * (a[0] > 0 ? 1 : -1) < 0) nrm.negate();
    const P = [], ends = [inset / L, 1 - inset / L];
    for (const t of ends) { const x = a[0] + (b[0] - a[0]) * t + nrm.x * .05, y = a[1] + (b[1] - a[1]) * t + nrm.y * .05, hw = halfW(x, y) - .07; P.push([x, y, -hw], [x, y, hw]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P.flat(), 3)); geo.setIndex([0, 1, 2, 2, 1, 3]); geo.computeVertexNormals();
    return new THREE.Mesh(geo, mats.glass);
  };
  body.add(slopeGlass([.98, .88], [.44, 1.36], .05), slopeGlass([-1.46, 1.33], [-1.6, .88], .06));

  /* lamps, grille, bumpers, plates, mirrors, trim */
  const box = (w, h, d, m, x, y, z, r = .012) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); b.position.set(x, y, z); b.castShadow = true; body.add(b); return b; };
  for (const z of [-1, 1]) {
    box(.05, .16, .31, mats.chrome, 1.69, .6, z * .46, .015);
    box(.03, .125, .27, mats.head, 1.708, .6, z * .46, .01);
    box(.04, .06, .1, mats.amber, 1.7, .47, z * .6, .01).userData.indicator = true;
    box(.05, .26, .16, mats.tail, -1.69, .66, z * .56, .012).userData.tail = true;
    box(.12, .08, .06, mats.dark, .86, .98, z * (halfW(.86, .98) + .05));                 // mirror
    box(2.5, .025, .02, mats.chrome, -.1, .33, z * (halfW(0, .33) + .005), .006);           // sill trim
    box(.1, .025, .02, mats.chrome, -.48, .8, z * (halfW(-.48, .8) + .005), .006);          // door handles
    box(.1, .025, .02, mats.chrome, .3, .8, z * (halfW(.3, .8) + .005), .006);
  }
  box(.03, .16, .56, mats.dark, 1.69, .6, 0, .01);
  for (let k = 0; k < 4; k++) box(.02, .016, .52, mats.chrome, 1.707, .545 + k * .035, 0, .005);
  box(.16, .15, 1.5, mats.dark, 1.66, .33, 0, .04); box(.16, .15, 1.5, mats.dark, -1.66, .33, 0, .04);
  box(.01, .02, 1.36, mats.chrome, 1.745, .37, 0, .005); box(.01, .02, 1.36, mats.chrome, -1.745, .37, 0, .005);
  const pt = plate('ML 05 T 2417'), pm = new THREE.MeshStandardMaterial({ map: pt, roughness: .4, emissive: '#ffffff', emissiveMap: pt, emissiveIntensity: .0 });
  const fp = new THREE.Mesh(new THREE.PlaneGeometry(.5, .125), pm); fp.position.set(1.75, .43, 0); fp.rotation.y = Math.PI / 2; body.add(fp);
  const rp = new THREE.Mesh(new THREE.PlaneGeometry(.5, .125), pm.clone()); rp.material.emissiveIntensity = .35; rp.position.set(-1.75, .52, 0); rp.rotation.y = -Math.PI / 2; body.add(rp);
  const aerial = new THREE.Mesh(new THREE.CylinderGeometry(.004, .004, .8, 4), mats.dark); aerial.position.set(.72, 1.25, .62); aerial.rotation.z = .4; body.add(aerial);
  // a little light inside: the dashboard and the driver's phone
  const dash = new THREE.PointLight('#ffb070', 1.2, 2.2, 2); dash.position.set(.4, 1.0, .25); body.add(dash);

  /* wheels */
  const wheels = [];
  for (const [x, z] of [[1.07, .69], [1.07, -.69], [-1.07, .69], [-1.07, -.69]]) {
    const steer = new THREE.Group(), w = wheel(mats); steer.position.set(x, WHEEL_R, z); if (z < 0) w.rotation.y = Math.PI; steer.add(w); car.add(steer);
    wheels.push({ steer, spin: w.userData.spin, front: x > 0, side: Math.sign(z) });
  }

  /* lights: two low beams with the cut-off cookie, and the tail glow */
  const cookie = lowBeam(), beams = [];
  for (const z of [-.46, .46]) {
    const L = new THREE.SpotLight('#fff3dd', 30000, 120, .62, .2, 2);
    L.position.set(1.72, .6, z); L.target.position.set(30, .1, z * .6); L.map = cookie;
    L.castShadow = true; L.shadow.mapSize.set(1024, 1024); L.shadow.camera.near = .3; L.shadow.camera.far = 110; L.shadow.bias = -.0012; L.shadow.normalBias = .09;   // the light grazes the cut faces; low bias shows as acne hatching
    body.add(L, L.target); beams.push(L);
  }
  const tailLight = new THREE.PointLight('#ff2010', 1.6, 7, 2); tailLight.position.set(-1.9, .66, 0); body.add(tailLight);

  // ?taxi=model.glb: a scanned or Spline-exported body replaces the shell (scaled to 3.45 m long, nose to +x)
  async function swapBody(url, rotY = 0) {
    const gltf = await new GLTFLoader().loadAsync(url), m = gltf.scene;
    m.rotation.y = rotY; m.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), k = 3.45 / Math.max(size.x, size.z);
    m.scale.setScalar(k); m.updateMatrixWorld(true); bb.setFromObject(m);
    m.position.set(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
    m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material && 'envMap' in o.material) o.material.envMap = env; } });
    for (const o of [...body.children]) if (o.isMesh) o.visible = false;
    for (const w of wheels) w.steer.visible = false;
    body.add(m);
  }
  return { car, body, wheels, beams, mats, tailLight, swapBody };
}

/* ---------- the oncoming goods truck: mostly its lights at night, so the body is simple and dark ---------- */
export function makeTruck(env) {
  const t = new THREE.Group(), mats = {
    cab: new THREE.MeshPhysicalMaterial({ color: '#4e1a0c', roughness: .45, clearcoat: .6, envMap: env }),
    box: new THREE.MeshStandardMaterial({ color: '#2a2418', roughness: .85 }),
    rubber: new THREE.MeshStandardMaterial({ color: '#0d0d0e', roughness: .9 }),
    steel: new THREE.MeshStandardMaterial({ color: '#555', roughness: .5, metalness: .8, envMap: env }),
    dark: new THREE.MeshStandardMaterial({ color: '#111', roughness: .6 }),
    head: new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff4e0', emissiveIntensity: 5 }),
    marker: new THREE.MeshStandardMaterial({ color: '#f80', emissive: '#ff9a20', emissiveIntensity: 5 }),
    tail: new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1a0a', emissiveIntensity: 2 }),
  };
  const box = (w, h, d, m, x, y, z, r = .04) => { const b = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), m); b.position.set(x, y, z); b.castShadow = true; t.add(b); return b; };
  box(1.7, 1.9, 2.3, mats.cab, 2.3, 1.75, 0, .12);
  box(4.4, 2.2, 2.4, mats.box, -.95, 2.0, 0, .05);
  box(6.6, .25, 2.0, mats.dark, .2, .75, 0, .02);
  box(.1, 1.0, 2.1, mats.dark, 3.16, 1.25, 0, .02);                    // the bumper and grille face
  for (const z of [-.78, .78]) { box(.06, .22, .22, mats.head, 3.2, 1.25, z, .05); box(.06, .3, .14, mats.tail, -3.17, 1.1, z * 1.2, .03); }
  for (let k = -4; k <= 4; k++) box(.08, .08, .08, mats.marker, 3.0, 2.75, k * .26, .03);   // the amber row over the cab
  for (const [x, z] of [[2.2, 1.05], [2.2, -1.05], [-1.6, 1.05], [-1.6, -1.05], [-2.5, 1.05], [-2.5, -1.05]]) {
    const w = new THREE.Mesh(tyre(), mats.rubber); w.scale.setScalar(1.6); w.position.set(x, .5, z); w.castShadow = true; t.add(w);
  }
  const beams = [];
  for (const z of [-.78, .78]) {
    const L = new THREE.SpotLight('#fff4e0', 30000, 120, .5, .55, 2); L.position.set(3.25, 1.25, z); L.target.position.set(18, -.6, z * .4);
    t.add(L, L.target); beams.push(L);
  }
  return { truck: t, beams };
}
