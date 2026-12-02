// Oasis: procedural desert oasis with a full time-of-day cycle.
// Everything (terrain, palms, grass, rocks, textures, sky, water) is generated in code; no external assets.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const Q = new URLSearchParams(location.search);
const MOBILE = matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600;
const SHOT = Q.has('shot');
if (Q.get('ui') === '0') document.body.classList.add('noui');

// ---------------------------------------------------------------- utilities
let seed = 1337;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const rr = (a, b) => a + (b - a) * rnd();
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

function makeNoise(s) {
  const p = new Uint8Array(512), perm = [...Array(256).keys()];
  let st = s;
  const r = () => ((st = (st * 48271) % 2147483647) / 2147483647);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const G = [[1, 1], [-1, 1], [1, -1], [-1, -1], [1, 0], [-1, 0], [0, 1], [0, -1]];
  const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6;
  return (x, y) => {
    const s = (x + y) * F2, i = Math.floor(x + s), j = Math.floor(y + s), t = (i + j) * G2;
    const x0 = x - (i - t), y0 = y - (j - t);
    const i1 = x0 > y0 ? 1 : 0, j1 = 1 - i1;
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2, x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2;
    const ii = i & 255, jj = j & 255;
    let n = 0, q;
    if ((q = 0.5 - x0 * x0 - y0 * y0) > 0) { const g = G[p[ii + p[jj]] & 7]; q *= q; n += q * q * (g[0] * x0 + g[1] * y0); }
    if ((q = 0.5 - x1 * x1 - y1 * y1) > 0) { const g = G[p[ii + i1 + p[jj + j1]] & 7]; q *= q; n += q * q * (g[0] * x1 + g[1] * y1); }
    if ((q = 0.5 - x2 * x2 - y2 * y2) > 0) { const g = G[p[ii + 1 + p[jj + 1]] & 7]; q *= q; n += q * q * (g[0] * x2 + g[1] * y2); }
    return 70 * n;
  };
}
const N = makeNoise(7);
const fbm2 = (x, z, o = 5) => { let a = 0.5, s = 0, f = 1; for (let i = 0; i < o; i++) { s += a * N(x * f + i * 17.1, z * f); f *= 2.03; a *= 0.5; } return s; };

// ---------------------------------------------------------------- landscape
const POND = { rx: 27, rz: 19, rot: 0.4 };
function pondS(x, z) {
  const c = Math.cos(POND.rot), s = Math.sin(POND.rot);
  const u = (x * c - z * s) / POND.rx, v = (x * s + z * c) / POND.rz;
  const a = Math.atan2(v, u);
  const w = 1 + 0.13 * N(Math.cos(a) * 1.2 + 5, Math.sin(a) * 1.2 + 5) + 0.05 * Math.sin(3 * a + 1.3);
  return Math.hypot(u, v) / w;
}
function pondXZ(a, s) {
  const u = Math.cos(a) * s * POND.rx, v = Math.sin(a) * s * POND.rz, c = Math.cos(POND.rot), sn = Math.sin(POND.rot);
  return [u * c + v * sn, -u * sn + v * c];
}
function duneH(x, z) {
  const wa = 0.55, c = Math.cos(wa), s = Math.sin(wa), px = x * c - z * s, pz = x * s + z * c;
  const big = fbm2(x * 0.0028, z * 0.0028, 4) * 0.5 + 0.55;
  const wx = px * 0.010 + 0.9 * N(px * 0.004, pz * 0.004);
  const r1 = 1 - Math.abs(N(wx, pz * 0.0035));
  const r2 = 1 - Math.abs(N(px * 0.026 + 0.6 * N(px * 0.01, pz * 0.01), pz * 0.009 + 3));
  return big * 24 + r1 * r1 * 17 * big + r2 * r2 * 3.2;
}
function mountainH(x, z) {
  let m = 0, a = 1, f = 0.0021;
  for (let i = 0; i < 5; i++) { const n = 1 - Math.abs(N(x * f + 40, z * f - 13)); m += Math.pow(n, 1.5) * a; a *= 0.5; f *= 2.1; }
  return m;
}
function heightAt(x, z) {
  const s = pondS(x, z), r = Math.hypot(x, z);
  let h = s < 1 ? -4.6 * Math.pow(1 - s * s, 1.35) * (1 + 0.18 * N(x * 0.08, z * 0.08)) : 0;
  h += 1.7 * smooth(0.93, 1.9, s);
  h += smooth(1.4, 2.4, s) * 0.9 * fbm2(x * 0.03, z * 0.03, 3);
  h += smooth(3.2, 8.0, s) * duneH(x, z);
  h += smooth(480, 950, r) * (mountainH(x, z) * 40 + 8);
  return h;
}

// ---------------------------------------------------------------- renderer
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.6;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const maxDpr = MOBILE ? 1.5 : 2;
let dpr = SHOT ? 1 : Math.min(devicePixelRatio, MOBILE ? 1.25 : 1.5);
renderer.setPixelRatio(dpr);
renderer.setSize(innerWidth, innerHeight, false);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xd8c0a0, 0.0013);
const camera = new THREE.PerspectiveCamera(MOBILE && innerWidth < innerHeight ? 62 : 48, innerWidth / innerHeight, 0.3, 12000);

const U = { ao: { value: null }, rim: { value: new THREE.Color(0, 0, 0) }, folDesat: { value: 0 }, time: { value: 0 }, wind: { value: 1 }, keyDir: { value: new THREE.Vector3(0, 1, 0) }, keyCol: { value: new THREE.Color() } };

const GLSL_NOISE = /* glsl */`
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec2 mod289(vec2 x){return x-floor(x*(1.0/289.0))*289.0;}
vec3 permute(vec3 x){return mod289(((x*34.0)+1.0)*x);}
float snoise(vec2 v){
  const vec4 C=vec4(0.211324865405187,0.366025403784439,-0.577350269189626,0.024390243902439);
  vec2 i=floor(v+dot(v,C.yy)); vec2 x0=v-i+dot(i,C.xx);
  vec2 i1=(x0.x>x0.y)?vec2(1.0,0.0):vec2(0.0,1.0);
  vec4 x12=x0.xyxy+C.xxzz; x12.xy-=i1; i=mod289(i);
  vec3 p=permute(permute(i.y+vec3(0.0,i1.y,1.0))+i.x+vec3(0.0,i1.x,1.0));
  vec3 m=max(0.5-vec3(dot(x0,x0),dot(x12.xy,x12.xy),dot(x12.zw,x12.zw)),0.0); m=m*m; m=m*m;
  vec3 x=2.0*fract(p*C.www)-1.0; vec3 h=abs(x)-0.5; vec3 ox=floor(x+0.5); vec3 a0=x-ox;
  m*=1.79284291400159-0.85373472095314*(a0*a0+h*h);
  vec3 g; g.x=a0.x*x0.x+h.x*x0.y; g.yz=a0.yz*x12.xz+h.yz*x12.yw;
  return 130.0*dot(m,g);
}
float hash12(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
float fbmB(vec2 p){float a=0.5,s=0.;for(int i=0;i<4;i++){s+=a*abs(snoise(p));p=mat2(1.6,1.2,-1.2,1.6)*p;a*=0.5;}return s;}
float fbmN(vec2 p){float a=0.5,s=0.;for(int i=0;i<5;i++){s+=a*snoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=0.5;}return s;}
`;

