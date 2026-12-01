// The night itself: sky, moonlit cloud, the cloud sea in the valley with villages glowing under it, mist and
// drizzle that you only see where a light falls on them, and the visible cones of the headlights.
// Shared uniforms (LIT) carry the lights to every shader here, so mist and rain light up in the same beams
// that light the road.
import * as THREE from 'three';
import { rng, fbm, lerp } from './noise.js';

export const LIT = {
  uTime: { value: 0 },
  uHL: { value: [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] },   // beam origins
  uHD: { value: [new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(1, 0, 0)] },
  uHK: { value: [1, 1, 0, 0] },                       // beam strengths (the taxi's two, the truck's two)
  uLamp: { value: new THREE.Vector3() }, uLampK: { value: 1 },
  uMoon: { value: new THREE.Vector3(-.35, .42, -.84).normalize() },
  uMist: { value: 1 }, uRain: { value: 1 },
};

const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float fbm2(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++) { s += a * n2(p); p = p * 2.03 + 17.1; a *= .5; } return s; }`;

const GLSL_BEAMS = /* glsl */`
uniform vec3 uHL[4]; uniform vec3 uHD[4]; uniform float uHK[4]; uniform vec3 uLamp; uniform float uLampK;
float beamAt(vec3 p){
  float s = 0.;
  for (int i = 0; i < 4; i++) {
    vec3 v = p - uHL[i]; float d = length(v); float c = dot(v / max(d, 1e-3), uHD[i]);
    s += uHK[i] * smoothstep(.80, .96, c) * smoothstep(.2, 1.5, d) / (1. + d * d * .012);
  }
  float dl = length(p - uLamp); s += uLampK * .5 / (1. + dl * dl * .08);
  return s;
}`;

/* ---------- sky: a gradient, moonlit broken cloud, stars in the gaps, a moon ---------- */
export function sky() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: LIT.uTime, uMoon: LIT.uMoon },
    side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uMoon; varying vec3 vDir; ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir); float up = d.y;
        vec3 hz = vec3(.030, .036, .055), zen = vec3(.004, .006, .013);
        vec3 col = mix(hz, zen, smoothstep(-.02, .5, up));
        float m = max(dot(d, uMoon), 0.);
        col += vec3(.55, .6, .75) * (pow(m, 7.) * .07 + pow(m, 60.) * .25);
        // stars
        vec3 sd = d * 420.; vec3 ci = floor(sd); float hs = h21(ci.xy + ci.z * 7.13);
        float star = step(.9965, hs) * smoothstep(.5, .0, length(fract(sd) - .5)) * (.6 + .4 * sin(uTime * 3. + hs * 90.));
        col += vec3(.9, .92, 1.) * star * 1.6 * smoothstep(.05, .3, up);
        // cloud: two layers on a plane overhead
        vec2 p = d.xz / (max(up, 0.) + .09) * .9;
        float c1 = fbm2(p * .55 + vec2(uTime * .006, uTime * .002)), c2 = fbm2(p * 1.6 - vec2(uTime * .01, 0.));
        float dens = smoothstep(.42, .75, c1 * .8 + c2 * .3);
        float thin = 1. - smoothstep(.55, .95, c1 * .8 + c2 * .3);
        vec3 cloud = vec3(.018, .021, .03) + vec3(.5, .55, .68) * (pow(m, 5.) * .12 * thin + pow(m, 30.) * .5 * thin);
        col = mix(col, cloud, dens * smoothstep(-.01, .12, up));
        // the moon, softened by whatever cloud is in front of it
        col += vec3(1.3, 1.25, 1.1) * smoothstep(.99965, .9998, m) * 6. * (1. - dens * .85);
        col = mix(col, hz * .85, smoothstep(.0, -.08, up));
        gl_FragColor = vec4(col, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(3000, 48, 24), mat);
  mesh.frustumCulled = false; mesh.renderOrder = -10; mesh.name = 'sky';
  return mesh;
}

// a dim environment map for reflections: the sky plus a few warm points (the valley) so wet paint has something to show
export function environment(renderer) {
  const s = new THREE.Scene(); s.add(sky());
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, .6, .3).multiplyScalar(.9) });
  const r = rng(4);
  for (let i = 0; i < 24; i++) { const a = r() * Math.PI * 2, m = new THREE.Mesh(new THREE.SphereGeometry(3 + r() * 4, 8, 6), glow); m.position.set(Math.cos(a) * 900, -80 - r() * 60, Math.sin(a) * 900); s.add(m); }
  const pm = new THREE.PMREMGenerator(renderer), env = pm.fromScene(s, 0, .1, 4000).texture; pm.dispose();
  return env;
}

/* ---------- the cloud sea below, moonlit on top, with the villages' lights under it ---------- */
export function cloudSea(y) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: LIT.uTime, uMoon: LIT.uMoon }, transparent: true, depthWrite: false, fog: false,
    vertexShader: /* glsl */`varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`
      uniform float uTime; uniform vec3 uMoon; varying vec3 vW; ${GLSL_NOISE}
      void main(){
        vec2 p = vW.xz * .0016;
        float c = fbm2(p + vec2(uTime * .004, uTime * .0016)), c2 = fbm2(p * 3.1 - vec2(uTime * .008, 0.));
        float dens = smoothstep(.35, .7, c * .75 + c2 * .35);
        float lit = .5 + .5 * clamp((c2 - .45) * 3., -1., 1.);
        vec3 col = vec3(.022, .027, .04) + vec3(.35, .4, .52) * .045 * lit;
        float dist = length(vW.xz - cameraPosition.xz);
        float a = dens * .93 * smoothstep(5200., 1500., dist);
        col = mix(col, vec3(.030, .036, .055), smoothstep(800., 4000., dist));
        gl_FragColor = vec4(col, a);
      }`,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2), mat);
  m.position.y = y; m.renderOrder = 2; m.name = 'cloud-sea';
  return m;
}

