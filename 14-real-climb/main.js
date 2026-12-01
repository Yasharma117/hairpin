// Realism study 01: the climb. One renderer, physically based light, a film pipeline.
// ?q=low      lighter build (fewer trees and grass, no MSAA, smaller shadows)
// ?cam=chase|film|bonnet   starting camera      ?s=metres   start further up the road
// ?still      settle the shot and freeze (for QA stills)      ?taxi=model.glb[&taxiRot=deg]   swap in a modelled body
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { buildRoute, buildTerrain, buildRoad, buildFar, farHeight, HALF, LANE } from './terrain.js';
import { buildNature } from './nature.js';
import { buildProps } from './props.js';
import { LIT, sky, environment, cloudSea, valleyLights, mist, rain, beamCone } from './atmosphere.js';
import { makeTaxi, makeTruck, WHEELBASE, WHEEL_R } from './vehicles.js';
import { makeAudio } from './audio.js';
import { clamp, lerp, damp, sstep } from './noise.js';

const QS = new URLSearchParams(location.search);
const q = { low: QS.get('q') === 'low' };
const STILL = QS.has('still');
const $ = s => document.querySelector(s);
const status = t => { $('#status').textContent = t; };
const frame = () => new Promise(r => requestAnimationFrame(() => r()));

/* ---------- renderer and film pipeline ---------- */
const canvas = $('#c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const DPR = Math.min(devicePixelRatio || 1, q.low ? 1 : 1.5);
renderer.setPixelRatio(DPR); renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = Number(QS.get('exposure')) || 1.2;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x000000, .0075); scene.fog.color.setRGB(.026, .031, .047);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, .1, 9000);

const rt = new THREE.WebGLRenderTarget(innerWidth * DPR, innerHeight * DPR, { type: THREE.HalfFloatType, samples: q.low ? 0 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), .32, .45, 1.1);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uFade: { value: 1 }, uBars: { value: 0 }, uAspect: { value: 1 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uFade, uBars, uAspect; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - .5, k = c * dot(c, c) * .006;
      vec3 col = vec3(texture2D(tDiffuse, vUv + k).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - k).b);
      col *= smoothstep(1.05, .2, length(c * vec2(uAspect * .75, 1.)));                    // lens vignette
      col += (h(vUv * 1000. + fract(uTime * 7.3)) - .5) * .035 * (1. - col * .6);           // film grain
      col = col * .975 + vec3(.004, .006, .01);                                              // a cool lift in the blacks
      col = mix(col, vec3(.62, .64, .66), uFade);                                            // the cloud: whiteout between loops
      col *= step(uBars, vUv.y) * step(uBars, 1. - vUv.y);
      gl_FragColor = vec4(col, 1.);
    }`,
});
composer.addPass(finish);

/* ---------- build the world ---------- */
async function build() {
  const T0 = performance.now(), lap = n => console.info(n, Math.round(performance.now() - T0) + ' ms');
  status('Laying the road'); await frame();
  const route = buildRoute();
  status('Cutting it into the hill'); await frame();
  const terrain = buildTerrain(route, q); scene.add(terrain.mesh); lap('terrain');
  scene.add(buildRoad(route, q));
  const mid = { x: (route.bounds.minX + route.bounds.maxX) / 2, z: (route.bounds.minZ + route.bounds.maxZ) / 2 };
  const far = buildFar(route, terrain, q); scene.add(far);
  haze(far.material);
  status('Sky, cloud and the valley'); await frame();
  const env = environment(renderer); scene.environment = env;
  scene.add(sky(), cloudSea(-150), valleyLights((x, z, r) => farHeight(x, z, r), mid, q));
  status('Parapets, stones and the chai shack'); await frame();
  const props = buildProps(scene, route, terrain, q);
  status('Pines, scrub and grass'); await frame();
  buildNature(scene, route, terrain, q, LIT.uTime, [props.shack]); lap('nature');
  scene.add(mist(q.low ? 110 : 240), rain(q.low ? 2500 : 7000));
  // moonlight and the sky's fill
  const moon = new THREE.DirectionalLight('#9fb4e0', .55);
  moon.castShadow = true; moon.shadow.mapSize.set(q.low ? 1024 : 2048, q.low ? 1024 : 2048);
  Object.assign(moon.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 400 }); moon.shadow.bias = -.0005; moon.shadow.normalBias = .04;
  scene.add(moon, moon.target);
  scene.add(new THREE.HemisphereLight('#3a4a6e', '#0b0c08', .4));
  return { route, terrain, props, moon, env };
}

// aerial perspective for the far hills: they fade into the night haze over kilometres, not the local fog's metres
function haze(mat) {
  mat.fog = false;
  mat.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHW;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvHW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHW;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float hd = length(vHW - cameraPosition); gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(.03, .036, .055), 1. - exp(-hd * .00065));`);
  };
}