// ---------------------------------------------------------------- terrain
function buildTerrain() {
  const R = 1150, A = 0.12, n = MOBILE ? 230 : 400;
  const g = new THREE.PlaneGeometry(2, 2, n, n);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i), v = p.getZ(i);
    const x = R * (A * u + (1 - A) * u * u * u), z = R * (A * v + (1 - A) * v * v * v);
    p.setXYZ(i, x, heightAt(x, z), z);
  }
  g.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uKeyDir = U.keyDir; sh.uniforms.uKeyCol = U.keyCol; sh.uniforms.uAO = U.ao;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP; varying vec3 vWorldN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWorldP = (modelMatrix*vec4(transformed,1.0)).xyz; vWorldN = normalize(mat3(modelMatrix)*objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldP; varying vec3 vWorldN; uniform float uTime; uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform sampler2D uAO;\n' + GLSL_NOISE + `
        vec2 ripple(vec2 p, float lambda, float amp, vec2 w0, float warpS){
          vec2 w = normalize(w0 + 0.35*vec2(snoise(p*0.012), snoise(p*0.012+7.3)));
          float k = 6.2831/lambda;
          float ph = dot(p, w)*k + snoise(p*warpS)*5.0 + snoise(p*warpS*3.1)*1.4;
          float aa = 1.0 - smoothstep(0.6, 1.8, fwidth(ph));
          // asymmetric (wind-blown) ripple profile
          float d = cos(ph) + 0.55*cos(2.0*ph+0.6);
          return w * (amp*k*d*aa);
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 wn0 = normalize(vWorldN);
        float hN = snoise(vWorldP.xz*0.018)*0.5+0.5, hN2 = snoise(vWorldP.xz*0.11)*0.5+0.5;
        vec3 sandA = vec3(0.78,0.50,0.27), sandB = vec3(0.66,0.36,0.17), sandC = vec3(0.86,0.64,0.40);
        vec3 col = mix(sandA, sandB, smoothstep(0.2,0.9,hN));
        col = mix(col, sandC, smoothstep(0.55,1.0,hN2)*0.35);
        col *= 0.92 + 0.16*smoothstep(0.85,1.0,wn0.y);
        float wet = 1.0 - smoothstep(0.02, 0.28, vWorldP.y + 0.08*snoise(vWorldP.xz*0.7));
        float under = 1.0 - smoothstep(-0.25, 0.02, vWorldP.y);
        col = mix(col, col*vec3(0.62,0.62,0.58), wet*0.8);
        col = mix(col, vec3(0.50,0.56,0.44), under*0.5);
        float rock = smoothstep(55.0, 95.0, vWorldP.y + 25.0*snoise(vWorldP.xz*0.01)) * (0.55 + 0.45*smoothstep(0.92, 0.6, wn0.y));
        col = mix(col, vec3(0.36,0.20,0.12)*(0.8+0.4*hN2), rock);
        float occ = texture2D(uAO, (vWorldP.xz + 135.0)/270.0).r;
        col *= mix(vec3(1.0), vec3(0.42,0.40,0.30), occ); // canopy occlusion with a warm-green bounce tint
        diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.94, 0.74, wet*(1.0-under));')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float flatW = smoothstep(0.55, 0.85, wn0.y) * (1.0 - wet) * (1.0 - rock);
        vec2 gr = ripple(vWorldP.xz, 0.21, 0.010, vec2(0.84,0.54), 0.05)
                + ripple(vWorldP.xz, 0.9, 0.05, vec2(0.80,0.60), 0.02)
                + ripple(vWorldP.xz, 6.0, 0.25, vec2(0.86,0.5), 0.006)*0.35*(1.0 - smoothstep(60.0, 160.0, length(vWorldP - cameraPosition)));
        vec3 wn = normalize(wn0 + vec3(-gr.x, 0.0, -gr.y)*flatW);
        normal = normalize((viewMatrix*vec4(wn,0.0)).xyz);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec3 V = normalize(cameraPosition - vWorldP);
          vec2 cp = vWorldP.xz*28.0; vec2 cell = floor(cp);
          float hs = hash12(cell);
          vec2 f = fract(cp) - 0.5; float dotm = smoothstep(0.32, 0.05, length(f));
          vec3 rn = normalize(wn + (vec3(hash12(cell+1.3), hash12(cell+2.1)*0.6, hash12(cell+5.7)) - vec3(0.5,0.0,0.5))*1.4);
          float sp = pow(max(dot(reflect(-uKeyDir, rn), V), 0.0), 60.0) * step(0.90, hs) * dotm;
          float fade = 1.0 - smoothstep(0.25, 0.9, fwidth(cp.x)+fwidth(cp.y));
          float ndl = max(dot(wn, uKeyDir), 0.0);
          float expect = ndl * dot(diffuseColor.rgb, vec3(0.333)) * dot(uKeyCol, vec3(0.333)) * RECIPROCAL_PI;
          float sh = clamp(dot(reflectedLight.directDiffuse, vec3(0.333)) / (expect + 1e-5), 0.0, 1.0);
          reflectedLight.directSpecular += min(uKeyCol * sp, vec3(2.5)) * fade * sh * 1.6 * (1.0 - wet) * step(0.0, uKeyDir.y);
        }`);
  };
  mat.customProgramCacheKey = () => 'sand1';
  const m = new THREE.Mesh(g, mat);
  m.receiveShadow = true; m.castShadow = true;
  return m;
}
const terrain = buildTerrain();
scene.add(terrain);

// ---------------------------------------------------------------- procedural textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const frondTex = canvasTex(256, 1024, (ctx, W, H) => {
  ctx.clearRect(0, 0, W, H);
  const cx = W / 2;
  // leaflets: base of frond at bottom (v=0), tip at top
  // date-palm pinnae: many stiff, narrow leaflets angled toward the tip, with gaps between them
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 118; i++) {
      const t = 0.1 + 0.9 * (i / 118) + rr(-0.003, 0.003);
      const y = H * (1 - t);
      const prof = Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.88 * (t - 0.1) / 0.9)), 0.45);
      const L = (W / 2 - 3) * prof * rr(0.85, 1.0);
      const ex = cx + side * L, ey = y - L * rr(0.5, 0.62);
      const hue = rr(68, 86), lit = rr(23, 36), sat = rr(34, 50);
      const grd = ctx.createLinearGradient(cx, y, ex, ey);
      grd.addColorStop(0, `hsl(${hue - 8},${sat}%,${lit - 7}%)`);
      grd.addColorStop(0.55, `hsl(${hue},${sat}%,${lit}%)`);
      grd.addColorStop(1, `hsl(${hue - 4},${sat + 6}%,${lit + 9}%)`);
      ctx.fillStyle = grd;
      const wb = rr(1.6, 2.4); // half-width of a leaflet at its base, px
      const nx = -(ey - y) / L, ny = (ex - cx) / L; // unit-ish normal to the leaflet
      ctx.beginPath();
      ctx.moveTo(cx + nx * wb, y + ny * wb);
      ctx.lineTo(ex, ey);
      ctx.lineTo(cx - nx * wb, y - ny * wb);
      ctx.closePath(); ctx.fill();
      // folded midrib highlight
      ctx.strokeStyle = `hsla(${hue + 6},${sat}%,${lit + 16}%,0.55)`; ctx.lineWidth = 0.7;
      ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(cx + (ex - cx) * 0.85, y + (ey - y) * 0.85); ctx.stroke();
    }
  }
  // rachis
  const g = ctx.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, '#8a7a48'); g.addColorStop(1, '#7c8a48');
  ctx.strokeStyle = g; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.lineWidth = 7; ctx.moveTo(cx, H); ctx.lineTo(cx, H * 0.5); ctx.stroke();
  ctx.beginPath(); ctx.lineWidth = 4; ctx.moveTo(cx, H * 0.5); ctx.lineTo(cx, 4); ctx.stroke();
});
const barkTex = canvasTex(128, 128, (ctx, W, H) => {
  ctx.fillStyle = '#6b5440'; ctx.fillRect(0, 0, W, H);
  for (let row = 0; row < 2; row++) {
    const y0 = row * H / 2, off = row * W / 8;
    for (let k = -1; k < 5; k++) {
      const x = k * W / 4 + off;
      const g = ctx.createLinearGradient(0, y0, 0, y0 + H / 2);
      g.addColorStop(0, '#3a2c20'); g.addColorStop(0.25, '#8a7058'); g.addColorStop(0.8, '#6e5743'); g.addColorStop(1, '#2e2318');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x, y0 + 2); ctx.lineTo(x + W / 8 - 2, y0 + H / 4); ctx.lineTo(x, y0 + H / 2 - 2); ctx.lineTo(x - W / 8 + 2, y0 + H / 4);
      ctx.closePath(); ctx.fill();
    }
  }
  const id = ctx.getImageData(0, 0, W, H);
  for (let i = 0; i < id.data.length; i += 4) { const n = rr(-14, 14); id.data[i] += n; id.data[i + 1] += n; id.data[i + 2] += n; }
  ctx.putImageData(id, 0, 0);
});
barkTex.wrapS = barkTex.wrapT = THREE.RepeatWrapping;

// ---------------------------------------------------------------- wind-swayed materials
function addWind(mat, { amp, ref, flutter = false, translucent = 0, rim = 0, alphaBoost = false, key }) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = U.time; sh.uniforms.uWind = U.wind; sh.uniforms.uKeyDir = U.keyDir; sh.uniforms.uKeyCol = U.keyCol; sh.uniforms.uRim = U.rim; sh.uniforms.uFolDesat = U.folDesat;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; uniform float uWind; varying vec3 vWP; ${flutter ? 'attribute vec2 aF;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 w_ip = vec3(0.0); mat3 w_im = mat3(1.0);
        #ifdef USE_INSTANCING
          w_ip = instanceMatrix[3].xyz; w_im = mat3(instanceMatrix);
        #endif
        float w_ph = dot(w_ip.xz, vec2(0.13, 0.21));
        float w_hh = max(position.y, 0.0) / ${ref.toFixed(2)};
        float w_gust = 0.55 + 0.45*sin(uTime*0.31 + w_ip.x*0.02 + w_ip.z*0.015);
        float w_sway = w_hh*w_hh*${amp.toFixed(3)}*uWind*(sin(uTime*1.05 + w_ph)*0.55 + sin(uTime*2.3 + w_ph*1.7)*0.2 + 0.6*w_gust);
        vec3 w_wl = transpose(w_im) * vec3(0.8, 0.0, 0.6); w_wl /= max(dot(w_im[0], w_im[0]), 1e-4);
        transformed += w_wl * w_sway;
        ${flutter ? `transformed.y += sin(uTime*3.1 + aF.y*6.28 + w_ph)*0.10*aF.x*aF.x*uWind*w_gust;
        transformed += w_wl*sin(uTime*2.4 + aF.y*12.0)*0.08*aF.x*uWind;` : ''}
        #ifdef USE_INSTANCING
          vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    if (alphaBoost) // keep thin leaflets from dissolving in distant mips
      sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `
        #ifdef USE_MAP
        { vec2 w_ts = vec2(textureSize(map, 0)); vec2 w_dx = dFdx(vMapUv*w_ts), w_dy = dFdy(vMapUv*w_ts);
          float w_mip = max(0.0, 0.5*log2(max(dot(w_dx, w_dx), dot(w_dy, w_dy))));
          diffuseColor.a *= 1.0 + w_mip*0.3; }
        #endif
        #include <alphatest_fragment>`);
    if ((translucent > 0 || rim > 0) && sh.fragmentShader.includes('#include <lights_fragment_end>')) {
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; uniform vec3 uKeyDir; uniform vec3 uKeyCol; uniform vec3 uRim; uniform float uFolDesat;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          { vec3 Vw = normalize(cameraPosition - vWP);
            vec3 kc = mix(uKeyCol, vec3(dot(uKeyCol, vec3(0.333)))*vec3(0.85,1.0,0.7), uFolDesat);
            float bl = pow(max(dot(-Vw, uKeyDir), 0.0), 3.0) * 0.8 + 0.2;
            reflectedLight.directDiffuse = mix(reflectedLight.directDiffuse, vec3(dot(reflectedLight.directDiffuse, vec3(0.333)))*vec3(0.9,1.0,0.8), uFolDesat);
            reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0,1.05,0.6) * kc * bl * ${translucent.toFixed(3)} * step(0.0, uKeyDir.y + 0.05);
            float w_rim = pow(1.0 - abs(dot(normal, geometryViewDir)), 2.5);
            float w_face = 0.35 + 0.65*pow(max(dot(-Vw, uKeyDir), 0.0), 2.0);
            vec3 w_tint = mix(vec3(1.0), diffuseColor.rgb/max(dot(diffuseColor.rgb, vec3(0.333)), 1e-3), 0.4);
            reflectedLight.directDiffuse += uRim * w_tint * (w_rim + 0.06) * w_face * ${rim.toFixed(3)}; }`);
    }
  };
  mat.customProgramCacheKey = () => 'wind-' + key;
  return mat;
}

// ---------------------------------------------------------------- palms
const V3 = THREE.Vector3;
function trunkGeo(H, lean, bend) {
  const segs = 18, rad = 8, pos = [], nor = [], uv = [], idx = [];
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    pts.push(new V3(lean * H * Math.pow(s, 1.6) + bend * Math.sin(s * Math.PI) * 0.6, H * s, bend * 0.4 * Math.sin(s * Math.PI * 1.3)));
  }
  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const t = (i < segs ? pts[i + 1].clone().sub(pts[i]) : pts[i].clone().sub(pts[i - 1])).normalize();
    const side = new V3(0, 0, 1).cross(t).normalize(), up = t.clone().cross(side).normalize();
    const r = lerp(0.42, 0.30, s) * (1 + 0.55 * Math.exp(-s * 14)) * (1 + 0.04 * Math.sin(s * 60));
    for (let j = 0; j <= rad; j++) {
      const a = j / rad * Math.PI * 2;
      const nn = side.clone().multiplyScalar(Math.cos(a)).add(up.clone().multiplyScalar(Math.sin(a)));
      const p = pts[i].clone().addScaledVector(nn, r);
      pos.push(p.x, p.y, p.z); nor.push(nn.x, nn.y, nn.z); uv.push(j / rad * 3, s * H / 0.42);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < rad; j++) {
    const a = i * (rad + 1) + j, b = a + rad + 1;
    idx.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return { g, top: pts[segs] };
}
function frondGeo(base, len, width, elev, droop, az, tint, phase, vfold = 0.4) {
  const segs = 14, pos = [], nor = [], uv = [], col = [], af = [], idx = [];
  const p = base.clone(); let pitch = elev;
  const dir = (pt) => new V3(Math.cos(pt) * Math.cos(az), Math.sin(pt), Math.cos(pt) * Math.sin(az));
  const side = new V3(-Math.sin(az), 0, Math.cos(az));
  for (let i = 0; i <= segs; i++) {
    const s = i / segs, d = dir(pitch);
    const up = side.clone().cross(d).normalize().multiplyScalar(-1);
    if (up.y < 0) up.multiplyScalar(-1);
    const w = width * (s < 0.08 ? 0.12 : 1);
    // pinnae stand up in a V along the rachis, flattening (or hanging, for old fronds) toward the tip
    const dr = lerp(vfold, vfold * 0.3 - 0.15, s);
    const L = p.clone().addScaledVector(side, -w * 0.5 * Math.cos(dr)).addScaledVector(up, w * 0.5 * Math.sin(dr));
    const C = p.clone();
    const R = p.clone().addScaledVector(side, w * 0.5 * Math.cos(dr)).addScaledVector(up, w * 0.5 * Math.sin(dr));
    const n = up.clone().multiplyScalar(0.7).add(new V3(0, 0.7, 0)).add(d.clone().multiplyScalar(0.2)).normalize();
    for (const [q, u] of [[L, 0], [C, 0.5], [R, 1]]) {
      pos.push(q.x, q.y, q.z); nor.push(n.x, n.y, n.z); uv.push(u, s);
      col.push(tint.r, tint.g, tint.b); af.push(s, phase);
    }
    pitch -= droop * (0.15 + s * s * 2.4) / segs; // arches, then droops near the tip
    p.addScaledVector(d, len / segs);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute(af, 2));
  g.setIndex(idx);
  return g;
}
function crownGeo(top, scale = 1, nFronds = 26, dead = 6) {
  const parts = [];
  const golden = 2.39996;
  for (let i = 0; i < nFronds; i++) {
    const t = i / nFronds; // 0 = youngest (top), 1 = oldest (lowest)
    const elev = lerp(1.35, -0.3, Math.pow(t, 0.85)) + rr(-0.12, 0.12);
    const len = lerp(3.4, 6.2, Math.min(1, t * 1.4)) * rr(0.88, 1.1) * scale;
    const droop = lerp(0.5, 2.3, t) + rr(-0.2, 0.2);
    const g = rr(0.85, 1.1);
    // fresh dark green on top, older lower fronds yellowing
    const yel = smooth(0.6, 1.0, t) * rr(0.5, 1);
    const tint = new THREE.Color(g * lerp(0.92, 1.5, yel), g * lerp(1.0, 1.18, yel), g * lerp(0.92, 0.55, yel));
    const a = i * golden + rr(-0.2, 0.2);
    const base = top.clone().add(new V3(Math.cos(a) * 0.18 * scale, -t * 0.6 * scale, Math.sin(a) * 0.18 * scale));
    parts.push(frondGeo(base, len, lerp(1.25, 1.6, t) * scale, elev, droop, a, tint, rnd(), lerp(0.6, -0.05, t)));
  }
  for (let i = 0; i < dead; i++) { // dry skirt hanging against the trunk
    const tint = new THREE.Color(0.95, 0.62, 0.34).multiplyScalar(rr(0.7, 1.05));
    const a = rr(0, Math.PI * 2);
    const base = top.clone().add(new V3(Math.cos(a) * 0.25 * scale, rr(-0.9, -0.5) * scale, Math.sin(a) * 0.25 * scale));
    parts.push(frondGeo(base, rr(2.2, 3.2) * scale, 0.65 * scale, rr(-1.15, -1.4), 0.15, a, tint, rnd(), -0.4));
  }
  return mergeGeometries(parts);
}

const trunkMat = addWind(new THREE.MeshStandardMaterial({ map: barkTex, bumpMap: barkTex, bumpScale: 2.5, roughness: 0.95, color: 0x7c6652 }), { amp: 0.32, ref: 12, rim: 0.5, key: 'trunk' });
const frondMat = addWind(new THREE.MeshStandardMaterial({ map: frondTex, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.5, roughness: 0.68, alphaToCoverage: !MOBILE }), { amp: 0.32, ref: 12, flutter: true, translucent: 0.2, rim: 1, alphaBoost: true, key: 'frond' });
const frondDepth = addWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: frondTex, alphaTest: 0.45, side: THREE.DoubleSide }), { amp: 0.32, ref: 12, flutter: true, alphaBoost: true, key: 'frond-d' });
const trunkDepth = addWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), { amp: 0.32, ref: 12, key: 'trunk-d' });

const palmVariants = [];
for (let v = 0; v < 5; v++) {
  const H = [6.5, 8.2, 9.8, 11.2, 7.4][v];
  const lean = [0.12, 0.2, 0.08, 0.16, 0.3][v];
  const t = trunkGeo(H, lean, rr(-0.5, 0.5));
  palmVariants.push({ trunk: t.g, crown: crownGeo(t.top, 1, MOBILE ? 30 : 46, MOBILE ? 8 : 12) });
}
const shrubGeo = crownGeo(new V3(0, 0.5, 0), 0.75, 22, 0);

function placePalms() {
  const pts = [], target = MOBILE ? 95 : 165;
  let tries = 0;
  while (pts.length < target && tries++ < 40000) {
    const x = rr(-130, 130), z = rr(-130, 130), s = pondS(x, z);
    if (s < 1.42 && !(s > 1.22 && rnd() < 0.08)) continue;
    const pr = s < 3.0 ? 1 - smooth(2.2, 3.0, s) * 0.6 : 0.05 * (1 - smooth(3, 5, s));
    if (rnd() > pr) continue;
    if (pts.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 3.4 ** 2)) continue;
    pts.push({ x, z, s });
  }
  const groups = palmVariants.map(() => []);
  for (const p of pts) {
    const m = new THREE.Matrix4();
    // palms near the water lean towards it
    const toward = Math.atan2(-p.z, -p.x);
    const yaw = p.s < 2.0 && rnd() < 0.75 ? -toward + rr(-0.5, 0.5) : rr(0, Math.PI * 2);
    const sc = rr(0.7, 1.3);
    m.compose(new V3(p.x, heightAt(p.x, p.z) - 0.2, p.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new V3(sc, sc, sc));
    groups[Math.floor(rnd() * groups.length)].push(m);
  }
  palmVariants.forEach((v, i) => {
    const ms = groups[i]; if (!ms.length) return;
    const tm = new THREE.InstancedMesh(v.trunk, trunkMat, ms.length), cm = new THREE.InstancedMesh(v.crown, frondMat, ms.length);
    ms.forEach((m, k) => { tm.setMatrixAt(k, m); cm.setMatrixAt(k, m); });
    tm.castShadow = cm.castShadow = true; tm.receiveShadow = cm.receiveShadow = true;
    tm.customDepthMaterial = trunkDepth; cm.customDepthMaterial = frondDepth;
    tm.computeBoundingSphere(); cm.computeBoundingSphere();
    scene.add(tm, cm);
  });
  // young palms / shrubs at ground level
  const shrubs = [];
  for (let k = 0; k < (MOBILE ? 50 : 110) * 30 && shrubs.length < (MOBILE ? 50 : 110); k++) {
    const x = rr(-90, 90), z = rr(-90, 90), s = pondS(x, z);
    if (s < 1.25 || s > 2.8) continue;
    const m = new THREE.Matrix4(), sc = rr(0.6, 1.3);
    m.compose(new V3(x, heightAt(x, z) - 0.3, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rr(0, 6.28), 0)), new V3(sc, sc * rr(0.7, 1.1), sc));
    shrubs.push(m);
  }
  // bake canopy ambient occlusion into a ground texture
  const AR = 512, ao = new Float32Array(AR * AR), blob = (x, z, r, k) => {
    const ci = (x + 135) / 270 * AR, cj = (z + 135) / 270 * AR, rp = r * 2.5 / 270 * AR;
    for (let j = Math.max(0, Math.floor(cj - rp)); j < Math.min(AR, cj + rp); j++)
      for (let i = Math.max(0, Math.floor(ci - rp)); i < Math.min(AR, ci + rp); i++) {
        const dx = (i - ci) / AR * 270, dz = (j - cj) / AR * 270;
        ao[j * AR + i] += k * Math.exp(-(dx * dx + dz * dz) / (2 * r * r));
      }
  };
  pts.forEach((p) => { blob(p.x, p.z, 1.6, 0.55); blob(p.x, p.z, 4.5, 0.32); });
  shrubs.forEach((m) => { const e = m.elements; blob(e[12], e[14], 1.8, 0.4); });
  const aoData = new Uint8Array(AR * AR * 4);
  for (let i = 0; i < AR * AR; i++) aoData[i * 4] = Math.min(1, ao[i]) * 255;
  U.ao.value = new THREE.DataTexture(aoData, AR, AR); U.ao.value.magFilter = U.ao.value.minFilter = THREE.LinearFilter; U.ao.value.needsUpdate = true;
  const sm = new THREE.InstancedMesh(shrubGeo, frondMat, shrubs.length);
  shrubs.forEach((m, k) => sm.setMatrixAt(k, m));
  sm.castShadow = true; sm.receiveShadow = true; sm.customDepthMaterial = frondDepth; sm.computeBoundingSphere();
  scene.add(sm);
  return pts;
}
const palmPts = placePalms();

// ---------------------------------------------------------------- grass tufts
function tuftGeo(blades, hMin, hMax, spread, base, tip) {
  const pos = [], nor = [], col = [], idx = [];
  let vi = 0;
  for (let b = 0; b < blades; b++) {
    const a = rnd() * Math.PI * 2, r0 = Math.sqrt(rnd()) * spread;
    const ox = Math.cos(a) * r0, oz = Math.sin(a) * r0;
    const h = rr(hMin, hMax), lean = rr(0.15, 0.55) * (0.4 + r0 / spread), la = a + rr(-0.6, 0.6);
    const w = rr(0.025, 0.045), face = rnd() * Math.PI;
    const fx = Math.cos(face), fz = Math.sin(face);
    const segs = 4;
    const tipC = tip.clone().lerp(new THREE.Color(0.55, 0.5, 0.22), rnd() * rnd() * 0.8);
    for (let i = 0; i <= segs; i++) {
      const s = i / segs, bend = lean * s * s * h;
      const cx = ox + Math.cos(la) * bend, cz = oz + Math.sin(la) * bend, cy = h * s * (1 - 0.15 * s * lean);
      const ww = w * (1 - s * 0.92);
      pos.push(cx - fx * ww, cy, cz - fz * ww, cx + fx * ww, cy, cz + fz * ww);
      const nx = Math.cos(la) * 0.4, nz = Math.sin(la) * 0.4;
      nor.push(nx, 0.9, nz, nx, 0.9, nz);
      const c = base.clone().lerp(tipC, Math.pow(s, 0.8));
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let i = 0; i < segs; i++) { const q = vi + i * 2; idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
    vi += (segs + 1) * 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}
const grassMat = addWind(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), { amp: 0.16, ref: 1.0, translucent: 0.08, rim: 0.6, key: 'grass' });
const grassDepth = addWind(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), { amp: 0.22, ref: 1.0, key: 'grass-d' });
function placeGrass() {
  const tall = tuftGeo(MOBILE ? 50 : 80, 1.1, 2.2, 0.5, new THREE.Color(0.04, 0.09, 0.02), new THREE.Color(0.42, 0.48, 0.16));
  const low = tuftGeo(MOBILE ? 26 : 36, 0.4, 0.95, 0.55, new THREE.Color(0.04, 0.08, 0.02), new THREE.Color(0.30, 0.36, 0.12));
  const make = (geo, n, accept, scale) => {
    const ms = [];
    for (let k = 0; k < n * 80 && ms.length < n; k++) {
      const x = rr(-75, 75), z = rr(-75, 75);
      if (!accept(pondS(x, z), x, z)) continue;
      const m = new THREE.Matrix4(), sc = rr(scale[0], scale[1]);
      m.compose(new V3(x, heightAt(x, z) - 0.05, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rr(0, 6.28), 0)), new V3(sc, sc * rr(0.85, 1.2), sc));
      ms.push(m);
    }
    const im = new THREE.InstancedMesh(geo, grassMat, ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true; im.castShadow = !MOBILE; im.customDepthMaterial = grassDepth; im.computeBoundingSphere();
    scene.add(im);
  };
  // clumps along the water's edge, in patches like the real thing
  make(tall, MOBILE ? 150 : 260, (s, x, z) => s > 0.98 && s < 1.32 && N(x * 0.09, z * 0.09) > -0.25 && rnd() < 1 - (s - 0.98) * 2, [0.8, 1.35]);
  make(low, MOBILE ? 220 : 520, (s, x, z) => s > 1.2 && s < 3.0 && N(x * 0.05 + 9, z * 0.05) > -0.1, [0.8, 1.6]);
}
placeGrass();

// ---------------------------------------------------------------- rocks
function rockGeo(seedOff) {
  const g = new THREE.IcosahedronGeometry(1, 3), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = new V3().fromBufferAttribute(p, i);
    const d = 1 + 0.22 * N(v.x * 1.3 + seedOff, v.y * 1.3 + v.z) + 0.08 * N(v.x * 4 + v.z, v.y * 4 - seedOff);
    v.multiplyScalar(d); v.y *= 0.62; p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
{
  const rmat = new THREE.MeshStandardMaterial({ color: 0xb8a690, roughness: 0.88 });
  const geos = [rockGeo(1), rockGeo(7)];
  const lists = [[], []];
  for (let k = 0; k < 4000 && lists[0].length + lists[1].length < 46; k++) {
    const x = rr(-60, 60), z = rr(-60, 60), s = pondS(x, z);
    const shore = s > 0.96 && s < 1.12, bank = s > 1.6 && s < 2.6 && rnd() < 0.15;
    if (!shore && !bank) continue;
    const sc = shore ? rr(0.25, 0.6) : rr(0.5, 1.4), m = new THREE.Matrix4();
    m.compose(new V3(x, heightAt(x, z) - sc * 0.2, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rr(-0.2, 0.2), rr(0, 6.28), rr(-0.2, 0.2))), new V3(sc * rr(0.8, 1.4), sc, sc * rr(0.8, 1.3)));
    lists[k & 1].push(m);
  }
  lists.forEach((l, i) => { const im = new THREE.InstancedMesh(geos[i], rmat, l.length); l.forEach((m, j) => im.setMatrixAt(j, m)); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); scene.add(im); });
}

// ---------------------------------------------------------------- lanterns + fireflies (night life)
const lanterns = [];
{
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.8 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0a, emissive: 0xffa040, emissiveIntensity: 0, roughness: 0.4 });
  for (const [a, s] of [[2.2, 1.18], [4.4, 1.2], [0.7, 1.22]]) {
    const [x, z] = pondXZ(a, s), y = heightAt(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.06, 1.6, 6), poleMat); pole.position.y = 0.8; pole.castShadow = true;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.04, 0.04), poleMat); arm.position.set(0.18, 1.58, 0);
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.26, 6), glassMat); lamp.position.set(0.36, 1.38, 0);
    const light = new THREE.PointLight(0xff9a40, 0, 28, 2); light.position.set(0.36, 1.38, 0);
    g.add(pole, arm, lamp, light); scene.add(g);
    lanterns.push(light);
  }
  lanterns.mat = glassMat;
}
const fireflies = (() => {
  const n = MOBILE ? 80 : 160, pos = new Float32Array(n * 3), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, z] = pondXZ(rr(0, 6.28), rr(1.0, 1.9));
    pos.set([x, heightAt(x, z) + rr(0.4, 2.8), z], i * 3); ph[i] = rr(0, 100);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uI: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute float aPh; uniform float uTime; uniform float uPx; varying float vB;
      void main(){ vec3 p = position + vec3(sin(uTime*0.4+aPh)*1.2, sin(uTime*0.7+aPh*1.3)*0.5, cos(uTime*0.33+aPh*0.7)*1.2);
        vec4 mv = modelViewMatrix*vec4(p,1.0); gl_Position = projectionMatrix*mv;
        vB = pow(0.5+0.5*sin(uTime*2.0+aPh*3.0), 3.0);
        gl_PointSize = uPx * 34.0 / -mv.z; }`,
    fragmentShader: `uniform float uI; varying float vB;
      void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); a*=a;
        gl_FragColor = vec4(vec3(1.0,0.85,0.35)*a*vB*uI*6.0, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const p = new THREE.Points(g, m); p.frustumCulled = false; scene.add(p);
  return m;
})();

// ---------------------------------------------------------------- sky, night sky, moon, clouds
const sky = new Sky(); sky.scale.setScalar(9000); sky.renderOrder = -10; scene.add(sky);
const skyU = sky.material.uniforms;
skyU.mieDirectionalG.value = 0.8;
skyU.uGain = { value: 1 };
sky.material.fragmentShader = sky.material.fragmentShader.replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uGain;').replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uGain, 1.0 );');

const nightDome = new THREE.Mesh(new THREE.SphereGeometry(4400, 32, 16), new THREE.ShaderMaterial({
  uniforms: { uNight: { value: 0 }, uMoonDir: { value: new V3() } },
  vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }',
  fragmentShader: `uniform float uNight; uniform vec3 uMoonDir; varying vec3 vW;
    void main(){ vec3 d = normalize(vW - cameraPosition); float y = max(d.y, 0.0);
      vec3 c = mix(vec3(0.045,0.075,0.19), vec3(0.006,0.014,0.05), pow(y, 0.5));
      c += vec3(0.08,0.11,0.2)*pow(max(dot(d, uMoonDir),0.0), 12.0)*0.6 + vec3(0.03,0.05,0.1)*pow(max(dot(d,uMoonDir),0.0),2.0);
      gl_FragColor = vec4(c*uNight, 1.0); }`,
  side: THREE.BackSide, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending, fog: false,
}));
nightDome.renderOrder = -9; scene.add(nightDome);

const stars = (() => {
  const n = MOBILE ? 1500 : 3200, pos = new Float32Array(n * 3), at = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const u = rr(-0.08, 1), th = rr(0, Math.PI * 2), r = Math.sqrt(1 - u * u);
    pos.set([Math.cos(th) * r * 4200, u * 4200, Math.sin(th) * r * 4200], i * 3);
    at.set([Math.pow(rnd(), 6) * 3 + 0.6, rr(0, 100)], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aS', new THREE.BufferAttribute(at, 2));
  const m = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uI: { value: 0 }, uPx: { value: 1 } },
    vertexShader: `attribute vec2 aS; uniform float uTime; uniform float uPx; varying float vB; varying vec3 vC;
      void main(){ gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);
        float tw = 0.65 + 0.35*sin(uTime*(1.5+fract(aS.y)*3.0) + aS.y);
        vB = aS.x * tw * smoothstep(-0.05, 0.25, normalize(position).y);
        vC = mix(vec3(0.75,0.85,1.0), vec3(1.0,0.9,0.75), fract(aS.y*7.31));
        gl_PointSize = (1.4 + aS.x*0.7) * uPx; }`,
    fragmentShader: `uniform float uI; varying float vB; varying vec3 vC;
      void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vC*a*vB*uI*0.9, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const p = new THREE.Points(g, m); p.renderOrder = -8; p.frustumCulled = false; scene.add(p);
  return m;
})();