export function valleyLights(heightAt, centre, q) {
  const r = rng(77), N = q.low ? 900 : 2200, P = new Float32Array(N * 3), C = new Float32Array(N * 3), S = new Float32Array(N);
  let n = 0;
  const villages = Array.from({ length: 90 }, () => {
    const a = (r() - .5) * 2.4 + Math.PI / 2, d = 700 + r() * 3200;    // mostly to the south, below the road
    return { x: centre.x + Math.cos(a) * d, z: centre.z + Math.sin(a) * d, s: 30 + r() * 180, k: 4 + (r() * 40 | 0) };
  });
  for (const v of villages) for (let i = 0; i < v.k && n < N; i++) {
    const x = v.x + (r() - .5) * v.s, z = v.z + (r() - .5) * v.s;
    P.set([x, heightAt(x, z, Math.hypot(x - centre.x, z - centre.z)) + 3, z], n * 3);
    const sodium = r() < .55; C.set(sodium ? [1, .55, .2] : [.8, .86, 1], n * 3); S[n++] = .6 + r() * 1.4;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P.subarray(0, n * 3), 3));
  g.setAttribute('color', new THREE.BufferAttribute(C.subarray(0, n * 3), 3));
  g.setAttribute('size', new THREE.BufferAttribute(S.subarray(0, n), 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: LIT.uTime, uPx: { value: 1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`attribute vec3 color; attribute float size; uniform float uTime, uPx; varying vec3 vC;
      void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.); float d = -mv.z;
        float tw = .75 + .25 * sin(uTime * (1.5 + fract(position.x) * 4.) + position.z);
        vC = color * tw * 5. * exp(-d * .00028);
        gl_PointSize = max(1.2, size * 2.2 * uPx); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */`varying vec3 vC; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vC * smoothstep(.5, .0, r), 1.); }`,
  });
  const pts = new THREE.Points(g, mat); pts.renderOrder = 1; pts.frustumCulled = false; pts.name = 'valley-lights';
  return pts;
}

/* ---------- mist: soft billboards around the camera, lit only by what shines on them ---------- */
export function mist(count) {
  const r = rng(12), base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) off.set([r() * 90, r() * 18, r() * 90, 7 + r() * 12], i * 4);
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...LIT }, transparent: true, depthWrite: false,
    vertexShader: /* glsl */`
      attribute vec4 aOff; uniform float uTime, uMist; varying vec2 vUv; varying float vL, vA, vSeed; ${GLSL_BEAMS}
      void main(){
        vec3 box = vec3(90., 18., 90.);
        vec3 c = mod(aOff.xyz + vec3(uTime * .9, sin(uTime * .1 + aOff.x) * .5, uTime * .35) - cameraPosition + box * .5, box) - box * .5 + cameraPosition;
        c.y -= 5.;
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 p = c + (right * position.x + up * position.y) * aOff.w;
        vL = beamAt(c); float dc = length(c - cameraPosition);
        vA = uMist * smoothstep(2., 9., dc) * smoothstep(45., 25., dc); vSeed = aOff.x;
        vUv = uv; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vUv; varying float vL, vA, vSeed; ${GLSL_NOISE}
      void main(){
        float r = length(vUv - .5) * 2.;
        float n = fbm2(vUv * 2.5 + vSeed + uTime * .03);
        float a = smoothstep(1., .1, r) * (.35 + n * .9) * vA;
        vec3 col = vec3(.03, .035, .05) + vec3(1., .95, .86) * min(vL, 1.5) * .45;
        gl_FragColor = vec4(col, a * (.035 + min(vL, 1.5) * .03));
      }`,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; m.name = 'mist';
  return m;
}

/* ---------- drizzle: thin streaks, visible in the beams ---------- */
export function rain(count) {
  const r = rng(13), base = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
  g.index = base.index; g.setAttribute('position', base.attributes.position); g.setAttribute('uv', base.attributes.uv);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) off.set([r() * 40, r() * 22, r() * 40, .8 + r() * .4], i * 4);
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...LIT }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */`
      attribute vec4 aOff; uniform float uTime, uRain; varying float vL; varying vec2 vUv; ${GLSL_BEAMS}
      void main(){
        vec3 box = vec3(40., 22., 40.), vel = vec3(1.2, -9., .6) * aOff.w;
        vec3 c = mod(aOff.xyz + vel * uTime - cameraPosition + box * .5, box) - box * .5 + cameraPosition;
        vec3 along = normalize(vel), toCam = normalize(cameraPosition - c), side = normalize(cross(along, toCam));
        vec3 p = c + along * position.y * .45 + side * position.x * .012;
        vL = beamAt(c) * uRain; vUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`varying float vL; varying vec2 vUv;
      void main(){ float a = smoothstep(.0, .5, vUv.y) * smoothstep(1., .5, vUv.y); gl_FragColor = vec4(vec3(.9, .9, .85) * (min(vL, 1.5) * .28 + .008) * a, 1.); }`,
  });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 6; m.name = 'rain';
  return m;
}

