// Every surface in the city uses three.js physically based lighting, patched with array textures, baked sky visibility, lantern light and burn.
import { THREE, U, NOISE } from './engine.js';
const COMMON_F = `
uniform highp sampler2DArray uTexC, uTexN; uniform sampler2D uVis, uDyn, uSurf; uniform float uTile[20]; uniform float uTime, uNight, uDoom, uAmb, uFlick; uniform vec3 uBounce, uSunCol;
varying vec3 vWP; varying vec3 vWN; varying vec2 vUvm; varying vec4 vTint; flat varying float vLay; varying vec4 vX;
${NOISE}
vec3 gBounce; float gAO, gEm, gBurn; vec4 gDyn, gVis;
vec3 cityAmbient(vec3 alb, vec3 n){ // lanterns, fires and warm light bounced off the stone
  float dy = vWP.y - gVis.g; float near = exp(-max(dy - 1.6, 0.) * .30); float lr = gDyn.r * gDyn.r; vec3 lamp = vec3(1., .60, .26) * lr * 2.5 / (1. + 1.7 * lr) * near * (.55 + .45 * clamp(1. - dy / 7., 0., 1.)) * uFlick; vec3 fire = vec3(1., .34, .08) * gDyn.g * 4.6 / (1. + 1.3 * gDyn.g) * exp(-max(dy, 0.) * .12) * uFlick;
  return alb * (lamp * (.5 + .5 * gAO) + fire); }`;
const AFTER = `
  { float vis = mix(gVis.r, 1., smoothstep(0., max(gVis.b - gVis.g, 2.), vWP.y - gVis.g)); float up = vWN.y * .5 + .5; float a = gAO * mix(vis, 1., .17); reflectedLight.indirectDiffuse *= a * uAmb; reflectedLight.indirectSpecular *= a * a * uAmb;
    float sunny = clamp(uSunDir.y * 1.6, 0., 1.); reflectedLight.indirectDiffuse += diffuseColor.rgb * uBounce * uSunCol * (.085 + .11 * vis) * (1.15 - up * .7) * gAO * sunny; reflectedLight.indirectDiffuse += cityAmbient(diffuseColor.rgb, vWN); }`;