const moon = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
  uniforms: { uI: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: GLSL_NOISE + `uniform float uI; varying vec2 vUv;
    void main(){ vec2 p = (vUv-0.5)*2.0; float r = length(p);
      float disc = smoothstep(0.205, 0.19, r);
      vec2 q = p/0.2; float mar = fbmN(q*1.3+3.0)*0.5+0.5;
      vec3 c = vec3(1.0,0.97,0.9)*(0.62+0.45*smoothstep(0.35,0.75,mar))*(1.0-0.25*pow(r/0.2,4.0));
      float glow = exp(-r*5.0)*0.25 + exp(-r*14.0)*0.4;
      gl_FragColor = vec4((c*disc*3.0 + vec3(0.6,0.7,1.0)*glow*(1.0-disc))*uI, 1.0); }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
}));
moon.renderOrder = -7; moon.scale.setScalar(900); scene.add(moon);

const clouds = new THREE.Mesh(new THREE.SphereGeometry(4000, 48, 24), new THREE.ShaderMaterial({
  uniforms: {
    uTime: U.time, uSun: { value: new V3() }, uSunCol: { value: new THREE.Color() }, uLit: { value: new THREE.Color() },
    uShade: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uCover: { value: 0.05 }, uHaze: { value: 1 },
  },
  vertexShader: 'varying vec3 vW; void main(){ vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }',
  fragmentShader: GLSL_NOISE + `uniform float uTime, uCover, uHaze; uniform vec3 uSun, uSunCol, uLit, uShade, uFog; varying vec3 vW;
    void main(){
      vec3 d = normalize(vW - cameraPosition);
      vec3 cc = vec3(0.0); float ca = 0.0;
      if (d.y > 0.0) {
        vec2 uv = d.xz/(d.y+0.22)*0.8 + vec2(uTime*0.006, uTime*0.0025);
        vec2 w = vec2(fbmN(uv*0.6+1.7), fbmN(uv*0.6-4.3));
        vec2 p = uv + w*0.32;
        float n = fbmN(p);
        float puff = n + 0.6*(fbmB(p*1.7) - 0.32);
        float dens = smoothstep(uCover, uCover+0.22, puff);
        vec2 sd = normalize(uSun.xz + 1e-4)*0.09;
        float n2 = fbmN(p + sd);
        float lit = clamp(0.72 + (n - n2)*3.0, 0.0, 1.0);
        float thick = smoothstep(uCover+0.1, uCover+0.7, n);
        float fwd = pow(max(dot(d, uSun), 0.0), 5.0);
        cc = mix(uShade, uLit, lit*(1.0-0.45*thick)) + uSunCol*fwd*(1.0-thick)*1.2;
        ca = dens * smoothstep(0.0, 0.18, d.y);
      }
      float hz = (1.0 - smoothstep(-0.03, 0.09, d.y)) * uHaze;
      hz = hz*hz*(3.0-2.0*hz);
      float a = 1.0 - (1.0-hz)*(1.0-ca);
      vec3 col = (hz*uFog + (1.0-hz)*ca*cc) / max(a, 1e-4);
      gl_FragColor = vec4(col, a);
    }`,
  side: THREE.BackSide, depthWrite: false, transparent: true, fog: false,
}));
clouds.renderOrder = -6; scene.add(clouds);

// ---------------------------------------------------------------- water
const DEPTH_RES = 256, DEPTH_SIZE = 130;
const depthTex = (() => {
  const d = new Uint8Array(DEPTH_RES * DEPTH_RES * 4);
  for (let j = 0; j < DEPTH_RES; j++) for (let i = 0; i < DEPTH_RES; i++) {
    const x = -DEPTH_SIZE / 2 + (i + 0.5) / DEPTH_RES * DEPTH_SIZE, z = -DEPTH_SIZE / 2 + (j + 0.5) / DEPTH_RES * DEPTH_SIZE;
    const h = heightAt(x, z);
    d[(j * DEPTH_RES + i) * 4] = clamp(-h / 6, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(d, DEPTH_RES, DEPTH_RES); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
})();
const WaterShader = {
  name: 'OasisWater',
  uniforms: {
    color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null },
    uTime: U.time, uKeyDir: U.keyDir, uKeyCol: U.keyCol,
    uLight: { value: new THREE.Color() }, uShallow: { value: new THREE.Color(0.02, 0.62, 0.50) }, uDeep: { value: new THREE.Color(0.002, 0.025, 0.085) },
    uSand: { value: new THREE.Color(0.62, 0.50, 0.30) }, uFogColor: { value: new THREE.Color() }, uFogDensity: { value: 0.001 },
    uDepth: { value: depthTex }, uRect: { value: new THREE.Vector3(-DEPTH_SIZE / 2, -DEPTH_SIZE / 2, DEPTH_SIZE) }, uNight: { value: 0 },
  },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main(){ vUv = textureMatrix*vec4(position,1.0); vW = (modelMatrix*vec4(position,1.0)).xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vW,1.0); }`,
  fragmentShader: `#include <common>
    uniform sampler2D tDiffuse; uniform sampler2D uDepth; uniform vec3 uRect;
    uniform float uTime, uFogDensity, uNight; uniform vec3 uKeyDir, uKeyCol, uLight, uShallow, uDeep, uSand, uFogColor;
    varying vec4 vUv; varying vec3 vW;
    ${GLSL_NOISE}
    vec2 ngrad(vec2 p){ const float e = 0.05; return vec2(snoise(p+vec2(e,0.0))-snoise(p-vec2(e,0.0)), snoise(p+vec2(0.0,e))-snoise(p-vec2(0.0,e)))/(2.0*e); }
    vec2 waves(vec2 p, float t){
      vec2 g = vec2(0.0);
      g += vec2(0.8,0.6)*0.6*0.020*cos(dot(p,vec2(0.8,0.6))*0.6 + t*1.1);
      g += vec2(-0.4,0.9)*1.1*0.012*cos(dot(p,vec2(-0.4,0.9))*1.1 + t*1.5);
      g += ngrad(p*0.35 + vec2(t*0.05, t*0.03))*0.35*0.03;
      g += ngrad(p*0.9 - vec2(t*0.08, -t*0.05))*0.9*0.012;
      g += ngrad(p*2.2 + vec2(-t*0.12, t*0.15))*2.2*0.008;
      return g;
    }
    void main(){
      vec2 p = vW.xz; float t = uTime;
      vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
      float depth = texture2D(uDepth, (p - uRect.xy)/uRect.z).r*6.0;
      float calm = smoothstep(0.0, 0.6, depth);
      vec2 g = waves(p, t) * (0.35 + 0.65*calm);
      vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
      // micro facets for glitter
      vec2 gm = ngrad(p*3.2 + vec2(t*0.35, -t*0.28))*3.2*0.016 + ngrad(p*7.5 - vec2(t*0.5, t*0.2))*7.5*0.006;
      float far = smoothstep(25.0, 90.0, dist);
      vec3 nm = normalize(vec3(-g.x - gm.x*(1.0-far*0.7), 1.0, -g.y - gm.y*(1.0-far*0.7)));
      float NdV = max(dot(n, V), 0.0);
      float F = 0.02 + 0.98*pow(1.0 - NdV, 5.0);
      vec4 ruv = vUv; ruv.xy += n.xz * 0.9 * ruv.w * 0.05;
      vec3 refl = texture2DProj(tDiffuse, ruv).rgb;
      // body: absorption over depth, sand bed + caustics in the shallows
      float absorb = 1.0 - exp(-depth*1.5);
      vec2 rp = p + n.xz*depth*0.8;
      float c1 = 1.0 - abs(snoise(rp*0.9 + vec2(t*0.22, t*0.13)) + snoise(rp*1.3 - vec2(t*0.17, -t*0.2)));
      float caus = pow(clamp(c1, 0.0, 1.0), 4.0) * (1.0 - absorb) * smoothstep(0.05, 0.4, depth);
      vec3 bed = uSand * mix(vec3(0.55,0.95,0.85), vec3(1.0), 0.2);
      vec3 body = mix(mix(bed, uShallow, smoothstep(0.0, 0.5, absorb)), uDeep, smoothstep(0.25, 1.0, absorb));
      body *= uLight;
      body += uLight * vec3(0.8,1.0,0.9) * caus * 0.45;
      body += uShallow * uNight * 0.05 * (1.0 - absorb);
      body += uShallow * (1.0 - absorb) * smoothstep(0.05, 0.7, depth) * (dot(uLight, vec3(0.333))*0.9 + 0.02); // glowing shallows
      // sun / moon glints
      vec3 L = uKeyDir; float up = step(0.0, L.y);
      float sBroad = pow(max(dot(reflect(-L, n), V), 0.0), 600.0) * 5.0;
      float sGlit = 0.0;
      // glitter: small random facets with a narrow tilt spread, so they cluster into a path toward the light
      // glitter: per-cell flashes whose odds rise steeply near the mirror direction of the light,
      // so they gather into a sun (or moon) path and thin out away from it
      float rl = max(dot(reflect(-L, n), V), 0.0);
      float prob = pow(rl, 60.0)*0.35 + pow(rl, 12.0)*0.05 + pow(rl, 3.0)*0.006;
      float spark = 0.0;
      for (int k = 0; k < 2; k++) {
        float sc = k == 0 ? 6.0 : 2.2;
        vec2 gp = p*sc + n.xz*1.5 + float(k)*31.0; vec2 gc = floor(gp); vec2 gf = fract(gp) - 0.5;
        float gt = floor(t*4.0 + hash12(gc)*7.0);
        float on = step(1.0 - prob, hash12(gc + gt*0.37));
        vec2 jit = vec2(hash12(gc + gt*1.3), hash12(gc - gt*0.7)) - 0.5;
        float dotm = smoothstep(0.26, 0.0, length(gf + jit*0.45));
        float gw = length(fwidth(gp));
        float fade = k == 0 ? 1.0 - smoothstep(0.6, 1.3, gw) : smoothstep(0.2, 0.45, gw) * (1.0 - smoothstep(0.7, 1.4, gw));
        spark += on * dotm * fade * (0.45 + 0.55*hash12(gc*3.1 + gt));
      }
      float sPath = pow(rl, 160.0) * 0.15;
      vec3 spec = uKeyCol * (sBroad + sPath + spark*3.2) * up;
      float cap = mix(6.0, 1.6, uNight); spec = cap*(1.0 - exp(-spec/cap));
      vec3 col = mix(body, refl, F*0.85) + spec*calm;
      // shore foam
      float edge = 1.0 - smoothstep(0.0, 0.22, depth);
      float fn = snoise(p*3.5 + vec2(t*0.25, -t*0.2))*0.5 + 0.5;
      float foam = edge * smoothstep(0.55, 0.9, fn + edge*0.25) * 0.22;
      col = mix(col, uLight*vec3(0.95,0.97,0.95)*1.1, foam);
      float alpha = smoothstep(0.0, 0.3, depth);
      float f = 1.0 - exp(-pow(uFogDensity*dist, 2.0));
      col = mix(col, uFogColor, f);
      gl_FragColor = vec4(col, max(alpha, foam*0.8*step(0.005, depth)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};
const reflRes = MOBILE ? 512 : 1024;
const water = new Reflector(new THREE.PlaneGeometry(DEPTH_SIZE, DEPTH_SIZE), { shader: WaterShader, textureWidth: reflRes, textureHeight: reflRes, clipBias: 0.003, multisample: MOBILE ? 0 : 4 });
water.rotation.x = -Math.PI / 2; water.position.y = 0;
water.material.transparent = true;
scene.add(water);
const WU = water.material.uniforms;
// Reflector clones the shader's uniforms; re-link the shared ones so time and light stay live
WU.uTime = U.time; WU.uKeyDir = U.keyDir; WU.uKeyCol = U.keyCol;

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0xa0c0ff, 0x806040, 1.5); scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 5);
key.castShadow = true;
const SM = MOBILE ? 2048 : 4096;
key.shadow.mapSize.set(SM, SM);
Object.assign(key.shadow.camera, { left: -105, right: 105, top: 105, bottom: -105, near: 10, far: 700 });
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.06; key.shadow.radius = 2;
scene.add(key, key.target);

// ---------------------------------------------------------------- time of day
const hex = (h) => new THREE.Color(h);
// palette keyed by sun elevation (degrees). AM is pinker, PM is deeper orange.
const mk = (e, sun, sunI, sky, gnd, ambI, fog, fogD, exp, ray, turb, cLit, cShade, cover) =>
  ({ e, sun: hex(sun), sunI, sky: hex(sky), gnd: hex(gnd), ambI, fog: hex(fog), fogD, exp, ray, turb, cLit: hex(cLit), cShade: hex(cShade), cover });
const PM = [
  mk(-90, 0x000000, 0, 0x3b4c80, 0x3a3028, 2.2, 0x101a30, 0.0014, 1.1, 0.4, 2, 0x2e3a5c, 0x0b101e, 0.10),
  mk(-12, 0x000000, 0, 0x3b4c80, 0x3a3028, 2.2, 0x101a30, 0.0014, 1.1, 0.6, 2, 0x2e3a5c, 0x0b101e, 0.10),
  mk(-5, 0x000000, 0, 0x5a5a96, 0x3a3038, 2.0, 0x302c50, 0.0016, 1.0, 3.0, 4, 0x6a4a6a, 0x1e1a30, 0.08),
  mk(-1, 0xff4a10, 0.6, 0x7a6a90, 0x4a2a20, 1.0, 0x9a5a48, 0.0018, 0.75, 3.0, 6, 0xff7a40, 0x4a2c40, 0.05),
  mk(4, 0xff5a14, 6.5, 0xa08898, 0x9a5830, 1.8, 0xd08a58, 0.0012, 0.62, 2.6, 7, 0xffa060, 0x5e4058, 0.04),
  mk(12, 0xff9048, 7.5, 0xa8a0b8, 0xa87048, 1.6, 0xe0b890, 0.0011, 0.58, 2.0, 5, 0xfff0d8, 0x8a8494, 0.04),
  mk(35, 0xffeed8, 8.0, 0x9ab8e8, 0xa07a58, 1.6, 0xc4d2e2, 0.0011, 0.55, 1.0, 2, 0xffffff, 0x98a0b4, -0.04),
  mk(90, 0xfff8f0, 8.5, 0x9ab8e8, 0xa07a58, 1.6, 0xc4d2e2, 0.0010, 0.55, 1.0, 2, 0xffffff, 0x98a0b4, -0.04),
];
const AM = PM.map((p) => ({ ...p }));
Object.assign(AM[3], { sun: hex(0xff5a50), fog: hex(0xa86878), cLit: hex(0xff8a8a), cShade: hex(0x4a3050) });
Object.assign(AM[4], { fogD: 0.0034, sun: hex(0xff8070), sky: hex(0x9a90c0), fog: hex(0xe0a0a8), cLit: hex(0xffb8a8), cShade: hex(0x6a5070), sunI: 6.0 });
Object.assign(AM[5], { sun: hex(0xff9c9c), sky: hex(0xb0a4d4), gnd: hex(0x9a6a60), fog: hex(0xe6b4bc), fogD: 0.0032, cLit: hex(0xffc4cc), cShade: hex(0x8a7090), exp: 0.56 });
function samplePal(tab, e) {
  let i = 0; while (i < tab.length - 2 && e > tab[i + 1].e) i++;
  const a = tab[i], b = tab[i + 1], t = smooth(0, 1, clamp((e - a.e) / (b.e - a.e), 0, 1));
  const o = {};
  for (const k in a) o[k] = a[k].isColor ? a[k].clone().lerp(b[k], t) : lerp(a[k], b[k], t);
  return o;
}
function mixPal(a, b, t) { const o = {}; for (const k in a) o[k] = a[k].isColor ? a[k].clone().lerp(b[k], t) : lerp(a[k], b[k], t); return o; }

const sunDirAt = (h) => { const ph = (h - 6) / 12 * Math.PI; return new V3(Math.cos(ph), Math.sin(ph) * 0.64, -Math.sin(ph) * 0.62 - 0.25).normalize(); };
const moonDirAt = (h) => { const ph = ((h - 18.6 + 24) % 24) / 12 * Math.PI; return new V3(Math.cos(ph) * 0.9, Math.sin(ph) * 0.55, -0.6).normalize(); };
const elevDeg = (d) => Math.asin(d.y) * 180 / Math.PI;

const PRESETS = { dawn: 6.95, noon: 12.6, dusk: 17.3, night: 22.4 };
let tod = PRESETS[Q.get('t')] ?? (Q.get('t') ? parseFloat(Q.get('t')) : PRESETS.noon);
let todTarget = null, autoCycle = !SHOT && Q.get('cycle') === '1';
const tmpC = new THREE.Color();
let night = 0;

function applyTime(h) {
  const sd = sunDirAt(h), md = moonDirAt(h), e = elevDeg(sd), me = elevDeg(md);
  const P = mixPal(samplePal(AM, e), samplePal(PM, e), smooth(10, 14, h));
  night = 1 - smooth(-12, -2, e);
  const sunI = P.sunI * smooth(-3, 1, e);
  const moonI = 1.5 * (1 - smooth(-9, -4, e)) * smooth(-2, 10, me);
  const useSun = e > -3.5;
  const kd = useSun ? sd : md;
  key.color.copy(useSun ? P.sun : hex(0xa8b8e8));
  key.intensity = useSun ? sunI : moonI;
  key.position.copy(kd).multiplyScalar(300); key.target.position.set(0, 0, 0);
  U.keyDir.value.copy(kd);
  U.keyCol.value.copy(key.color).multiplyScalar(key.intensity);
  hemi.color.copy(P.sky); hemi.groundColor.copy(P.gnd); hemi.intensity = P.ambI;
  scene.fog.color.copy(P.fog); scene.fog.density = P.fogD;
  renderer.toneMappingExposure = P.exp;
  skyU.sunPosition.value.copy(sd); skyU.rayleigh.value = P.ray; skyU.turbidity.value = P.turb;
  skyU.uGain.value = lerp(0.55, 0.6, smooth(4, 40, e));
  skyU.mieCoefficient.value = lerp(0.003, 0.006, smooth(20, 0, e));
  const cu = clouds.material.uniforms;
  cu.uSun.value.copy(useSun ? sd : md); cu.uSunCol.value.copy(useSun ? P.sun : hex(0x6070a0)).multiplyScalar(useSun ? smooth(-4, 6, e) : 0.3);
  cu.uLit.value.copy(P.cLit).multiplyScalar(useSun ? lerp(0.25, 1.0, smooth(-6, 10, e)) : 1); cu.uShade.value.copy(P.cShade);
  cu.uFog.value.copy(P.fog); cu.uCover.value = P.cover;
  nightDome.material.uniforms.uNight.value = night; nightDome.material.uniforms.uMoonDir.value.copy(md);
  stars.uniforms.uI.value = 1 - smooth(-14, -4, e);
  moon.position.copy(md).multiplyScalar(3900);
  moon.material.uniforms.uI.value = smooth(-3, 4, me) * lerp(0.25, 1, night);
  // water lighting
  tmpC.copy(key.color).multiplyScalar(key.intensity * Math.max(kd.y, 0.08) * 0.16);
  WU.uLight.value.copy(P.sky).multiplyScalar(P.ambI * 0.42).add(tmpC);
  WU.uFogColor.value.copy(P.fog); WU.uFogDensity.value = P.fogD; WU.uNight.value = night;
  U.rim.value.copy(hex(0x9ab4ff)).multiplyScalar(moonI * night * 0.09).add(tmpC.copy(P.sky).multiplyScalar(0.015 * P.ambI));
  U.folDesat.value = 0.5 * smooth(28, 4, e) * smooth(-4, 0, e);
  const lampI = 1 - smooth(-8, 3, e);
  lanterns.forEach((l, i) => { l.intensity = lampI * 20 * (0.9 + 0.1 * Math.sin(U.time.value * 13 + i * 2) * Math.sin(U.time.value * 7.3 + i)); });
  lanterns.mat.emissiveIntensity = lampI * 6;
  fireflies.uniforms.uI.value = lampI;
  bloom.threshold = lerp(1.8, 1.0, night);
  bloom.strength = lerp(0.38, 0.55, night);
  // UI
  slider.value = h.toFixed(2);
  const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
  clock.textContent = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const near = Object.entries(PRESETS).find(([, v]) => Math.abs(((h - v + 36) % 24) - 12) < 0.6);
  presetBtns.forEach((b) => b.classList.toggle('on', !!near && b.dataset.p === near[0]));
}

// ---------------------------------------------------------------- post-processing
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: MOBILE ? 0 : 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.45, 1.0);
composer.addPass(bloom);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: U.time, uRes: { value: new THREE.Vector2() } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec4 c = texture2D(tDiffuse, vUv);
      vec2 q = vUv - 0.5; float v = 1.0 - dot(q, q)*0.9;
      c.rgb *= v;
      c.rgb += (h(vUv*1000.0 + fract(uTime)) - 0.5) * 0.004 * (0.3 + c.rgb);
      gl_FragColor = c; }`,
});
composer.addPass(grade);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- camera: flyover + orbit
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.06; controls.target.set(0, 1, 0);
controls.maxPolarAngle = Math.PI * 0.495; controls.minDistance = 4; controls.maxDistance = 260; controls.enablePan = false;
let flying = Q.get('fly') !== '0' && !Q.get('cam');
const camP = (a, s, y) => { const [x, z] = pondXZ(a, s); return new V3(x, y, z); };
const path = new THREE.CatmullRomCurve3([
  camP(1.6, 1.30, 3.0), camP(0.9, 1.28, 3.6), camP(0.2, 0.8, 13), camP(-0.6, 2.6, 30),
  camP(-1.5, 4.6, 36), camP(-2.4, 2.8, 30), camP(-3.0, 0.85, 12), camP(-3.7, 1.28, 3.4), camP(-4.3, 1.3, 4.2),
], true, 'centripetal');
const look = new THREE.CatmullRomCurve3([
  camP(-1.5, 0.3, 1.2), camP(-2.3, 0.4, 1.5), camP(-2.9, 0.3, 0), camP(2.4, 0.4, 0),
  camP(1.6, 0.2, 2.5), camP(0.7, 0.3, 0.5), camP(0.0, 0.3, 1.0), camP(-0.7, 0.4, 1.2), camP(-1.1, 0.3, 1.5),
], true, 'centripetal');
let flyT = 0;
const lookTmp = new V3();
function heroCam() {
  // a shot from the shore, looking across the pond toward the light
  const d = (night > 0.5 ? moonDirAt(tod) : sunDirAt(tod)).clone(); d.y = 0; d.normalize();
  let az = Math.atan2(d.z, d.x) + parseFloat(Q.get('yaw') ?? ({ dawn: 0.12, dusk: -0.12, noon: 0, night: 0 }[Q.get('t')] || 0));
  // walk back from the water until the spot is clear of palm crowns
  let best = null, bestD = -1, az2 = az;
  search: for (const dy of [0, 0.08, -0.08, 0.16, -0.16, 0.24, -0.24, 0.32, -0.32]) {
    for (let r = 10; r < 90; r += 0.5) {
      const x = -Math.cos(az + dy) * r, z = -Math.sin(az + dy) * r, s = pondS(x, z);
      if (s < 1.25) continue; if (s > 2.0) break;
      const dmin = Math.min(...palmPts.map((p) => Math.hypot(p.x - x, p.z - z)));
      if (dmin > bestD) { bestD = dmin; best = [x, z]; az2 = az + dy; }
      if (dmin > 7.5) break search;
    }
  }
  az = az2;
  const [x, z] = best;
  camera.position.set(x, heightAt(x, z) + parseFloat(Q.get('h') ?? ({ noon: 6, dawn: 3.4, dusk: 3.4 }[Q.get('t')] || 5.0)), z);
  controls.target.set(x + Math.cos(az) * 30, parseFloat(Q.get('ty') ?? ({ noon: 0, dawn: 0.5, dusk: 0.5 }[Q.get('t')] || -1.5)), z + Math.sin(az) * 30);
  camera.lookAt(controls.target);
  const fov = parseFloat(Q.get('fov') ?? ({ noon: 60, night: 54 }[Q.get('t')] || camera.fov)); camera.fov = fov; camera.updateProjectionMatrix();
}
controls.addEventListener('start', () => { if (flying) { flying = false; flyBtn.classList.remove('on'); } hint.style.opacity = 0; });

