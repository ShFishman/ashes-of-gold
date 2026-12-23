// Renderer, sun, sky, fog and the hand-written post stack.
import * as THREE from './vendor/three.module.js';
import { SunLight } from './vendor/SunLight.js';
export { THREE };
export const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
export function rng(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

export const TIERS = {
  low: { tex: 512, ch: 512, msaa: 0, ssao: false, shadow: 1024, far: 90, split: 22, scale: .75, crowd: 90, parts: 900, prop: .55 },
  medium: { tex: 512, ch: 1024, msaa: 2, ssao: true, shadow: 1536, far: 170, split: 26, scale: .9, crowd: 160, parts: 2400, prop: .8 },
  high: { tex: 1024, ch: 1024, msaa: 4, ssao: true, shadow: 2048, far: 240, split: 30, scale: 1, crowd: 220, parts: 3600, prop: 1 },
  ultra: { tex: 1024, ch: 1024, msaa: 4, ssao: true, shadow: 4096, far: 330, split: 38, scale: 1, crowd: 260, parts: 4000, prop: 1.6 },
};

// ---------- shared uniforms ----------
export const U = {
  uTexC: { value: null }, uTexN: { value: null }, uChC: { value: null }, uChN: { value: null }, uChunk: { value: null }, uHouse: { value: null }, uBones: { value: null }, uVis: { value: null }, uDyn: { value: null }, uSurf: { value: null },
  uTile: { value: [3.2, 3, 4, 8, 3, 6, 4, 3, 4, 4, 4, 4, 6, 2, 3, 4, 1.5, 6, 3, 2] },
  uTime: { value: 0 }, uDoom: { value: 0 }, uNight: { value: 0 }, uSunDir: { value: new THREE.Vector3(.6, .5, .6).normalize() }, uSunCol: { value: new THREE.Color(1, .9, .7) },
  uFogCol: { value: new THREE.Color(.7, .75, .8) }, uFogSun: { value: new THREE.Color(1, .8, .5) }, uFogD: { value: .0012 }, uFogH: { value: 38 }, uFogY: { value: -12 }, uBounce: { value: new THREE.Color(.5, .4, .28) }, uAmb: { value: 1 }, uFlick: { value: 1 },
  uPlayer: { value: new THREE.Vector3() },
};

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG\nvarying vec3 vFogW;\n#endif`;
C.fog_vertex = `#ifdef USE_FOG\n vFogW = (mvPosition.xyz) * mat3(viewMatrix) + cameraPosition;\n#endif`;
export const FOG_GLSL = `
uniform vec3 uFogCol, uFogSun, uSunDir; uniform float uFogD, uFogH, uFogY;
vec3 applyFog(vec3 col, vec3 wp){ vec3 v = wp - cameraPosition; float d = length(v); vec3 r = v / max(d, 1e-3); float k = r.y / uFogH, a = exp(-max(cameraPosition.y - uFogY, -40.) / uFogH);
  float od = uFogD * a * (abs(k * d) < 1e-3 ? d : (1. - exp(-clamp(k * d, -30., 30.))) / k) + uFogD * .12 * d; float f = 1. - exp(-od); float s = max(dot(r, uSunDir), 0.);
  return mix(col, mix(uFogCol, uFogSun, clamp(pow(s, 6.) * .75 + pow(s, 40.) * .5, 0., 1.)), f); }`;
C.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogW;\n${FOG_GLSL}\n#endif`;
C.fog_fragment = `#ifdef USE_FOG\n gl_FragColor.rgb = applyFog(gl_FragColor.rgb, vFogW);\n#endif`;

export const NOISE = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<4;i++){ s += a*vn(p); p = p*2.03+17.1; a *= .5; } return s; }`;

// ---------- moods: the light of the city, chapter by chapter ----------
const c3 = (r, g, b) => new THREE.Color(r, g, b);
export const MOODS = {
  dawn:   { el: 27, az: 62, sun: c3(1, .80, .56), si: 5.2, zen: c3(.115, .27, .62), hor: c3(.78, .74, .70), glow: c3(1, .66, .34), fog: c3(.66, .68, .72), fogSun: c3(1.35, 1.02, .66), fd: .0018, amb: 1.30, bounce: c3(.62, .47, .30), cloud: .46, smoke: 0, night: .12, exp: 1.30, sat: 1.12, tint: c3(1.03, 1.0, .95), bloom: .55, stars: 0 },
  noon:   { el: 47, az: 30, sun: c3(1, .92, .80), si: 5.4, zen: c3(.10, .25, .60), hor: c3(.68, .76, .84), glow: c3(1, .84, .62), fog: c3(.64, .70, .78), fogSun: c3(1.1, .98, .82), fd: .0015, amb: 1.25, bounce: c3(.60, .50, .36), cloud: .46, smoke: .05, night: 0, exp: 1.15, sat: 1.06, tint: c3(1.01, 1, .98), bloom: .45, stars: 0 },
  haze:   { el: 24, az: -58, sun: c3(1, .66, .38), si: 4.4, zen: c3(.17, .24, .40), hor: c3(.80, .60, .42), glow: c3(1, .50, .22), fog: c3(.60, .50, .42), fogSun: c3(1.35, .78, .40), fd: .0032, amb: 1.40, bounce: c3(.52, .36, .22), cloud: .62, smoke: .38, night: .15, exp: 1.34, sat: .96, tint: c3(1.05, .98, .90), bloom: .6, stars: 0 },
  fire:   { el: 9, az: -66, sun: c3(1, .42, .17), si: 4.0, zen: c3(.095, .105, .155), hor: c3(.46, .25, .17), glow: c3(1, .32, .10), fog: c3(.205, .165, .160), fogSun: c3(1.25, .46, .17), fd: .0045, amb: 1.15, bounce: c3(.42, .30, .24), cloud: .80, smoke: .85, night: .55, exp: 1.42, sat: .90, tint: c3(1.03, .98, .95), bloom: .85, stars: 0 },
  ash:    { el: 22, az: -140, sun: c3(.52, .60, .74), si: .85, zen: c3(.022, .027, .036), hor: c3(.105, .115, .13), glow: c3(.17, .18, .20), fog: c3(.098, .106, .12), fogSun: c3(.18, .19, .215), fd: .0075, amb: .60, bounce: c3(.12, .12, .13), cloud: .95, smoke: 1, night: .8, exp: 1.45, sat: .34, tint: c3(.95, .99, 1.06), bloom: .7, stars: 0 },
  candle: { el: 30, az: -150, sun: c3(.50, .60, .88), si: .75, zen: c3(.012, .018, .042), hor: c3(.075, .080, .115), glow: c3(.12, .13, .18), fog: c3(.066, .070, .095), fogSun: c3(.12, .13, .17), fd: .0042, amb: .62, bounce: c3(.20, .14, .09), cloud: .45, smoke: .3, night: 1, exp: 1.5, sat: .85, tint: c3(1.02, 1, .98), bloom: .95, stars: 1 },
  hope:   { el: 11, az: 74, sun: c3(1, .62, .36), si: 4.2, zen: c3(.12, .20, .44), hor: c3(.95, .62, .42), glow: c3(1, .56, .26), fog: c3(.66, .52, .46), fogSun: c3(1.6, .92, .50), fd: .0026, amb: 1.2, bounce: c3(.60, .42, .28), cloud: .52, smoke: .05, night: .6, exp: 1.25, sat: 1.14, tint: c3(1.05, 1, .94), bloom: .8, stars: .15 },
};
const mixMood = (a, b, t, o) => { for (const k in a) if (a[k].isColor) (o[k] ||= new THREE.Color()).copy(a[k]).lerp(b[k], t); else o[k] = lerp(a[k], b[k], t); return o; };

const SKY = `
uniform vec3 zen, hor, glow, sunC, uSunDir, smokeC; uniform float cloud, smoke, stars, uTime, discOn;
${NOISE}
vec3 skyCol(vec3 d){
  float y = max(d.y, 0.); float s = max(dot(d, uSunDir), 0.); vec2 dh = normalize(d.xz + 1e-5), sh = normalize(uSunDir.xz + 1e-5); float side = dot(dh, sh) * .5 + .5;
  vec3 c = mix(hor, zen, pow(clamp(y, 0., 1.), .46)); c = mix(c, mix(hor, glow, pow(side, 3.)), exp(-y * 7.) * .72); c += glow * (pow(s, 9.) * .30 + pow(s, 70.) * .55);
  if (stars > .01) { vec2 q = d.xz / (d.y + .35) * 190.; vec2 i = floor(q); float r = h21(i); float t = smoothstep(.35, .0, length(fract(q) - .5 - (vec2(h21(i + 3.), h21(i + 7.)) - .5) * .6)); c += stars * step(.985, r) * t * (.6 + .4 * sin(uTime * 2. + r * 900.)) * vec3(.9, .95, 1.1) * smoothstep(.02, .3, y); }
  if (discOn > .5) c += sunC * smoothstep(.99972, .99990, dot(d, uSunDir)) * 26. * (1. - smoke * .8);
  // two cloud decks lit from the sun side
  float h = d.y + .055; if (h > .0) { vec2 p = d.xz / (h + .06); float drift = uTime * .006; float n = fbm(p * 1.15 + drift), n2 = fbm(p * 2.6 - drift * 1.7 + n * 1.6); float den = n * .68 + n2 * .42; float cov = smoothstep(1.02 - cloud * .75, 1.18 - cloud * .42, den + .12);
    vec2 to = sh * .10; float lit = clamp((den - (fbm((p + to) * 1.15 + drift) * .68 + fbm((p + to) * 2.6 - drift * 1.7 + n * 1.6) * .42)) * 4.2 + .55, 0., 1.);
    vec3 cc = mix(mix(hor, zen, .55) * .62, sunC * (.55 + pow(s, 5.) * 1.3) + hor * .55, lit); cc = mix(cc, smokeC * (.35 + lit * .9) + glow * pow(s, 3.) * .5, smoke); c = mix(c, cc, cov * smoothstep(0., .16, h) * mix(.86, .97, smoke)); }
  // smoke pall over the horizon
  float pall = smoke * smoothstep(.55, .0, d.y + fbm(vec2(atan(d.z, d.x) * 3.2, d.y * 5. - uTime * .012)) * .35 - .12); c = mix(c, smokeC * (.55 + .5 * fbm(vec2(atan(d.z, d.x) * 7., d.y * 9. - uTime * .02))) + glow * .16 * side, pall * .82);
  if (d.y < 0.) c = mix(c, hor * .42, smoothstep(0., -.18, d.y));
  return c; }`;

export class Engine {
  constructor(canvas, tier = 'high', opt = {}) {
    this.canvas = canvas; this.opt = opt; this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: !!opt.capture, stencil: false, depth: false });
    const r = this.renderer; r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.LinearSRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; r.autoClear = false;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2(0xffffff, 1); this.camera = new THREE.PerspectiveCamera(68, 1, .07, 2600); this.camera.rotation.order = 'YXZ'; this.scene.add(this.camera);
    this.sun = new SunLight(0xffffff, 3); this.sun.castShadow = true; this.sun.shadow.bias = -.0004; this.sun.shadow.normalBias = .035; this.sun.shadow.radius = 1.6; this.scene.add(this.sun); if (this.sun.target) this.scene.add(this.sun.target);
    this.points = [0, 1, 2, 3].map(() => { const p = new THREE.PointLight(0xffaa55, 0, 40, 1.7); p.life = 0; this.scene.add(p); return p; });
    this.setTier(tier); this.buildSky(); this.buildPost(); this.mood = mixMood(MOODS.dawn, MOODS.dawn, 0, {}); this.from = MOODS.dawn; this.to = MOODS.dawn; this.mt = 1; this.md = 1; this.frame = 0; this.grade = { hurt: 0, flash: 0, light: 1, blur: 0, fade: 1, focus: 0 }; this.envT = -99; this.applyMood(true);
  }
  setTier(t) { this.tier = t; this.q = { ...TIERS[t] }; const s = this.sun.shadow; s.mapSize.set(this.q.shadow, this.q.shadow); s.camera.near = .5; s.camera.far = this.q.far; s.nearSplit = this.q.split; if (s.map) { s.map.dispose(); s.map = null; } this.dyn = 1; if (this.rt) this.resize(true); }
  buildSky() {
    const u = this.skyU = { zen: { value: c3(0, 0, 0) }, hor: { value: c3(0, 0, 0) }, glow: { value: c3(0, 0, 0) }, sunC: { value: c3(0, 0, 0) }, smokeC: { value: c3(.12, .10, .09) }, uSunDir: U.uSunDir, cloud: { value: .4 }, smoke: { value: 0 }, stars: { value: 0 }, uTime: U.uTime, discOn: { value: 1 } };
    const mk = disc => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false, uniforms: { ...u, discOn: { value: disc } }, vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }`, fragmentShader: `varying vec3 vD; ${SKY} void main(){ gl_FragColor = vec4(skyCol(normalize(vD)), 1.); }` });
    const g = new THREE.SphereGeometry(1, 48, 24); this.sky = new THREE.Mesh(g, mk(1)); this.sky.frustumCulled = false; this.sky.renderOrder = 10; this.scene.add(this.sky);
    this.envScene = new THREE.Scene(); const e = new THREE.Mesh(g, mk(0)); e.frustumCulled = false; e.scale.setScalar(10); this.envScene.add(e); this.pmrem = new THREE.PMREMGenerator(this.renderer);
  }
  setMood(name, dur = 0) { const c = {}; for (const k in this.mood) c[k] = this.mood[k].isColor ? this.mood[k].clone() : this.mood[k]; this.from = c; this.to = typeof name === 'string' ? MOODS[name] : name; this.mt = dur ? 0 : 1; this.md = dur || 1; this.moodName = name; if (!dur) { mixMood(this.from, this.to, 1, this.mood); this.applyMood(true); } }
  applyMood(force) {
    const m = this.mood, el = m.el * Math.PI / 180, az = m.az * Math.PI / 180, u = this.skyU, d = U.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
    this.sun.position.copy(d).multiplyScalar(100); this.sun.color.copy(m.sun); this.sun.intensity = m.si; U.uSunCol.value.copy(m.sun).multiplyScalar(m.si); u.zen.value.copy(m.zen); u.hor.value.copy(m.hor); u.glow.value.copy(m.glow); u.sunC.value.copy(m.sun).multiplyScalar(Math.min(m.si * .3, 1.2)); u.smokeC.value.copy(m.fog).multiplyScalar(.55); u.cloud.value = m.cloud; u.smoke.value = m.smoke; u.stars.value = m.stars;
    U.uFogCol.value.copy(m.fog); U.uFogSun.value.copy(m.fogSun); U.uFogD.value = m.fd; U.uBounce.value.copy(m.bounce); U.uAmb.value = m.amb; U.uNight.value = m.night; U.uDoom.value = m.smoke;
    if (force || U.uTime.value - this.envT > 1.2) { this.envT = U.uTime.value; const n = this.envRT; this.envRT = this.pmrem.fromScene(this.envScene, 0, .1, 100); this.scene.environment = this.envRT.texture; n?.dispose(); }
  }
  flash(pos, color, power, life, dist = 45) { let p = this.points[0]; for (const q of this.points) if (q.life <= 0) { p = q; break; } else if (q.life < p.life) p = q; p.position.copy(pos); p.color.set(color); p.max = power; p.intensity = power; p.life = p.dur = life; p.distance = dist; return p; }

  // ---------- post ----------
  buildPost() {
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)); this.fsMesh = new THREE.Mesh(g); this.fsMesh.frustumCulled = false; this.fsScene = new THREE.Scene(); this.fsScene.add(this.fsMesh);
    const V = `out vec2 vUv; void main(){ vUv = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`, mk = (u, f, x = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: V, fragmentShader: `precision highp float; in vec2 vUv; out vec4 o;\n` + f, depthTest: false, depthWrite: false, ...x });
    const t = () => ({ value: null }), v2 = () => ({ value: new THREE.Vector2() });
    this.mAO = mk({ tD: t(), iP: { value: new THREE.Matrix4() }, P: { value: new THREE.Matrix4() }, px: v2(), nf: v2() }, `uniform sampler2D tD; uniform mat4 iP, P; uniform vec2 px;
      vec3 vi(ivec2 c){ ivec2 z = textureSize(tD, 0); c = clamp(c, ivec2(0), z - 1); vec4 p = iP * vec4((vec2(c) + .5) / vec2(z) * 2. - 1., texelFetch(tD, c, 0).r * 2. - 1., 1.); return p.xyz / p.w; }
      vec3 vp(vec2 uv){ return vi(ivec2(uv * vec2(textureSize(tD, 0)))); }
      void main(){ ivec2 C = ivec2(gl_FragCoord.xy) * 2; float d0 = texelFetch(tD, C, 0).r; if (d0 >= .99999) { o = vec4(1., 1e4, 0., 1.); return; } vec3 p = vi(C); vec3 a = vi(C + ivec2(1, 0)) - p, b = p - vi(C - ivec2(1, 0)), c = vi(C + ivec2(0, 1)) - p, e = p - vi(C - ivec2(0, 1)); vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(e.z) ? c : e));
        float ph = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832; float s = 0.; float R = min(.55, .10 + -p.z * .025); float sc = R * P[1][1] / -p.z * .5; sc = min(sc, .16);
        for (int i = 0; i < 12; i++) { float r = (float(i) + .5) / 12., t = float(i) * 2.399963 + ph; vec2 q = vUv + vec2(cos(t) * px.x / px.y, sin(t)) * r * sc; vec3 v = vp(q) - p; float l2 = dot(v, v); s += max(dot(n, v) - .012 * -p.z * .12 - .006, 0.) / (l2 + .008) * smoothstep(R * R * 1.8, R * R * .4, l2) * R; }
        o = vec4(clamp(1. - s * .24, 0., 1.) * .999, -p.z, 0., 1.); }`);
    this.mAOb = mk({ tA: t(), dir: v2() }, `uniform sampler2D tA; uniform vec2 dir; void main(){ vec2 c = texture(tA, vUv).rg; float s = c.r, w = 1.; for (int i = -3; i <= 3; i++) { if (i == 0) continue; vec2 q = texture(tA, vUv + dir * float(i)).rg; float k = exp(-abs(q.g - c.g) / (c.g * .03 + .02)) * (1. - abs(float(i)) * .2); s += q.r * k; w += k; } o = vec4(s / w, c.g, 0., 1.); }`);
    this.mComb = mk({ tC: t(), tF: t(), tA: t(), aoOn: { value: 1 } }, `uniform sampler2D tC, tF, tA; uniform float aoOn; void main(){ vec3 c = texture(tC, vUv).rgb; if (aoOn > .5) { float a = texture(tA, vUv).r; float l = dot(c, vec3(.3, .6, .1)); a = mix(a, 1., smoothstep(.5, 2.4, l) * .75); c *= mix(vec3(a * a * .5 + a * .5), vec3(1.), .0) + (1. - a) * c * vec3(.35, .22, .12) * .5; } vec4 f = texture(tF, vUv); o = vec4(min(c * (1. - f.a) + f.rgb, vec3(60.)), 1.); }`);
    this.mDown = mk({ t: t(), px: v2(), first: { value: 0 } }, `uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 d){ vec3 c = texture(t, vUv + d * px).rgb; if (first > .5) { float l = max(c.r, max(c.g, c.b)); c *= clamp((l - .85) / max(l, 1e-4), 0., 1.); c = c / (1. + l * .06); } return c; }
      void main(){ vec3 c = s(vec2(0)) * .125 + (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * .125 + (s(vec2(-2, 0)) + s(vec2(2, 0)) + s(vec2(0, -2)) + s(vec2(0, 2))) * .0625 + (s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2))) * .03125; o = vec4(max(c, vec3(0.)), 1.); }`);
    this.mUp = mk({ t: t(), px: v2(), k: { value: 1 } }, `uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += texture(t, vUv + vec2(x, y) * px).rgb * (x == 0 ? 2. : 1.) * (y == 0 ? 2. : 1.); o = vec4(c / 16. * k, 1.); }`, { blending: THREE.AdditiveBlending, transparent: true });
    this.mRay = mk({ t: t(), tD: t(), sun: v2(), first: { value: 1 }, len: { value: 1 } }, `uniform sampler2D t, tD; uniform vec2 sun; uniform float first, len; void main(){ vec2 d = (sun - vUv) * len; float j = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00583)))); vec3 s = vec3(0.); for (int i = 0; i < 14; i++) { vec2 q = vUv + d * (float(i) + j) / 14.; vec3 c = texture(t, q).rgb; if (first > .5) c = min(c, vec3(6.)) * step(.99999, texture(tD, q).r); s += c * (1. - float(i) / 20.); } o = vec4(s / 9.5, 1.); }`);
    this.mFinal = mk({ tC: t(), tB: t(), tR: t(), px: v2(), uTime: U.uTime, exp: { value: 1 }, sat: { value: 1 }, tint: { value: c3(1, 1, 1) }, bloom: { value: .5 }, ray: { value: c3(0, 0, 0) }, hurt: { value: 0 }, flash: { value: 0 }, light: { value: 1 }, fade: { value: 1 }, blur: { value: 0 }, bars: { value: 0 }, asp: { value: 1 }, fx: { value: 1 } }, `
      uniform sampler2D tC, tB, tR; uniform vec2 px; uniform vec3 tint, ray; uniform float uTime, exp, sat, bloom, hurt, flash, light, fade, blur, bars, asp, fx; ${NOISE}
      vec3 aces(vec3 x){ mat3 a = mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b = mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); x = a * x; x = (x * (x + .0245786) - .000090537) / (x * (.983729 * x + .4329510) + .238081); return clamp(b * x, 0., 1.); }
      vec3 tap(vec2 u){ return texture(tC, u).rgb; }
      void main(){ vec2 u = vUv, c = u - .5; float r2 = dot(c * vec2(asp / 1.6, 1.), c * vec2(asp / 1.6, 1.)); vec2 ca = c * r2 * (.006 + hurt * .03) * fx; vec3 col;
        if (blur > .01) { col = vec3(0.); for (int i = 0; i < 12; i++) { float a = float(i) * 2.4, r = sqrt(float(i) / 12.) * blur * .014; col += tap(u + vec2(cos(a) / asp, sin(a)) * r); } col /= 12.; }
        else { col = vec3(tap(u + ca).r, tap(u).g, tap(u - ca).b); vec3 n = (tap(u + vec2(px.x, 0.)) + tap(u - vec2(px.x, 0.)) + tap(u + vec2(0., px.y)) + tap(u - vec2(0., px.y))) * .25; vec3 dn = col - n; col += clamp(dn, -.08 * (col + .1), .08 * (col + .1)) * .9; }
        vec3 b = texture(tB, u).rgb; col += b * bloom; col += texture(tR, u).rgb * ray; col *= exp; float g = dot(col, vec3(.27, .62, .11)); col = max(mix(vec3(g), col, sat), 0.) * tint; col = aces(col * 1.02);
        g = dot(col, vec3(.27, .62, .11)); vec3 sh = mix(vec3(.96, .99, 1.07), vec3(.86, .95, 1.10), 1. - light), hi = mix(vec3(1.03, 1.0, .955), vec3(1., .98, .96), 1. - light); col *= mix(sh, hi, smoothstep(.05, .65, g)); col = mix(col, col * col * (3. - 2. * col), .26 * fx);
        col = mix(col, vec3(g) * vec3(.95, .55, .50), hurt * .55); float vig = 1. - smoothstep(.12, .80, r2 * (1.25 + hurt * 1.6 + (1. - light) * .35)) * .72 * fx; col *= vig;
        col = pow(max(col, 0.), vec3(1. / 2.2)); float gr = h21(gl_FragCoord.xy + fract(uTime * 7.3) * 311.) - .5; col += gr * (.022 + (1. - light) * .022) * fx * (1. - g * .5); col = mix(col, vec3(1., .97, .90), clamp(flash, 0., 1.)); if (bars > 0. && abs(c.y) > .5 - bars) col = vec3(0.); col *= fade; o = vec4(col, 1.); }`);
    this.particles = new THREE.Scene(); this.resize(true);
  }
  mkRT(w, h, x = {}) { return new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false, ...x }); }
  resize(force) {
    const cw = this.opt.w || this.canvas.clientWidth || innerWidth, ch = this.opt.h || this.canvas.clientHeight || innerHeight, pr = this.opt.capture ? 1 : Math.min(devicePixelRatio || 1, this.tier === 'low' ? 1 : 1.5), s = pr * this.q.scale * this.dyn, w = Math.round(cw * s), h = Math.round(ch * s);
    if (!force && this.w === w && this.h === h) return; this.w = w; this.h = h; this.renderer.setPixelRatio(1); this.renderer.setSize(Math.round(cw * pr), Math.round(ch * pr), false); this.camera.aspect = cw / ch; this.camera.updateProjectionMatrix();
    for (const k in this.rt || {}) [].concat(this.rt[k]).forEach(x => x.dispose()); const dt = new THREE.DepthTexture(w, h, THREE.UnsignedIntType); dt.format = THREE.DepthFormat;
    const b = []; for (let i = 0, bw = w >> 1, bh = h >> 1; i < 6 && bw > 4 && bh > 4; i++, bw >>= 1, bh >>= 1) b.push(this.mkRT(bw, bh));
    this.rt = { main: this.mkRT(w, h, { depthBuffer: true, depthTexture: dt, samples: this.q.msaa }), comb: this.mkRT(w, h), fx: this.mkRT(w * .5, h * .5), ao: [this.mkRT(w * .5, h * .5), this.mkRT(w * .5, h * .5)], bloom: b, ray: [this.mkRT(w >> 2, h >> 2), this.mkRT(w >> 2, h >> 2)] };
  }
  pass(m, rt, clear) { const r = this.renderer; this.fsMesh.material = m; r.setRenderTarget(rt); if (clear) r.clear(); r.render(this.fsScene, this.fsCam); }
  update(dt) {
    U.uTime.value += dt; U.uFlick.value = .82 + .12 * Math.sin(U.uTime.value * 11.3) + .08 * Math.sin(U.uTime.value * 23.7 + 1);
    if (this.mt < 1) { this.mt = Math.min(1, this.mt + dt / this.md); mixMood(this.from, this.to, smooth(0, 1, this.mt), this.mood); this.applyMood(); }
    for (const p of this.points) if (p.life > 0) { p.life -= dt; p.intensity = p.life > 0 ? p.max * Math.pow(p.life / p.dur, 1.6) : 0; }
    this.sky.position.copy(this.camera.position);
  }
  render() {
    const r = this.renderer, R = this.rt, cam = this.camera, g = this.grade, m = this.mood; r.info.reset(); this.resize(); cam.updateMatrixWorld();
    if (this.q.shadow < 1500) r.shadowMap.autoUpdate = false, r.shadowMap.needsUpdate = this.frame % 2 === 0; else r.shadowMap.autoUpdate = true;
    r.setRenderTarget(R.main); r.setClearColor(0, 1); r.clear(true, true, false); r.render(this.scene, cam);
    r.setRenderTarget(R.fx); r.setClearColor(0, 0); r.clear(true, false, false); if (this.particleU) { this.particleU.tD.value = R.main.depthTexture; this.particleU.res.value.set(R.fx.width, R.fx.height); } r.render(this.particles, cam);
    const ao = this.q.ssao; if (ao) { const u = this.mAO.uniforms; u.tD.value = R.main.depthTexture; u.iP.value.copy(cam.projectionMatrixInverse); u.P.value.copy(cam.projectionMatrix); u.px.value.set(1 / this.w, 1 / this.h); this.pass(this.mAO, R.ao[0]); const b = this.mAOb.uniforms; b.tA.value = R.ao[0].texture; b.dir.value.set(2 / this.w, 0); this.pass(this.mAOb, R.ao[1]); b.tA.value = R.ao[1].texture; b.dir.value.set(0, 2 / this.h); this.pass(this.mAOb, R.ao[0]); }
    { const u = this.mComb.uniforms; u.tC.value = R.main.texture; u.tF.value = R.fx.texture; u.tA.value = R.ao[0].texture; u.aoOn.value = +ao; this.pass(this.mComb, R.comb); }
    const B = R.bloom; for (let i = 0; i < B.length; i++) { const s = i ? B[i - 1] : R.comb, u = this.mDown.uniforms; u.t.value = s.texture; u.px.value.set(1 / s.width, 1 / s.height); u.first.value = +!i; this.pass(this.mDown, B[i]); }
    for (let i = B.length - 1; i > 0; i--) { const u = this.mUp.uniforms; u.t.value = B[i].texture; u.px.value.set(1 / B[i].width, 1 / B[i].height); u.k.value = .82; this.pass(this.mUp, B[i - 1]); }
    // shafts of light through dust and smoke
    const sp = U.uSunDir.value.clone().multiplyScalar(500).add(cam.position).project(cam), fr = cam.getWorldDirection(new THREE.Vector3()).dot(U.uSunDir.value), ra = clamp((fr - .15) * 2) * (this.q.ssao ? 1 : 0); const F = this.mFinal.uniforms;
    if (ra > 0) { const u = this.mRay.uniforms; u.t.value = R.comb.texture; u.tD.value = R.main.depthTexture; u.sun.value.set(sp.x * .5 + .5, sp.y * .5 + .5); u.first.value = 1; u.len.value = .85; this.pass(this.mRay, R.ray[0]); u.t.value = R.ray[0].texture; u.first.value = 0; u.len.value = .22; this.pass(this.mRay, R.ray[1]); }
    F.ray.value.copy(m.glow).multiplyScalar(ra * (.10 + m.fd * 32) * .75); F.tC.value = R.comb.texture; F.tB.value = B[0].texture; F.tR.value = R.ray[1].texture; F.px.value.set(1 / this.w, 1 / this.h); F.exp.value = m.exp * (this.exposure || 1); F.sat.value = m.sat * (1 - (g.mono || 0)); F.tint.value.copy(m.tint); F.bloom.value = m.bloom * .16; F.asp.value = cam.aspect; for (const k of ['hurt', 'flash', 'light', 'fade', 'blur']) F[k].value = g[k]; F.bars.value = this.bars || 0; this.pass(this.mFinal, null); this.frame++;
  }
}