/* ---------- driving ---------- */
const VTOP = 16.5, VCRUISE = 9, ALAT = 2.6, BRK = 3.6;
function speedLimit(route, s) {
  const p = {}; let lim = VTOP;
  for (let d = 0; d < 70; d += 2.5) { route.at(s + d, p); const vm = Math.min(VTOP, Math.sqrt(ALAT / Math.max(Math.abs(p.k), 1e-4))); lim = Math.min(lim, Math.sqrt(vm * vm + 2 * BRK * d)); }
  return lim;
}
// a vehicle's pose on the road: axle points in its lane, so it turns, pitches and climbs with the road
function pose(route, s, lane, dir, obj) {
  const a = {}, b = {};
  route.at(s + dir * WHEELBASE / 2, a); route.at(s - dir * WHEELBASE / 2, b);
  const crown = .07 * (1 - (lane / HALF) ** 2);
  const fx = a.x + a.lx * lane, fz = a.z + a.lz * lane, rx = b.x + b.lx * lane, rz = b.z + b.lz * lane;
  obj.position.set((fx + rx) / 2, (a.y + b.y) / 2 + crown, (fz + rz) / 2);
  obj.rotation.order = 'YXZ';
  obj.rotation.y = Math.atan2(-(fz - rz), fx - rx);
  obj.rotation.z = Math.atan2(a.y - b.y, Math.hypot(fx - rx, fz - rz));
  return a;
}

/* ---------- cameras ---------- */
const CAMS = ['chase', 'film', 'bonnet'];
let camMode = CAMS.includes(QS.get('cam')) ? QS.get('cam') : 'chase', shot = null, orbit = Number(QS.get('orbit')) || 0, orbitV = 0;