// ---------------------------------------------------------------- UI
const slider = document.getElementById('slider'), clock = document.getElementById('clock');
const presetBtns = [...document.querySelectorAll('#presets button')];
const cycleBtn = document.getElementById('cycle'), flyBtn = document.getElementById('fly'), hint = document.getElementById('hint');
presetBtns.forEach((b) => b.addEventListener('click', () => { todTarget = PRESETS[b.dataset.p]; autoCycle = false; cycleBtn.classList.remove('on'); }));
slider.addEventListener('input', () => { tod = parseFloat(slider.value); todTarget = null; autoCycle = false; cycleBtn.classList.remove('on'); });
cycleBtn.addEventListener('click', () => { autoCycle = !autoCycle; todTarget = null; cycleBtn.classList.toggle('on', autoCycle); });
flyBtn.addEventListener('click', () => {
  flying = !flying; flyBtn.classList.toggle('on', flying);
  if (flying) { // continue the flight from the nearest point on the path
    let best = 0, bd = 1e9; for (let i = 0; i < 200; i++) { const d = path.getPointAt(i / 200).distanceToSquared(camera.position); if (d < bd) { bd = d; best = i / 200; } }
    flyT = best;
  } else controls.target.copy(lookTmp);
});
addEventListener('keydown', (e) => { if (e.key === 'h') document.body.classList.toggle('noui'); });
cycleBtn.classList.toggle('on', autoCycle); flyBtn.classList.toggle('on', flying);
setTimeout(() => { hint.style.opacity = 0; }, 7000);