/* ---------- a visible light cone: brightest at the lamp, soft at its rim (view-angle falloff) ---------- */
export function beamCone(len, radius, color, k = 1) {
  const g = new THREE.ConeGeometry(radius, len, 32, 8, true); g.translate(0, -len / 2, 0); g.rotateZ(Math.PI / 2);   // apex at the origin, opening along +x
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: LIT.uTime, uColor: { value: new THREE.Color(color) }, uK: { value: k }, uLen: { value: len }, uMist: LIT.uMist },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */`varying float vX; varying vec3 vN, vV, vW, vAx;
      void main(){ vX = position.x; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vAx = normalize(mat3(modelMatrix) * vec3(1., 0., 0.));
        vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - w.xyz); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`uniform vec3 uColor; uniform float uK, uLen, uTime, uMist; varying float vX; varying vec3 vN, vV, vW, vAx; ${GLSL_NOISE}
      void main(){
        float t = clamp(vX / uLen, 0., 1.);
        float edge = pow(abs(dot(normalize(vN), vV)), 1.6);
        float n = .7 + .6 * fbm2(vW.xz * .25 + vW.y * .2 + uTime * .25);
        // seen side-on a beam is a bright shaft; looking down its axis there is no more air in view, so it fades
        float side = 1. - pow(abs(dot(vAx, vV)), 3.) * .85;
        float a = pow(1. - t, 1.8) * smoothstep(0., .05, t) * edge * n * uK * side * (.35 + uMist * .65);
        gl_FragColor = vec4(uColor * a * .03, 1.);
      }`,
  });
  const m = new THREE.Mesh(g, mat); m.renderOrder = 7; m.frustumCulled = false;
  return m;
}