async function main() {
  const W = await build();
  const { route, terrain } = W;
  status('Starting the engine'); await frame();
  const taxi = makeTaxi(W.env); scene.add(taxi.car);
  if (QS.get('taxi')) await taxi.swapBody(QS.get('taxi'), (Number(QS.get('taxiRot')) || 0) * Math.PI / 180).catch(e => console.warn('taxi model', e));
  const cones = [];
  for (const L of taxi.beams) { const c = beamCone(26, 6.5, '#fff3dd', 1); c.position.copy(L.position); c.lookAt(L.target.position); c.rotateY(-Math.PI / 2); taxi.body.add(c); cones.push(c); }
  const truck = makeTruck(W.env); scene.add(truck.truck);
  for (const L of truck.beams) { const c = beamCone(30, 7, '#fff4e0', .8); c.position.copy(L.position); c.lookAt(L.target.position); c.rotateY(-Math.PI / 2); truck.truck.add(c); }
  const audio = makeAudio();

  const car = { s: Number(QS.get('s')) || 14, v: VCRUISE, hold: false, spin: 0, roll: 0, pitch: 0, rollV: 0, pitchV: 0, brake: 0 };
  const trk = { s: route.length - 5, v: 8, wait: QS.has('s') ? 0 : 6, spin: 0 };
  let fade = 1, looping = 0, t = 0;

  /* input: hold anywhere (or Space) to go faster; drag to look round; C, M, R */
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, moved: 0 }; car.hold = true; audio.unlock(); canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!down) return; const dx = e.clientX - down.x; down.x = e.clientX; down.moved += Math.abs(dx); if (camMode === 'chase') orbitV = dx * .006; });
  const up = () => { down = null; car.hold = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  addEventListener('keydown', e => {
    if (e.code === 'Space') { car.hold = true; audio.unlock(); e.preventDefault(); }
    if (e.key === 'c' || e.key === 'C') setCam(CAMS[(CAMS.indexOf(camMode) + 1) % CAMS.length]);
    if (e.key === 'm' || e.key === 'M') audio.toggle();
    if (e.key === 'r' || e.key === 'R') LIT.uRain.value = LIT.uRain.value ? 0 : 1;
  });
  addEventListener('keyup', e => { if (e.code === 'Space') car.hold = false; });
  for (const b of document.querySelectorAll('[data-cam]')) b.addEventListener('click', () => setCam(b.dataset.cam));
  function setCam(m) { camMode = m; shot = null; snap = true; for (const b of document.querySelectorAll('[data-cam]')) b.setAttribute('aria-pressed', b.dataset.cam === m); }
  let snap = true;
  setCam(camMode);

  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmpV = new THREE.Vector3(), fwd = new THREE.Vector3(), tgt = new THREE.Vector3();
  function updateCamera(dt) {
    const P = taxi.car.position; fwd.set(Math.cos(taxi.car.rotation.y), 0, -Math.sin(taxi.car.rotation.y));
    let fov = 52, want, look;
    if (camMode === 'chase') {
      orbit += orbitV; orbitV *= .85; if (!down && !STILL) orbit *= 1 - damp(.6, dt);
      const a = Math.atan2(fwd.z, fwd.x) + Math.PI + orbit;
      want = tmpV.set(P.x + Math.cos(a) * 7.4, P.y + 2.3, P.z + Math.sin(a) * 7.4);
      look = tgt.copy(P).addScaledVector(fwd, 3.2); look.y += .95;
    } else if (camMode === 'bonnet') {
      want = taxi.body.localToWorld(tmpV.set(.86, 1.09, .26)); look = taxi.body.localToWorld(tgt.set(24, .4, .1)); fov = 64;
    } else {
      // film: a roadside camera ahead of the taxi; over a hairpin, a high shot looking down into the bend
      if (!shot || car.s > shot.until || shot.t > 11) {
        const hp = route.hair.find(h => h.s0 > car.s + 25 && h.s0 < car.s + 110), p = {};
        if (hp && (!shot || shot.kind !== 'hair' || shot.hp !== hp)) {
          route.at(hp.mid, p); const o = 16 * hp.sign;
          shot = { kind: 'hair', hp, pos: new THREE.Vector3(p.x + p.lx * o, p.y + 16, p.z + p.lz * o), until: hp.s1 + 18, t: 0, fov: 38 };
        } else {
          const sc = car.s + 50; route.at(sc, p);
          const hl = terrain.heightAt(p.x + p.lx * 8, p.z + p.lz * 8), hr = terrain.heightAt(p.x - p.lx * 8, p.z - p.lz * 8), side = hl < hr ? 1 : -1;
          const x = p.x + p.lx * 7.5 * side, z = p.z + p.lz * 7.5 * side;
          shot = { kind: 'road', pos: new THREE.Vector3(x, Math.max(terrain.heightAt(x, z), p.y) + 1.3, z), until: sc + 14, t: 0, fov: 28 };
        }
        snap = true;
      }
      shot.t += dt; want = tmpV.copy(shot.pos); look = tgt.copy(P); look.y += .8; fov = shot.fov;
    }
    // keep the camera out of the hill
    const ground = terrain.heightAt(want.x, want.z) + (camMode === 'bonnet' ? -10 : .7);
    if (want.y < ground) want.y = ground;
    const k = snap ? 1 : camMode === 'bonnet' ? 1 : damp(camMode === 'chase' ? 4.2 : 12, dt);
    camPos.lerp(want, k); camLook.lerp(look, snap ? 1 : damp(camMode === 'film' ? 6 : 9, dt)); snap = false;
    camera.position.copy(camPos); camera.lookAt(camLook);
    if (camera.fov !== fov) { camera.fov = lerp(camera.fov, fov, .2); if (Math.abs(camera.fov - fov) < .05) camera.fov = fov; camera.updateProjectionMatrix(); }
    finish.uniforms.uBars.value = lerp(finish.uniforms.uBars.value, camMode === 'film' ? .09 : 0, damp(4, dt));
  }

  const hud = { kmh: $('#kmh'), km: $('#km') }, P = new THREE.Vector3(), D = new THREE.Vector3();
  function lamps(lights, base) {
    lights.forEach((L, i) => { L.getWorldPosition(P); L.target.getWorldPosition(D); LIT.uHL.value[base + i].copy(P); LIT.uHD.value[base + i].copy(D.sub(P).normalize()); });
  }

  function step(dt) {
    t += dt; LIT.uTime.value = t; finish.uniforms.uTime.value = t;
    /* the taxi */
    const lim = speedLimit(route, car.s), want = Math.min(car.hold ? VTOP : VCRUISE, lim);
    const acc = clamp(want - car.v, -4.5 * dt, (car.hold ? 2.6 : 1.4) * dt), prevV = car.v;
    car.v = Math.max(0, car.v + acc); car.s += car.v * dt;
    const decel = (prevV - car.v) / Math.max(dt, 1e-3);
    car.brake = lerp(car.brake, decel > .9 ? 1 : 0, damp(10, dt));
    const a = pose(route, car.s, LANE, 1, taxi.car);
    const k = a.k, latA = car.v * car.v * k;
    // body on its springs: roll out of the bend, squat and dive with the throttle and brake
    const rollT = clamp(-latA * .014, -.07, .07), pitchT = clamp(-decel * .006 + (acc / dt > .5 ? .008 : 0), -.03, .03);
    car.rollV += ((rollT - car.roll) * 60 - car.rollV * 9) * dt; car.roll += car.rollV * dt;
    car.pitchV += ((pitchT - car.pitch) * 60 - car.pitchV * 9) * dt; car.pitch += car.pitchV * dt;
    taxi.body.rotation.set(car.roll, 0, car.pitch); taxi.body.position.y = Math.sin(t * 13) * .004 * car.v / VTOP;
    car.spin += car.v * dt / WHEEL_R;
    for (const w of taxi.wheels) { w.spin.rotation.z = -car.spin * w.side; if (w.front) w.steer.rotation.y = -Math.atan(WHEELBASE * k) * 1.1; }
    taxi.mats.tail.emissiveIntensity = .9 + car.brake * 3; taxi.tailLight.intensity = 1.6 + car.brake * 4;
    taxi.mats.amber.emissiveIntensity = 0;
    /* the truck, coming down */
    if (trk.wait > 0) { trk.wait -= dt; truck.truck.visible = false; LIT.uHK.value[2] = LIT.uHK.value[3] = 0; truck.beams.forEach(b => b.visible = false); }
    else {
      truck.truck.visible = true; truck.beams.forEach(b => b.visible = true); LIT.uHK.value[2] = LIT.uHK.value[3] = 1.2;
      const lp = {}; let tl = 13; for (let d = 0; d < 60; d += 3) { route.at(trk.s - d, lp); const vm = Math.sqrt(2.2 / Math.max(Math.abs(lp.k), 1e-4)); tl = Math.min(tl, Math.sqrt(vm * vm + 2 * 3 * d)); }
      trk.v += clamp(tl - trk.v, -4 * dt, 1.5 * dt); trk.s -= trk.v * dt;
      pose(route, trk.s, -LANE, -1, truck.truck);
      if (trk.s < 6) { trk.s = route.length - 5; trk.wait = 25; }
    }
    /* the loop: at the top the road goes into the cloud, and you come round again */
    if (car.s > route.length - 30 && !looping) looping = 1;
    if (looping) { fade = Math.min(1, fade + dt / 2.2); LIT.uMist.value = 1 + fade * 3; if (fade >= 1) { car.s = 14; car.v = VCRUISE; snap = true; shot = null; looping = 0; trk.s = route.length - 5; trk.wait = 8; } }
    else { fade = Math.max(0, fade - dt / 2.5); LIT.uMist.value = 1; }
    finish.uniforms.uFade.value = fade * fade * (3 - 2 * fade);
    // moon shadows follow the taxi
    W.moon.position.copy(taxi.car.position).addScaledVector(LIT.uMoon.value, 150); W.moon.target.position.copy(taxi.car.position);
    // the shack's bulb flickers a little on a weak supply
    W.props.lamp.intensity = 60 * (.92 + .08 * Math.sin(t * 37) * Math.sin(t * 5.3)); LIT.uLamp.value.copy(W.props.lamp.getWorldPosition(P));
    updateCamera(dt);
    taxi.car.updateMatrixWorld(true); truck.truck.updateMatrixWorld(true);
    lamps(taxi.beams, 0); lamps(truck.beams, 2);
    audio.update(car.v / VTOP, car.hold, dt);
    hud.kmh.textContent = Math.round(car.v * 3.6); hud.km.textContent = (44 - car.s / 1000 * 1).toFixed(1);
  }

  addEventListener('resize', () => {
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); finish.uniforms.uAspect.value = camera.aspect;
  });
  finish.uniforms.uAspect.value = camera.aspect;

  $('#loading').classList.add('gone'); status('');
  let last = performance.now(), frames = 0, fpsT = 0;
  if (STILL) {
    // settle: a couple of seconds of simulated driving at a fixed step, then hold the frame
    fade = 0; trk.wait = 0; trk.s = Math.min(route.length - 5, car.s + 160);
    for (let i = 0; i < 120; i++) step(1 / 60);
    fade = 0; finish.uniforms.uFade.value = 0;
    composer.render(); await frame(); composer.render();
    window.__ready = true; return;
  }
  renderer.setAnimationLoop(() => {
    const now = performance.now(), dt = Math.min((now - last) / 1000, 1 / 20); last = now;
    step(dt); composer.render();
    if (QS.has('fps')) { frames++; fpsT += dt; if (fpsT > 1) { $('#status').textContent = `${Math.round(frames / fpsT)} fps`; frames = 0; fpsT = 0; } }
  });
  window.__ready = true;
}

main().catch(e => { console.error(e); status('Something broke: ' + e.message); window.__ready = true; });