function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
  composer.setPixelRatio(dpr); composer.setSize(w, h);
  bloom.resolution.set(w * dpr / 2, h * dpr / 2);
  stars.uniforms.uPx.value = fireflies.uniforms.uPx.value = dpr * Math.max(1, h / 900);
}
addEventListener('resize', resize);

// ---------------------------------------------------------------- loop
const clockT = new THREE.Clock();
let acc = 0, frames = 0, totalFrames = 0;
if (SHOT) U.time.value = 20;
if (Q.get('cam') === 'hero') { applyTime(tod); heroCam(); }
else if (!flying) { camera.position.set(0, 6, 34); controls.target.set(0, 1, 0); }
resize();
function frame() {
  const dt = Math.min(clockT.getDelta(), 0.1);
  U.time.value += dt;
  if (autoCycle) tod = (tod + dt * 24 / 240) % 24;
  else if (todTarget !== null) {
    let d = ((todTarget - tod + 36) % 24) - 12;
    if (Math.abs(d) < 0.01) { tod = todTarget; todTarget = null; } else tod = (tod + Math.sign(d) * Math.min(Math.abs(d), dt * 3.5 * (0.2 + Math.min(1, Math.abs(d))) ) + 24) % 24;
  }
  applyTime(tod);
  if (flying) {
    flyT = (flyT + dt / 95) % 1;
    const p = path.getPointAt(flyT); look.getPointAt(flyT, lookTmp);
    const g = heightAt(p.x, p.z) + 1.6; if (p.y < g) p.y = g;
    camera.position.lerp(p, SHOT ? 1 : 0.08); camera.lookAt(lookTmp);
  } else if (Q.get('cam') !== 'hero' || totalFrames > 5) {
    controls.update();
    const g = heightAt(camera.position.x, camera.position.z) + 1.2; if (camera.position.y < g) camera.position.y = g;
  }
  moon.quaternion.copy(camera.quaternion);
  composer.render();
  totalFrames++; window.__frames = totalFrames;
  // adaptive resolution
  acc += dt; frames++;
  if (acc > 1.5 && !SHOT) {
    const fps = frames / acc; acc = 0; frames = 0;
    if (fps < 45 && dpr > 0.6) { dpr = Math.max(0.6, dpr - 0.15); resize(); }
    else if (fps > 58 && dpr < Math.min(devicePixelRatio, maxDpr) - 0.01) { dpr = Math.min(Math.min(devicePixelRatio, maxDpr), dpr + 0.1); resize(); }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.__setTime = (h) => { tod = h; todTarget = null; autoCycle = false; };
window.__dpr = () => dpr;