function patch(m, vert, body, frag, extra = {}) {
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, extra.u || {}); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec3 vWN; varying vec2 vUvm; varying vec4 vTint; flat varying float vLay; varying vec4 vX;\n${vert}`).replace('#include <beginnormal_vertex>', `vec3 wp; vec3 wn; float kill = 0.; ${body}\n vWP = wp; vWN = wn; vec3 objectNormal = wn;`).replace('#include <begin_vertex>', 'vec3 transformed = kill > .5 ? vec3(0., -9999., 0.) : wp;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${COMMON_F}\n${extra.fp || ''}`).replace('#include <map_fragment>', `gDyn = texture2D(uDyn, vWP.xz / 704. + .5); gVis = texture2D(uVis, vWP.xz / 704. + .5); gEm = 0.; gBurn = 0.; gAO = 1.; float gR = .8, gM = 0.; vec2 gN = vec2(0.); ${frag}`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gM;')
      .replace('#include <normal_fragment_maps>', `{ vec3 dp1 = dFdx(-vViewPosition), dp2 = dFdy(-vViewPosition); vec2 d1 = dFdx(vUvm), d2 = dFdy(vUvm); vec3 r1 = cross(dp2, normal), r2 = cross(normal, dp1); vec3 T = r1 * d1.x + r2 * d2.x, B = r1 * d1.y + r2 * d2.y; float iv = max(dot(T, T), dot(B, B)); if (iv > 0.) { iv = inversesqrt(iv); normal = normalize(normal * sqrt(max(1. - dot(gN, gN), .05)) + (T * gN.x + B * gN.y) * iv); } }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEm * diffuseColor.rgb;').replace('#include <aomap_fragment>', AFTER);
    extra.post?.(s);
  };
  m.customProgramCacheKey = () => extra.key; return m;
}
const TRI = `vec4 tc = texture(uTexC, vec3(vUvm, vLay)); vec4 tn = texture(uTexN, vec3(vUvm, vLay));`;
const WEATHER = `
  vec3 al = tc.rgb * pow(vTint.rgb, vec3(2.2)); float mac = fbm(vWP.xz * .11 + vWP.y * .07); al *= .80 + .42 * mac; float side = 1. - abs(vWN.y); float hg = vWP.y - gVis.g;
  float streak = vn(vec2(dot(vWP.xz, vec2(.8, .6)) * 2.3, vWP.y * .22)) * vn(vec2(dot(vWP.xz, vec2(.6, -.8)) * 5.1, vWP.y * .5)); al *= mix(1., .70 + .55 * streak, side * .55); al *= mix(1., .80 + .2 * smoothstep(.0, 1.3, hg), side * step(-1., hg)); gAO = vTint.a; gN = tn.rg * 2. - 1.; gR = tn.b;`;
const BURN = `
  { float nb = fbm(vWP.xz * .55 + vWP.y * .4) ; float b = clamp(gDyn.b * 1.5 * exp(-max(hg - 5., 0.) * .10) + gBurn, 0., 1.4); b = smoothstep(.25, .85, b * (.55 + nb * 1.1)); vec3 bc = texture(uTexC, vec3(vUvm * .8, 15.)).rgb * .55; al = mix(al, mix(al * .16, bc, .55), b); gR = mix(gR, .95, b); float ash = uDoom * smoothstep(.55, 1., vWN.y) * smoothstep(.45, .75, uDoom); al = mix(al, vec3(.20, .195, .19) * (.7 + .5 * mac), ash * (.45 + .4 * mac)); }
  diffuseColor.rgb = al;`;
const METAL = `if (vLay > 11.5 && vLay < 12.5) { gM = .96; gR = .20 + tn.b * .28; al = mix(al, vec3(1., .70, .26), .55); } else if (vLay > 13.5 && vLay < 14.5) { gM = .55; } else if (vLay > 16.5 && vLay < 17.5) { gM = .35; gR = .42 + tn.b * .3; }`;
const ROT = `vec3 qr(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;
const std = (o = {}) => new THREE.MeshStandardMaterial({ roughness: .8, metalness: 0, envMapIntensity: 1, ...o });
const depth = (vert, body, frag = '', fp = '', key, u = {}) => { const m = new THREE.MeshDepthMaterial(); m.side = THREE.DoubleSide; m.onBeforeCompile = s => { Object.assign(s.uniforms, U, u); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vWP; varying vec2 vUvm; varying vec4 vTint; flat varying float vLay; varying vec4 vX; vec3 vWN;\n${vert}`).replace('#include <begin_vertex>', `vec3 wp; vec3 wn; float kill = 0.; ${body}\n vWP = wp; vec3 transformed = kill > .5 ? vec3(0., -9999., 0.) : wp;`); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWP; varying vec2 vUvm; varying vec4 vTint; flat varying float vLay; varying vec4 vX;\n${NOISE}\n${fp}`).replace('#include <map_fragment>', frag); }; m.customProgramCacheKey = () => key + 'D'; return m; };

// --- landmarks: rigid chunks driven by a texture ---
const LMV = `attribute float aL, aE; attribute vec4 aT; attribute vec2 aUV, aC; uniform sampler2D uChunk; uniform float uTile[20]; ${ROT}`;
const LMB = `ivec2 cb = ivec2((int(aC.x + .5) % 256) * 3, int(aC.x + .5) / 256); vec4 ct = texelFetch(uChunk, cb, 0), cq = texelFetch(uChunk, cb + ivec2(1, 0), 0), cc = texelFetch(uChunk, cb + ivec2(2, 0), 0);
  wp = qr(cq, position - cc.xyz) + cc.xyz + ct.xyz; wn = qr(cq, normal); if (aC.y > .5 && abs(ct.w) < .5) kill = 1.; vLay = aL; vUvm = vec2(aUV.x, -aUV.y) / (100. * uTile[int(aL + .5)]); vTint = aT; vX = vec4(aE, cc.w, aC.y, 0.);`;
export const lmMat = patch(std({ side: THREE.DoubleSide }), LMV, LMB, `${TRI} ${WEATHER} ${METAL} gBurn = vX.y; gEm = vX.x / 255. * (.25 + uNight * 3.); if (vX.z > .5) { al *= .62; } ${BURN}`, { key: 'lm' });
export const lmDepth = depth(LMV, LMB, '', '', 'lm');

// --- houses: cut line, burned interiors ---
const HV = `attribute float aL; attribute vec4 aT; attribute vec2 aUV, aH; uniform sampler2D uHouse; uniform float uTile[20];`;
const HB = `int hi = int(aH.x + .5); vec4 hs = texelFetch(uHouse, ivec2(hi % 64, hi / 64), 0); wp = position; wn = normal; float dm = hs.x; vX = vec4(hs.x, hs.y, aH.y, hs.z); if (aH.y > 2.5 && hs.w < .5) kill = 1.; vLay = aL; vUvm = vec2(aUV.x, -aUV.y) / uTile[int(aL + .5)]; vTint = aT;`;
const HC = `float jag = (vn(vWP.xz * 1.7 + vX.w * 9.) * 1.5 + vn(vWP.xz * .5 + 3.) * 2.6 + step(.5, vn(floor(vWP.xz * 2.2) * 3.7)) * .5 - 2.) ; if (vWP.y > vX.x + jag * step(vX.x, 9000.)) discard;`;
export const houseMat = patch(std({ side: THREE.DoubleSide }), HV, HB, `${HC} ${TRI} ${WEATHER} gBurn = vX.y * (.7 + .5 * vn(vWP.xy * .6)); if (vX.z > 1.5 && vX.z < 2.5) { float w = step(.52, h21(floor(vWP.xz * .7) + floor(vWP.y * .3) + vX.w)); gM = 0.; gR = .34; gN *= .15; al = vec3(.035, .045, .055); gEm = 0.; diffuseColor.rgb = al; totalEmissiveRadiance += vec3(1., .56, .22) * w * uNight * 1.5 * (1. - vX.y) * step(9000., vX.x); } if (!gl_FrontFacing) { al *= .34; gBurn += .5; gAO *= .55; } float edge = vX.x + jag - vWP.y; if (edge < .35 && vX.x < 9000.) al = mix(al, texture(uTexC, vec3(vUvm, 8.)).rgb * .8, .8); ${BURN}`, { key: 'house' });
export const houseDepth = depth(HV, HB, HC, '', 'house');

// --- terrain ---
export const terrMat = patch(std(), `attribute float aA;`, `wp = position; wn = normal; vLay = 4.; vUvm = wp.xz / 3.; vTint = vec4(1., 1., 1., aA); vX = vec4(0.);`, `
  vec2 s = texture2D(uSurf, vWP.xz / 704. + .5).rg; float n0 = vn(vWP.xz * 1.3) * .5 + vn(vWP.xz * .37) * .5; float gr = smoothstep(.35, .65, s.g + (n0 - .5) * .5), sl = smoothstep(.4, .6, s.r) * (1. - gr); vec2 u4 = vWP.xz / 3., u5 = vWP.xz / 6., u9 = vWP.xz / 4.; vec4 tc, tn;
  if (gr > .99) { tc = texture(uTexC, vec3(u9, 9.)); tn = texture(uTexN, vec3(u9, 9.)); } else { vec4 a = texture(uTexC, vec3(u4, 4.)) * vec4(2.05, 1.86, 1.56, 1.), an = texture(uTexN, vec3(u4, 4.)), b = texture(uTexC, vec3(u5, 5.)), bn = texture(uTexN, vec3(u5, 5.)); tc = mix(a, b, sl); tn = mix(an, bn, sl); if (gr > .01) { tc = mix(tc, texture(uTexC, vec3(u9, 9.)), gr); tn = mix(tn, texture(uTexN, vec3(u9, 9.)), gr); } }
  float hg = 0.; float mac = fbm(vWP.xz * .11); vec3 al = tc.rgb * (.78 + .44 * mac); if (gr > .5) al *= mix(vec3(.95, .96, .80), vec3(.75, .95, .55), vn(vWP.xz * .09)); gN = tn.rg * 2. - 1.; gR = mix(tn.b * .86, .95, gr); gR -= (1. - gr) * .22 * smoothstep(.45, .75, vn(vWP.xz * .8)); gAO = vTint.a; ${BURN}`, { key: 'terr' });
export const farMat = patch(std(), `attribute float aA;`, `wp = position; wn = normal; vLay = 9.; vUvm = wp.xz / 9.; vTint = vec4(1., 1., 1., aA); vX = vec4(0.);`, `${TRI} float hg = 0.; float mac = fbm(vWP.xz * .02); vec3 al = tc.rgb * mix(vec3(1.05, .98, .82), vec3(.55, .66, .40), smoothstep(.42, .62, fbm(vWP.xz * .012 + 9.))) * (.7 + .5 * mac); float terr = smoothstep(.40, .5, abs(fract(vWP.y * .24 + mac * .4) - .5)); al = mix(al, vec3(.60, .54, .44), terr * .22 * smoothstep(900., 250., distance(vWP, cameraPosition)) * (1. - smoothstep(.2, .6, abs(vWN.y - .92)))); gN = (tn.rg * 2. - 1.) * .6; gR = .95; gAO = vTint.a; gVis = vec4(1., vWP.y, vWP.y + 1., 0.); gDyn = vec4(0.); ${BURN}`, { key: 'far' });

// --- instanced props ---
const PV = `attribute float aL, aE; attribute vec4 aT, iA, iB; attribute vec2 aUV; uniform sampler2D uHouse; uniform float uTile[20];`;
const PB = `float cs = cos(iA.w), sn = sin(iA.w); vec3 lp = position * iB.x; float sw = iB.w * max(lp.y, 0.); lp.x += sin(uTime * 1.3 + iA.x * .7 + lp.y * .35) * sw; lp.z += cos(uTime * 1.05 + iA.z * .6) * sw * .7; wp = vec3(cs * lp.x + sn * lp.z, lp.y, -sn * lp.x + cs * lp.z) + iA.xyz; wn = vec3(cs * normal.x + sn * normal.z, normal.y, -sn * normal.x + cs * normal.z);
  float lit = 1.; if (iB.y > -.5) { int hi = int(iB.y + .5); vec4 hs = texelFetch(uHouse, ivec2(hi % 64, hi / 64), 0); if (iA.y + .4 > hs.x) kill = 1.; lit = 1. - hs.y; } vLay = aL; vUvm = vec2(aUV.x, -aUV.y) / (100. * uTile[int(aL + .5)]); vTint = aT; vX = vec4(aE, iB.z, lit, fract(iA.x * 7.13 + iA.z * 3.7));`;
export const propMat = patch(std({ side: THREE.DoubleSide }), PV, PB, `/*leaf*/ ${TRI} vec3 al = tc.rgb * pow(vTint.rgb, vec3(2.2)); float hg = vWP.y - gVis.g, mac = vn(vWP.xz * .4); al *= .85 + .3 * mac; gAO = vTint.a; gN = tn.rg * 2. - 1.; gR = tn.b; ${METAL} if (vTint.g > vTint.r * 1.15 && vLay > 5.5 && vLay < 6.5) { al *= vec3(1.55, 1.5, 1.1); al += vec3(.10, .13, .02) * tc.g * pow(max(dot(normalize(vWP - cameraPosition), uSunDir), 0.), 3.) * uSunCol * .12; } float br = vX.y; gBurn = max(-br, 0.); float on = br > .5 ? 1. : step(.45, vX.w) * vX.z; gEm = vX.x / 255. * (br > .5 ? (1.6 + uNight * 4.) * uFlick * (br - .5) * 2. : uNight * 1.7 * on * step(-.01, br)); if (vX.x > 3. && br < .5 && on * uNight < .05) al *= .35; ${BURN}`, { key: 'prop' });
export const propDepth = depth(PV, PB, '', '', 'prop');
// --- free rigid instances (debris, vehicles, viewmodel parts) ---
const RV = `attribute float aL, aE; attribute vec4 aT, iP, iQ, iT; attribute vec2 aUV; uniform float uTile[20]; ${ROT}`;
const RB = `wp = qr(iQ, position * iP.w) + iP.xyz; wn = qr(iQ, normal); vLay = aL; vUvm = vec2(aUV.x, -aUV.y) / (100. * uTile[int(aL + .5)]) + iT.w; vTint = vec4(aT.rgb * iT.rgb, aT.a); vX = vec4(aE, 0., 0., 0.); if (iP.w <= 0.) kill = 1.;`;
export const rigidMat = patch(std({ side: THREE.DoubleSide }), RV, RB, `${TRI} vec3 al = tc.rgb * pow(vTint.rgb, vec3(2.2)); float hg = vWP.y - gVis.g, mac = .5; gAO = vTint.a; gN = tn.rg * 2. - 1.; gR = tn.b; ${METAL} gEm = vX.x / 255. * 2.; ${BURN}`, { key: 'rigid' });
export const rigidDepth = depth(RV, RB, '', '', 'rigid');

// --- people: GPU-skinned crowd ---
const CV = `attribute float aL, aS; attribute vec4 aCol, aB, aW, iA, iF, iC, iD, iG; attribute vec2 aUV; uniform highp sampler2D uBones; uniform vec3 uHead, uMouth;
mat4 bm(float f, float b){ int x = int(b) * 3, i = int(f + .5); ivec2 o = ivec2((i % 16) * 60 + x, i / 16); vec4 r0 = texelFetch(uBones, o, 0), r1 = texelFetch(uBones, o + ivec2(1, 0), 0), r2 = texelFetch(uBones, o + ivec2(2, 0), 0); return mat4(r0.x, r1.x, r2.x, 0., r0.y, r1.y, r2.y, 0., r0.z, r1.z, r2.z, 0., r0.w, r1.w, r2.w, 1.); }
mat4 sk(float f){ return bm(f, aB.x) * aW.x + bm(f, aB.y) * aW.y + bm(f, aB.z) * aW.z + bm(f, aB.w) * aW.w; }`;
const CB = `vec3 bp = position, bn = normal; float hw = (aB.x == 4. ? aW.x : 0.) + (aB.y == 4. ? aW.y : 0.) + (aB.z == 4. ? aW.z : 0.) + (aB.w == 4. ? aW.w : 0.);
  if (hw > .01) { float jaw = smoothstep(uMouth.y + .004, uMouth.y - .012, bp.y) * smoothstep(uMouth.z - .085, uMouth.z - .02, bp.z) * hw; bp.y -= jaw * iG.z * .011; bp.z -= jaw * iG.z * .003; float cy = cos(iG.x * hw), sy = sin(iG.x * hw), cx = cos(iG.y * hw), sx = sin(iG.y * hw); vec3 h = bp - uHead; h = vec3(h.x, cx * h.y - sx * h.z, sx * h.y + cx * h.z); h = vec3(cy * h.x + sy * h.z, h.y, -sy * h.x + cy * h.z); bp = h + uHead; bn = vec3(bn.x, cx * bn.y - sx * bn.z, sx * bn.y + cx * bn.z); bn = vec3(cy * bn.x + sy * bn.z, bn.y, -sy * bn.x + cy * bn.z); }
  mat4 M = sk(iF.x) * (1. - iF.z); M += sk(iF.y) * iF.z; if (iF.w > .001) M = M * (1. - iF.w) + sk(iG.w) * iF.w; vec3 p = (M * vec4(bp, 1.)).xyz * iC.w; vec3 n = normalize(mat3(M) * bn);
  float cs = cos(iA.w), sn = sin(iA.w); wp = vec3(cs * p.x + sn * p.z, p.y, -sn * p.x + cs * p.z) + iA.xyz; wn = vec3(cs * n.x + sn * n.z, n.y, -sn * n.x + cs * n.z);
  vLay = aL; vUvm = aUV / 4096.; vec3 col = aCol.rgb; col *= aS > 1.5 && aS < 2.5 ? iD.rgb : aS > .5 && aS < 1.5 ? iC.rgb : vec3(1.); if (aS > 2.5) col *= mix(vec3(1.), vec3(.55, .40, .30), iD.w); vTint = vec4(col, aCol.a); vX = vec4(aS, bp);`;
const CFP = `uniform highp sampler2DArray uChC, uChN;`;
const CARD = `(vLay > 7.5 && vLay < 11.5)`;
export const charMat = (u, a2c) => patch(std({ side: THREE.DoubleSide, alphaToCoverage: a2c }), CV, CB, `
  vec4 tc = texture(uChC, vec3(vUvm, vLay)), tn = texture(uChN, vec3(vUvm, vLay)); bool card = ${CARD}; if (card) { bool solid = vLay < 8.5 && (vUvm.x < .5 || vUvm.y < .5); if (!solid) { float w = clamp(tc.a * 1.35, 0., 1.);
#ifdef A2C
 if (w < .1) discard; diffuseColor.a = w;
#else
 if (w < .34 + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) * .34) discard;
#endif
 } }
  vec3 al = tc.rgb * pow(vTint.rgb, vec3(2.2)); float hg = 9., mac = .5; gAO = vTint.a; gN = (tn.rg * 2. - 1.); gR = tn.b; bool skin = vLay > 11.5 && vLay < 18.5; bool eye = skin && vUvm.x > .785 && vUvm.y > .785; if (skin) { gR = clamp(gR * .92, .34, .75); if (eye) { gR = .06; gN = vec2(0.); al *= .92; } } else if (card) gR = max(gR, .5);
  gDyn.b *= .35; float soot = uDoom * smoothstep(.5, 1., uDoom) * .55; al *= mix(vec3(1.), vec3(.55, .52, .50) * (.7 + .6 * vn(vX.yz * 9. + vX.w * 5.)), eye ? 0. : soot); diffuseColor.rgb = al;`, { key: 'char' + (a2c ? 1 : 0), u, fp: CFP + (a2c ? '\n#define A2C' : ''), post: s => {
    // light bleeding through skin and hair
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace(/getSunShadow\( sunShadowMap\[ i \], sunLightShadow, UNROLLED_LOOP_INDEX \) : 1\.0;\s*#endif/, m => m + `
      if (vLay > 7.5 && vLay < 18.5) { float nl = dot(geometryNormal, directLight.direction); float wr = max((nl + .42) / 1.42, 0.) - max(nl, 0.); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * max(wr, 0.) * (vLay > 11.5 ? vec3(.62, .22, .12) : vec3(.30)) * .55; reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * pow(max(dot(-geometryViewDir, directLight.direction), 0.), 4.) * pow(1. - max(dot(geometryNormal, geometryViewDir), 0.), 2.) * .35; }`)); } });
export const charDepth = u => depth(CV, CB, `if (${CARD} && !(vLay < 8.5 && (vUvm.x < .5 || vUvm.y < .5)) && texture(uChC, vec3(vUvm, vLay)).a < .4) discard;`, CFP, 'char', u);

// First-person hands and weapons live in the real world's light, but always draw in front of it.
export function viewmodel(m) { const f = m.onBeforeCompile, k = m.customProgramCacheKey(); m.onBeforeCompile = s => { f(s); s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n gl_Position.z = gl_Position.z * .04 - gl_Position.w * .955;'); }; m.customProgramCacheKey = () => 'vm-' + k; return m; }
export const vmRigid = viewmodel(patch(std({ side: THREE.DoubleSide }), RV, RB, `${TRI} vec3 al = tc.rgb * pow(vTint.rgb, vec3(2.2)); float hg = 9., mac = .5; gAO = vTint.a; gN = tn.rg * 2. - 1.; gR = tn.b; ${METAL} gEm = vX.x / 255. * 2.; diffuseColor.rgb = al;`, { key: 'rigid' }));
